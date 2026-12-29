-- Rumbo al 7a: usuarios con acceso aprobado, plan de entrenamiento y sesiones.
-- Se ejecuta una sola vez, en un proyecto nuevo de Supabase (SQL Editor o CLI).

begin;

-- Las funciones de permisos viven fuera de «public» para que la API no las publique.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------- Perfiles

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text not null default '' check (char_length(name) <= 80),
  status text not null default 'pending' check (status in ('pending', 'approved', 'blocked')),
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null
);

-- Cada alta crea un perfil pendiente. El estado y el rol nunca salen de los datos que envía el usuario.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, coalesce(new.email, ''), left(btrim(coalesce(new.raw_user_meta_data ->> 'name', '')), 80));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.handle_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_email_change();

create function private.is_approved() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and status = 'approved')
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
    where id = (select auth.uid()) and status = 'approved' and role = 'admin')
$$;

-- Única vía para aprobar o retirar accesos desde la app.
create function public.set_access(target uuid, new_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Solo un administrador puede cambiar accesos' using errcode = '42501';
  end if;
  if target = auth.uid() then
    raise exception 'No puedes cambiar tu propio acceso' using errcode = '22023';
  end if;
  if new_status is null or new_status not in ('approved', 'blocked') then
    raise exception 'Estado no válido' using errcode = '22023';
  end if;
  update public.profiles
    set status = new_status, decided_at = now(), decided_by = auth.uid()
    where id = target;
  if not found then
    raise exception 'Usuario no encontrado' using errcode = 'P0002';
  end if;
end $$;

-- Para nombrar administradores. Solo se puede llamar desde el SQL Editor.
create function private.make_admin(admin_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set role = 'admin', status = 'approved', decided_at = now()
    where lower(email) = lower(btrim(admin_email));
  if not found then
    raise exception 'No hay ninguna cuenta con ese correo. Regístrate antes en la app.';
  end if;
end $$;

-- ------------------------------------------------------- Plan y sesiones

-- Un bloque se edita como una unidad: semanas > días > ejercicios.
create table public.blocks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  name text not null check (char_length(name) between 1 and 100),
  goal text not null default '' check (char_length(goal) <= 12),
  sort_order double precision not null default 0,
  weeks jsonb not null default '[]' check (jsonb_typeof(weeks) = 'array' and octet_length(weeks::text) <= 524288),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- Una sesión guarda una copia de sus ejercicios: cambiar el plan no altera el historial.
create table public.sessions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day_id text not null check (day_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  status text not null check (status in ('done', 'skipped')),
  trained_on date not null,
  block_name text not null default '' check (char_length(block_name) <= 100),
  week_number integer check (week_number between 1 and 10000),
  day_name text not null default '' check (char_length(day_name) <= 100),
  ankle smallint check (ankle between 0 and 10),
  body_weight numeric(5, 2) check (body_weight between 20 and 250),
  notes text not null default '' check (char_length(notes) <= 10000),
  exercises jsonb not null default '[]' check (jsonb_typeof(exercises) = 'array' and octet_length(exercises::text) <= 524288),
  saved_at timestamptz not null default now(),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, day_id)
);

create index sessions_by_date on public.sessions (user_id, trained_on desc);

-- La versión sube en cada cambio: así la app detecta que otro dispositivo guardó antes.
create function private.bump_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.user_id := old.user_id;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

create trigger blocks_version before update on public.blocks
  for each row execute function private.bump_version();
create trigger sessions_version before update on public.sessions
  for each row execute function private.bump_version();

-- Una fila por serie, para consultas y análisis en SQL. Respeta los permisos de quien consulta.
create view public.training_sets with (security_invoker = true) as
select s.user_id, s.day_id, s.trained_on, s.body_weight,
  e.ex ->> 'name' as exercise,
  e.ex ->> 'type' as exercise_type,
  l.n::integer as set_number,
  case (l.item ->> 'm') when '1' then 'done' when '2' then 'fall' else 'pending' end as result,
  (l.item ->> 'v')::numeric as reps_or_seconds,
  (l.item ->> 'kg')::numeric as added_kg,
  (l.item ->> 'r')::numeric as effort
from public.sessions s
cross join lateral jsonb_array_elements(s.exercises) as e (ex)
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(e.ex -> 'log') = 'array' then e.ex -> 'log' else '[]'::jsonb end
) with ordinality as l (item, n)
where s.status = 'done';

-- --------------------------------------------------------------- Permisos

alter table public.profiles enable row level security;
alter table public.blocks enable row level security;
alter table public.sessions enable row level security;

create policy "Ver el perfil propio, o todos si administras" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

-- Quien administra aprueba accesos, pero no ve los entrenamientos de nadie más.
create policy "Bloques propios con acceso aprobado" on public.blocks
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_approved()))
  with check (user_id = (select auth.uid()) and (select private.is_approved()));

create policy "Sesiones propias con acceso aprobado" on public.sessions
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_approved()))
  with check (user_id = (select auth.uid()) and (select private.is_approved()));

revoke all on public.profiles, public.blocks, public.sessions, public.training_sets from public, anon, authenticated;
grant select on public.profiles, public.training_sets to authenticated;
grant select, insert, update, delete on public.blocks, public.sessions to authenticated;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_approved(), private.is_admin() to authenticated;
revoke all on function public.set_access(uuid, text) from public, anon;
grant execute on function public.set_access(uuid, text) to authenticated;

commit;

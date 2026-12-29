-- Falla con un error si algún permiso no se cumple. Se deshace al terminar.
\set ON_ERROR_STOP on
begin;
create function pg_temp.act(u text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u)::text end, true);
  execute format('set local role %I', case when u is null then 'anon' else 'authenticated' end); end $$;
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FALLA: %', m; end if; raise notice 'ok: %', m; end $$;
create function pg_temp.denied(q text, m text) returns void language plpgsql as $$ begin
  begin execute q; exception when insufficient_privilege or invalid_parameter_value or check_violation or undefined_function then raise notice 'ok: % (%)', m, sqlstate; return; end;
  raise exception 'FALLA: %', m; end $$;
\set ana '00000000-0000-0000-0000-00000000000a'
\set bea '00000000-0000-0000-0000-00000000000b'
\set eva '00000000-0000-0000-0000-00000000000c'
insert into auth.users (id, email, raw_user_meta_data) values
  (:'ana', 'ana@example.com', '{"name":"Ana"}'), (:'bea', 'bea@example.com', '{"name":"Bea","role":"admin","status":"approved"}'), (:'eva', 'eva@example.com', null);
select pg_temp.ok((select count(*) = 3 from public.profiles where status = 'pending' and role = 'user'), 'las altas quedan pendientes aunque pidan ser admin');
select private.make_admin('ANA@example.com');

select pg_temp.act(:'bea');
select pg_temp.ok((select count(*) = 1 from public.profiles), 'un usuario solo ve su perfil');
select pg_temp.denied($$insert into public.blocks (id, name) values ('b1', 'x')$$, 'pendiente: no guarda bloques');
select pg_temp.denied($$update public.profiles set status = 'approved'$$, 'nadie se aprueba con un update');
select pg_temp.denied($$select public.set_access('00000000-0000-0000-0000-00000000000b', 'approved')$$, 'un usuario no puede aprobar');
select pg_temp.denied($$select private.make_admin('bea@example.com')$$, 'un usuario no puede nombrar admin');
select pg_temp.denied($$insert into public.profiles (id, email) values (gen_random_uuid(), 'x')$$, 'no se crean perfiles a mano');

reset role; select pg_temp.act(null);
select pg_temp.denied('select * from public.profiles', 'anónimo: sin perfiles');
select pg_temp.denied('select * from public.blocks', 'anónimo: sin bloques');
select pg_temp.denied('select * from public.sessions', 'anónimo: sin sesiones');
select pg_temp.denied('select * from public.training_sets', 'anónimo: sin series');
select pg_temp.denied($$select public.set_access('00000000-0000-0000-0000-00000000000b', 'approved')$$, 'anónimo: no aprueba');

reset role; select pg_temp.act(:'ana');
select pg_temp.ok((select count(*) = 3 from public.profiles), 'admin ve todos los perfiles');
select public.set_access(:'bea', 'approved');
select pg_temp.denied($$select public.set_access('00000000-0000-0000-0000-00000000000a', 'blocked')$$, 'admin no se bloquea a sí mismo');
select pg_temp.denied($$select public.set_access('00000000-0000-0000-0000-00000000000c', 'admin')$$, 'solo estados válidos');
insert into public.blocks (id, name) values ('b1', 'De Ana');

reset role; select pg_temp.act(:'bea');
insert into public.blocks (id, name) values ('b1', 'De Bea');
insert into public.sessions (day_id, status, trained_on, body_weight, exercises) values ('d1', 'done', '2026-12-29', 60,
  '[{"name":"Dominadas","type":"series","log":[{"m":1,"v":6,"kg":7.5,"r":8},{"m":0,"v":null,"kg":null,"r":null}]},{"name":"Movilidad","type":"libre"}]');
select pg_temp.ok((select count(*) = 1 and min(name) = 'De Bea' from public.blocks), 'cada usuario solo ve sus bloques');
select pg_temp.ok((select count(*) = 2 and max(added_kg) = 7.5 from public.training_sets), 'vista de series');
select pg_temp.denied($$insert into public.blocks (user_id, id, name) values ('00000000-0000-0000-0000-00000000000a', 'zz', 'x')$$, 'no se escribe en nombre de otro');
select pg_temp.denied($$insert into public.sessions (day_id, status, trained_on, ankle) values ('d2', 'done', '2026-12-29', 11)$$, 'valores fuera de rango');
update public.blocks set name = 'Bea 2', version = 99, user_id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.ok((select version = 2 and user_id = :'bea' from public.blocks), 'la versión y el dueño los pone la base de datos');

reset role; select pg_temp.act(:'ana');
select pg_temp.ok((select count(*) = 0 from public.sessions), 'admin no ve entrenamientos ajenos');
select pg_temp.ok((select name = 'De Ana' from public.blocks), 'el cambio de Bea no toca los de Ana');
select public.set_access(:'bea', 'blocked');
reset role; select pg_temp.act(:'bea');
select pg_temp.ok((select count(*) = 0 from public.blocks), 'al retirar el acceso deja de leer');
select pg_temp.denied($$insert into public.blocks (id, name) values ('b2', 'x')$$, 'al retirar el acceso deja de guardar');
reset role;
update auth.users set email = 'nueva@example.com' where id = :'eva';
select pg_temp.ok((select email = 'nueva@example.com' from public.profiles where id = :'eva'), 'el perfil sigue al correo');
rollback;

-- Añade el lado de los ejercicios unilaterales a la vista de análisis. La app no depende de este cambio.
create or replace view public.training_sets with (security_invoker = true) as
select s.user_id, s.day_id, s.trained_on, s.body_weight,
  e.ex ->> 'name' as exercise,
  e.ex ->> 'type' as exercise_type,
  (case when l.item ->> 's' is null then l.n else (l.n + 1) / 2 end)::integer as set_number,
  case (l.item ->> 'm') when '1' then 'done' when '2' then 'fall' else 'pending' end as result,
  (l.item ->> 'v')::numeric as reps_or_seconds,
  (l.item ->> 'kg')::numeric as added_kg,
  (l.item ->> 'r')::numeric as effort,
  l.item ->> 'g' as grade,
  case l.item ->> 's' when 'i' then 'left' when 'd' then 'right' end as side
from public.sessions s
cross join lateral jsonb_array_elements(s.exercises) as e (ex)
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(e.ex -> 'log') = 'array' then e.ex -> 'log' else '[]'::jsonb end
) with ordinality as l (item, n)
where s.status = 'done';

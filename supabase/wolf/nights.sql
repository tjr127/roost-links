-- Nights of 10, 12, 15 or 16 holes (Ty, Jan 1, 2027: everybody is the wolf the same number of times), and a GSPro score over 20 counts as 20.
-- Live database: run wolf.sql first, then this. Undo: nights-undo.sql (needs no night of those lengths left).
alter table public.nights drop constraint nights_nine_check;
alter table public.nights add constraint nights_nine_check check (nine in ('Front', 'Back', '18', 'Front 6', 'Middle 6', 'Back 6', 'First 10', 'First 12', 'First 15', 'First 16'));

create or replace function public.sb_night_holes(p_nine text) returns integer[] language sql immutable as $$
  select case when p_nine = 'Front' then array(select generate_series(1,9))
              when p_nine = 'Back' then array(select generate_series(10,18))
              when p_nine = 'Front 6' then array(select generate_series(1,6))
              when p_nine = 'Middle 6' then array(select generate_series(7,12))
              when p_nine = 'Back 6' then array(select generate_series(13,18))
              when p_nine in ('First 10', 'First 12', 'First 15', 'First 16') then array(select generate_series(1, substr(p_nine, 7)::int))
              else array(select generate_series(1,18)) end;
$$;

-- the same view as before plus the last line; security_invoker has to be said again or it's lost
create or replace view public.night_holes with (security_invoker = true) as
 select n.id as night_id, h.hole, h.par, h.stroke_index,
    rank() over (partition by n.id order by h.stroke_index) as stroke_order,
    count(*) over (partition by n.id) as holes_in_round,
    h.yards_tips, h.yards_long, h.yards_medium, h.yards_short
   from nights n join course_holes h on h.course_id = n.course_id
  where (n.nine = 'Front' and h.hole <= 9) or (n.nine = 'Back' and h.hole >= 10) or n.nine = '18'
     or (n.nine = 'Front 6' and h.hole <= 6) or (n.nine = 'Middle 6' and h.hole between 7 and 12) or (n.nine = 'Back 6' and h.hole >= 13)
     or (n.nine in ('First 10', 'First 12', 'First 15', 'First 16') and h.hole = any (sb_night_holes(n.nine)));

-- sb_agent_begin: a score over 20 was skipped, so the hole stayed empty and everything waited on it. Edits the live text and stops if it isn't what we know.
do $do$
declare d text := pg_get_functiondef('public.sb_agent_begin(jsonb)'::regprocedure);
  a1 text := $x$(h->>'gross') ~ '^\d+$' and (h->>'gross')::int between 1 and 20)$x$;
  b1 text := $x$(h->>'gross') ~ '^\d{1,3}$' and (h->>'gross')::int >= 1)$x$;
  a2 text := $x$values (n.id, pid, (h->>'hole')::int, (h->>'gross')::int,$x$;
  b2 text := $x$values (n.id, pid, (h->>'hole')::int, least(20, (h->>'gross')::int),$x$;
  a3 text := $x$values ('agent', n.id, pid, (h->>'hole')::int, (h->>'gross')::int)$x$;
  b3 text := $x$values ('agent', n.id, pid, (h->>'hole')::int, least(20, (h->>'gross')::int))$x$;
begin
  if position(b1 in d) > 0 then return; end if;   -- already done
  if position(a1 in d) = 0 or position(a2 in d) = 0 or position(a3 in d) = 0 then raise exception 'sb_agent_begin is not the version this was written for'; end if;
  execute replace(replace(replace(d, a1, b1), a2, b2), a3, b3);
end $do$;

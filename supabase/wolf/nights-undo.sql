-- Takes nights.sql back (the picks table can stay: nothing else uses it). Fails if a night of 10, 12, 15 or 16 holes exists: set its nine to '18' first.
alter table public.nights drop constraint nights_nine_check;
alter table public.nights add constraint nights_nine_check check (nine in ('Front', 'Back', '18', 'Front 6', 'Middle 6', 'Back 6'));
do $do$
declare d text := pg_get_functiondef('public.sb_agent_begin(jsonb)'::regprocedure);
begin
  execute replace(replace(d, $x$'^\d{1,3}$' and (h->>'gross')::int >= 1)$x$, $x$'^\d+$' and (h->>'gross')::int between 1 and 20)$x$), $x$least(20, (h->>'gross')::int)$x$, $x$(h->>'gross')::int$x$);
end $do$;

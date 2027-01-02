-- The course picked for closest to the pin, on its way from Ty's phone to the sim PC (Jan 1, 2027). Written and read only by the function "courses".
-- state: sent (waiting for the 3090), opening, ready, failed, gone (a newer pick took its place, or Ty called it off)
create table if not exists public.ctp_course (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  changed timestamptz not null default now(),
  by_name text not null,
  course_id integer not null references public.par3_courses (id),
  name text not null,
  tee text not null,
  yards integer[] not null,
  holes integer[] not null,
  state text not null default 'sent' check (state in ('sent', 'opening', 'ready', 'failed', 'gone')),
  note text not null default ''
);
create table if not exists public.ctp_sim (one boolean primary key default true check (one), seen timestamptz not null default now());
alter table public.ctp_course enable row level security;
alter table public.ctp_sim enable row level security;
revoke all on public.ctp_course, public.ctp_sim from public, anon, authenticated;
grant select, insert, update, delete on public.ctp_course, public.ctp_sim to service_role;
-- undo: drop table public.ctp_course; drop table public.ctp_sim;

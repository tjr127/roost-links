-- Wolf: the wolf's picks, the same on every phone and in the booth (Ty, Jan 1, 2027). One row per pick or change, never edited: a hole's newest row counts.
-- Phones go through the Edge Function "wolf", the booth gets them with its check-in ("turns" poll); nobody reads or writes this directly.
-- Who was the wolf is kept with the pick. The rules and the points are in wolf.js (app) and Booth-Casual.ps1 (booth), not here.
create table if not exists public.wolf_picks (
  id bigint generated always as identity primary key,
  night date not null,
  hole smallint not null check (hole between 1 and 18),
  wolf text not null check (length(wolf) between 1 and 40),
  pick text not null check (length(pick) between 1 and 40),   -- the partner's name, or 'lone'
  by_name text not null check (length(by_name) between 1 and 40),
  at timestamptz not null default now()
);
create index if not exists wolf_picks_night on public.wolf_picks (night, hole, id desc);
alter table public.wolf_picks enable row level security;
revoke all on public.wolf_picks from anon, authenticated;

-- { "3": { w, p, by } } : the newest pick of each hole
create or replace function public.wolf_list(p_night date) returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(hole::text, jsonb_build_object('w', wolf, 'p', pick, 'by', by_name)), '{}'::jsonb)
  from (select distinct on (hole) hole, wolf, pick, by_name from wolf_picks where night = p_night order by hole, id desc) x;
$$;

-- '' = saved, or it already was that way. Anybody signed in may enter or change it, also somebody not playing (Ty, Jan 1).
create or replace function public.wolf_pick(p_night date, p_hole integer, p_wolf text, p_pick text, p_by text) returns text
language plpgsql security definer set search_path to 'public' as $$
declare n nights; r wolf_picks;
begin
  select * into n from nights where night_date = p_night and status = 'open' and not is_league;
  if n.id is null then return 'night'; end if;
  if p_hole is null or not (p_hole = any(sb_night_holes(n.nine))) or p_wolf = p_pick
    or not exists (select 1 from night_players np join players p on p.id = np.player_id where np.night_id = n.id and p.name = p_wolf)
    or not (p_pick = 'lone' or exists (select 1 from night_players np join players p on p.id = np.player_id where np.night_id = n.id and p.name = p_pick)) then return 'bad'; end if;
  perform pg_advisory_xact_lock(hashtext('wolf_picks'), p_night - date '2026-01-01');   -- two phones at once: one after the other
  if (select count(*) from wolf_picks where night = p_night) >= 500 then return 'full'; end if;
  select * into r from wolf_picks where night = p_night and hole = p_hole order by id desc limit 1;
  if r.wolf = p_wolf and r.pick = p_pick then return ''; end if;
  insert into wolf_picks (night, hole, wolf, pick, by_name) values (p_night, p_hole, p_wolf, p_pick, p_by);
  return '';
end $$;
revoke all on function public.wolf_list(date) from public, anon, authenticated;
revoke all on function public.wolf_pick(date, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.wolf_list(date), public.wolf_pick(date, integer, text, text, text) to service_role;

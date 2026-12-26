-- Settle up: paid marks everybody sees, with who marked them (Ty, Dec 26, 2026). One row per tap, never changed or deleted:
-- a payment's newest row says whether it's paid. Phones go through the Edge Function "settle"; nobody reads or writes this directly.
create table if not exists public.settle_marks (
  id bigint generated always as identity primary key,
  night date not null,
  pay_from text not null check (length(pay_from) between 1 and 40),
  pay_to text not null check (length(pay_to) between 1 and 40),
  cents integer not null check (cents between 1 and 1000000),
  paid boolean not null,
  by_name text not null check (length(by_name) between 1 and 40),
  at timestamptz not null default now()
);
create index if not exists settle_marks_night on public.settle_marks (night, id);
alter table public.settle_marks enable row level security;
revoke all on public.settle_marks from anon, authenticated;

create or replace function public.settle_list(p_night date) returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'from', pay_from, 'to', pay_to, 'c', cents, 'paid', paid, 'by', by_name, 'at', at) order by id desc), '[]'::jsonb)
  from settle_marks where night = p_night;
$$;

-- '' = saved, or it already was that way. Anybody signed in can mark; only the man who marked it, or an admin, can take it back.
create or replace function public.settle_mark(p_night date, p_from text, p_to text, p_cents integer, p_paid boolean, p_by text, p_admin boolean) returns text
language plpgsql security definer set search_path to 'public' as $$
declare r settle_marks; today date := ((now() at time zone 'America/New_York') - interval '5 hours')::date;
begin
  if p_night is null or p_night <= date '2026-12-25' or p_night > today then return 'night'; end if;
  if p_from = p_to or p_cents is null or p_cents not between 1 and 1000000
    or not exists (select 1 from players where name = p_from union all select 1 where p_from = 'The Roost')
    or not exists (select 1 from players where name = p_to union all select 1 where p_to = 'The Roost') then return 'bad'; end if;
  perform pg_advisory_xact_lock(hashtext('settle_marks'), p_night - date '2026-01-01');   -- two taps at once: one after the other
  if (select count(*) from settle_marks where night = p_night) >= 500 then return 'full'; end if;
  select * into r from settle_marks where night = p_night and pay_from = p_from and pay_to = p_to and cents = p_cents order by id desc limit 1;
  if coalesce(r.paid, false) = p_paid then return ''; end if;
  if not p_paid and r.by_name <> p_by and not coalesce(p_admin, false) then return 'notyours'; end if;
  insert into settle_marks (night, pay_from, pay_to, cents, paid, by_name) values (p_night, p_from, p_to, p_cents, p_paid, p_by);
  return '';
end $$;
revoke all on function public.settle_list(date) from public, anon, authenticated;
revoke all on function public.settle_mark(date, text, text, integer, boolean, text, boolean) from public, anon, authenticated;
grant execute on function public.settle_list(date), public.settle_mark(date, text, text, integer, boolean, text, boolean) to service_role;

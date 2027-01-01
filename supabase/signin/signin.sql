-- The PIN lockout (Ty, Jan 1, 2027): 5 wrong PINs lock a name for 5 minutes, 5 more for 10, 5 more for 15, and 5 more lock it until Ty
-- unlocks it (locked_until = infinity). Only a right PIN, or Ty, sets the count back to zero. `fails` counts all the way up (0 to 20).
-- One row per name is locked while a PIN is checked, and the try is counted BEFORE the answer is known, so many guesses sent
-- at the same moment can't slip past. Called only by the Edge Function "signin" (service_role).
-- Safe to run more than once. Going back: signin-undo.sql.
alter table public.player_auth add column if not exists long_pin boolean;   -- the admin's PIN is 6 or more digits; null = not known

-- state: unknown, locked, short (this PIN has 6 or more digits, so 4 or 5 isn't a guess: not counted), ok, none (no PIN saved here: the league sheet decides, the try is already counted), wrong
create or replace function public.auth_check(p_name text, p_pin text) returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare p players; a player_auth; f int; u timestamptz;
begin
  select * into p from players where name = p_name and active and name <> 'Guest';
  if not found then return json_build_object('state', 'unknown'); end if;
  insert into player_auth(player_id) values (p.id) on conflict (player_id) do nothing;
  select * into a from player_auth where player_id = p.id for update;
  if a.locked_until > now() then
    return json_build_object('state', 'locked', 'name', p.name, 'admin', p.is_admin, 'fails', a.fails,
      'mins', case when a.locked_until = 'infinity' then null else ceil(extract(epoch from a.locked_until - now()) / 60) end);
  end if;
  if a.long_pin and length(p_pin) < 6 then return json_build_object('state', 'short', 'name', p.name, 'admin', p.is_admin); end if;
  if a.pin_hash is not null and a.pin_hash = crypt(p_pin, a.pin_hash) then
    update player_auth set fails = 0, locked_until = null where player_id = p.id;
    return json_build_object('state', 'ok', 'name', p.name, 'admin', p.is_admin, 'token', a.as_token);
  end if;
  f := least(a.fails + 1, 20);
  u := case when f >= 20 then 'infinity'::timestamptz when f % 5 = 0 then now() + make_interval(mins => f) end;
  update player_auth set fails = f, locked_until = u where player_id = p.id;
  return json_build_object('state', case when a.pin_hash is null then 'none' else 'wrong' end, 'name', p.name, 'admin', p.is_admin,
    'token', a.as_token, 'fails', f);
end $$;

-- The league sheet never answered: that try doesn't count.
create or replace function public.auth_refund(p_name text) returns void language sql security definer set search_path to 'public' as $$
  update player_auth set locked_until = case when fails % 5 = 0 then null else locked_until end, fails = greatest(fails - 1, 0), updated_at = now()
  where player_id = (select id from players where name = p_name) and fails > 0;
$$;

-- Saves a PIN that is known to be right. Clears the count.
create or replace function public.auth_save(p_name text, p_pin text, p_token text) returns void language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare pid bigint;
begin
  select id into pid from players where name = p_name;
  if pid is null then return; end if;
  insert into player_auth(player_id, pin_hash, as_token, nopin, fails, locked_until, long_pin, verified_at, updated_at)
  values (pid, crypt(p_pin, gen_salt('bf', 8)), p_token, false, 0, null, length(p_pin) >= 6, now(), now())
  on conflict (player_id) do update set pin_hash = excluded.pin_hash, as_token = excluded.as_token, nopin = false,
    fails = 0, locked_until = null, long_pin = excluded.long_pin, verified_at = now(), updated_at = now();
end $$;

-- Drops the saved PIN so the league sheet is asked next time. The wrong tries stay counted, unless the name has no PIN at all.
create or replace function public.auth_forget(p_name text, p_nopin boolean) returns void language sql security definer set search_path to 'public' as $$
  insert into player_auth(player_id, nopin, updated_at) select id, p_nopin, now() from players where name = p_name
  on conflict (player_id) do update set pin_hash = null, as_token = null, long_pin = null, nopin = p_nopin, updated_at = now(),
    fails = case when p_nopin then 0 else player_auth.fails end, locked_until = case when p_nopin then null else player_auth.locked_until end;
$$;

-- The old sign-in (Edge Function "api", route login) goes through the same count, so it is no way around the lock.
create or replace function public.auth_local(p_name text, p_pin text) returns json language plpgsql security definer set search_path to 'public' as $$
declare r json := auth_check(p_name, p_pin);
begin
  if r->>'state' = 'short' then return json_build_object('state', 'wrong', 'name', r->>'name', 'token', 'x', 'left', 5); end if;
  if r->>'state' <> 'wrong' then return r; end if;
  return json_build_object('state', 'wrong', 'name', r->>'name', 'token', r->>'token', 'left', (5 - (r->>'fails')::int % 5) % 5);
end $$;

-- For Ty: who is locked right now, and the unlock.
create or replace function public.auth_locks() returns json language sql stable security definer set search_path to 'public' as $$
  select coalesce(json_agg(json_build_object('name', p.name,
    'mins', case when a.locked_until = 'infinity' then null else ceil(extract(epoch from a.locked_until - now()) / 60) end) order by a.locked_until desc, p.name), '[]'::json)
  from player_auth a join players p on p.id = a.player_id where a.locked_until > now();
$$;
create or replace function public.auth_unlock(p_name text) returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  update player_auth set fails = 0, locked_until = null, updated_at = now() where player_id = (select id from players where name = p_name);
  return found;
end $$;
create or replace function public.auth_long(p_name text) returns boolean language sql stable security definer set search_path to 'public' as $$
  select a.long_pin from player_auth a join players p on p.id = a.player_id where p.name = p_name;
$$;

-- The name list: `long` = this name's PIN can be longer than 4 digits, so the PIN pad shows an OK button.
create or replace function public.auth_players() returns json language sql security definer set search_path to 'public' as $$
  select coalesce(json_agg(json_build_object('name', p.name, 'guest', not p.is_member, 'long', p.is_admin,
    'hasPin', case when a.pin_hash is not null then true when a.nopin then false else null end)
    order by (not p.is_member), p.id), '[]'::json)
  from players p left join player_auth a on a.player_id = p.id
  where p.active and p.name <> 'Guest';
$$;

do $$ declare f text; begin
  foreach f in array array['auth_check(text,text)', 'auth_refund(text)', 'auth_save(text,text,text)', 'auth_forget(text,boolean)', 'auth_local(text,text)',
    'auth_locks()', 'auth_unlock(text)', 'auth_long(text)', 'auth_players()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;

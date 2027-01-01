-- Puts the sign-in functions back as they were before Jan 1, 2027 (5 wrong PINs = 15 minutes). Use with the older app and sheet script.
update public.player_auth set fails = 0, locked_until = null where locked_until = 'infinity' or fails > 5;
create or replace function public.auth_local(p_name text, p_pin text) returns json language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare p players; a player_auth; left_ int;
begin
  select * into p from players where name = p_name and active and name <> 'Guest';
  if not found then return json_build_object('state','unknown'); end if;
  select * into a from player_auth where player_id = p.id;
  if not found or a.pin_hash is null then
    return json_build_object('state','none','name',p.name,'admin',p.is_admin);
  end if;
  if a.locked_until is not null and a.locked_until > now() then
    return json_build_object('state','locked','name',p.name);
  end if;
  if a.pin_hash = crypt(p_pin, a.pin_hash) then
    update player_auth set fails = 0, locked_until = null where player_id = p.id;
    return json_build_object('state','ok','name',p.name,'admin',p.is_admin,'token',a.as_token);
  end if;
  update player_auth set fails = case when locked_until is not null and locked_until <= now() then 1 else fails + 1 end,
    locked_until = null where player_id = p.id returning fails into left_;
  left_ := 5 - left_;
  if left_ <= 0 then update player_auth set locked_until = now() + interval '15 minutes' where player_id = p.id; end if;
  return json_build_object('state','wrong','name',p.name,'left',greatest(left_,0),'token',a.as_token);
end $function$;
create or replace function public.auth_forget(p_name text, p_nopin boolean) returns void language plpgsql security definer set search_path to 'public' as $function$
declare pid bigint;
begin
  select id into pid from players where name = p_name;
  if pid is null then return; end if;
  insert into player_auth(player_id, nopin, updated_at) values (pid, p_nopin, now())
  on conflict (player_id) do update set pin_hash = null, as_token = null, nopin = p_nopin, fails = 0,
    locked_until = null, updated_at = now();
end $function$;

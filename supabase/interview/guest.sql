-- New guest interview (Dec 23, 2026). Additive: the booth and app from before this keep working.
alter table player_interviews add column if not exists kind text not null default 'player' check (kind in ('player','guest'));
alter table player_interviews add column if not exists step int not null default 0;      -- guest: which topic she is on (q counts every question asked, follow-ups too)
alter table player_interviews add column if not exists skip_q int not null default 0;    -- Skip tapped on question q
alter table player_interviews add column if not exists more_n int not null default 0;    -- "Let him finish" taps so far
alter table player_interviews add column if not exists bio_state text check (bio_state in ('saved','dropped'));
alter table player_interviews drop constraint if exists player_interviews_questions_check;
alter table player_interviews add constraint player_interviews_questions_check check (questions between 1 and case when kind = 'guest' then 14 else 6 end);

create or replace function interview_state() returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r player_interviews; g player_interviews; b interview_booth;
begin
  perform interview_tidy();
  select * into b from interview_booth where id = 1;
  select * into r from player_interviews order by id desc limit 1;
  -- the newest guest interview whose bio hasn't been saved or thrown away, if he said anything at all
  select * into g from player_interviews p where kind = 'guest' and bio_state is null and state in ('done','stopped','failed') and created_at > now() - interval '14 days'
    and exists (select 1 from jsonb_array_elements(p.turns) t where t->>'who' = p.player) order by id desc limit 1;
  return jsonb_build_object('ok', true, 'booth', coalesce(b.seen_at > now() - interval '20 seconds', false), 'mic', b.mic, 'ver', b.ver,
    'iv', case when r.id is null then null else jsonb_build_object('id', r.id, 'player', r.player, 'topic', r.topic, 'questions', r.questions, 'state', r.state, 'phase', r.phase,
      'q', r.q, 'question', r.question, 'turns', r.turns, 'note', r.note, 'done_q', r.done_q, 'stop', r.stop, 'created_at', r.created_at, 'done_at', r.done_at,
      'kind', r.kind, 'step', r.step, 'skip_q', r.skip_q, 'more_n', r.more_n) end,
    'guest', case when g.id is null then null else jsonb_build_object('id', g.id, 'player', g.player, 'turns', g.turns, 'state', g.state, 'done_at', g.done_at) end);
end $$;

drop function if exists interview_start(text, text, integer, text);
create or replace function interview_start(p_player text, p_topic text, p_questions integer, p_by text, p_kind text default 'player') returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare b interview_booth; e text;
begin
  perform interview_tidy();
  select * into b from interview_booth where id = 1;
  if coalesce(b.seen_at < now() - interval '20 seconds', true) then e := 'The booth isn''t listening. Start the commentary first.';
  elsif b.mic is null then e := 'The booth can''t see the lapel mic. Check that the receiver is plugged in to the sim PC.';
  elsif p_kind = 'guest' and b.ver < 2 then e := 'The booth on the sim PC doesn''t know guest interviews yet. It needs its update first.';
  else
    begin
      insert into player_interviews (player, topic, questions, by_name, kind) values (p_player, nullif(p_topic, ''), p_questions, p_by, p_kind);
    exception when unique_violation then e := 'An interview is already going.';
    end;
  end if;
  return interview_state() || case when e is null then '{}'::jsonb else jsonb_build_object('ok', false, 'error', e) end;
end $$;

create or replace function interview_tap(p_id bigint, p_what text, p_q integer) returns jsonb language plpgsql security definer set search_path to 'public' as $$
begin
  if p_what = 'done' then update player_interviews set done_q = greatest(done_q, p_q) where id = p_id and state = 'live' and q = p_q;
  elsif p_what = 'skip' then update player_interviews set skip_q = greatest(skip_q, p_q) where id = p_id and state = 'live' and kind = 'guest' and q = p_q;
  elsif p_what = 'more' then update player_interviews set more_n = more_n + 1 where id = p_id and state = 'live' and kind = 'guest' and stop is null and phase in ('talking','thinking') and q = p_q;
  else
    update player_interviews set state = 'cancelled', done_at = now(), stop = p_what where id = p_id and state = 'waiting';
    update player_interviews set stop = case when stop = 'cut' then 'cut' else p_what end where id = p_id and state = 'live';
  end if;
  return interview_state();
end $$;

create or replace function interview_poll(p jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r player_interviews; s text := p->>'state';
begin
  update interview_booth set seen_at = now(), ver = coalesce((p->>'ver')::int, 1), mic = nullif(p->>'mic', '') where id = 1;
  if p->>'id' is not null then
    update player_interviews set seen_at = now(), phase = coalesce(p->>'phase', phase), q = coalesce((p->>'q')::int, q), step = coalesce((p->>'step')::int, step), question = coalesce(p->>'question', question),
      turns = case when jsonb_typeof(p->'turns') = 'array' then p->'turns' else turns end, note = coalesce(nullif(p->>'note', ''), note),
      state = case when s in ('done','stopped','failed') then s else state end, done_at = case when s in ('done','stopped','failed') then now() else null end
      where id = (p->>'id')::bigint and state = 'live' returning * into r;
    return jsonb_build_object('ok', true, 'open', coalesce(r.state = 'live', false), 'done_q', coalesce(r.done_q, 0), 'stop', r.stop, 'skip_q', coalesce(r.skip_q, 0), 'more_n', coalesce(r.more_n, 0));
  end if;
  update player_interviews set state = 'failed', done_at = now(), note = 'The booth was restarted.' where state = 'live';
  perform interview_tidy();
  update player_interviews set state = 'live', taken_at = now(), seen_at = now() where state = 'waiting' returning * into r;
  return jsonb_build_object('ok', true, 'iv', case when r.id is null then null else jsonb_build_object('id', r.id, 'player', r.player, 'topic', r.topic, 'questions', r.questions, 'kind', r.kind) end,
    'bio', (select coalesce(string_agg(x.id::text, ',' order by x.id), '-') from (select id from player_interviews where bio_state = 'saved' order by id desc limit 50) x));
end $$;

create or replace function interview_bio(p_id bigint, p_state text) returns jsonb language plpgsql security definer set search_path to 'public' as $$
begin
  update player_interviews set bio_state = p_state where id = p_id and kind = 'guest' and state not in ('waiting','live');
  return interview_state();
end $$;
revoke all on function interview_start(text, text, integer, text, text), interview_bio(bigint, text) from public, anon, authenticated;
grant execute on function interview_start(text, text, integer, text, text), interview_bio(bigint, text) to service_role;

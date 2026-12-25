-- Dec 25, 2026: a guest interview with somebody who knows a player. kind stays 'guest', player = who is on the mic, topic = who it is about.
-- Only two functions change; no table changes.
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
    'guest', case when g.id is null then null else jsonb_build_object('id', g.id, 'player', g.player, 'topic', g.topic, 'turns', g.turns, 'state', g.state, 'done_at', g.done_at) end);
end $$;

create or replace function interview_start(p_player text, p_topic text, p_questions integer, p_by text, p_kind text default 'player') returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare b interview_booth; e text;
begin
  perform interview_tidy();
  select * into b from interview_booth where id = 1;
  if coalesce(b.seen_at < now() - interval '20 seconds', true) then e := 'The booth isn''t listening. Start the commentary first.';
  elsif b.mic is null then e := 'The booth can''t see the lapel mic. Check that the receiver is plugged in to the sim PC.';
  elsif p_kind = 'guest' and b.ver < 2 then e := 'The booth on the sim PC doesn''t know guest interviews yet. It needs its update first.';
  elsif p_kind = 'guest' and coalesce(p_topic, '') <> '' and b.ver < 3 then e := 'The booth on the sim PC doesn''t know this kind of interview yet. It needs its update first.';
  else
    begin
      insert into player_interviews (player, topic, questions, by_name, kind) values (p_player, nullif(p_topic, ''), p_questions, p_by, p_kind);
    exception when unique_violation then e := 'An interview is already going.';
    end;
  end if;
  return interview_state() || case when e is null then '{}'::jsonb else jsonb_build_object('ok', false, 'error', e) end;
end $$;

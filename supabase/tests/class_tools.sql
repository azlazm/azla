-- Run on an empty plain PostgreSQL database after stub.sql and all migrations.
\set ON_ERROR_STOP on
insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a', '{"display_name":"Host"}'),
 ('00000000-0000-0000-0000-00000000000b', '{"display_name":"Bima"}'),
 ('00000000-0000-0000-0000-00000000000c', '{"display_name":"Citra"}');
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', label; end if; raise notice 'ok: %', label; end $$;
create function pg_temp.denied(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when insufficient_privilege then raise notice 'ok: %', label; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
create function pg_temp.as_user(x text) returns void language sql as $$ select set_config('request.uid', '00000000-0000-0000-0000-00000000000' || x, false); $$;
create temp table t (code text, mid uuid); grant all on t to authenticated;

set role authenticated;
select pg_temp.as_user('a');
insert into t (code) select public.create_meeting('Class', null, false);
update t set mid = (select id from public.meetings);
select pg_temp.as_user('b'); select public.join_meeting((select code from t));

select pg_temp.denied(format('select public.create_poll(%L, %L, array[%L,%L])', mid, 'q', 'x', 'y'), 'participant cannot create poll') from t;
select pg_temp.as_user('a');
select public.create_poll(mid, 'Ready?', array['Yes', ' ', 'No']) from t;
create temp table p as select id from public.poll_results((select mid from t));
select pg_temp.check((select cardinality(options) = 2 from public.poll_results((select mid from t))), 'blank options dropped');
select pg_temp.as_user('b');
select public.vote_poll(id, 0) from p;
select public.vote_poll(id, 1) from p;
select pg_temp.check((select mine = 1 and counts is null from public.poll_results((select mid from t))), 'vote can change; counts hidden while open');
select pg_temp.denied('select * from public.meeting_poll_votes', 'votes are not readable');
select pg_temp.denied(format('select public.close_poll(%L)', id), 'participant cannot close poll') from p;
select pg_temp.as_user('c');
select pg_temp.denied(format('select public.vote_poll(%L, 0)', id), 'outsider cannot vote') from p;
select pg_temp.check((select count(*) = 0 from public.poll_results((select mid from t))), 'outsider sees no polls');
select pg_temp.as_user('a');
select pg_temp.check((select counts = array[0,1] from public.poll_results((select mid from t))), 'one vote per person');
select public.close_poll(id) from p;
select pg_temp.as_user('b');
select pg_temp.check((select counts = array[0,1] from public.poll_results((select mid from t))), 'results shown after closing');

select pg_temp.denied(format('select public.add_stroke(%L, %L, %L, 4)', mid, '[0.1,0.2]', '#000000'), 'board locked for participants by default') from t;
select pg_temp.denied(format('select public.clear_board(%L)', mid), 'participant cannot clear') from t;
select pg_temp.as_user('a');
select public.add_stroke(mid, '[0.1,0.2,0.3,0.4]', '#000000', 4) from t;
select public.update_meeting(mid, 'allow_whiteboard', true) from t;
select pg_temp.as_user('b');
select public.add_stroke(mid, '[0.5,0.5]', '#dc2626', 4) from t;
select pg_temp.check((select count(*) = 2 from public.meeting_strokes), 'participant draws when allowed');
do $x$ declare bad text; begin
  foreach bad in array array['[2,0]', '["a",0]', '[0.1]', '{}'] loop
    begin perform public.add_stroke((select mid from t), bad::jsonb, '#000000', 4); raise exception 'FAIL accepted %', bad;
    exception when others then if sqlerrm <> 'bad_stroke' then raise; end if; end;
  end loop;
  raise notice 'ok: malformed strokes refused';
end $x$;
select pg_temp.denied(format('select * from public.attendance(%L)', mid), 'participant cannot read attendance') from t;
select pg_temp.as_user('c');
select pg_temp.check((select count(*) = 0 from public.meeting_strokes), 'outsider cannot read board');
select pg_temp.as_user('a');
select public.clear_board(mid) from t;
select pg_temp.check((select count(*) = 1 and bool_and(points is null) from public.meeting_strokes), 'host clears board');
select pg_temp.check((select count(*) = 2 from public.attendance((select mid from t))), 'host reads attendance');
select public.end_meeting(mid) from t;
select pg_temp.check((select count(*) = 2 and bool_and(left_at is not null) from public.attendance((select mid from t))), 'attendance available after the meeting');
select pg_temp.denied(format('select public.add_stroke(%L, %L, %L, 4)', mid, '[0.1,0.2]', '#000000'), 'no drawing after the meeting ends') from t;

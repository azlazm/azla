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
insert into t (code) select public.create_meeting('Class', 'secret1');
select pg_temp.check(code ~ '^[a-z]{3}-[a-z]{4}-[a-z]{3}$', 'host creates meeting with random code') from t;
update t set mid = (select id from public.meetings);

select pg_temp.as_user('b');
select pg_temp.check(public.meeting_lobby((select code from t)) ->> 'title' = 'Class', 'lobby shows title to link holder');
select pg_temp.check(public.join_meeting((select code from t), 'nope') = 'wrong_password', 'wrong password rejected');
select pg_temp.check(public.join_meeting((select code from t), 'secret1') = 'waiting', 'goes to waiting room');
select pg_temp.check((select count(*) = 0 from public.meeting_people((select mid from t))), 'waiting user sees no participants');
select pg_temp.denied(format('select public.manage_participant(%L, %L, %L)', mid, '00000000-0000-0000-0000-00000000000b', 'admit'), 'cannot admit self') from t;
select pg_temp.denied(format('select public.update_meeting(%L, %L, true)', mid, 'locked'), 'participant cannot lock') from t;
select pg_temp.denied(format('select public.end_meeting(%L)', mid), 'participant cannot end') from t;

select pg_temp.as_user('a');
select public.manage_participant(mid, '00000000-0000-0000-0000-00000000000b', 'admit') from t;
select public.update_meeting(mid, 'locked', true) from t;
select pg_temp.as_user('c');
select pg_temp.check(public.join_meeting((select code from t), 'secret1') = 'locked', 'locked meeting refuses newcomers');
select pg_temp.as_user('b');
select pg_temp.check(public.join_meeting((select code from t)) = 'admitted', 'admitted user can rejoin');

select pg_temp.as_user('a');
select public.update_meeting(mid, 'locked', false) from t;
select public.manage_participant(mid, '00000000-0000-0000-0000-00000000000b', 'cohost') from t;
select pg_temp.as_user('c');
select pg_temp.check(public.join_meeting((select code from t), 'secret1') = 'waiting', 'second guest waits');
select pg_temp.as_user('b');
select public.manage_participant(mid, '00000000-0000-0000-0000-00000000000c', 'admit') from t;
select pg_temp.check((select count(*) = 3 from public.meeting_people((select mid from t))), 'co-host can admit');
select pg_temp.denied(format('select public.manage_participant(%L, %L, %L)', mid, '00000000-0000-0000-0000-00000000000c', 'cohost'), 'co-host cannot assign roles') from t;
select pg_temp.denied(format('select public.manage_participant(%L, %L, %L)', mid, '00000000-0000-0000-0000-00000000000a', 'remove'), 'co-host cannot remove host') from t;
select public.manage_participant(mid, '00000000-0000-0000-0000-00000000000c', 'remove') from t;
select pg_temp.as_user('c');
select pg_temp.check(public.join_meeting((select code from t), 'secret1') = 'removed', 'removed user cannot return');
select pg_temp.check((select count(*) = 0 from public.meetings), 'removed user loses access');

select pg_temp.as_user('a');
select public.manage_participant(mid, '00000000-0000-0000-0000-00000000000b', 'transfer') from t;
select pg_temp.denied(format('select public.end_meeting(%L)', mid), 'old host cannot end after transfer') from t;
select pg_temp.as_user('b');
select public.end_meeting(mid) from t;
select pg_temp.check(public.join_meeting((select code from t)) = 'ended', 'ended meeting cannot be joined');

select pg_temp.as_user('c');
select pg_temp.check((select bool_and(r = 'not_found') from (select public.join_meeting('zzz-zzzz-zz' || g) r from generate_series(1, 10) g) x), 'unknown codes not found');
select pg_temp.check(public.join_meeting('zzz-zzzz-zzz') = 'rate_limited', 'code guessing is rate limited');

select pg_temp.as_user('a');
insert into t (code) select public.start_personal_meeting();
select pg_temp.check(public.start_personal_meeting() ~ '^[0-9]{10}$', 'personal room is stable');
select public.create_meeting('Later', null, true, now() + interval '1 day', 90, 'Asia/Makassar');
select pg_temp.check((select count(*) = 1 from public.meeting_schedules), 'scheduled meeting stored');

set role anon;
select pg_temp.denied($q$select public.create_meeting('x')$q$, 'anonymous cannot create');

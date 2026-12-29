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
insert into t (code) select public.create_meeting('Later', null, false, now() + interval '1 day');
select pg_temp.check((select status = 'scheduled' from public.meetings), 'scheduled meeting is not live yet');
select pg_temp.as_user('b');
select pg_temp.check(public.join_meeting((select code from t)) = 'admitted', 'guest can enter the waiting screen');
select pg_temp.check(public.meeting_lobby((select code from t)) ->> 'status' = 'scheduled', 'guest does not start the meeting');
select pg_temp.as_user('a');
select pg_temp.check(public.join_meeting((select code from t)) = 'admitted', 'host presses start');
select pg_temp.check((select status = 'live' from public.meetings), 'meeting is now live');

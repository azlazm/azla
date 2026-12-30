-- Run on an empty plain PostgreSQL database after stub.sql and all migrations.
\set ON_ERROR_STOP on
insert into auth.users (id, raw_user_meta_data, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-00000000000a', '{}', 'a@example.com', now()),
 ('00000000-0000-0000-0000-00000000000b', '{}', 'b@example.com', now()),
 ('00000000-0000-0000-0000-00000000000c', '{}', 'c@example.com', now());
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', label; end if; raise notice 'ok: %', label; end $$;
create function pg_temp.denied(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when insufficient_privilege then raise notice 'ok: %', label; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
create function pg_temp.fails(q text, msg text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm = msg then raise notice 'ok: %', label; return; end if; raise;
  end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
create function pg_temp.id(x text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000000' || x)::uuid $$;
create function pg_temp.login(x text) returns void language sql as $$ select set_config('request.uid', pg_temp.id(x)::text, false), set_config('request.jwt', '{}', false); $$;
grant usage on schema public to anon, authenticated;

create function pg_temp.admin(x text) returns void language sql as $$
  select set_config('request.uid', pg_temp.id(x)::text, false), set_config('request.jwt',
    json_build_object('aal', 'aal2', 'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, false); $$;
insert into public.admin_roles (user_id, role) values (pg_temp.id('c'), 'admin');

create temp table t0 as select
  date_trunc('month', now() at time zone 'utc') at time zone 'utc' as month,
  (date_trunc('month', now() at time zone 'utc') - interval '1 month' + interval '10 days 10 hours') at time zone 'utc' as past;
grant select on t0 to service_role, authenticated;
create temp table counted as select lk_counted, lk_baseline, lk_limit, lk_reserve, failover_enabled from public.video_settings;
grant usage on schema public to service_role;
create function pg_temp.at(m int) returns timestamptz language sql as $$ select past + make_interval(mins => m) from t0 $$;

set role service_role;
-- Meeting one: two people, a duplicate delivery, and a reconnect by one of them.
select pg_temp.check(public.lk_record('e1', 'room_started', pg_temp.at(0), 'RM1', pg_temp.at(0)), 'first delivery is recorded');
select pg_temp.check(public.lk_record('e2', 'participant_joined', pg_temp.at(0), 'RM1', pg_temp.at(0), 'PA1', 'ana', pg_temp.at(0)), 'join');
select pg_temp.check(not public.lk_record('e2', 'participant_joined', pg_temp.at(0), 'RM1', pg_temp.at(0), 'PA1', 'ana', pg_temp.at(0)), 'duplicate is ignored');
select public.lk_record('e3', 'participant_joined', pg_temp.at(1), 'RM1', pg_temp.at(0), 'PA2', 'budi', pg_temp.at(1));
select public.lk_record('e4', 'participant_left', pg_temp.at(5), 'RM1', pg_temp.at(0), 'PA2', 'budi', pg_temp.at(1));
select public.lk_record('e5', 'participant_joined', pg_temp.at(6), 'RM1', pg_temp.at(0), 'PA3', 'budi', pg_temp.at(6));
select public.lk_record('e6', 'participant_left', pg_temp.at(10), 'RM1', pg_temp.at(0), 'PA1', 'ana', pg_temp.at(0));
select public.lk_record('e7', 'room_finished', pg_temp.at(10), 'RM1', pg_temp.at(0));
-- A connection that never came up.
select public.lk_record('e8', 'participant_connection_aborted', pg_temp.at(10), 'RM1', pg_temp.at(0), 'PA9', 'cici', pg_temp.at(10));
-- Meeting two: leaving arrives before joining.
select public.lk_record('f1', 'participant_left', pg_temp.at(62), 'RM2', pg_temp.at(60), 'PB1', 'ana', pg_temp.at(60));
select public.lk_record('f2', 'participant_joined', pg_temp.at(60), 'RM2', pg_temp.at(60), 'PB1', 'ana', pg_temp.at(60));
reset role;
select pg_temp.check((select count(*) from public.lk_sessions) = 4, 'aborted connection added nothing');
select pg_temp.check((select left_at = pg_temp.at(10) from public.lk_sessions where sid = 'PA3'), 'room end closes a connection without a leave');
select pg_temp.check((select left_at = pg_temp.at(62) from public.lk_sessions where sid = 'PB1'), 'late join does not reopen a connection');

select pg_temp.admin('c');
set role authenticated;
-- 10 + 4 + 4 + 2 participant minutes, last month.
select pg_temp.check((public.admin_livekit_usage()->'monthly'->0->>'minutes')::int = 20, 'participant minutes add up');
select pg_temp.check((public.admin_livekit_usage()->>'monthMinutes')::int = 0, 'another month is not counted in this one');
select pg_temp.check((public.admin_livekit_usage()->>'sessions')::int = 0, 'sessions are of this month only');
reset role;

set role service_role;
-- Across midnight: 30 minutes on each side.
select public.lk_record('g1', 'participant_left', past + interval '14 hours 30 minutes', 'RM3', past + interval '13 hours 30 minutes', 'PC1', 'ana', past + interval '13 hours 30 minutes') from t0;
-- This month: two people for three minutes and 30 seconds, rounded up to four each.
select public.lk_record('h1', 'participant_left', now(), 'RM4', now() - interval '210 seconds', 'PD1', 'ana', now() - interval '210 seconds');
select public.lk_record('h2', 'participant_left', now(), 'RM4', now() - interval '210 seconds', 'PD2', 'budi', now() - interval '210 seconds');
-- A leave that never arrived.
select public.lk_record('h3', 'participant_joined', now() - interval '7 hours', 'RM5', now() - interval '7 hours', 'PE1', 'ana', now() - interval '7 hours');
reset role;
set role authenticated;
select pg_temp.check((select count(*) from jsonb_array_elements(public.admin_livekit_usage()->'daily') d, t0
  where d->>'day' in (to_char((past at time zone 'utc'), 'YYYY-MM-DD'), to_char((past at time zone 'utc') + interval '1 day', 'YYYY-MM-DD'))
    and (d->>'minutes')::int in (50, 30)) = 2 or (select past < now() - interval '31 days' from t0), 'minutes are split by day');
select pg_temp.check((public.admin_livekit_usage()->>'monthMinutes')::int = 8, 'each connection is rounded up');
select pg_temp.check((public.admin_livekit_usage()->>'averagePeople')::numeric > 0 and (public.admin_livekit_usage()->>'incomplete')::int >= 0, 'averages are reported');
select pg_temp.check(public.admin_livekit_usage()->>'baseline' is null and (public.admin_livekit_usage()->>'coversMonth')::boolean = false, 'no confirmed figure yet');
reset role;
select pg_temp.check((select (lk_counted, lk_baseline, lk_limit, lk_reserve, failover_enabled) from public.video_settings)
  = (select (lk_counted, lk_baseline, lk_limit, lk_reserve, failover_enabled) from counted), 'failover figures are untouched by webhooks');
update public.video_settings set lk_baseline = 465, lk_baseline_at = now() - interval '2 minutes';
set role authenticated;
select pg_temp.check((public.admin_livekit_usage()->>'baseline')::int = 465
  and (public.admin_livekit_usage()->>'afterBaseline')::int = 4, 'only time after the confirmed figure is added');
select pg_temp.denied('select * from public.lk_sessions', 'browsers cannot read the records');
select pg_temp.denied($$select public.lk_record('x', 'room_started', now())$$, 'browsers cannot write events');
select pg_temp.login('a');
select pg_temp.denied('select public.admin_livekit_usage()', 'only administrators read the report');
reset role;
set role anon;
select pg_temp.denied('select public.admin_livekit_usage()', 'visitors cannot read the report');

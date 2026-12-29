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
grant usage on schema public to service_role;
grant execute on function pg_temp.check(boolean, text) to service_role;
set role authenticated;
select pg_temp.login('a');
select public.create_meeting('Class', null, false) as code \gset
reset role;
select id as m from public.meetings \gset
set role authenticated;
select pg_temp.login('b');
select public.join_meeting(:'code');
select pg_temp.denied(format('select public.hms_choose(%L, true)', :'m'), 'a browser cannot choose the provider');
select pg_temp.denied(format('select public.hms_seat(%L, %L, 100)', :'m', pg_temp.id('b')), 'nor take a seat');
select pg_temp.denied(format('select public.hms_set_room(%L, ''x'')', :'m'), 'nor set the room');
select pg_temp.denied('select public.hms_rooms()', 'nor list room ids');
select pg_temp.denied('select public.hms_livekit_failed()', 'nor report LiveKit as failed');
select pg_temp.denied('select * from public.hms_settings', 'nor read the settings table');
select pg_temp.denied('select public.admin_video_providers()', 'nor open the admin figures');
select pg_temp.denied('select public.admin_set_video_providers(true, ''hms'', 80, 1, 1)', 'nor change the settings');
select public.hms_heartbeat(:'m');
select public.hms_heartbeat(:'m');
reset role;
select pg_temp.check((select lk_counted = 1 and hms_counted = 0 from public.hms_settings), 'one LiveKit minute is counted once');
select pg_temp.check((public.hms_choose(:'m', true)->>'provider') = 'livekit', 'off by default');
delete from public.hms_meetings; delete from public.hms_presence;

set role authenticated;
select pg_temp.admin('c');
select public.admin_set_video_providers(true, 'auto', 80, 100, 10000, 79);
reset role;
select pg_temp.check((public.hms_choose(:'m', true)->>'provider') = 'livekit', 'below the threshold stays on LiveKit');
delete from public.hms_meetings;
update public.hms_settings set lk_baseline = 80;
select pg_temp.check((public.hms_choose(:'m', false)->>'provider') = 'livekit', 'no credentials means LiveKit');
select pg_temp.check((public.hms_choose(:'m', true)->>'provider') = 'livekit', 'a meeting in use keeps its provider');
delete from public.hms_meetings;
update public.hms_settings set hms_baseline = 10000, hms_baseline_at = now();
select pg_temp.check((public.hms_choose(:'m', true)->>'provider') = 'livekit', 'a used up 100ms limit is not exceeded');
delete from public.hms_meetings;
update public.hms_settings set hms_baseline = 0;
update public.meetings set webinar = true where id = :'m';
select pg_temp.check((public.hms_choose(:'m', true)->>'provider') = 'livekit', 'webinars stay on LiveKit');
delete from public.hms_meetings;
update public.meetings set webinar = false where id = :'m';
set role service_role;
select pg_temp.check((public.hms_choose(:'m', true)->>'provider') = 'hms', 'over the threshold goes to 100ms');
select public.hms_set_room(:'m', 'room1');
select pg_temp.check((select count(*) = 1 from public.hms_rooms()) and (select count(*) = 1 from public.hms_rooms(:'m')), 'the server can find the room');
select pg_temp.check(public.hms_seat(:'m', pg_temp.id('b'), 2), 'a participant takes a seat');
select pg_temp.check(not public.hms_seat(:'m', pg_temp.id('c'), 2), 'one seat is kept for the host');
select pg_temp.check(public.hms_seat(:'m', pg_temp.id('a'), 2), 'the host gets it');
select pg_temp.check(public.hms_seat(:'m', pg_temp.id('b'), 2), 'reconnecting takes no second seat');
reset role;
select pg_temp.fails(format('update public.meetings set webinar = true where id = %L', :'m'), 'video_restricted', 'no webinar mode on 100ms');
select pg_temp.fails(format('update public.meeting_permissions set allow_unmute = false where meeting_id = %L', :'m'), 'video_restricted', 'no muting rule on 100ms');
set role authenticated;
select pg_temp.login('b');
select public.hms_heartbeat(:'m');
reset role;
select pg_temp.check((select hms_counted = 1 from public.hms_settings), 'the minute is counted for 100ms');
update public.hms_meetings set updated_at = now() - interval '1 hour';
update public.hms_presence set seen = now() - interval '1 hour';
update public.meeting_permissions set allow_unmute = false where meeting_id = :'m';
select pg_temp.check((select count(*) = 0 from public.hms_meetings), 'an idle meeting can be restricted');
update public.meeting_permissions set allow_unmute = true where meeting_id = :'m';

set role authenticated;
select pg_temp.admin('c');
select public.admin_set_video_providers(true, 'auto', 80, 100, 10000, 0);
reset role;
select public.hms_livekit_failed();
select public.hms_livekit_failed();
select pg_temp.check((select failures = 1 and unhealthy_until is null from public.hms_settings), 'a quick repeat counts once');
update public.hms_settings set last_failure = now() - interval '1 minute';
select public.hms_livekit_failed();
update public.hms_settings set last_failure = now() - interval '1 minute';
select public.hms_livekit_failed();
select pg_temp.check((public.hms_choose(:'m', true)->>'provider') = 'hms', 'an unhealthy LiveKit sends new meetings to 100ms');
delete from public.hms_meetings;
set role authenticated;
select pg_temp.admin('c');
select pg_temp.check((public.admin_video_providers()->>'unavailable')::boolean and (public.admin_video_providers()->'active'->>'livekit')::int = 1, 'admin figures');
select public.admin_set_video_providers(true, 'livekit', 80, 100, 10000);
reset role;
select pg_temp.check((public.hms_choose(:'m', true)->>'provider') = 'livekit', 'always LiveKit is respected');
select pg_temp.check((select count(*) >= 1 from public.admin_audit_logs where action = 'video_settings_updated'), 'changes are audited');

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
set role authenticated;
select pg_temp.login('a');
select public.create_meeting('Class', null, false) as code \gset
select public.join_meeting(:'code');
select id as m from public.meetings where code = :'code' \gset
select pg_temp.denied(format('select public.video_claim(%L)', :'m'), 'a browser cannot claim the migration');
select pg_temp.denied(format('select public.video_room(%L)', :'m'), 'a browser cannot read the backup room');
select pg_temp.denied('select * from public.video_meetings', 'a browser cannot read the state');
select pg_temp.denied('update public.video_settings set failover_enabled = true', 'a browser cannot switch failover on');
select pg_temp.denied('select public.admin_set_video(true, 5000, 0, 10000)', 'a user cannot change provider settings');
select pg_temp.login('b');
select pg_temp.check(public.video_heartbeat(:'m') is null, 'an outsider gets nothing');
select public.join_meeting(:'code');
select pg_temp.admin('c');
-- 20 minutes left and two connections: ten minutes of use remain.
select public.admin_set_video(true, 5000, 0, 10000, 4980);
select pg_temp.login('a');
select pg_temp.check(public.video_heartbeat(:'m') - 'room' = '{"connection": "primary", "optimizing": false}', 'free organizer stays on the primary provider');
reset role;
insert into public.premium_entitlements (user_id, starts_at, source) values (pg_temp.id('a'), now(), 'admin');
set role authenticated;
select pg_temp.login('b');
select pg_temp.check(not (public.video_heartbeat(:'m') ->> 'optimizing')::boolean, 'ten minutes left is above the threshold');
select pg_temp.admin('c');
select public.admin_set_video(true, 5000, 0, 10000, 4992);
select pg_temp.login('b');
select pg_temp.check((public.video_heartbeat(:'m') ->> 'optimizing')::boolean, 'under five minutes left starts the failover for everyone');
reset role;
-- entitlement removed after the start does not stop the move
update public.premium_entitlements set revoked_at = now();
set role service_role;
select pg_temp.check(public.video_claim(:'m') = 1, 'one server call claims the attempt');
select pg_temp.check(public.video_claim(:'m') is null, 'a second call does not');
select pg_temp.check(not public.video_prepared(:'m', 7, 'r', 'u'), 'a stale attempt is ignored');
select pg_temp.check(public.video_prepared(:'m', 1, null, null), 'a failed room creation is recorded');
reset role;
select pg_temp.check((select state from public.video_meetings) = 'FAILOVER_FAILED', 'failure keeps the primary provider');
update public.premium_entitlements set revoked_at = null;
update public.video_meetings set changed_at = now() - interval '2 minutes';
set role service_role;
select pg_temp.check(public.video_claim(:'m') = 2, 'it is retried later');
select pg_temp.check(public.video_prepared(:'m', 2, 'room-1', 'https://x.example/room-1'), 'room ready');
set role authenticated;
select pg_temp.login('a');
select pg_temp.check(public.video_heartbeat(:'m') - 'room' = '{"connection": "backup", "optimizing": true}', 'the organizer is told to move');
select public.video_joined(:'m');
reset role;
select pg_temp.check((select state from public.video_meetings) = 'MIGRATION_IN_PROGRESS', 'not finished until everyone confirms');
set role authenticated;
select pg_temp.login('b');
select public.video_joined(:'m');
select pg_temp.check(public.video_heartbeat(:'m') - 'room' = '{"connection": "backup", "optimizing": false}', 'all confirmed: backup is active');
reset role;
set role authenticated;
select pg_temp.denied(format('select public.video_closed(%L)', :'m'), 'a browser cannot close the backup');
set role service_role;
select pg_temp.check((select room from public.video_open_rooms(:'m')) = 'room-1', 'the open room is listed');
select pg_temp.check((select count(*) from public.video_open_rooms(null, pg_temp.id('b'))) = 1, 'and found by a connected person');
select pg_temp.check(not public.video_has_outsider(:'m'), 'no outsider yet');
reset role;
update public.meeting_participants set status = 'removed' where meeting_id = :'m' and user_id = pg_temp.id('b');
set role service_role;
select pg_temp.check(public.video_has_outsider(:'m'), 'a removed person is noticed');
select pg_temp.check(public.video_rotate(:'m', 'room-2', 'https://x.example/room-2'), 'a new room replaces the old');
select pg_temp.check(not public.video_has_outsider(:'m'), 'the removed person is forgotten');
set role authenticated;
select pg_temp.login('b');
select pg_temp.check(public.video_heartbeat(:'m') is null, 'and gets nothing');
select pg_temp.login('a');
select pg_temp.check((public.video_heartbeat(:'m') ->> 'room')::int = 3, 'the others are told about the new room');
set role service_role;
select public.video_closed(:'m');
select pg_temp.check((select count(*) from public.video_open_rooms()) = 0, 'a closed room is forgotten');
reset role;

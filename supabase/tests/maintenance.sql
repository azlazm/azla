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
select public.create_meeting('Before', null, false) as live \gset
select public.create_meeting('Later', null, false, now() + interval '1 day') as later \gset
select pg_temp.denied('select public.admin_set_maintenance(true, '''')', 'a user cannot switch maintenance on');
select pg_temp.denied('update public.maintenance set enabled = true', 'a user cannot write the table');
select pg_temp.denied('select * from public.maintenance', 'a user cannot read the table');
select pg_temp.login('c');
select pg_temp.denied('select public.admin_set_maintenance(true, '''')', 'an administrator needs the second factor');
select pg_temp.admin('c');
select public.admin_set_maintenance(true, '  Back at noon  ');
select pg_temp.check(public.maintenance_status() = '{"enabled": true, "message": "Back at noon"}'::jsonb, 'status and announcement are stored');
select pg_temp.fails('select public.create_meeting(''No'', null, false)', 'maintenance', 'an administrator cannot create a meeting either');

select pg_temp.login('a');
select pg_temp.fails('select public.create_meeting(''No'', null, false)', 'maintenance', 'an existing account cannot create');
select pg_temp.fails('select public.create_meeting(''No'', null, false, now() + interval ''2 days'')', 'maintenance', 'nor schedule');
select pg_temp.fails(format('select public.join_meeting(%L)', :'later'), 'maintenance', 'a scheduled meeting cannot be started');
select pg_temp.fails('select public.start_personal_meeting()', 'maintenance', 'the personal room cannot be started');
reset role;
insert into auth.users (id, raw_user_meta_data, email, email_confirmed_at) values (pg_temp.id('d'), '{}', 'd@example.com', now());
set role authenticated;
select pg_temp.login('d');
select pg_temp.fails('select public.create_meeting(''No'', null, false)', 'maintenance', 'a new account cannot create');
select pg_temp.fails(format('select public.join_meeting(%L)', :'live'), 'maintenance', 'and cannot join');
reset role;
insert into public.premium_entitlements (user_id, starts_at, source) values (pg_temp.id('b'), now(), 'admin');
set role authenticated;
select pg_temp.login('b');
select pg_temp.fails(format('select public.join_meeting(%L)', :'live'), 'maintenance', 'a Premium account cannot join');
select pg_temp.login('a');
select id as live_id from public.meetings where code = :'live' \gset
select public.end_meeting(:'live_id');
select pg_temp.check((select status = 'ended' from public.meetings where id = :'live_id'), 'a host can still end a meeting');
select pg_temp.check((select count(*) = 2 from public.meetings), 'nothing was deleted');

set role anon;
select pg_temp.check((public.maintenance_status()->>'enabled')::boolean, 'visitors can read the status');
set role authenticated;
select pg_temp.admin('c');
select public.admin_set_maintenance(false, 'Back at noon');
select pg_temp.check(public.maintenance_status() = '{"enabled": false, "message": ""}'::jsonb, 'the announcement is hidden when off');
select pg_temp.check(public.admin_maintenance()->>'message' = 'Back at noon', 'but kept for next time');
select pg_temp.login('a');
select pg_temp.check(public.create_meeting('After', null, false) is not null, 'creating works again');
select pg_temp.login('d');
select pg_temp.check(public.join_meeting(:'later') is not null, 'joining works again');
reset role;
select pg_temp.check((select array_agg(action order by id) = array['maintenance_enabled', 'maintenance_disabled'] from public.admin_audit_logs where action like 'maintenance%'), 'changes are audited');

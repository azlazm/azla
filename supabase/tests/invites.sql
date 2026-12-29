-- Run on an empty plain PostgreSQL database after stub.sql and all migrations.
\set ON_ERROR_STOP on
insert into auth.users (id, raw_user_meta_data, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-00000000000a', '{}', 'boss@example.com', now()),
 ('00000000-0000-0000-0000-00000000000b', '{}', 'user@example.com', now()),
 ('00000000-0000-0000-0000-00000000000c', '{}', 'c@example.com', now()),
 ('00000000-0000-0000-0000-00000000000d', '{}', 'd@example.com', now()),
 ('00000000-0000-0000-0000-00000000000e', '{}', 'e@example.com', now());
insert into auth.users (id, raw_user_meta_data, email, email_confirmed_at)
 select gen_random_uuid(), '{}', 'many' || n || '@example.com', now() from generate_series(1, 9) n;
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', label; end if; raise notice 'ok: %', label; end $$;
create function pg_temp.denied(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when insufficient_privilege then raise notice 'ok: %', label; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
create function pg_temp.refused(q text, reason text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm <> reason then raise; end if; raise notice 'ok: %', label; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
create function pg_temp.id(x text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000000' || x)::uuid $$;
create function pg_temp.login(x text) returns void language sql as $$
  select set_config('request.uid', pg_temp.id(x)::text, false),
    set_config('request.jwt', jsonb_build_object('aal', 'aal2', 'amr', jsonb_build_array(
      jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, false); $$;
select public.bootstrap_super_admin('boss@example.com');
grant usage on schema public to anon, authenticated;

set role authenticated;
select pg_temp.login('b');
select public.create_meeting('Class', 'secret1', false) as meeting \gset
select id as mid from public.meetings where code = :'meeting' \gset
select pg_temp.check(public.meeting_capacity(:'mid') = 20, 'free host capacity');
select public.create_invite(:'mid', 'students') as open_link \gset
select public.create_invite(:'mid', 'ten', 10) as ten_link \gset
select public.create_invite(:'mid', 'approval', null, 1, true) as ask_link \gset
select pg_temp.refused(format('select public.create_invite(%L, null, 7)', :'mid'), 'new row for relation "meeting_invitations" violates check constraint "meeting_invitations_max_uses_check"', 'only listed limits');

select pg_temp.login('c');
select pg_temp.denied(format('select public.create_invite(%L)', :'mid'), 'guests cannot create invites');
select pg_temp.denied(format('select public.list_invites(%L)', :'mid'), 'guests cannot list invites');
select pg_temp.denied(format('select public.set_access(%L, false, 1000)', :'mid'), 'guests cannot change access');
select pg_temp.denied('select public.admin_set_capacity(''free'', 1000)', 'guests cannot raise capacity');
select pg_temp.denied('update public.meeting_capacity_policies set max_participants = 1000', 'no direct capacity writes');
select pg_temp.check(public.invite_preview(:'open_link') ->> 'title' = 'Class', 'preview shows the title');
select pg_temp.check(public.redeem_invite(:'open_link') ->> 'result' = 'admitted', 'link admits without the password');
select pg_temp.check(public.redeem_invite(:'open_link') ->> 'result' = 'admitted', 'reusing is harmless');
select pg_temp.check(public.redeem_invite('nope') ->> 'result' = 'not_found', 'unknown link');

select pg_temp.login('d');
select pg_temp.check(public.redeem_invite(:'ask_link') ->> 'result' = 'waiting', 'approval link waits');

select pg_temp.login('b');
select pg_temp.check((select (x ->> 'uses')::int = 1 and x -> 'people' ->> 0 is not null from jsonb_array_elements(public.list_invites(:'mid')) x where x ->> 'label' = 'students'), 'usage is tracked once');
select public.revoke_invite((select (x ->> 'id')::uuid from jsonb_array_elements(public.list_invites(:'mid')) x where x ->> 'label' = 'students'));
select public.set_access(:'mid', true, 5);
select pg_temp.check(public.meeting_capacity(:'mid') = 5, 'host can lower capacity');

select pg_temp.login('e');
select pg_temp.check(public.redeem_invite(:'open_link') ->> 'result' = 'revoked', 'revoked link fails');
select pg_temp.check(public.invite_preview(:'open_link') is null, 'revoked link shows nothing');
select pg_temp.check(public.join_meeting(:'meeting', 'secret1') = 'invite_only', 'invite-only blocks the meeting code');

reset role;
update public.meeting_invitations set uses = 9 where label = 'ten';
set role authenticated;
select pg_temp.login('e');
select pg_temp.check(public.redeem_invite(:'ten_link') ->> 'result' = 'admitted', 'tenth person fits');
reset role;
select id as extra from auth.users where email = 'many1@example.com' \gset
set role authenticated;
select set_config('request.uid', :'extra', false);
select pg_temp.check(public.redeem_invite(:'ten_link') ->> 'result' = 'used_up', 'eleventh is refused');
reset role;
update public.meeting_invitations set expires_at = now() - interval '1 minute' where label = 'approval';
set role authenticated;
select pg_temp.check(public.redeem_invite(:'ask_link') ->> 'result' = 'expired', 'expired link fails');

select pg_temp.login('b');
select public.set_access(:'mid', false, 1000);
select pg_temp.check(public.meeting_capacity(:'mid') = 20, 'host cannot exceed the plan');
select pg_temp.login('a');
select public.admin_grant_premium(pg_temp.id('b'), 'test', p_days => 30);
select pg_temp.login('b');
select pg_temp.check(public.meeting_capacity(:'mid') = 50, 'premium raises capacity');
select pg_temp.login('a');
select public.admin_set_capacity('platform', 30);
select pg_temp.login('b');
select pg_temp.check(public.meeting_capacity(:'mid') = 30, 'platform ceiling wins');
select public.create_invite(:'mid', 'unlimited');
select pg_temp.check(public.meeting_capacity(:'mid') = 30, 'unlimited invitation does not change capacity');
select pg_temp.login('a');
select pg_temp.check((select count(*) = 1 from public.admin_audit('capacity_updated')), 'capacity change is audited');
reset role;
set role service_role;
select pg_temp.check((select count(*) = 3 from public.premium_plans), 'server can read the price list');
select pg_temp.check((select count(*) = 3 from public.meeting_capacity_policies), 'server can read the limits');

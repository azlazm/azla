-- Run on an empty plain PostgreSQL database after stub.sql and all migrations.
\set ON_ERROR_STOP on
insert into auth.users (id, raw_user_meta_data, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-00000000000a', '{}', 'boss@example.com', now()),
 ('00000000-0000-0000-0000-00000000000b', '{}', 'bad@example.com', now()),
 ('00000000-0000-0000-0000-00000000000c', '{}', 'admin@example.com', now()),
 ('00000000-0000-0000-0000-00000000000d', '{}', 'guest@example.com', now());
insert into auth.sessions (user_id) values ('00000000-0000-0000-0000-00000000000b');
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
create function pg_temp.login(x text, aal text default 'aal2') returns void language sql as $$
  select set_config('request.uid', pg_temp.id(x)::text, false),
    set_config('request.jwt', jsonb_build_object('aal', aal, 'amr', jsonb_build_array(
      jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, false); $$;
select public.bootstrap_super_admin('boss@example.com');
grant usage on schema public to authenticated;

-- the future offender hosts a live meeting with a guest
set role authenticated;
select pg_temp.login('b', 'aal1');
select public.create_meeting('Class', null, false) as code \gset
select pg_temp.login('d', 'aal1');
select pg_temp.check(public.join_meeting(:'code') = 'admitted', 'guest joins');
select pg_temp.denied('select public.admin_users()', 'regular user cannot list accounts');
select pg_temp.denied('select public.admin_user(pg_temp.id(''b''))', 'regular user cannot view an account');
select pg_temp.denied('select public.admin_set_account(pg_temp.id(''b''), ''banned'', ''because'')', 'regular user cannot suspend');
select pg_temp.denied('select public.admin_set_role(auth.uid(), ''super_admin'', ''mine'')', 'regular user cannot assign roles');
select pg_temp.denied('select public.admin_check_delete(pg_temp.id(''b''), ''bad@example.com'')', 'regular user cannot delete accounts');
select pg_temp.denied('select * from public.account_status', 'account states are not readable by clients');

select pg_temp.login('a', 'aal1');
select pg_temp.denied('select public.admin_users()', 'listing needs two factors');
select pg_temp.login('a');
select pg_temp.check((public.admin_users() ->> 'total')::int = 4, 'admin lists accounts');
select pg_temp.check((public.admin_users('BAD@') ->> 'total')::int = 1, 'search by email');
select public.admin_set_role(pg_temp.id('c'), 'admin', 'helper');
select pg_temp.denied('select public.admin_set_account(auth.uid(), ''banned'', ''oops'')', 'nobody bans themselves');
select pg_temp.denied('select public.admin_set_account(pg_temp.id(''c''), ''banned'', ''nope'')', 'administrators must be demoted first');
select pg_temp.refused('select public.admin_set_account(pg_temp.id(''b''), ''suspended'', '''')', 'reason_required', 'a reason is required');

select pg_temp.login('c');
select pg_temp.denied('select public.admin_set_role(pg_temp.id(''d''), ''admin'', ''friend'')', 'plain admin cannot assign roles');
select pg_temp.check(jsonb_array_length(public.admin_set_account(pg_temp.id('b'), 'suspended', 'spam', now() + interval '1 day') -> 'ended') = 1,
  'admin suspends; hosted live meeting ends');
select pg_temp.check((public.admin_users('', 'suspended') ->> 'total')::int = 1, 'filter by state');
select pg_temp.denied('select public.admin_check_delete(pg_temp.id(''b''), ''bad@example.com'')', 'plain admin cannot delete permanently');

select pg_temp.login('b', 'aal1');
select pg_temp.check(public.my_account_blocked(), 'suspended account knows it is blocked');
select pg_temp.denied('select public.create_meeting(''Again'')', 'suspended account cannot create meetings');
select pg_temp.denied('select public.start_personal_meeting()', 'nor open a personal room');
select pg_temp.check((select count(*) = 0 from public.meetings), 'suspended account sees no meetings');
reset role;
select pg_temp.check((select count(*) = 1 from auth.sessions), 'sign-in is kept so the person can appeal');

set role authenticated;
select pg_temp.login('c');
select public.admin_set_account(pg_temp.id('b'), 'active', 'appeal accepted');
select pg_temp.login('b', 'aal1');
select public.create_meeting('Back', null, false) as again \gset
select pg_temp.check(not public.my_account_blocked(), 'reactivated account works again');
select pg_temp.login('c');
select public.admin_set_account(pg_temp.id('b'), 'suspended', 'short', now() + interval '1 second');
select pg_sleep(1.2);
select pg_temp.check(public.admin_user(pg_temp.id('b')) ->> 'state' = 'active', 'suspension expires by itself');

select pg_temp.login('a');
select pg_temp.refused('select public.admin_check_delete(pg_temp.id(''b''), ''bad@example.com'')', 'soft_delete_first', 'soft delete comes first');
select public.admin_set_account(pg_temp.id('b'), 'deleted', 'requested');
select pg_temp.login('d', 'aal1');
select pg_temp.check(public.join_meeting(:'again') = 'ended', 'deleted host meeting is over');
select pg_temp.login('a');
select pg_temp.refused('select public.admin_check_delete(pg_temp.id(''b''), ''typo@example.com'')', 'email_mismatch', 'email must be typed correctly');
select pg_temp.check(public.admin_check_delete(pg_temp.id('b'), 'BAD@example.com') = 'bad@example.com', 'super admin may delete');
select pg_temp.check((select count(*) >= 4 from public.admin_audit() where target = 'bad@example.com'), 'every change is audited');
select pg_temp.check((public.admin_stats() ->> 'deleted')::int = 1, 'dashboard counts deleted accounts');
reset role;
delete from auth.users where email = 'bad@example.com';
delete from public.profiles where id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check((select count(*) > 0 from public.account_reviews where user_id = '00000000-0000-0000-0000-00000000000b'), 'history survives permanent deletion');

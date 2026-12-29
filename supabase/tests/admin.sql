-- Run on an empty plain PostgreSQL database after stub.sql and all migrations.
\set ON_ERROR_STOP on
insert into auth.users (id, raw_user_meta_data, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-00000000000a', '{}', 'boss@example.com', now()),
 ('00000000-0000-0000-0000-00000000000b', '{}', 'user@example.com', now()),
 ('00000000-0000-0000-0000-00000000000c', '{}', 'new@example.com', null);
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', label; end if; raise notice 'ok: %', label; end $$;
create function pg_temp.denied(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when insufficient_privilege then raise notice 'ok: %', label; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
create function pg_temp.login(x text, aal text, age int default 0) returns void language sql as $$
  select set_config('request.uid', '00000000-0000-0000-0000-00000000000' || x, false),
    set_config('request.jwt', jsonb_build_object('aal', aal, 'amr', jsonb_build_array(
      jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint - age)))::text, false); $$;

set role authenticated;
select pg_temp.login('b', 'aal2');
select pg_temp.denied('select public.bootstrap_super_admin(''user@example.com'')', 'users cannot run bootstrap');
select pg_temp.denied('insert into public.admin_roles values (auth.uid(), ''super_admin'')', 'users cannot give themselves a role');
select pg_temp.denied('select public.admin_stats()', 'regular user cannot read statistics');
select pg_temp.denied('select * from public.admin_audit()', 'regular user cannot read audit log');
select pg_temp.denied('select public.record_admin_event(auth.uid(), ''x'', ''y'', ''success'', null, null)', 'users cannot forge audit entries');
reset role;

set role service_role;
select pg_temp.check(public.bootstrap_super_admin('new@example.com') = 'no_confirmed_account', 'bootstrap needs a confirmed email');
select pg_temp.check(public.bootstrap_super_admin('BOSS@example.com') = 'created', 'bootstrap creates the first super admin');
select pg_temp.check(public.bootstrap_super_admin('user@example.com') = 'already_exists', 'bootstrap works only once');
select pg_temp.check(public.admin_login_allowed('boss@example.com', '1.1.1.1'), 'login allowed at first');
select public.record_admin_event(null, 'admin_login_failed', 'Boss@example.com', 'failure', '1.1.1.1', 'r') from generate_series(1, 5);
select pg_temp.check(not public.admin_login_allowed('boss@example.com', '1.1.1.1'), 'blocked after 5 failures from one address');
select pg_temp.check(public.admin_login_allowed('boss@example.com', '2.2.2.2'), 'another address is not locked out yet');
select pg_temp.denied('delete from public.admin_audit_logs', 'server cannot delete audit entries');
reset role;

set role authenticated;
select pg_temp.login('a', 'aal1');
select pg_temp.check(public.my_admin_role() = 'super_admin', 'admin sees own role');
select pg_temp.denied('select public.admin_stats()', 'password alone is not enough');
select pg_temp.login('a', 'aal2', 9 * 3600);
select pg_temp.denied('select public.admin_stats()', 'old two-factor check expires');
select pg_temp.login('a', 'aal2');
select pg_temp.check((public.admin_stats() ->> 'users')::int = 3, 'super admin reads real counts');
select pg_temp.check(jsonb_array_length(public.admin_stats() -> 'signups') = 14, 'fourteen days of sign-ups');
select pg_temp.check((select count(*) = 5 from public.admin_audit('admin_login_failed')), 'audit log can be filtered');
reset role;

do $$ begin
  begin delete from public.admin_roles; raise exception 'FAIL: last super admin removed';
  exception when others then if sqlerrm not like 'cannot remove%' then raise; end if; end;
  begin delete from auth.users where email = 'boss@example.com'; delete from public.profiles where id = '00000000-0000-0000-0000-00000000000a'; raise exception 'FAIL: last super admin account deleted';
  exception when others then if sqlerrm not like 'cannot remove%' then raise; end if; end;
  begin update public.admin_audit_logs set result = 'success'; raise exception 'FAIL: audit changed';
  exception when others then if sqlerrm not like 'audit log%' then raise; end if; end;
  raise notice 'ok: last super admin and audit history are protected';
end $$;

-- Run on an empty plain PostgreSQL database after stub.sql and all migrations.
\set ON_ERROR_STOP on
insert into auth.users (id, raw_user_meta_data, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-00000000000a', '{}', 'boss@example.com', now()),
 ('00000000-0000-0000-0000-00000000000b', '{}', 'user@example.com', now()),
 ('00000000-0000-0000-0000-00000000000c', '{}', 'admin@example.com', now());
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

set role anon;
select pg_temp.denied('select * from public.premium_plans', 'visitors have no table access');
select pg_temp.denied('select public.my_premium()', 'visitors have no premium status');
reset role;

set role authenticated;
select pg_temp.login('b');
select pg_temp.check((select count(*) = 3 and count(price_minor) = 0 from public.premium_plans), 'users see plans, no invented prices');
select pg_temp.check(not (public.my_premium() ->> 'active')::boolean, 'new account is not premium');
select pg_temp.denied('insert into public.premium_entitlements (user_id, source) values (auth.uid(), ''admin'')', 'users cannot insert premium');
select pg_temp.denied('insert into public.premium_transactions (user_id, plan_id, amount_minor, currency, status, provider, provider_ref) values (auth.uid(), ''monthly'', 0, ''IDR'', ''paid'', ''x'', ''y'')', 'users cannot fake a payment');
select pg_temp.denied('update public.premium_plans set price_minor = 0', 'users cannot change prices');
select pg_temp.denied('select public.admin_grant_premium(auth.uid(), ''gift'', p_lifetime => true)', 'users cannot grant premium');
select pg_temp.denied('select public.admin_premium_list()', 'users cannot list premium accounts');

select pg_temp.login('a');
select public.admin_set_role(pg_temp.id('c'), 'admin', 'helper');
select pg_temp.login('c');
select pg_temp.denied('select public.admin_grant_premium(pg_temp.id(''b''), ''gift'', p_days => 30)', 'plain admin cannot grant');

select pg_temp.login('a');
select pg_temp.refused('select public.admin_grant_premium(pg_temp.id(''b''), ''gift'')', 'bad_period', 'a period is required');
select pg_temp.refused('select public.admin_grant_premium(pg_temp.id(''b''), ''gift'', p_days => 30, p_lifetime => true)', 'bad_period', 'only one kind of period');
select pg_temp.refused('select public.admin_grant_premium(pg_temp.id(''b''), '''', p_days => 30)', 'reason_required', 'a note is required');
select public.admin_grant_premium(pg_temp.id('b'), 'first month', p_days => 30);
select public.admin_grant_premium(pg_temp.id('b'), 'extension', p_days => 30);
select pg_temp.check((public.admin_premium(pg_temp.id('b')) ->> 'until')::timestamptz > now() + interval '59 days', 'extension adds after existing time');
select pg_temp.check(jsonb_array_length(public.admin_premium_list()) = 1, 'active premium accounts are listed');
select pg_temp.check((public.admin_stats() ->> 'premium')::int = 1, 'dashboard counts premium');

select pg_temp.login('b');
select pg_temp.check((public.my_premium() ->> 'active')::boolean, 'user sees premium');
select pg_temp.check(public.my_premium()::text not like '%extension%', 'admin notes stay private');

select pg_temp.login('a');
select public.admin_revoke_premium(pg_temp.id('b'), 'mistake');
select pg_temp.check(not (public.admin_premium(pg_temp.id('b')) ->> 'active')::boolean, 'revoke removes premium');
select pg_temp.refused('select public.admin_revoke_premium(pg_temp.id(''b''), ''again'')', 'nothing_to_revoke', 'nothing left to revoke');
select public.admin_grant_premium(pg_temp.id('b'), 'short', p_until => now() + interval '1 second');
select pg_sleep(1.2);
select pg_temp.check(not (public.admin_premium(pg_temp.id('b')) ->> 'active')::boolean, 'premium expires by itself');
select public.admin_grant_premium(pg_temp.id('b'), 'forever', p_lifetime => true);
select pg_temp.check((public.admin_premium(pg_temp.id('b')) ->> 'lifetime')::boolean, 'lifetime works');
select pg_temp.refused('select public.admin_grant_premium(pg_temp.id(''b''), ''more'', p_days => 1)', 'already_lifetime', 'lifetime cannot be extended');
select public.admin_set_account(pg_temp.id('b'), 'banned', 'abuse');
select pg_temp.check(not (public.admin_premium(pg_temp.id('b')) ->> 'active')::boolean, 'blocked account has no premium');
select pg_temp.refused('select public.admin_grant_premium(pg_temp.id(''b''), ''gift'', p_days => 1)', 'not_active', 'cannot grant to a blocked account');
select pg_temp.check((select count(*) = 4 from public.admin_audit('premium_granted')), 'grants are audited');
select pg_temp.check((select count(*) = 1 from public.admin_audit('premium_revoked')), 'revocations are audited');

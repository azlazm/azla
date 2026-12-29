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

-- a: free host, b: participant, c: administrator
insert into public.admin_roles (user_id, role) values (pg_temp.id('c'), 'admin');
set role authenticated;
select pg_temp.login('a');
select public.create_meeting('Free', null, false) as free \gset
select pg_temp.check((public.check_time_limit(:'free')->>'seconds_left')::int between 3590 and 3600, 'a free meeting has one hour');
select pg_temp.login('c');
select public.create_meeting('Admin', null, false) as adm \gset
select pg_temp.check(public.check_time_limit(:'adm')->>'seconds_left' is null, 'an administrator has no limit');
reset role;
update public.meetings set started_at = now() - interval '61 minutes';
set role authenticated;
select pg_temp.login('c');
select pg_temp.check(public.check_time_limit(:'adm')->>'status' = 'live', 'an administrator meeting keeps running');
select pg_temp.login('b');
select pg_temp.check(public.check_time_limit(:'free')->>'status' = 'ended', 'an overdue free meeting is ended');
select pg_temp.check(public.join_meeting(:'free') = 'ended', 'nobody can join it afterwards');
select pg_temp.denied('select private.expire_meeting(gen_random_uuid())', 'helpers are not callable');

-- Premium host
reset role;
insert into public.premium_entitlements (user_id, starts_at, ends_at, source) values (pg_temp.id('a'), now(), now() + interval '30 days', 'admin');
set role authenticated;
select pg_temp.login('a');
select public.create_meeting('Paid', null, false) as paid \gset
select public.start_personal_meeting() as room \gset
reset role;
update public.meetings set started_at = now() - interval '5 hours' where code in (:'paid', :'room');
set role authenticated;
select pg_temp.check(public.check_time_limit(:'paid')->>'status' = 'live', 'a Premium meeting keeps running');
reset role;
update public.premium_entitlements set revoked_at = now() where user_id = pg_temp.id('a');
set role authenticated;
select pg_temp.login('a');
select public.start_personal_meeting();
select pg_temp.check((public.check_time_limit(:'room')->>'seconds_left')::int > 3500, 'an overdue personal room starts a new hour');

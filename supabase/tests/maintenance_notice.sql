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
create function pg_temp.notice(x text) returns public.notifications language sql as $$
  select * from public.notifications where user_id = pg_temp.id(x) and dedupe_key = 'maintenance' $$;

set role authenticated;
select pg_temp.admin('c');
select public.admin_set_maintenance(true, '');
reset role;
select pg_temp.check((select count(*) = 3 from public.notifications where kind = 'maintenance'), 'everyone registered gets one notice');
select pg_temp.check((pg_temp.notice('a')).read_at is null and (pg_temp.notice('a')).message is null, 'unread, with the standard text');
set role authenticated;
select pg_temp.login('a');
update public.notifications set read_at = now() where dedupe_key = 'maintenance';
select pg_temp.check((select count(*) = 1 from public.notifications where kind = 'maintenance'), 'a person sees only their own');
select pg_temp.denied('update public.notifications set message = ''x''', 'nobody can rewrite the text');
select pg_temp.denied('select private.announce_maintenance(''x'')', 'nor send the announcement');
select pg_temp.admin('c');
select public.admin_set_maintenance(true, 'Back at 10:00');
select public.admin_set_maintenance(true, 'Back at 10:00');
reset role;
select pg_temp.check((select count(*) = 3 from public.notifications where kind = 'maintenance'), 'saving again adds nothing');
select pg_temp.check((pg_temp.notice('a')).message = 'Back at 10:00' and (pg_temp.notice('a')).read_at is not null, 'new wording keeps the read state');
insert into auth.users (id, raw_user_meta_data, email, email_confirmed_at) values (pg_temp.id('d'), '{}', 'd@example.com', now());
select pg_temp.check((pg_temp.notice('d')).message = 'Back at 10:00', 'a new account is told as well');
set role authenticated;
select pg_temp.admin('c');
select public.admin_set_maintenance(false, '');
reset role;
select pg_temp.check((select count(*) = 4 and bool_and(payload->>'active' = 'false') from public.notifications where kind = 'maintenance'), 'turned off: kept, marked finished');
select pg_temp.check((pg_temp.notice('a')).read_at is not null, 'still read');
set role authenticated;
select pg_temp.admin('c');
select public.admin_set_maintenance(true, '');
reset role;
select pg_temp.check((select count(*) = 4 and bool_and(read_at is null and payload->>'active' = 'true') from public.notifications where kind = 'maintenance'), 'a new maintenance is unread again, still one each');
select pg_temp.check((public.maintenance_status()->>'enabled')::boolean, 'the switch is exactly what the administrator set');

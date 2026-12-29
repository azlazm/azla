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

set role authenticated;
select pg_temp.login('a');
update public.user_settings set preferred_locale = 'ar';
select pg_temp.check((select preferred_locale = 'ar' from public.user_settings), 'a user saves and reads their language');
select pg_temp.login('b');
update public.user_settings set preferred_locale = 'zh' where user_id = pg_temp.id('a');
reset role;
select pg_temp.check((select preferred_locale = 'ar' from public.user_settings where user_id = pg_temp.id('a')), 'another user cannot change it');
update public.user_settings set preferred_locale = 'ja' where user_id = pg_temp.id('a');
select pg_temp.check((select preferred_locale = 'ja' from public.user_settings where user_id = pg_temp.id('a')), 'a newly added language is allowed');
do $$ begin
  begin update public.user_settings set preferred_locale = 'xx'; exception when check_violation then raise notice 'ok: unknown language refused'; return; end;
  raise exception 'FAIL: unknown language accepted';
end $$;

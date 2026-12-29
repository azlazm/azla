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
create function pg_temp.id(x text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000000' || x)::uuid $$;
create function pg_temp.login(x text) returns void language sql as $$ select set_config('request.uid', pg_temp.id(x)::text, false), set_config('request.jwt', '{}', false); $$;
grant usage on schema public to anon, authenticated;

set role authenticated;
select pg_temp.login('a');
select public.create_meeting('Class', null, false) as meeting \gset
select id as mid from public.meetings where code = :'meeting' \gset
select pg_temp.login('b');
select public.join_meeting(:'meeting');
select public.set_hand(:'mid', pg_temp.id('b'), true);
select pg_temp.login('c');
select public.join_meeting(:'meeting');
select public.set_hand(:'mid', pg_temp.id('c'), true);
select pg_temp.check((select array_agg(user_id order by hand_raised_at) from public.meeting_participants where meeting_id = :'mid' and hand_raised_at is not null)
  = array[pg_temp.id('b'), pg_temp.id('c')], 'first raised comes first');
select pg_temp.denied(format('select public.clear_hands(%L)', :'mid'), 'students cannot clear all hands');
select pg_temp.denied(format('select public.set_hand(%L, %L, false)', :'mid', pg_temp.id('b')), 'students cannot lower others');
select pg_temp.login('a');
select public.clear_hands(:'mid');
select pg_temp.check((select count(*) = 0 from public.meeting_participants where meeting_id = :'mid' and hand_raised_at is not null), 'host clears all');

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
select public.create_meeting('Seminar', null, false) as meeting \gset
select id as mid from public.meetings where code = :'meeting' \gset
select pg_temp.check((select not webinar from public.meetings where id = :'mid'), 'webinar is off by default');

select pg_temp.login('b');
select pg_temp.check(public.join_meeting(:'meeting') = 'admitted', 'student joins');
select pg_temp.denied(format('select public.update_meeting(%L, ''webinar'', true)', :'mid'), 'student cannot switch the mode');
select pg_temp.denied(format('select public.set_presenter(%L, %L, true)', :'mid', pg_temp.id('b')), 'student cannot promote themself');
select pg_temp.denied('update public.meeting_participants set is_presenter = true', 'no direct presenter writes');
select pg_temp.denied('update public.meetings set webinar = false', 'no direct mode writes');

select pg_temp.login('a');
select public.update_meeting(:'mid', 'webinar', true);
select pg_temp.check((select webinar from public.meetings where id = :'mid'), 'host switches webinar on');
select public.set_presenter(:'mid', pg_temp.id('b'), true);
select pg_temp.check((select is_presenter from public.meeting_participants where meeting_id = :'mid' and user_id = pg_temp.id('b')), 'host adds a presenter');
select pg_temp.denied(format('select public.set_presenter(%L, %L, true)', :'mid', pg_temp.id('c')), 'outsider cannot be a presenter');
select public.manage_participant(:'mid', pg_temp.id('b'), 'remove');
select pg_temp.check((select not is_presenter from public.meeting_participants where meeting_id = :'mid' and user_id = pg_temp.id('b')), 'removal clears presenter');

select pg_temp.login('c');
select pg_temp.denied(format('select public.set_presenter(%L, %L, true)', :'mid', pg_temp.id('c')), 'outsider cannot change presenters');

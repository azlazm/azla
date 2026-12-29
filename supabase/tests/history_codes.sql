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

-- history
set role authenticated;
select pg_temp.login('a');
select public.create_meeting('One', null, false) as one \gset
select public.create_meeting('Two', null, false) as two \gset
select public.create_meeting('Running', null, false) as running \gset
select id as one_id from public.meetings where code = :'one' \gset
select id as two_id from public.meetings where code = :'two' \gset
select id as run_id from public.meetings where code = :'running' \gset
select pg_temp.login('b');
select public.join_meeting(:'one');
select pg_temp.login('a');
select public.end_meeting(:'one_id');
select public.end_meeting(:'two_id');
select pg_temp.denied(format('select public.clear_history(%L)', :'run_id'), 'a running meeting cannot be cleared');
select pg_temp.login('c');
select pg_temp.denied(format('select public.clear_history(%L)', :'one_id'), 'a stranger cannot clear a meeting');
select pg_temp.check(public.clear_history() = 0, 'clear all for a stranger touches nothing');
select pg_temp.login('a');
select pg_temp.check(public.clear_history(:'one_id') = 1, 'one entry cleared');
select pg_temp.check((select array_agg(meeting_id) from public.meeting_history_hidden) = array[:'one_id'::uuid], 'only that entry is hidden');
select pg_temp.check((select code = :'one' and status = 'ended' from public.meetings where id = :'one_id'), 'meeting and code are kept');
select pg_temp.login('b');
select pg_temp.check((select count(*) = 0 from public.meeting_history_hidden), 'hidden entries are private and per user');
select pg_temp.login('a');
select pg_temp.check(public.clear_history() = 2, 'clear all covers every finished meeting');
select pg_temp.check((select count(*) = 3 from public.meetings), 'no meeting was deleted');
select pg_temp.denied(format('insert into public.meeting_history_hidden values (%L, %L)', pg_temp.id('a'), :'run_id'), 'no direct writes');

-- code reset: scheduled meeting
select public.create_meeting('Class', null, false, now() + interval '1 day') as old \gset
select id as mid from public.meetings where code = :'old' \gset
select public.create_invite(:'mid') as link \gset
select pg_temp.login('b');
select public.join_meeting(:'old');
select pg_temp.denied(format('select public.reset_meeting_code(%L)', :'old'), 'a participant cannot reset');
select pg_temp.login('c');
select pg_temp.denied(format('select public.reset_meeting_code(%L)', :'old'), 'a stranger cannot reset');
select pg_temp.denied('select public.reset_meeting_code(''zzz-zzzz-zzz'')', 'an unknown code cannot be reset');
select pg_temp.login('a');
select public.reset_meeting_code(:'old') as new \gset
select pg_temp.check(:'new' <> :'old' and :'new' ~ '^[a-z]{3}-[a-z]{4}-[a-z]{3}$', 'a new code is issued');
select pg_temp.check((select code = :'new' from public.meetings where id = :'mid'), 'the new code is stored');
select pg_temp.check(public.meeting_lobby(:'old') is null and public.meeting_lobby(:'new') ->> 'id' = :'mid', 'only the new code opens the meeting');
select pg_temp.check((select code = :'running' from public.meetings where id = :'run_id'), 'other meetings are unaffected');
select pg_temp.fails(format('select public.reset_meeting_code(%L)', :'old'), 'code_changed', 'a second request with the old code does nothing');
select pg_temp.check((select code = :'new' from public.meetings where id = :'mid'), 'still the first new code');
select pg_temp.login('b');
select pg_temp.check((select count(*) = 0 from public.meetings where id = :'mid'), 'earlier joiners lose access');
select pg_temp.check(public.join_meeting(:'old') = 'not_found', 'the old code cannot join');
select pg_temp.check(public.redeem_invite(:'link') ->> 'result' = 'revoked', 'the old invitation link cannot join');
select pg_temp.check(public.join_meeting(:'new') = 'admitted', 'the new code joins');
reset role;
select pg_temp.fails(format('update public.meetings set code = %L where id = %L', :'old', :'run_id'), 'revoked_code', 'a retired code can never be used again');
set role authenticated;
select pg_temp.login('a');
select pg_temp.fails(format('select public.reset_meeting_code(%L)', :'running'), 'meeting_live', 'a running meeting keeps its code');
select pg_temp.fails(format('select public.reset_meeting_code(%L)', :'one'), 'meeting_over', 'a finished meeting cannot be reset');

-- personal room, never started and then started
select personal_meeting_id as p1 from public.profiles \gset
select public.reset_meeting_code(:'p1') as p2 \gset
select pg_temp.check(:'p2' <> :'p1' and :'p2' ~ '^[0-9]{10}$' and (select personal_meeting_id = :'p2' from public.profiles), 'personal code replaced before first use');
select pg_temp.check(public.start_personal_meeting() = :'p2', 'the room starts with the new code');
select pg_temp.fails(format('select public.reset_meeting_code(%L)', :'p2'), 'meeting_live', 'running personal room keeps its code');
select id as room from public.meetings where code = :'p2' \gset
select public.end_meeting(:'room');
select public.reset_meeting_code(:'p2') as p3 \gset
select pg_temp.check((select code = :'p3' from public.meetings where id = :'room') and public.meeting_lobby(:'p2') is null, 'ended personal room moves to the new code');
select pg_temp.check(public.start_personal_meeting() = :'p3', 'and starts again with it');
select pg_temp.denied(format('update public.profiles set personal_meeting_id = %L', '1234567890'), 'the code cannot be set from the browser');
select pg_temp.denied(format('update public.meetings set code = %L', 'abc-abcd-abc'), 'meeting codes cannot be set from the browser');

-- rate limit (10 per hour; three used so far)
select public.create_meeting('Many', null, false, now() + interval '1 day') as c0 \gset
select public.reset_meeting_code(:'c0') as c1 \gset
select public.reset_meeting_code(:'c1') as c2 \gset
select public.reset_meeting_code(:'c2') as c3 \gset
select public.reset_meeting_code(:'c3') as c4 \gset
select public.reset_meeting_code(:'c4') as c5 \gset
select public.reset_meeting_code(:'c5') as c6 \gset
select public.reset_meeting_code(:'c6') as c7 \gset
select pg_temp.fails(format('select public.reset_meeting_code(%L)', :'c7'), 'rate_limited', 'resets are rate limited');
set role anon;
select pg_temp.denied('select public.clear_history()', 'signed-out visitors cannot clear');
select pg_temp.denied(format('select public.reset_meeting_code(%L)', :'c7'), 'signed-out visitors cannot reset');

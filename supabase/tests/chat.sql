-- Run on an empty plain PostgreSQL database after stub.sql and all migrations.
\set ON_ERROR_STOP on
insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a', '{"display_name":"Host"}'),
 ('00000000-0000-0000-0000-00000000000b', '{"display_name":"Bima"}'),
 ('00000000-0000-0000-0000-00000000000c', '{"display_name":"Citra"}');
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', label; end if; raise notice 'ok: %', label; end $$;
create function pg_temp.denied(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when insufficient_privilege then raise notice 'ok: %', label; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
create function pg_temp.as_user(x text) returns void language sql as $$ select set_config('request.uid', '00000000-0000-0000-0000-00000000000' || x, false); $$;
create temp table t (code text, mid uuid); grant all on t to authenticated;

set role authenticated;
select pg_temp.as_user('a');
insert into t (code) select public.create_meeting('Class', null, false);
update t set mid = (select id from public.meetings);
select pg_temp.as_user('b'); select public.join_meeting((select code from t));
select pg_temp.as_user('c');
select pg_temp.denied(format('select public.send_message(%L, %L)', mid, 'hi'), 'outsider cannot send') from t;
select public.join_meeting((select code from t));

select pg_temp.as_user('b');
select pg_temp.check(public.send_message((select mid from t), 'hello') = 'sent', 'member sends to everyone');
select pg_temp.check(public.send_message((select mid from t), 'psst', '00000000-0000-0000-0000-00000000000a') = 'sent', 'member sends privately');
select pg_temp.check(public.send_message((select mid from t), 'x', '00000000-0000-0000-0000-00000000000b') = 'invalid_recipient', 'cannot message self');
select pg_temp.check(public.send_message((select mid from t), '   ') = 'invalid', 'empty message refused');
select pg_temp.check(public.send_message((select mid from t), '💩', null, 'reaction') = 'invalid', 'unknown reaction refused');
select pg_temp.denied(format('insert into public.meeting_messages (meeting_id, sender_id, body) values (%L, %L, %L)', mid, '00000000-0000-0000-0000-00000000000a', 'forged'), 'direct insert refused') from t;
select pg_temp.as_user('c');
select pg_temp.check((select count(*) = 1 from public.meeting_messages), 'third person cannot read private message');
select pg_temp.check((select sender_name = 'Bima' from public.meeting_messages), 'sender name comes from the server');

select pg_temp.as_user('a');
select pg_temp.check((select count(*) = 2 from public.meeting_messages), 'recipient reads private message');
select public.update_meeting(mid, 'allow_private_chat', false) from t;
select pg_temp.as_user('b');
select pg_temp.check(public.send_message((select mid from t), 'p', '00000000-0000-0000-0000-00000000000c') = 'private_disabled', 'private chat can be disabled');
select pg_temp.as_user('a');
select public.update_meeting(mid, 'allow_chat', false) from t;
select pg_temp.check(public.send_message((select mid from t), 'notice') = 'sent', 'host can still send when chat is off');
select pg_temp.as_user('b');
select pg_temp.check(public.send_message((select mid from t), 'hi') = 'chat_disabled', 'chat can be disabled');
select pg_temp.as_user('a');
select public.update_meeting(mid, 'allow_chat', true) from t;
select pg_temp.as_user('c');
select public.send_message((select mid from t), 'n' || i) from generate_series(1, 10) i;
select pg_temp.check(public.send_message((select mid from t), 'more') = 'rate_limited', 'message rate limit');

select public.set_hand(mid, '00000000-0000-0000-0000-00000000000c', true) from t;
select pg_temp.check((select count(*) = 1 from public.meeting_participants where hand_raised_at is not null), 'raise own hand');
select pg_temp.as_user('b');
select pg_temp.denied(format('select public.set_hand(%L, %L, false)', mid, '00000000-0000-0000-0000-00000000000c'), 'participant cannot lower another hand') from t;
select pg_temp.as_user('a');
select pg_temp.denied(format('select public.set_hand(%L, %L, true)', mid, '00000000-0000-0000-0000-00000000000b'), 'host cannot raise a hand for someone') from t;
select public.set_hand(mid, '00000000-0000-0000-0000-00000000000c', false) from t;
select pg_temp.check((select count(*) = 0 from public.meeting_participants where hand_raised_at is not null), 'host lowers a hand');

select public.manage_participant(mid, '00000000-0000-0000-0000-00000000000c', 'remove') from t;
select pg_temp.as_user('c');
select pg_temp.check((select count(*) = 0 from public.meeting_messages), 'removed user cannot read chat');
select pg_temp.denied(format('select public.send_message(%L, %L)', mid, 'hi'), 'removed user cannot send') from t;
select pg_temp.as_user('a');
select public.end_meeting(mid) from t;
select pg_temp.check(public.send_message((select mid from t), 'late') = 'not_live', 'no messages after the meeting ends');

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
set role authenticated;
select pg_temp.login('a');
select public.create_meeting('Class', null, false) as code \gset
select public.join_meeting(:'code');
select id as m from public.meetings where code = :'code' \gset
select pg_temp.login('b');
select public.join_meeting(:'code');
select pg_temp.login('a');
select public.update_meeting(:'m', 'allow_whiteboard', true);
select public.send_message(:'m', 'before from a');
select public.add_stroke(:'m', '[0.1,0.1,0.2,0.2]', '#111111', 5);
select public.create_poll(:'m', 'Ready?', array['yes', 'no']);
select id as poll from public.poll_results(:'m') \gset
select pg_temp.login('b');
select public.send_message(:'m', 'before from b');
select public.vote_poll(:'poll', 1);
select public.set_hand(:'m', pg_temp.id('b'), true);
select public.send_reaction(:'m', '👍');
reset role;
create temp table kept as select
  (select jsonb_agg(to_jsonb(x) order by x.id) from public.meeting_messages x) as chat,
  (select jsonb_agg(to_jsonb(x) order by x.id) from public.meeting_strokes x) as board,
  (select jsonb_agg(to_jsonb(x) order by x.user_id) from public.meeting_participants x) as people;
insert into public.premium_entitlements (user_id, starts_at, source) values (pg_temp.id('a'), now(), 'admin');
set role authenticated;
select pg_temp.admin('c');
select public.admin_set_video(true, 5000, 0, 10000, 5000);
select pg_temp.login('a');
select public.video_heartbeat(:'m');
set role service_role;
select public.video_claim(:'m');
select public.video_prepared(:'m', 1, 'room-1', 'https://x.example/room-1');
set role authenticated;
-- in the middle of the move people keep writing
select pg_temp.login('b');
select public.video_heartbeat(:'m');
select public.send_message(:'m', 'during the move');
select public.add_stroke(:'m', '[0.3,0.3,0.4,0.4]', '#dc2626', 5);
select public.video_joined(:'m');
select pg_temp.login('a');
select public.video_joined(:'m');
reset role;
select pg_temp.check((select state from public.video_meetings) = 'DIGITAL_SAMBA_ACTIVE', 'the move completed');
select pg_temp.check((select count(*) from public.meeting_messages) = 3 and (select count(distinct body) from public.meeting_messages) = 3, 'every chat message once');
select pg_temp.check((select jsonb_agg(to_jsonb(x) order by x.id) from public.meeting_messages x where body <> 'during the move') = (select chat from kept), 'earlier messages unchanged');
select pg_temp.check((select count(*) from public.meeting_strokes) = 2 and (select jsonb_agg(to_jsonb(x)) from public.meeting_strokes x where id = (select min(id) from public.meeting_strokes)) = (select board from kept), 'drawings kept');
select pg_temp.check((select jsonb_agg(to_jsonb(x) order by x.user_id) from public.meeting_participants x) = (select people from kept), 'roles, attendance and raised hands unchanged');
set role authenticated;
select pg_temp.login('a');
select pg_temp.check((select to_jsonb(counts) from public.poll_results(:'m')) = '[0, 1]', 'poll votes kept');
select public.vote_poll(:'poll', 0);
select pg_temp.check((select to_jsonb(counts) from public.poll_results(:'m')) = '[1, 1]', 'voting works after the move');
select pg_temp.check(public.send_message(:'m', 'after') = 'sent', 'chat works after the move');
select public.add_stroke(:'m', '[0.5,0.5,0.6,0.6]', '#2563eb', 5);
select pg_temp.check((select count(*) from public.meeting_strokes where meeting_id = :'m') = 3, 'the whiteboard works after the move');
select pg_temp.check((select count(*) from public.attendance(:'m')) = 2, 'attendance lists both people');
select public.send_reaction(:'m', '🎉');
select public.send_reaction(:'m', '🔥');
select pg_temp.check((select count(*) from public.meeting_reactions where user_id = pg_temp.id('a')) = 1, 'reactions are limited to one a second');
select pg_temp.denied(format('insert into public.meeting_reactions (meeting_id, user_id, emoji) values (%L, %L, %L)', :'m', pg_temp.id('a'), '👍'), 'reactions cannot be written directly');
select pg_temp.login('d');
select pg_temp.check((select count(*) from public.meeting_reactions) = 0, 'an outsider sees no reactions');
select pg_temp.denied(format('select public.send_reaction(%L, %L)', :'m', '👍'), 'and cannot send one');
reset role;

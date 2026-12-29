-- Run on an empty plain PostgreSQL database after stub.sql and all migrations.
\set ON_ERROR_STOP on
insert into auth.users (id, raw_user_meta_data, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-00000000000a', '{}', 'a@example.com', now()),
 ('00000000-0000-0000-0000-00000000000b', '{}', 'b@example.com', now()),
 ('00000000-0000-0000-0000-00000000000c', '{}', 'c@example.com', now()),
 ('00000000-0000-0000-0000-00000000000d', '{}', 'admin@example.com', now());
insert into public.admin_roles (user_id, role) values ('00000000-0000-0000-0000-00000000000d', 'super_admin');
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
create function pg_temp.admin() returns void language sql as $$
  select set_config('request.uid', pg_temp.id('d')::text, false),
    set_config('request.jwt', jsonb_build_object('aal', 'aal2', 'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, false);
$$;
grant usage on schema public to anon, authenticated;

set role authenticated;
select pg_temp.login('a');
select public.create_meeting('Soon', null, false, now() + interval '10 minutes', 60, 'Asia/Makassar') as soon \gset
select public.create_meeting('Later', null, false, now() + interval '2 hours', 60, 'UTC') as later \gset
select public.create_meeting('Live one', null, false) as live \gset
select id as sid from public.meetings where code = :'soon' \gset
select id as lid from public.meetings where code = :'live' \gset

-- invitations by email
select public.invite_user(:'sid', 'B@example.com');
select public.invite_user(:'sid', 'b@example.com');
select public.invite_user(:'sid', 'nobody@example.com');
select pg_temp.fails(format('select public.invite_user(%L, %L)', :'sid', 'nope'), 'bad_email', 'rejects a bad address');
select pg_temp.login('b');
select pg_temp.check((select count(*) = 1 from public.notifications where kind = 'meeting_invite'), 'invitee is notified once');
select substr(link, 4) as token from public.notifications where kind = 'meeting_invite' \gset
select pg_temp.denied(format('select public.invite_user(%L, %L)', :'sid', 'c@example.com'), 'a non-moderator cannot invite');
select pg_temp.login('c');
select pg_temp.check((select count(*) = 0 from public.notifications), 'users cannot read notifications of others');
select pg_temp.check(public.redeem_invite(:'token') ->> 'result' = 'not_found', 'a personal link works only for its account');
select pg_temp.denied(format('insert into public.notifications (user_id, kind) values (%L, %L)', pg_temp.id('b'), 'x'), 'users cannot create notifications');
select pg_temp.denied(format('select private.notify(%L, %L, %L, %L)', pg_temp.id('b'), 'x', 'x', '/app'), 'users cannot call the notifier');
select pg_temp.denied('select private.send_meeting_reminders()', 'users cannot run reminders');
update public.notifications set read_at = now();
reset role;
select pg_temp.check((select count(*) = 0 from public.notifications where read_at is not null), 'users cannot mark others as read');
set role authenticated;
select pg_temp.login('b');
select pg_temp.denied('update public.notifications set title = ''x''', 'users can change only the read flag');
update public.notifications set read_at = now();
select pg_temp.check((select count(*) = 0 from public.notifications where read_at is null), 'owner marks all as read');
select pg_temp.check(public.redeem_invite(:'token') ->> 'result' = 'admitted', 'the invitee can use the link');

-- reminders
reset role;
select pg_temp.check(private.send_meeting_reminders() = 2, 'reminds host and invitee of the meeting starting soon');
select pg_temp.check(private.send_meeting_reminders() = 0, 'never reminds twice');
select pg_temp.check((select count(*) = 0 from public.notifications where kind = 'meeting_reminder' and payload ->> 'title' <> 'Soon'), 'nothing for later meetings');
update public.meetings set status = 'cancelled' where code = :'soon';
delete from public.notifications where kind = 'meeting_reminder';
select pg_temp.check(private.send_meeting_reminders() = 0, 'no reminder for a cancelled meeting');
update public.meetings set status = 'scheduled' where code = :'soon';

-- payments
insert into public.premium_transactions (user_id, plan_id, duration_days, amount_minor, currency, status, provider, provider_ref, proof_path, payer_note) values
 (pg_temp.id('b'), 'monthly', 30, 50000, 'IDR', 'pending', 'qris_manual', 'p1', 'p1', 'paid it'),
 (pg_temp.id('c'), 'monthly', 30, 70000, 'IDR', 'pending', 'qris_manual', 'p2', 'p2', 'paid it'),
 (pg_temp.id('a'), 'monthly', 30, 90000, 'IDR', 'pending', 'qris_manual', 'p3', 'p3', 'paid it');
set role authenticated;
select pg_temp.admin();
select id as t1 from (select 1) z, lateral (select (x ->> 'id')::bigint as id from jsonb_array_elements(public.admin_payments('pending')) x where (x ->> 'amount_minor')::int = 50000) q \gset
select id as t2 from (select 1) z, lateral (select (x ->> 'id')::bigint as id from jsonb_array_elements(public.admin_payments('pending')) x where (x ->> 'amount_minor')::int = 70000) q \gset
select public.admin_review_payment(:t1, true);
select public.admin_review_payment(:t2, false, 'blurry');
select pg_temp.fails(format('select public.admin_review_payment(%s, true)', :t1), 'already_reviewed', 'no second decision');
reset role;
select pg_temp.check((select count(*) = 1 from public.notifications where kind = 'payment_approved' and user_id = pg_temp.id('b')), 'approval notifies once');
select pg_temp.check((select count(*) = 1 from public.notifications where kind = 'payment_rejected' and user_id = pg_temp.id('c')), 'rejection notifies once');
update public.premium_transactions set status = status;
select pg_temp.check((select count(*) = 2 from public.notifications where kind like 'payment%'), 'rewriting a status sends nothing');

-- analytics
set role authenticated;
select pg_temp.admin();
select public.admin_analytics('day') as j \gset
select pg_temp.check((:'j'::jsonb -> 'revenue' -> 0 ->> 'amount')::int = 50000, 'only approved payments are revenue');
select pg_temp.check((:'j'::jsonb ->> 'approved')::int = 1 and (:'j'::jsonb ->> 'users')::int = 4 and (:'j'::jsonb ->> 'premium')::int = 1, 'totals');
select pg_temp.check((:'j'::jsonb ->> 'today')::int = 3 and jsonb_array_length(:'j'::jsonb -> 'series') = 30, 'meetings today and 30 days');
select pg_temp.check((:'j'::jsonb -> 'series' -> 29 ->> 'revenue')::int = 50000, 'revenue lands on the approval day');
select pg_temp.check(jsonb_array_length(public.admin_analytics('week') -> 'series') = 12 and jsonb_array_length(public.admin_analytics('month') -> 'series') = 12, 'weekly and monthly series');

-- export
select pg_temp.check(jsonb_array_length(public.admin_export('payments', current_date - 2, current_date + 2)) = 1, 'payment export has approved rows only');
select pg_temp.check(jsonb_array_length(public.admin_export('meetings', current_date - 2, current_date + 2)) = 3, 'meeting export');
select pg_temp.check(jsonb_array_length(public.admin_export('users', current_date - 2, current_date + 2)) = 4, 'user export');
select pg_temp.check(not (public.admin_export('users', current_date - 2, current_date + 2) -> 0 ? 'email'), 'user export has no email');
select pg_temp.fails('select public.admin_export(''users'', current_date, current_date - 1)', 'bad_value', 'bad date range');
select pg_temp.login('a');
select pg_temp.denied('select public.admin_export(''users'', current_date, current_date)', 'users cannot export');
select pg_temp.denied('select public.admin_export(''payments'', current_date, current_date)', 'users cannot export payments');
select pg_temp.denied('select public.admin_analytics()', 'users cannot read analytics');

-- announcements
select pg_temp.denied('select public.admin_publish_announcement(''Hello'', ''World'')', 'users cannot announce');
select pg_temp.login('d');
select pg_temp.denied('select public.admin_publish_announcement(''Hello'', ''World'')', 'an admin needs the two-factor session');
select pg_temp.admin();
select pg_temp.check(public.admin_publish_announcement('Hello', 'World', '/premium') = 4, 'announcement reaches everyone');
select pg_temp.fails('select public.admin_publish_announcement(''Hello'', ''World'')', 'duplicate', 'no double publish');
select pg_temp.check(public.admin_publish_announcement('Members', 'Only', null, 'premium') = 1, 'premium audience');
select pg_temp.fails('select public.admin_publish_announcement(''Bad'', ''link'', ''//evil.com'')', 'bad_value', 'external links refused');

-- meeting management
select pg_temp.check((public.admin_meetings() ->> 'total')::int = 3, 'admin lists meetings');
select pg_temp.check((public.admin_meetings('later') ->> 'total')::int = 1 and (public.admin_meetings('a@example') ->> 'total')::int = 3, 'search by title and creator');
select pg_temp.check((public.admin_meetings('', 'live') -> 'rows' -> 0 ->> 'title') = 'Live one', 'status filter');
select pg_temp.check((public.admin_meeting(:'sid') ->> 'title') = 'Soon', 'detail');
select pg_temp.login('a');
select pg_temp.denied('select public.admin_meetings()', 'users cannot list all meetings');
select pg_temp.denied(format('select public.admin_close_meeting(%L, ''end'', ''because'')', :'lid'), 'users cannot force end');
select pg_temp.admin();
select pg_temp.fails(format('select public.admin_close_meeting(%L, ''cancel'', ''because'')', :'lid'), 'wrong_status', 'a live meeting is ended, not cancelled');
select public.admin_close_meeting(:'lid', 'end', 'abuse');
select public.admin_close_meeting(:'sid', 'cancel', 'abuse');
reset role;
select pg_temp.check((select status = 'ended' and code = :'live' from public.meetings where id = :'lid'), 'ended, code unchanged');
select pg_temp.check((select status = 'cancelled' and code = :'soon' and deleted_at is null from public.meetings where id = :'sid'), 'cancelled, record kept');
select pg_temp.check((select count(*) = 1 from public.notifications where kind = 'meeting_force_ended'), 'host is told');
select pg_temp.check((select status = 'scheduled' from public.meetings where code = :'later'), 'other meetings untouched');

-- reports
set role authenticated;
select pg_temp.login('a');
select public.create_meeting('Room', null, false) as room \gset
select id as rid from public.meetings where code = :'room' \gset
select pg_temp.login('b');
select public.join_meeting(:'room');
select public.submit_report(:'rid', pg_temp.id('a'), 'spam', 'Sends advertising links');
select pg_temp.fails(format('select public.submit_report(%L, %L, ''spam'', ''Reporting myself here'')', :'rid', pg_temp.id('b')), 'bad_value', 'cannot report yourself');
select pg_temp.login('c');
select pg_temp.denied(format('select public.submit_report(%L, null, ''spam'', ''I was never there'')', :'rid'), 'outsiders cannot report a meeting');
select pg_temp.denied('select * from public.user_reports', 'no direct access to reports');
select pg_temp.denied('select public.admin_reports()', 'users cannot read reports');
select pg_temp.admin();
select pg_temp.check((public.admin_reports() ->> 'total')::int = 1, 'admin sees the report');
select (public.admin_reports() -> 'rows' -> 0 ->> 'id')::bigint as rep \gset
select public.admin_review_report(:rep, 'resolved', 'Warned the user');
select pg_temp.check((public.admin_reports('resolved') -> 'rows' -> 0 ->> 'reviewed_at') is not null, 'review is timestamped');
select pg_temp.check((public.admin_reports() ->> 'total')::int = 0, 'no longer pending');

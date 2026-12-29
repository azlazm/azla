-- Run on an empty plain PostgreSQL database after stub.sql and all migrations.
\set ON_ERROR_STOP on
insert into auth.users (id, raw_user_meta_data, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-00000000000a', '{}', 'a@example.com', now()),
 ('00000000-0000-0000-0000-00000000000b', '{}', 'b@example.com', now()),
 ('00000000-0000-0000-0000-00000000000c', '{}', 'c@example.com', now()),
 ('00000000-0000-0000-0000-00000000000d', '{}', 'admin@example.com', now()),
 ('00000000-0000-0000-0000-00000000000e', '{}', 'helper@example.com', now());
insert into public.admin_roles (user_id, role) values ('00000000-0000-0000-0000-00000000000e', 'admin');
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
create function pg_temp.helper() returns void language sql as $$
  select pg_temp.admin(); select set_config('request.uid', pg_temp.id('e')::text, false); $$;
set role authenticated;
select pg_temp.login('b');
select public.create_meeting('Mine', null, false) as code \gset
reset role;
select id as mid from public.meetings where code = :'code' \gset
set role authenticated;
select pg_temp.login('b');
select pg_temp.fails('select public.submit_appeal(''Please'', ''I have not done anything wrong at all'')', 'not_restricted', 'active accounts cannot appeal');
select pg_temp.check(public.my_account_status() ->> 'state' = 'active', 'active status');

select pg_temp.helper();
select public.admin_set_account(pg_temp.id('b'), 'banned', 'Failed the requirements');
select pg_temp.login('b');
select pg_temp.check(public.my_account_status() ->> 'state' = 'banned' and public.my_account_status() ->> 'reason' = 'Failed the requirements', 'sees status and reason');
select pg_temp.check((select count(*) = 1 from public.notifications where kind = 'account_status' and payload ->> 'state' = 'banned'), 'is notified');
select pg_temp.denied(format('select public.meeting_lobby(%L)', :'code'), 'cannot look up meetings');
select pg_temp.denied('select public.create_meeting(''No'')', 'cannot create meetings');
select pg_temp.denied(format('select public.create_invite(%L)', :'mid'), 'cannot create invitations');
select pg_temp.denied(format('select public.set_access(%L, true)', :'mid'), 'cannot change meeting access');
select pg_temp.denied(format('insert into storage.objects (bucket_id, name) values (''avatars'', %L)', pg_temp.id('b') || '/a.png'), 'cannot upload an avatar');
select pg_temp.denied('select * from public.account_appeals', 'no direct table access');
select pg_temp.denied('select public.admin_appeals()', 'cannot list appeals');
select pg_temp.fails('select public.submit_appeal(''Hi'', ''short'')', 'bad_value', 'validates length');
select pg_temp.denied(format('insert into storage.objects (bucket_id, name) values (''appeal-attachments'', %L)', pg_temp.id('c') || '/x.pdf'), 'cannot upload into another folder');
insert into storage.objects (bucket_id, name) values ('appeal-attachments', pg_temp.id('b') || '/x.pdf');
select public.submit_appeal('Please review', 'I have now met every requirement, please check again.', pg_temp.id('b') || '/x.pdf');
select pg_temp.fails('select public.submit_appeal(''Again'', ''A second appeal while the first is open'')', 'already_open', 'one open appeal');
select pg_temp.check(not (public.my_account_status() ->> 'can_appeal')::boolean, 'form is closed while pending');
select (public.my_account_status() -> 'appeals' -> 0 ->> 'id')::bigint as ap \gset
select pg_temp.denied(format('select public.admin_review_appeal(%s, ''approved'', ''self'')', :ap), 'cannot approve own appeal');
select pg_temp.login('c');
select pg_temp.check(jsonb_array_length(public.my_account_status() -> 'appeals') = 0, 'others do not see it');
select pg_temp.check((select count(*) = 0 from storage.objects where bucket_id = 'appeal-attachments'), 'nor the attachment');

select pg_temp.helper();
select pg_temp.check((public.admin_appeals('b@example') ->> 'total')::int = 1 and (public.admin_appeals(:'ap'::text) ->> 'total')::int = 1, 'search by email and id');
select pg_temp.check((public.admin_appeals('', 'approved') ->> 'total')::int = 0, 'status filter');
select pg_temp.fails(format('select public.admin_review_appeal(%s, ''approved'')', :ap), 'reason_required', 'a response is required');
select public.admin_review_appeal(:ap, 'under_review');
select pg_temp.check((public.admin_review_appeal(:ap, 'approved', 'Welcome back') ->> 'activated')::boolean, 'approval reactivates');
select pg_temp.fails(format('select public.admin_review_appeal(%s, ''rejected'', ''no'' || ''pe'')', :ap), 'already_reviewed', 'decided once');
select pg_temp.login('b');
select pg_temp.check(public.my_account_status() ->> 'state' = 'active' and public.my_account_status() -> 'appeals' -> 0 ->> 'admin_response' = 'Welcome back', 'sees the answer');
select pg_temp.check((select count(*) = 1 from public.notifications where kind = 'appeal_approved'), 'approval notice');

-- a newer restriction is not lifted by an older appeal
select pg_temp.helper();
select public.admin_set_account(pg_temp.id('b'), 'suspended', 'first', now() + interval '1 day');
select pg_temp.login('b');
select public.submit_appeal('Second time', 'Please look at this suspension once more.');
select (public.my_account_status() -> 'appeals' -> 0 ->> 'id')::bigint as ap2 \gset
select pg_temp.admin();
select public.admin_set_account(pg_temp.id('b'), 'banned', 'something else');
select pg_temp.check(not (public.admin_review_appeal(:ap2, 'approved', 'ok then') ->> 'activated')::boolean, 'independent restriction stays');
select pg_temp.login('b');
select pg_temp.check(public.my_account_status() ->> 'state' = 'banned', 'still banned');

-- permission hierarchy
select public.submit_appeal('Third time', 'This one was set by the super administrator.');
select (public.my_account_status() -> 'appeals' -> 0 ->> 'id')::bigint as ap3 \gset
select pg_temp.helper();
select pg_temp.denied(format('select public.admin_review_appeal(%s, ''approved'', ''sure'')', :ap3), 'admin cannot overrule a super admin');
select pg_temp.admin();
select public.admin_review_appeal(:ap3, 'rejected', 'Stays in place');
select pg_temp.login('b');
select pg_temp.check(public.my_account_status() ->> 'state' = 'banned', 'rejection keeps the restriction');
select pg_temp.fails('select public.submit_appeal(''Fourth'', ''Too many appeals in one month here.'')', 'rate_limited', 'at most three a month');

select pg_temp.admin();
select pg_temp.check(public.admin_stats() ->> 'tz' = 'Asia/Makassar', 'dashboard uses the report time zone');

-- deleting an account that has a status and appeals must still work
reset role;
select public.admin_set_account(pg_temp.id('b'), 'deleted', 'closing') from (select pg_temp.admin()) x;
reset role;
delete from auth.users where id = pg_temp.id('b');
select pg_temp.check((select count(*) = 0 from public.account_status where user_id = pg_temp.id('b'))
  and (select count(*) = 3 from public.account_appeals where user_id = pg_temp.id('b')), 'account deletion works and appeal history stays');

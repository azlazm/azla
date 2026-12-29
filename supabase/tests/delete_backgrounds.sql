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
select public.create_meeting('Live', null, false) as live \gset
select public.create_meeting('Other', null, false) as other \gset
select id as mid from public.meetings where code = :'live' \gset
select public.create_invite(:'mid') as link \gset
select pg_temp.login('b');
select public.join_meeting(:'live');
select pg_temp.denied(format('select public.delete_meeting(%L)', :'mid'), 'a participant cannot delete');
select pg_temp.login('c');
select pg_temp.denied(format('select public.delete_meeting(%L)', :'mid'), 'a stranger cannot delete');
select pg_temp.login('a');
select public.delete_meeting(:'mid');
select pg_temp.check((select count(*) = 0 from public.meetings where id = :'mid'), 'gone from the owner lists');
select pg_temp.check((select count(*) = 1 from public.meetings where code = :'other' and status = 'live'), 'other meetings untouched');
select pg_temp.check(public.join_meeting(:'live') = 'not_found', 'owner cannot reopen it');
select pg_temp.denied(format('select public.delete_meeting(%L)', :'mid'), 'cannot delete twice');
select pg_temp.login('b');
select pg_temp.check(public.meeting_lobby(:'live') is null, 'old code shows nothing');
select pg_temp.check(public.redeem_invite(:'link') ->> 'result' = 'revoked', 'old invitation is dead');
select pg_temp.check((select count(*) = 0 from public.meetings where id = :'mid'), 'earlier joiners lose access');
reset role;
select pg_temp.check((select status = 'ended' and deleted_at is not null from public.meetings where id = :'mid'), 'record is retained');
select pg_temp.check((select count(*) = 2 from public.meeting_participants where meeting_id = :'mid'), 'attendance is retained');
set role authenticated;
select pg_temp.login('a');
select public.start_personal_meeting() as p1 \gset
select id as room from public.meetings where code = :'p1' \gset
select public.delete_meeting(:'room');
select pg_temp.check((select personal_meeting_id <> :'p1' from public.profiles), 'personal room gets a new code');
select pg_temp.check(public.start_personal_meeting() <> :'p1', 'and can be started again');

-- backgrounds
insert into public.backgrounds (owner_id, name, path) values (pg_temp.id('a'), 'Mine', pg_temp.id('a') || '/1.jpg');
select pg_temp.denied(format('insert into public.backgrounds (owner_id, name, path) values (null, %L, %L)', 'x', 'library/x.jpg'), 'users cannot add to the library');
select pg_temp.denied(format('insert into public.backgrounds (owner_id, name, path) values (%L, %L, %L)', pg_temp.id('b'), 'x', pg_temp.id('b') || '/x.jpg'), 'users cannot add for someone else');
select pg_temp.denied(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'backgrounds', 'library/x.jpg'), 'users cannot upload to the library');
insert into storage.objects (bucket_id, name) values ('backgrounds', pg_temp.id('a') || '/1.jpg');
reset role;
insert into public.backgrounds (owner_id, name, path, published) values (null, 'Hidden', 'library/h.jpg', false), (null, 'Shown', 'library/s.jpg', true);
insert into storage.objects (bucket_id, name) values ('backgrounds', 'library/h.jpg'), ('backgrounds', 'library/s.jpg');
set role authenticated;
select pg_temp.login('b');
select pg_temp.check((select array_agg(name) from public.backgrounds) = array['Shown'], 'others see only published ones');
select pg_temp.check((select array_agg(name) from storage.objects where bucket_id = 'backgrounds') = array['library/s.jpg'], 'files follow the same rule');
update public.backgrounds set published = false;
delete from public.backgrounds;
reset role;
select pg_temp.check((select count(*) = 3 from public.backgrounds) and (select published from public.backgrounds where name = 'Shown'), 'users cannot change or delete others');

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

insert into auth.users (id, raw_user_meta_data, email, email_confirmed_at)
select ('10000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, '{}', 'p' || i || '@example.com', now() from generate_series(1, 10) i;
create function pg_temp.join_many(mid uuid, how_many int) returns void language sql as $$
  insert into public.meeting_participants (meeting_id, user_id, status, joined_at)
  select mid, ('10000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'admitted', now() from generate_series(1, how_many) i
  on conflict (meeting_id, user_id) do update set status = 'admitted' $$;
create function pg_temp.left_of(c text) returns int language sql as $$ select (public.check_time_limit(c)->>'seconds_left')::int $$;

set role authenticated;
select pg_temp.login('a');
select public.create_meeting('Class', null, false) as code \gset
reset role;
select id as mid from public.meetings where code = :'code' \gset
select pg_temp.join_many(:'mid', 4);
set role authenticated;
select pg_temp.check(pg_temp.left_of(:'code') between 3590 and 3600, 'five people keep the full hour');
reset role;
select pg_temp.join_many(:'mid', 5);
set role authenticated;
select pg_temp.check(pg_temp.left_of(:'code') between 2390 and 2400, 'the sixth person brings it to 40 minutes');
select pg_temp.check((public.check_time_limit(:'code')->>'crowded')::boolean, 'the room is told why');
reset role;
update public.meeting_participants set status = 'removed' where meeting_id = :'mid' and role <> 'host';
set role authenticated;
select pg_temp.check(pg_temp.left_of(:'code') <= 2400, 'leaving does not restore the hour');
reset role;
update public.meetings set started_at = now() - interval '45 minutes', crowded_at = now() where id = :'mid';
set role authenticated;
select pg_temp.check(pg_temp.left_of(:'code') between 290 and 300, 'late arrivals still leave five minutes');
reset role;
update public.meetings set started_at = now() - interval '58 minutes', crowded_at = now() where id = :'mid';
set role authenticated;
select pg_temp.check(pg_temp.left_of(:'code') <= 120, 'the notice never goes past one hour');
reset role;
update public.meetings set started_at = now() - interval '41 minutes', crowded_at = now() - interval '30 minutes' where id = :'mid';
set role authenticated;
select pg_temp.check(public.check_time_limit(:'code')->>'status' = 'ended', 'a crowded meeting ends after 40 minutes');

-- personal room: restarting forgets the crowd
select public.start_personal_meeting() as room \gset
reset role;
select id as rid from public.meetings where code = :'room' \gset
select pg_temp.join_many(:'rid', 5);
update public.meetings set started_at = now() - interval '2 hours' where id = :'rid';
set role authenticated;
select public.start_personal_meeting();
select pg_temp.check(pg_temp.left_of(:'room') > 3500, 'a restarted personal room has an hour again');

-- an administrator is not limited, however many join
reset role;
insert into public.admin_roles (user_id, role) values (pg_temp.id('c'), 'admin');
set role authenticated;
select pg_temp.login('c');
select public.create_meeting('Big', null, false) as big \gset
reset role;
select id as bid from public.meetings where code = :'big' \gset
select pg_temp.join_many(:'bid', 5);
set role authenticated;
select pg_temp.check(pg_temp.left_of(:'big') is null, 'no limit for an administrator');

\set ON_ERROR_STOP on
insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a', '{"display_name":"Alice"}'),
 ('00000000-0000-0000-0000-00000000000b', '{}');
insert into public.meetings (id, host_id, code, title) values
 ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'abcd-efgh', 'Class');

create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', label; end if; raise notice 'ok: %', label; end $$;
create function pg_temp.denied(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when insufficient_privilege or check_violation then raise notice 'ok: %', label; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;

select pg_temp.check((select count(*) = 2 from public.profiles) and (select count(*) = 2 from public.user_settings), 'trigger creates profile and settings');

set role authenticated;
select set_config('request.uid', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.check((select count(*) = 1 from public.profiles), 'user sees only own profile');
select pg_temp.check((select count(*) = 0 from public.meetings), 'stranger cannot see meeting');
select pg_temp.denied($q$insert into public.meeting_participants (meeting_id, user_id, role, status) values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000b', 'host', 'admitted')$q$, 'cannot grant self a role');
select pg_temp.denied($q$update public.meetings set host_id = '00000000-0000-0000-0000-00000000000b'$q$, 'cannot take over a meeting');
select pg_temp.denied($q$update public.profiles set personal_meeting_id = '1111111111'$q$, 'cannot change meeting id');
select pg_temp.denied($q$update public.profiles set avatar_url = 'https://evil.example/x.png'$q$, 'avatar must be own storage file');
select pg_temp.denied($q$select * from private.meeting_secrets$q$, 'password hashes unreadable');
select pg_temp.denied($q$insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-00000000000a/x.png')$q$, 'cannot upload into another folder');
insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-00000000000b/x.png');
with u as (update public.profiles set display_name = 'Hacked' where id = '00000000-0000-0000-0000-00000000000a' returning 1)
select pg_temp.check((select count(*) = 0 from u), 'cannot edit another profile');
update public.profiles set display_name = 'Bob';
select pg_temp.check((select display_name = 'Bob' from public.profiles), 'can edit own name');

reset role;
insert into public.meeting_participants (meeting_id, user_id, status) values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000b', 'waiting');
set role authenticated;
select pg_temp.check((select count(*) = 0 from public.meetings), 'waiting participant cannot see meeting');
reset role;
update public.meeting_participants set status = 'admitted';
set role authenticated;
select pg_temp.check((select count(*) = 1 from public.meetings), 'admitted participant can see meeting');

set role anon;
select pg_temp.denied($q$select * from public.profiles$q$, 'anonymous cannot read profiles');

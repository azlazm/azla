-- Free meetings end 60 minutes after they start. No time limit when the host is Premium
-- or an administrator. Run once, after 0020. No rows are removed.

create function private.is_unlimited(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_premium(uid) or (not private.is_blocked(uid)
    and exists (select 1 from public.admin_roles where user_id = uid and role in ('admin', 'super_admin')))
$$;

-- Seconds until a running meeting must end. Null: no limit, or not running.
create function private.seconds_left(mid uuid) returns int language sql stable security definer set search_path = '' as $$
  select greatest(0, ceil(extract(epoch from started_at + interval '60 minutes' - now())))::int
  from public.meetings
  where id = mid and status = 'live' and started_at is not null and not private.is_unlimited(host_id)
$$;

-- Ends a meeting whose time is up, the same way the End button does.
create function private.expire_meeting(mid uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.seconds_left(mid) = 0 then
    update public.meetings set status = 'ended', ended_at = now() where id = mid and status = 'live';
    update public.meeting_participants set left_at = now() where meeting_id = mid and left_at is null and status = 'admitted';
  end if;
end $$;

-- Asked by the server before a meeting page or a video token is served.
create function public.check_time_limit(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.meetings;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  select * into m from public.meetings where code = lower(btrim(p_code));
  if m.id is null then return null; end if;
  perform private.expire_meeting(m.id);
  select * into m from public.meetings where id = m.id;
  return jsonb_build_object('id', m.id, 'status', m.status, 'seconds_left', private.seconds_left(m.id));
end $$;
revoke all on function public.check_time_limit(text) from public, anon;
grant execute on function public.check_time_limit(text) to authenticated;
revoke all on function private.is_unlimited(uuid), private.seconds_left(uuid), private.expire_meeting(uuid) from public, anon, authenticated;

-- A personal room whose free hour is over starts a fresh session.
create or replace function public.start_personal_meeting() returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.profiles; m public.meetings;
begin
  if uid is null then raise insufficient_privilege; end if;
  select * into p from public.profiles where id = uid for update;
  select * into m from public.meetings where code = p.personal_meeting_id for update;
  if m.id is not null and m.host_id = uid then
    perform private.expire_meeting(m.id);
    select * into m from public.meetings where id = m.id;
  end if;
  if m.id is null then
    insert into public.meetings (host_id, code, title, status, started_at)
    values (uid, p.personal_meeting_id, left(p.display_name, 100) || ' - Personal room', 'live', now()) returning * into m;
    insert into public.meeting_participants (meeting_id, user_id, role, status, joined_at) values (m.id, uid, 'host', 'admitted', now());
    insert into public.meeting_permissions (meeting_id) values (m.id);
  elsif m.host_id <> uid then
    raise insufficient_privilege;
  elsif m.status <> 'live' then
    delete from public.meeting_participants where meeting_id = m.id and user_id <> uid;
    update public.meetings set status = 'live', is_locked = false, started_at = now(), ended_at = null where id = m.id;
  end if;
  return m.code;
end $$;

-- Also ends overdue meetings that nobody is looking at (pg_cron, part of Supabase).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('azla-time-limit', '* * * * *',
      'select private.expire_meeting(id) from public.meetings where status = ''live'' and started_at <= now() - interval ''60 minutes''');
  else
    raise notice 'pg_cron is not available: idle meetings are ended on the next visit';
  end if;
exception when others then
  raise notice 'The time limit job was not scheduled: %', sqlerrm;
end $$;

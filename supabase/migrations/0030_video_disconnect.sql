-- Disconnecting people from the backup provider. Run once, after 0029. No existing rows are changed.
begin;

alter table public.video_meetings add column capacity int;

-- Server only functions.
create function public.video_set_capacity(p_meeting uuid, p_capacity int) returns void language sql security definer set search_path = '' as $$
  update public.video_meetings set capacity = p_capacity where meeting_id = p_meeting
$$;

-- Backup rooms that exist: of one meeting, of meetings a person is connected to, or all of them.
create function public.video_open_rooms(p_meeting uuid default null, p_user uuid default null)
returns table (meeting uuid, room text, capacity int) language sql stable security definer set search_path = '' as $$
  select v.meeting_id, v.room_id, v.capacity from public.video_meetings v
  where v.room_id is not null and (p_meeting is null or v.meeting_id = p_meeting)
    and (p_user is null or exists (select 1 from public.video_presence p
      where p.meeting_id = v.meeting_id and p.user_id = p_user and p.seen > now() - interval '2 minutes'))
$$;

-- True when somebody recently connected is no longer admitted.
create function public.video_has_outsider(p_meeting uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.video_presence p where p.meeting_id = p_meeting and p.seen > now() - interval '2 minutes'
    and not exists (select 1 from public.meeting_participants m
      where m.meeting_id = p.meeting_id and m.user_id = p.user_id and m.status = 'admitted'))
$$;

-- A new room replaces the old one, so that a removed person has no way back in.
create function public.video_rotate(p_meeting uuid, p_room text, p_url text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if private.in_maintenance() then return false; end if;
  perform 1 from public.meetings where id = p_meeting and status = 'live' for update;
  if not found or not exists (select 1 from public.video_meetings
      where meeting_id = p_meeting and state in ('MIGRATION_IN_PROGRESS', 'DIGITAL_SAMBA_ACTIVE')) then return false; end if;
  update public.video_meetings set room_id = p_room, room_url = p_url, attempts = attempts + 1 where meeting_id = p_meeting;
  delete from public.video_presence p where p.meeting_id = p_meeting and not exists (select 1 from public.meeting_participants m
    where m.meeting_id = p.meeting_id and m.user_id = p.user_id and m.status = 'admitted');
  update public.video_presence set on_backup = false where meeting_id = p_meeting;
  perform private.video_set_state(p_meeting, 'MIGRATION_IN_PROGRESS');
  return true;
end $$;

-- The room was deleted: forget it.
create function public.video_closed(p_meeting uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.video_presence where meeting_id = p_meeting;
  delete from public.video_meetings where meeting_id = p_meeting;
  update public.video_signals set version = version + 1, changed_at = now() where meeting_id = p_meeting;
end $$;

create or replace function public.video_heartbeat(p_meeting uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.video_meetings; due boolean; backup boolean;
begin
  if uid is null then raise insufficient_privilege; end if;
  if private.in_maintenance() or private.is_blocked(uid) or not exists (
      select 1 from public.meeting_participants p join public.meetings m on m.id = p.meeting_id
      where p.meeting_id = p_meeting and p.user_id = uid and p.status = 'admitted' and m.status = 'live') then
    return null;
  end if;
  -- One meeting at a time changes state.
  perform 1 from public.meetings where id = p_meeting for update;
  insert into public.video_meetings (meeting_id) values (p_meeting) on conflict do nothing;
  select * into v from public.video_meetings where meeting_id = p_meeting;
  backup := v.state = 'DIGITAL_SAMBA_ACTIVE';

  select coalesce((select counted_at < now() - interval '55 seconds' from public.video_presence
    where meeting_id = p_meeting and user_id = uid), true) into due;
  insert into public.video_presence (meeting_id, user_id) values (p_meeting, uid)
  on conflict (meeting_id, user_id) do update set seen = now();
  if due then
    update public.video_presence set counted_at = now() where meeting_id = p_meeting and user_id = uid returning on_backup into backup;
    if backup then
      update public.video_settings set samba_counted_at = now(),
        samba_counted = case when date_trunc('month', samba_counted_at) = date_trunc('month', now()) then samba_counted + 1 else 1 end where id;
    else
      update public.video_settings set lk_counted_at = now(),
        lk_counted = case when date_trunc('month', lk_counted_at) = date_trunc('month', now()) then lk_counted + 1 else 1 end where id;
    end if;
  end if;

  if v.state = 'LIVEKIT_ACTIVE' and private.video_eligible(p_meeting) and private.video_threshold() then
    perform private.video_set_state(p_meeting, 'FAILOVER_THRESHOLD_REACHED');
  end if;
  perform private.video_settle(p_meeting);
  select * into v from public.video_meetings where meeting_id = p_meeting;
  return jsonb_build_object('connection', case when v.state in ('MIGRATION_IN_PROGRESS', 'DIGITAL_SAMBA_ACTIVE') then 'backup' else 'primary' end,
    'optimizing', v.state in ('FAILOVER_THRESHOLD_REACHED', 'DIGITAL_SAMBA_PREPARING', 'MIGRATION_IN_PROGRESS'),
    'room', v.attempts);
end $$;

revoke all on function public.video_set_capacity(uuid, int), public.video_open_rooms(uuid, uuid), public.video_has_outsider(uuid),
  public.video_rotate(uuid, text, text), public.video_closed(uuid) from public, anon, authenticated;
grant execute on function public.video_set_capacity(uuid, int), public.video_open_rooms(uuid, uuid), public.video_has_outsider(uuid),
  public.video_rotate(uuid, text, text), public.video_closed(uuid) to service_role;
commit;

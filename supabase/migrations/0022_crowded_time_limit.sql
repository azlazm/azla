-- Free meetings: 60 minutes for up to 10 people (host included). Once an eleventh person is
-- admitted the limit becomes 40 minutes from the start, with at least 5 minutes' notice.
-- Premium and administrator hosts stay unlimited. Run once, after 0021. No rows are removed.

alter table public.meetings add column crowded_at timestamptz;

-- Set once and kept, so that people leaving does not move the deadline back and forth.
create function private.note_crowd() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'admitted' then
    perform 1 from public.meetings where id = new.meeting_id and crowded_at is null for update;
    if found and (select count(*) from public.meeting_participants where meeting_id = new.meeting_id and status = 'admitted') > 10 then
      update public.meetings set crowded_at = now() where id = new.meeting_id;
    end if;
  end if;
  return null;
end $$;
revoke all on function private.note_crowd() from public, anon, authenticated;
create trigger meeting_crowd after insert or update of status on public.meeting_participants
  for each row execute function private.note_crowd();

create or replace function private.seconds_left(mid uuid) returns int language sql stable security definer set search_path = '' as $$
  select greatest(0, ceil(extract(epoch from
    case when crowded_at is null then started_at + interval '60 minutes'
      else least(started_at + interval '60 minutes', greatest(started_at + interval '40 minutes', crowded_at + interval '5 minutes'))
    end - now())))::int
  from public.meetings
  where id = mid and status = 'live' and started_at is not null and not private.is_unlimited(host_id)
$$;

create or replace function public.check_time_limit(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.meetings;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  select * into m from public.meetings where code = lower(btrim(p_code));
  if m.id is null then return null; end if;
  perform private.expire_meeting(m.id);
  select * into m from public.meetings where id = m.id;
  return jsonb_build_object('id', m.id, 'status', m.status, 'seconds_left', private.seconds_left(m.id), 'crowded', m.crowded_at is not null);
end $$;

-- A restarted personal room begins with an empty head count.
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
    update public.meetings set status = 'live', is_locked = false, started_at = now(), ended_at = null, crowded_at = null where id = m.id;
  end if;
  return m.code;
end $$;

-- Also ends overdue meetings that nobody is looking at (pg_cron, part of Supabase).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('azla-time-limit', '* * * * *',
      'select private.expire_meeting(id) from public.meetings where status = ''live'' and started_at <= now() - interval ''40 minutes''');
  else
    raise notice 'pg_cron is not available: idle meetings are ended on the next visit';
  end if;
exception when others then
  raise notice 'The time limit job was not scheduled: %', sqlerrm;
end $$;

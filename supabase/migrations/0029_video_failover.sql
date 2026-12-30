-- Automatic failover from LiveKit to the backup provider, for Premium organizers only.
-- Run once, after 0028. Off until an administrator turns it on. No existing rows are changed.
begin;

create table public.video_settings (
  id boolean primary key default true check (id),
  failover_enabled boolean not null default false,
  lk_limit int not null default 5000 check (lk_limit between 1 and 100000000),
  lk_reserve int not null default 100 check (lk_reserve between 0 and 100000000),
  lk_baseline int not null default 0 check (lk_baseline >= 0),
  lk_baseline_at timestamptz,
  lk_counted int not null default 0,
  lk_counted_at timestamptz not null default now(),
  samba_limit int not null default 10000 check (samba_limit between 1 and 100000000),
  samba_baseline int not null default 0 check (samba_baseline >= 0),
  samba_baseline_at timestamptz,
  samba_counted int not null default 0,
  samba_counted_at timestamptz not null default now(),
  tracking_since timestamptz not null default now()
);
insert into public.video_settings default values;

-- One authoritative state per meeting. No row means LiveKit.
create table public.video_meetings (
  meeting_id uuid primary key references public.meetings(id) on delete cascade,
  state text not null default 'LIVEKIT_ACTIVE' check (state in ('LIVEKIT_ACTIVE', 'FAILOVER_THRESHOLD_REACHED',
    'DIGITAL_SAMBA_PREPARING', 'MIGRATION_IN_PROGRESS', 'DIGITAL_SAMBA_ACTIVE', 'FAILOVER_FAILED')),
  attempts int not null default 0,
  room_id text,
  room_url text,
  changed_at timestamptz not null default now()
);
create table public.video_presence (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  user_id uuid not null,
  seen timestamptz not null default now(),
  counted_at timestamptz,
  on_backup boolean not null default false,
  primary key (meeting_id, user_id)
);
create table public.video_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  state text not null,
  meeting_id uuid
);
-- The only thing browsers may watch: "something changed, ask the server". No provider names.
create table public.video_signals (
  meeting_id uuid primary key references public.meetings(id) on delete cascade,
  version int not null default 1,
  changed_at timestamptz not null default now()
);

alter table public.video_settings enable row level security;
alter table public.video_meetings enable row level security;
alter table public.video_presence enable row level security;
alter table public.video_events enable row level security;
alter table public.video_signals enable row level security;
revoke all on public.video_settings, public.video_meetings, public.video_presence, public.video_events, public.video_signals from anon, authenticated;
grant select on public.video_signals to authenticated;
create policy video_signals_read on public.video_signals for select to authenticated using (private.is_member(meeting_id));
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.video_signals;
  end if;
end $$;

-- Estimated participant minutes this month: the administrator's figure from the provider's dashboard
-- plus what AZLA has counted since.
create function private.video_usage(p_backup boolean) returns int language sql stable security definer set search_path = '' as $$
  select case when p_backup then
      case when date_trunc('month', samba_baseline_at) = date_trunc('month', now()) then samba_baseline else 0 end
      + case when date_trunc('month', samba_counted_at) = date_trunc('month', now()) then samba_counted else 0 end
    else
      case when date_trunc('month', lk_baseline_at) = date_trunc('month', now()) then lk_baseline else 0 end
      + case when date_trunc('month', lk_counted_at) = date_trunc('month', now()) then lk_counted else 0 end
    end
  from public.video_settings
$$;

-- The LiveKit estimate is usable if the figure was entered this month, or counting covers the whole month.
create function private.video_usage_known() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(date_trunc('month', lk_baseline_at) = date_trunc('month', now()), false) or tracking_since < date_trunc('month', now())
  from public.video_settings
$$;

-- True when the remaining minutes would last five minutes or less at the present number of connections.
create function private.video_threshold() returns boolean language sql stable security definer set search_path = '' as $$
  select private.video_usage_known() and s.lk_limit - private.video_usage(false) - s.lk_reserve <=
    5 * (select count(*) from public.video_presence p join public.meetings m on m.id = p.meeting_id
         where m.status = 'live' and not p.on_backup and p.seen > now() - interval '90 seconds')
  from public.video_settings s
$$;

-- Organizer's Premium covers everyone. Meetings with publishing restrictions stay on LiveKit,
-- because those rules are not enforced on the backup provider.
create function private.video_eligible(p_meeting uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.failover_enabled and m.status = 'live' and not m.webinar and p.allow_unmute and p.allow_screen_share
      and private.has_premium(m.host_id) and private.video_usage(true) < s.samba_limit
    from public.meetings m join public.meeting_permissions p on p.meeting_id = m.id, public.video_settings s
    where m.id = p_meeting), false)
$$;

create function private.video_set_state(p_meeting uuid, p_state text) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.video_meetings set state = p_state, changed_at = now() where meeting_id = p_meeting;
  insert into public.video_events (state, meeting_id) values (p_state, p_meeting);
  insert into public.video_signals (meeting_id) values (p_meeting)
  on conflict (meeting_id) do update set version = video_signals.version + 1, changed_at = now();
end $$;

-- Ends a migration: everyone present has confirmed, or a minute has passed.
create function private.video_settle(p_meeting uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v public.video_meetings; waiting int; arrived int;
begin
  select * into v from public.video_meetings where meeting_id = p_meeting;
  if v.state is distinct from 'MIGRATION_IN_PROGRESS' then return; end if;
  select count(*) filter (where not on_backup), count(*) filter (where on_backup) into waiting, arrived
    from public.video_presence where meeting_id = p_meeting and seen > now() - interval '45 seconds';
  if arrived > 0 and (waiting = 0 or v.changed_at < now() - interval '60 seconds') then
    perform private.video_set_state(p_meeting, 'DIGITAL_SAMBA_ACTIVE');
  elsif arrived = 0 and v.changed_at < now() - interval '60 seconds' then
    -- Nobody could connect: everyone stays on LiveKit.
    perform private.video_set_state(p_meeting, 'FAILOVER_FAILED');
  end if;
end $$;

-- Sent by every connected page every few seconds. Says which connection to use, without provider names.
create function public.video_heartbeat(p_meeting uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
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
    'optimizing', v.state in ('FAILOVER_THRESHOLD_REACHED', 'DIGITAL_SAMBA_PREPARING', 'MIGRATION_IN_PROGRESS'));
end $$;

-- A participant confirms that the new connection really works.
create function public.video_joined(p_meeting uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  if private.in_maintenance() or private.is_blocked(auth.uid()) or not exists (select 1 from public.meeting_participants
      where meeting_id = p_meeting and user_id = auth.uid() and status = 'admitted') then return; end if;
  perform 1 from public.meetings where id = p_meeting for update;
  if not exists (select 1 from public.video_meetings where meeting_id = p_meeting
      and state in ('MIGRATION_IN_PROGRESS', 'DIGITAL_SAMBA_ACTIVE')) then return; end if;
  update public.video_presence set on_backup = true, seen = now() where meeting_id = p_meeting and user_id = auth.uid();
  perform private.video_settle(p_meeting);
end $$;

-- Server only. Exactly one caller gets the attempt number and creates the room. Retries at most three times.
create function public.video_claim(p_meeting uuid) returns int language plpgsql security definer set search_path = '' as $$
declare v public.video_meetings;
begin
  if private.in_maintenance() then return null; end if;
  perform 1 from public.meetings where id = p_meeting and status = 'live' for update;
  if not found then return null; end if;
  select * into v from public.video_meetings where meeting_id = p_meeting;
  if not coalesce(v.state = 'FAILOVER_THRESHOLD_REACHED'
      or (v.state = 'DIGITAL_SAMBA_PREPARING' and v.changed_at < now() - interval '30 seconds' and v.attempts < 3)
      or (v.state = 'FAILOVER_FAILED' and v.changed_at < now() - interval '60 seconds' and v.attempts < 3
          and private.video_eligible(p_meeting)), false) then return null; end if;
  update public.video_meetings set attempts = attempts + 1 where meeting_id = p_meeting;
  perform private.video_set_state(p_meeting, 'DIGITAL_SAMBA_PREPARING');
  return v.attempts + 1;
end $$;

-- Server only. The result of an attempt; a null room means it failed and LiveKit stays in use.
create function public.video_prepared(p_meeting uuid, p_attempt int, p_room text, p_url text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if private.in_maintenance() then return false; end if;
  perform 1 from public.meetings where id = p_meeting and status = 'live' for update;
  if not found or not exists (select 1 from public.video_meetings
      where meeting_id = p_meeting and state = 'DIGITAL_SAMBA_PREPARING' and attempts = p_attempt) then return false; end if;
  if p_room is null or p_url is null then
    perform private.video_set_state(p_meeting, 'FAILOVER_FAILED');
  else
    update public.video_meetings set room_id = p_room, room_url = p_url where meeting_id = p_meeting;
    update public.video_presence set on_backup = false where meeting_id = p_meeting;
    perform private.video_set_state(p_meeting, 'MIGRATION_IN_PROGRESS');
  end if;
  return true;
end $$;

-- Server only. The backup room, for issuing a token to a person the server has already checked.
create function public.video_room(p_meeting uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('room', room_id, 'url', room_url) from public.video_meetings
  where meeting_id = p_meeting and state in ('MIGRATION_IN_PROGRESS', 'DIGITAL_SAMBA_ACTIVE') and not private.in_maintenance()
$$;

create function public.admin_video_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object('enabled', failover_enabled, 'livekitLimit', lk_limit, 'reserve', lk_reserve,
      'livekitUsed', private.video_usage(false), 'usageKnown', private.video_usage_known(),
      'backupLimit', samba_limit, 'backupUsed', private.video_usage(true)) from public.video_settings)
    || jsonb_build_object('events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'state', e.state, 'title', m.title) order by e.id desc)
      from (select * from public.video_events order by id desc limit 50) e left join public.meetings m on m.id = e.meeting_id), '[]'::jsonb));
end $$;

create function public.admin_set_video(p_enabled boolean, p_lk_limit int, p_reserve int, p_backup_limit int,
  p_lk_used int default null, p_backup_used int default null, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.video_settings set failover_enabled = p_enabled, lk_limit = p_lk_limit, lk_reserve = p_reserve, samba_limit = p_backup_limit,
    lk_baseline = coalesce(p_lk_used, lk_baseline), lk_baseline_at = case when p_lk_used is null then lk_baseline_at else now() end,
    lk_counted = case when p_lk_used is null then lk_counted else 0 end,
    samba_baseline = coalesce(p_backup_used, samba_baseline), samba_baseline_at = case when p_backup_used is null then samba_baseline_at else now() end,
    samba_counted = case when p_backup_used is null then samba_counted else 0 end where id;
  perform public.record_admin_event(auth.uid(), 'video_settings_updated', 'system', 'success', p_ip, p_request,
    format('failover=%s livekit_limit=%s reserve=%s backup_limit=%s', p_enabled, p_lk_limit, p_reserve, p_backup_limit));
end $$;

-- A meeting that is started again begins on LiveKit.
create function private.video_reset() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'live' and old.status is distinct from 'live' then
    delete from public.video_meetings where meeting_id = new.id;
    delete from public.video_presence where meeting_id = new.id;
  end if;
  return new;
end $$;
create trigger meetings_video_reset after update on public.meetings for each row execute function private.video_reset();

-- Publishing restrictions cannot be switched on while people are moving to, or on, the backup provider.
create function private.video_restrict() returns trigger language plpgsql security definer set search_path = '' as $$
declare restricted boolean; m uuid;
begin
  if tg_table_name = 'meetings' then
    m := new.id; restricted := new.webinar and not old.webinar;
  else
    m := new.meeting_id; restricted := (old.allow_unmute and not new.allow_unmute) or (old.allow_screen_share and not new.allow_screen_share);
  end if;
  if restricted and exists (select 1 from public.video_meetings v join public.video_presence p using (meeting_id)
      where v.meeting_id = m and v.state in ('DIGITAL_SAMBA_PREPARING', 'MIGRATION_IN_PROGRESS', 'DIGITAL_SAMBA_ACTIVE')
        and p.seen > now() - interval '3 minutes') then
    raise exception 'video_restricted';
  end if;
  return new;
end $$;
create trigger meetings_video_restrict before update on public.meetings for each row execute function private.video_restrict();
create trigger permissions_video_restrict before update on public.meeting_permissions for each row execute function private.video_restrict();

revoke all on function private.video_usage(boolean), private.video_usage_known(), private.video_threshold(), private.video_eligible(uuid),
  private.video_set_state(uuid, text), private.video_settle(uuid), private.video_reset(), private.video_restrict() from public, anon, authenticated;
revoke all on function public.video_claim(uuid), public.video_prepared(uuid, int, text, text), public.video_room(uuid) from public, anon, authenticated;
grant execute on function public.video_claim(uuid), public.video_prepared(uuid, int, text, text), public.video_room(uuid) to service_role;
revoke all on function public.video_heartbeat(uuid), public.video_joined(uuid), public.admin_video_status(),
  public.admin_set_video(boolean, int, int, int, int, int, text, text) from public, anon;
grant execute on function public.video_heartbeat(uuid), public.video_joined(uuid), public.admin_video_status(),
  public.admin_set_video(boolean, int, int, int, int, int, text, text) to authenticated;
commit;

-- 100ms as a second video provider beside LiveKit. Off until an administrator turns it on.
-- Run once, after 0024. No existing rows are changed or removed.

create table public.hms_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  mode text not null default 'auto' check (mode in ('auto', 'livekit', 'hms')),
  threshold int not null default 80 check (threshold between 1 and 100),
  lk_limit int not null default 5000 check (lk_limit between 1 and 100000000),
  lk_baseline int not null default 0 check (lk_baseline >= 0),
  lk_baseline_at timestamptz not null default now(),
  lk_counted int not null default 0,
  lk_counted_at timestamptz not null default now(),
  hms_limit int not null default 10000 check (hms_limit between 1 and 100000000),
  hms_baseline int not null default 0 check (hms_baseline >= 0),
  hms_baseline_at timestamptz not null default now(),
  hms_counted int not null default 0,
  hms_counted_at timestamptz not null default now(),
  failures int not null default 0,
  first_failure timestamptz,
  last_failure timestamptz,
  unhealthy_until timestamptz
);
insert into public.hms_settings default values;

create table public.hms_meetings (
  meeting_id uuid primary key references public.meetings(id) on delete cascade,
  provider text not null check (provider in ('livekit', 'hms')),
  room_id text,
  updated_at timestamptz not null default now()
);
create table public.hms_presence (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  user_id uuid not null,
  seen timestamptz not null default now(),
  counted_at timestamptz not null default now() - interval '1 hour',
  primary key (meeting_id, user_id)
);
create table public.hms_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,
  meeting_id uuid
);

-- Row level security with no policy and no grants: only the functions below reach these rows.
alter table public.hms_settings enable row level security;
alter table public.hms_meetings enable row level security;
alter table public.hms_presence enable row level security;
alter table public.hms_events enable row level security;
revoke all on public.hms_settings, public.hms_meetings, public.hms_presence, public.hms_events from anon, authenticated;

-- Estimated participant minutes this month: the figure an administrator copied from the
-- provider's dashboard, plus the minutes AZLA has counted since.
create function private.lk_usage() returns int language sql stable security definer set search_path = '' as $$
  select case when date_trunc('month', lk_baseline_at) = date_trunc('month', now()) then lk_baseline else 0 end
       + case when date_trunc('month', lk_counted_at) = date_trunc('month', now()) then lk_counted else 0 end
  from public.hms_settings
$$;
create function private.hms_usage() returns int language sql stable security definer set search_path = '' as $$
  select case when date_trunc('month', hms_baseline_at) = date_trunc('month', now()) then hms_baseline else 0 end
       + case when date_trunc('month', hms_counted_at) = date_trunc('month', now()) then hms_counted else 0 end
  from public.hms_settings
$$;
-- AZLA's publishing rules are not enforced on 100ms, so restricted meetings stay on LiveKit.
create function private.hms_eligible(p_meeting uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select not m.webinar and p.allow_unmute and p.allow_screen_share
    from public.meetings m join public.meeting_permissions p on p.meeting_id = m.id where m.id = p_meeting), false)
$$;
-- Someone was given a token or was connected in the last three minutes.
create function private.hms_in_use(p_meeting uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.hms_meetings where meeting_id = p_meeting and updated_at > now() - interval '3 minutes')
      or exists (select 1 from public.hms_presence where meeting_id = p_meeting and seen > now() - interval '3 minutes')
$$;

-- Server only. All of a meeting shares one provider, and it is never changed while in use.
create function public.hms_choose(p_meeting uuid, p_ready boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.hms_settings; v public.hms_meetings; pick text := 'livekit';
begin
  perform 1 from public.meetings where id = p_meeting for update;
  select * into s from public.hms_settings;
  select * into v from public.hms_meetings where meeting_id = p_meeting;
  if v.meeting_id is not null and private.hms_in_use(p_meeting) then
    return jsonb_build_object('provider', v.provider, 'room', v.room_id);
  end if;
  if s.enabled and p_ready and private.hms_eligible(p_meeting) and private.hms_usage() < s.hms_limit
     and (s.mode = 'hms' or (s.mode = 'auto'
       and (private.lk_usage()::bigint * 100 >= s.lk_limit::bigint * s.threshold or coalesce(s.unhealthy_until > now(), false)))) then
    pick := 'hms';
  end if;
  insert into public.hms_meetings (meeting_id, provider) values (p_meeting, pick)
  on conflict (meeting_id) do update set provider = pick, updated_at = now()
  returning * into v;
  if pick = 'hms' then insert into public.hms_events (kind, meeting_id) values ('routed', p_meeting); end if;
  return jsonb_build_object('provider', v.provider, 'room', v.room_id);
end $$;

-- Server only. Remembers the 100ms room of a meeting.
create function public.hms_set_room(p_meeting uuid, p_room text) returns void language sql security definer set search_path = '' as $$
  update public.hms_meetings set room_id = p_room where meeting_id = p_meeting and provider = 'hms'
$$;

-- Server only. The participant limit for 100ms meetings; same rule as for LiveKit.
create function public.hms_seat(p_meeting uuid, p_user uuid, p_capacity int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare host uuid; others int; host_here boolean;
begin
  perform 1 from public.meetings where id = p_meeting for update;
  select user_id into host from public.meeting_participants where meeting_id = p_meeting and role = 'host' limit 1;
  select count(*), coalesce(bool_or(user_id = host), false) into others, host_here
    from public.hms_presence where meeting_id = p_meeting and user_id <> p_user and seen > now() - interval '2 minutes';
  if others + (case when host is null or p_user = host or host_here then 0 else 1 end) >= p_capacity then return false; end if;
  insert into public.hms_presence (meeting_id, user_id) values (p_meeting, p_user)
  on conflict (meeting_id, user_id) do update set seen = now();
  return true;
end $$;

-- Server only. Room ids for closing: one meeting, or every live meeting when p_meeting is null.
create function public.hms_rooms(p_meeting uuid default null) returns setof text language sql stable security definer set search_path = '' as $$
  select v.room_id from public.hms_meetings v join public.meetings m on m.id = v.meeting_id
  where v.provider = 'hms' and v.room_id is not null
    and case when p_meeting is null then m.status = 'live' else v.meeting_id = p_meeting end
$$;

-- Server only. Three failures, at least 30 seconds apart and within five minutes, mark LiveKit
-- unavailable for fifteen minutes, so a short network blip does not switch providers.
create function public.hms_livekit_failed() returns void language plpgsql security definer set search_path = '' as $$
declare s public.hms_settings; n int;
begin
  select * into s from public.hms_settings for update;
  if not s.enabled or s.last_failure > now() - interval '30 seconds' then return; end if;
  n := case when s.first_failure > now() - interval '5 minutes' then s.failures + 1 else 1 end;
  update public.hms_settings set failures = n, last_failure = now(),
    first_failure = case when n = 1 then now() else first_failure end,
    unhealthy_until = case when n >= 3 then now() + interval '15 minutes' else unhealthy_until end where id;
  if n = 3 then insert into public.hms_events (kind) values ('livekit_unavailable'); end if;
end $$;

-- Sent by a connected page about once a minute. Counts at most one minute per person per minute.
create function public.hms_heartbeat(p_meeting uuid) returns void language plpgsql security definer set search_path = '' as $$
declare due boolean;
begin
  if not exists (select 1 from public.meeting_participants p join public.meetings m on m.id = p.meeting_id
      where p.meeting_id = p_meeting and p.user_id = auth.uid() and p.status = 'admitted' and m.status = 'live')
     or private.is_blocked(auth.uid()) then return; end if;
  select coalesce((select counted_at < now() - interval '55 seconds' from public.hms_presence
    where meeting_id = p_meeting and user_id = auth.uid()), true) into due;
  insert into public.hms_presence (meeting_id, user_id, counted_at) values (p_meeting, auth.uid(), now())
  on conflict (meeting_id, user_id) do update set seen = now(),
    counted_at = case when due then now() else hms_presence.counted_at end;
  if not due then return; end if;
  if exists (select 1 from public.hms_meetings where meeting_id = p_meeting and provider = 'hms') then
    update public.hms_settings set
      hms_counted = case when date_trunc('month', hms_counted_at) = date_trunc('month', now()) then hms_counted + 1 else 1 end,
      hms_counted_at = now() where id;
  else
    update public.hms_settings set
      lk_counted = case when date_trunc('month', lk_counted_at) = date_trunc('month', now()) then lk_counted + 1 else 1 end,
      lk_counted_at = now() where id;
  end if;
end $$;

revoke all on function public.hms_choose(uuid, boolean), public.hms_set_room(uuid, text), public.hms_seat(uuid, uuid, int),
  public.hms_rooms(uuid), public.hms_livekit_failed() from public, anon, authenticated;
grant execute on function public.hms_choose(uuid, boolean), public.hms_set_room(uuid, text), public.hms_seat(uuid, uuid, int),
  public.hms_rooms(uuid), public.hms_livekit_failed() to service_role;

-- Publishing restrictions cannot be turned on while a meeting is being held on 100ms.
create function private.hms_restrict() returns trigger language plpgsql security definer set search_path = '' as $$
declare restricted boolean; m uuid;
begin
  if tg_table_name = 'meetings' then
    m := new.id; restricted := new.webinar and not old.webinar;
  else
    m := new.meeting_id; restricted := (old.allow_unmute and not new.allow_unmute) or (old.allow_screen_share and not new.allow_screen_share);
  end if;
  if restricted and exists (select 1 from public.hms_meetings where meeting_id = m and provider = 'hms') then
    if private.hms_in_use(m) then raise exception 'video_restricted'; end if;
    delete from public.hms_meetings where meeting_id = m;
  end if;
  return new;
end $$;
create trigger meetings_hms_restrict before update on public.meetings for each row execute function private.hms_restrict();
create trigger permissions_hms_restrict before update on public.meeting_permissions for each row execute function private.hms_restrict();

-- A meeting that is started again chooses afresh.
create function private.hms_reset() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'live' and old.status is distinct from 'live' then
    delete from public.hms_meetings where meeting_id = new.id;
    delete from public.hms_presence where meeting_id = new.id;
  end if;
  return new;
end $$;
create trigger meetings_hms_reset after update on public.meetings for each row execute function private.hms_reset();

create function public.admin_video_providers() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object('enabled', enabled, 'mode', mode, 'threshold', threshold,
      'livekitLimit', lk_limit, 'livekitUsed', private.lk_usage(), 'hmsLimit', hms_limit, 'hmsUsed', private.hms_usage(),
      'unavailable', coalesce(unhealthy_until > now(), false)) from public.hms_settings)
    || jsonb_build_object(
      'active', (select jsonb_build_object('livekit', count(*) filter (where v.provider is distinct from 'hms'), 'hms', count(*) filter (where v.provider = 'hms'))
                 from public.meetings m left join public.hms_meetings v on v.meeting_id = m.id where m.status = 'live'),
      'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'kind', e.kind, 'title', m.title) order by e.id desc)
                 from (select * from public.hms_events order by id desc limit 50) e left join public.meetings m on m.id = e.meeting_id), '[]'::jsonb));
end $$;

create function public.admin_set_video_providers(p_enabled boolean, p_mode text, p_threshold int, p_lk_limit int, p_hms_limit int,
  p_lk_used int default null, p_hms_used int default null, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.hms_settings set enabled = p_enabled, mode = p_mode, threshold = p_threshold, lk_limit = p_lk_limit, hms_limit = p_hms_limit,
    failures = 0, first_failure = null, last_failure = null, unhealthy_until = null,
    -- A new figure from a provider's dashboard replaces the estimate so far.
    lk_baseline = coalesce(p_lk_used, lk_baseline), lk_baseline_at = case when p_lk_used is null then lk_baseline_at else now() end,
    lk_counted = case when p_lk_used is null then lk_counted else 0 end,
    hms_baseline = coalesce(p_hms_used, hms_baseline), hms_baseline_at = case when p_hms_used is null then hms_baseline_at else now() end,
    hms_counted = case when p_hms_used is null then hms_counted else 0 end where id;
  perform public.record_admin_event(auth.uid(), 'video_settings_updated', 'system', 'success', p_ip, p_request,
    format('100ms=%s mode=%s threshold=%s livekit_limit=%s 100ms_limit=%s', p_enabled, p_mode, p_threshold, p_lk_limit, p_hms_limit));
end $$;

revoke all on function public.hms_heartbeat(uuid), public.admin_video_providers(),
  public.admin_set_video_providers(boolean, text, int, int, int, int, int, text, text) from public, anon;
grant execute on function public.hms_heartbeat(uuid), public.admin_video_providers(),
  public.admin_set_video_providers(boolean, text, int, int, int, int, int, text, text) to authenticated;
revoke all on function private.lk_usage(), private.hms_usage(), private.hms_eligible(uuid), private.hms_in_use(uuid),
  private.hms_restrict(), private.hms_reset() from public, anon, authenticated;

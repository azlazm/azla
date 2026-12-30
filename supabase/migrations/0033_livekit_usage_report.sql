-- LiveKit usage report for administrators, built from LiveKit's webhooks.
-- Run once, after 0032. Adds three tables and two functions. Nothing that exists is changed,
-- and automatic failover does not read any of it. No names or account ids are stored.
begin;

create table public.lk_events (
  id text primary key check (length(id) between 1 and 100),
  type text not null,
  at timestamptz not null,
  received_at timestamptz not null default now()
);
create table public.lk_rooms (
  sid text primary key check (length(sid) between 1 and 100),
  started_at timestamptz not null,
  ended_at timestamptz
);
create table public.lk_sessions (
  sid text primary key check (length(sid) between 1 and 100),
  room_sid text not null references public.lk_rooms(sid) on delete cascade,
  -- A one-way fingerprint, only to count a person once per meeting.
  person text not null,
  joined_at timestamptz not null,
  left_at timestamptz
);
create index lk_sessions_room on public.lk_sessions (room_sid);
create index lk_sessions_joined on public.lk_sessions (joined_at);

alter table public.lk_events enable row level security;
alter table public.lk_rooms enable row level security;
alter table public.lk_sessions enable row level security;
revoke all on public.lk_events, public.lk_rooms, public.lk_sessions from anon, authenticated;

-- Server only, after the signature was verified. One transaction: a failure records nothing,
-- so LiveKit's retry is processed. Returns false for an event already handled.
create function public.lk_record(p_id text, p_type text, p_at timestamptz, p_room text default null, p_room_started timestamptz default null,
  p_participant text default null, p_identity text default null, p_joined timestamptz default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare ended timestamptz; gone boolean := p_type in ('participant_left', 'participant_connection_aborted');
begin
  insert into public.lk_events (id, type, at) values (p_id, p_type, p_at) on conflict (id) do nothing;
  if not found then return false; end if;
  if p_room is null then return true; end if;

  insert into public.lk_rooms (sid, started_at) values (p_room, coalesce(p_room_started, p_at))
  on conflict (sid) do update set started_at = least(lk_rooms.started_at, excluded.started_at);

  if p_type = 'room_finished' then
    update public.lk_rooms set ended_at = p_at where sid = p_room;
    update public.lk_sessions set left_at = greatest(joined_at, p_at) where room_sid = p_room and left_at is null;
  end if;

  if p_participant is null or p_type not in ('participant_joined', 'participant_left', 'participant_connection_aborted') then return true; end if;
  -- A connection that failed before it was ever established used no minutes.
  if p_type = 'participant_connection_aborted' and not exists (select 1 from public.lk_sessions where sid = p_participant) then return true; end if;
  select ended_at into ended from public.lk_rooms where sid = p_room;
  insert into public.lk_sessions as s (sid, room_sid, person, joined_at, left_at)
  values (p_participant, p_room, md5(p_room || coalesce(p_identity, p_participant)), coalesce(p_joined, p_at), case when gone then p_at else ended end)
  -- Events may arrive in any order.
  on conflict (sid) do update set joined_at = least(s.joined_at, excluded.joined_at),
    left_at = case when gone then least(coalesce(s.left_at, p_at), p_at) else s.left_at end;
  return true;
end $$;

-- Minutes are counted per participant connection and rounded up, in UTC like LiveKit's billing month.
create function public.admin_livekit_usage() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  month_start timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  s public.video_settings; baseline int; baseline_at timestamptz; activated timestamptz; last_event timestamptz;
  after_baseline int; result jsonb;
begin
  perform private.require_admin();
  select * into s from public.video_settings;
  -- Read only: the figure the administrator confirmed for this month, and the configured limit.
  if s.lk_baseline_at >= month_start then baseline := s.lk_baseline; baseline_at := s.lk_baseline_at; end if;
  select min(received_at), max(received_at) into activated, last_event from public.lk_events;

  with closed as (
    -- A connection with no leaving event is counted while recent; after six hours it is set aside.
    select joined_at, coalesce(left_at, case when joined_at > now() - interval '6 hours' then now() end) as ends from public.lk_sessions
  ), used as (
    select joined_at at time zone 'utc' as a, greatest(ends, joined_at) at time zone 'utc' as b from closed where ends is not null
  ), days as (
    select d as day, ceil(extract(epoch from least(b, d + interval '1 day') - greatest(a, d)) / 60)::int as minutes
    from used, generate_series(date_trunc('day', a), date_trunc('day', b), interval '1 day') d
  )
  select jsonb_build_object(
    'monthMinutes', coalesce((select sum(minutes) from days where day >= month_start at time zone 'utc'), 0),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', to_char(day, 'YYYY-MM-DD'), 'minutes', m) order by day desc)
      from (select day, sum(minutes) m from days where day > (now() at time zone 'utc') - interval '31 days' group by day having sum(minutes) > 0) x), '[]'::jsonb),
    'monthly', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(mo, 'YYYY-MM'), 'minutes', m) order by mo desc)
      from (select date_trunc('month', day) mo, sum(minutes) m from days group by 1 having sum(minutes) > 0 order by 1 desc limit 12) y), '[]'::jsonb))
  into result;

  select coalesce(sum(ceil(extract(epoch from ends - greatest(joined_at, baseline_at, month_start)) / 60)), 0)::int into after_baseline
  from (select joined_at, coalesce(left_at, case when joined_at > now() - interval '6 hours' then now() end) as ends from public.lk_sessions) q
  where baseline_at is not null and ends > greatest(joined_at, baseline_at, month_start);

  return result || (
    with meetings as (
      select r.sid, count(distinct p.person) as people,
        extract(epoch from max(coalesce(p.left_at, case when p.joined_at > now() - interval '6 hours' then now() else p.joined_at end)) - min(p.joined_at)) as seconds
      from public.lk_rooms r join public.lk_sessions p on p.room_sid = r.sid
      where r.started_at >= month_start group by r.sid
    )
    select jsonb_build_object('sessions', count(*), 'totalSeconds', coalesce(round(sum(seconds)), 0),
      'averageSeconds', coalesce(round(avg(seconds)), 0), 'averagePeople', coalesce(round(avg(people), 1), 0)) from meetings
  ) || jsonb_build_object('limit', s.lk_limit, 'baseline', baseline, 'baselineAt', baseline_at, 'afterBaseline', after_baseline,
    'activatedAt', activated, 'lastEventAt', last_event, 'coversMonth', coalesce(activated < month_start, false),
    'incomplete', (select count(*) from public.lk_sessions where left_at is null and joined_at <= now() - interval '6 hours' and joined_at >= month_start));
end $$;

revoke all on function public.lk_record(text, text, timestamptz, text, timestamptz, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.lk_record(text, text, timestamptz, text, timestamptz, text, text, timestamptz) to service_role;
revoke all on function public.admin_livekit_usage() from public, anon;
grant execute on function public.admin_livekit_usage() to authenticated;
commit;

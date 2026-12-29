-- Notification center, user invitations, meeting moderation, reports and analytics.
-- Run once, after 0018. Adds only; no existing rows are changed or removed.

-- 1. Notifications (the table exists since 0001). read_at is the read flag, kind is the type.
--    System notifications store kind + payload and are translated when shown.
--    title and message hold text written by an administrator (announcements).
alter table public.notifications
  add column title text check (char_length(title) <= 120),
  add column message text check (char_length(message) <= 1000),
  add column link text check (link ~ '^/[A-Za-z0-9_-][A-Za-z0-9_/?=&.-]*$'),
  add column dedupe_key text;
create unique index notifications_once on public.notifications (user_id, dedupe_key);
create index notifications_unread_idx on public.notifications (user_id, created_at desc) where read_at is null;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

-- The only way a system notification is created. No client role may call it.
create function private.notify(p_user uuid, p_kind text, p_dedupe text, p_link text, p_payload jsonb default '{}',
  p_title text default null, p_message text default null) returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, dedupe_key, link, payload, title, message)
  select p.id, p_kind, p_dedupe, p_link, coalesce(p_payload, '{}'::jsonb), p_title, p_message
  from public.profiles p where p.id = p_user
  on conflict (user_id, dedupe_key) do nothing
$$;

-- 2. Reminders, 15 minutes before the start. starts_at is timestamptz, so time zones do not matter here.
create function private.send_meeting_reminders() returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.notifications (user_id, kind, dedupe_key, link, payload)
  select who.user_id, 'meeting_reminder', 'reminder:' || m.id || ':' || extract(epoch from s.starts_at)::bigint,
    '/m/' || m.code, jsonb_build_object('title', m.title, 'starts_at', s.starts_at)
  from public.meetings m
  join public.meeting_schedules s on s.meeting_id = m.id
  join lateral (
    select m.host_id as user_id
    union select p.user_id from public.meeting_participants p where p.meeting_id = m.id and p.status in ('admitted', 'waiting')
    union select u.id from public.meeting_invitations i join auth.users u on lower(u.email) = i.email
      where i.meeting_id = m.id and i.revoked_at is null and u.email_confirmed_at is not null
  ) who on true
  where m.status in ('scheduled', 'live') and m.deleted_at is null
    and s.starts_at > now() and s.starts_at <= now() + interval '15 minutes'
    and not private.is_blocked(who.user_id)
    and exists (select 1 from public.profiles where id = who.user_id)
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- 3. Payment decisions: one notification per status change, whatever code path changes it.
create function private.notify_payment() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'pending' and new.status in ('approved', 'rejected') then
    perform private.notify(new.user_id, 'payment_' || new.status, 'payment:' || new.id || ':' || new.status,
      '/premium/history', jsonb_build_object('plan', new.plan_id, 'amount', new.amount_minor));
  end if;
  return new;
end $$;
create trigger payments_notify after update of status on public.premium_transactions
  for each row execute function private.notify_payment();

-- 4. Invite a registered user by email. The answer is the same whether or not the account exists.
create function public.invite_user(p_meeting uuid, p_email text) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); mail text := lower(btrim(coalesce(p_email, ''))); i public.meeting_invitations; m public.meetings; target uuid;
begin
  perform private.require_open_moderator(p_meeting);
  if char_length(mail) > 254 or mail !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'bad_email'; end if;
  perform pg_advisory_xact_lock(hashtext('invite:' || uid::text));
  if (select count(*) from public.meeting_invitations where invited_by = uid and email is not null and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited';
  end if;
  select * into i from public.meeting_invitations where meeting_id = p_meeting and email = mail;
  if i.id is null or i.revoked_at is not null then
    if (select count(*) from public.meeting_invitations where meeting_id = p_meeting and revoked_at is null) >= 50 then raise exception 'too_many'; end if;
    insert into public.meeting_invitations (meeting_id, invited_by, email, code, label)
    values (p_meeting, uid, mail, encode(extensions.gen_random_bytes(16), 'hex'), left(mail, 60))
    on conflict (meeting_id, email) do update set revoked_at = null, code = excluded.code, invited_by = excluded.invited_by
    returning * into i;
  end if;
  select * into m from public.meetings where id = p_meeting;
  select id into target from auth.users where lower(email) = mail and email_confirmed_at is not null;
  if target is not null and target <> uid and not private.is_blocked(target) then
    perform private.notify(target, 'meeting_invite', 'invite:' || i.code, '/i/' || i.code,
      jsonb_build_object('title', m.title, 'host', (select display_name from public.profiles where id = m.host_id)));
  end if;
end $$;

-- Same as 0011, plus: a link made for one email address works only for that account.
create or replace function public.redeem_invite(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); i public.meeting_invitations; m public.meetings; st public.admission_status; used boolean;
begin
  if uid is null or private.is_blocked(uid) then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text));
  delete from private.join_attempts where user_id = uid and at < now() - interval '5 minutes';
  if (select count(*) from private.join_attempts where user_id = uid) >= 10 then return jsonb_build_object('result', 'rate_limited'); end if;
  select * into i from public.meeting_invitations where code = p_code for update;
  if i.id is null or (i.email is not null
      and not exists (select 1 from auth.users where id = uid and lower(email) = i.email and email_confirmed_at is not null)) then
    insert into private.join_attempts (user_id) values (uid);
    return jsonb_build_object('result', 'not_found');
  end if;
  select * into m from public.meetings where id = i.meeting_id;
  if i.revoked_at is not null then return jsonb_build_object('result', 'revoked'); end if;
  if i.expires_at <= now() then return jsonb_build_object('result', 'expired'); end if;
  if m.status in ('ended', 'cancelled') then return jsonb_build_object('result', 'ended'); end if;
  select status into st from public.meeting_participants where meeting_id = m.id and user_id = uid;
  if st is not null then return jsonb_build_object('result', st, 'code', m.code); end if;
  if m.is_locked then return jsonb_build_object('result', 'locked'); end if;
  used := exists (select 1 from public.meeting_invite_uses where invite_id = i.id and user_id = uid);
  if not used then
    if i.uses >= i.max_uses then return jsonb_build_object('result', 'used_up'); end if;
    insert into public.meeting_invite_uses (invite_id, user_id) values (i.id, uid);
    update public.meeting_invitations set uses = uses + 1 where id = i.id;
  end if;
  st := case when m.waiting_room or i.needs_approval then 'waiting' else 'admitted' end;
  insert into public.meeting_participants (meeting_id, user_id, status, joined_at)
  values (m.id, uid, st, case when st = 'admitted' then now() end);
  return jsonb_build_object('result', st, 'code', m.code);
end $$;

-- 5. Announcements
create table public.announcements (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 3 and 120),
  message text not null check (char_length(message) between 3 and 1000),
  link text,
  audience text not null check (audience in ('all', 'premium')),
  recipients int not null default 0,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
revoke all on public.announcements from anon, authenticated;

create function public.admin_publish_announcement(p_title text, p_message text, p_link text default null, p_audience text default 'all',
  p_ip text default null, p_request text default null) returns int language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t text := btrim(coalesce(p_title, '')); msg text := btrim(coalesce(p_message, ''));
  l text := nullif(btrim(coalesce(p_link, '')), ''); aid bigint; n int;
begin
  perform private.require_admin();
  if char_length(t) not between 3 and 120 or char_length(msg) not between 3 and 1000 or p_audience not in ('all', 'premium')
     or l !~ '^/[A-Za-z0-9_-][A-Za-z0-9_/?=&.-]*$' then raise exception 'bad_value'; end if;
  perform pg_advisory_xact_lock(hashtext('announcement'));
  if exists (select 1 from public.announcements where title = t and message = msg and audience = p_audience and created_at > now() - interval '10 minutes') then
    raise exception 'duplicate';
  end if;
  insert into public.announcements (title, message, link, audience, created_by) values (t, msg, l, p_audience, uid) returning id into aid;
  insert into public.notifications (user_id, kind, dedupe_key, link, title, message)
  select p.id, 'announcement', 'announcement:' || aid, l, t, msg from public.profiles p
  where not private.is_blocked(p.id) and (p_audience = 'all' or private.has_premium(p.id));
  get diagnostics n = row_count;
  update public.announcements set recipients = n where id = aid;
  perform public.record_admin_event(uid, 'announcement_published', aid::text, 'success', p_ip, p_request, t);
  return n;
end $$;

create function public.admin_announcements() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(to_jsonb(a) - 'created_by' order by a.id desc) from
    (select * from public.announcements order by id desc limit 20) a), '[]'::jsonb);
end $$;

-- 6. Meeting management. Ending and cancelling never change meeting codes and never delete rows.
create index meetings_created_idx on public.meetings (created_at desc);

create function public.admin_meetings(p_search text default '', p_status public.meeting_status default null,
  p_sort text default 'newest', p_page int default 1) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(btrim(coalesce(p_search, ''))); result jsonb; page int := greatest(coalesce(p_page, 1), 1);
begin
  perform private.require_admin();
  with found as (
    select m.id, m.title, m.code, m.status, m.waiting_room, m.created_at, m.started_at, m.ended_at, s.starts_at,
      p.display_name as host, u.email as host_email
    from public.meetings m
    join public.profiles p on p.id = m.host_id
    left join auth.users u on u.id = m.host_id
    left join public.meeting_schedules s on s.meeting_id = m.id
    where m.deleted_at is null and (p_status is null or m.status = p_status)
      and (q = '' or position(q in lower(m.title)) > 0 or position(q in lower(m.code)) > 0
        or position(q in lower(p.display_name)) > 0 or position(q in lower(coalesce(u.email, ''))) > 0)
  ), ordered as (
    select f.*, row_number() over (order by
      case when p_sort = 'status' then case f.status when 'live' then 1 when 'scheduled' then 2 when 'ended' then 3 else 4 end end,
      case when p_sort = 'oldest' then f.created_at end asc,
      case when p_sort = 'start' then f.starts_at end desc nulls last,
      f.created_at desc, f.id) as n
    from found f
  )
  select jsonb_build_object('total', (select count(*) from found), 'rows', coalesce((
    select jsonb_agg(to_jsonb(o) - 'n' || jsonb_build_object('participants',
        (select count(*) from public.meeting_participants mp where mp.meeting_id = o.id and mp.joined_at is not null)) order by o.n)
    from ordered o where o.n > (page - 1) * 20 and o.n <= page * 20), '[]'::jsonb))
  into result;
  return result;
end $$;

create function public.admin_meeting(p_meeting uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform private.require_admin();
  select jsonb_build_object('id', m.id, 'title', m.title, 'code', m.code, 'status', m.status, 'waiting_room', m.waiting_room,
    'locked', m.is_locked, 'created_at', m.created_at, 'started_at', m.started_at, 'ended_at', m.ended_at, 'starts_at', s.starts_at,
    'host', p.display_name, 'host_email', u.email,
    'people', coalesce((select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'name', px.display_name, 'role', x.role,
        'status', x.status, 'joined_at', x.joined_at, 'left_at', x.left_at) order by x.created_at)
      from (select * from public.meeting_participants where meeting_id = m.id order by created_at limit 500) x
      join public.profiles px on px.id = x.user_id), '[]'::jsonb))
  into result
  from public.meetings m join public.profiles p on p.id = m.host_id
  left join auth.users u on u.id = m.host_id
  left join public.meeting_schedules s on s.meeting_id = m.id
  where m.id = p_meeting and m.deleted_at is null;
  return result;
end $$;

-- p_action: 'end' for a live meeting, 'cancel' for a scheduled one.
create function public.admin_close_meeting(p_meeting uuid, p_action text, p_reason text, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); note text := left(btrim(coalesce(p_reason, '')), 500); m public.meetings; kind text;
begin
  perform private.require_admin();
  if char_length(note) < 3 then raise exception 'reason_required'; end if;
  if p_action is null or p_action not in ('end', 'cancel') then raise exception 'bad_value'; end if;
  select * into m from public.meetings where id = p_meeting and deleted_at is null for update;
  if m.id is null then raise exception 'not_found'; end if;
  if m.status <> (case p_action when 'end' then 'live' else 'scheduled' end)::public.meeting_status then raise exception 'wrong_status'; end if;
  kind := case p_action when 'end' then 'meeting_force_ended' else 'meeting_cancelled' end;
  update public.meetings set status = case p_action when 'end' then 'ended' else 'cancelled' end::public.meeting_status, ended_at = now()
  where id = m.id;
  perform private.notify(x.user_id, kind, kind || ':' || m.id || ':' || extract(epoch from now())::bigint, '/app/history',
      jsonb_build_object('title', m.title))
    from (select m.host_id as user_id union select user_id from public.meeting_participants where meeting_id = m.id and status in ('admitted', 'waiting')) x;
  update public.meeting_participants set left_at = now() where meeting_id = m.id and left_at is null and status = 'admitted';
  update public.meeting_participants set status = 'rejected' where meeting_id = m.id and status = 'waiting';
  perform public.record_admin_event(uid, kind, m.id::text, 'success', p_ip, p_request, note);
end $$;

-- 7. User reports
create table public.user_reports (
  id bigint generated always as identity primary key,
  reporter_user_id uuid not null,       -- no foreign keys: reports outlive accounts
  reported_user_id uuid,
  meeting_id uuid references public.meetings (id) on delete set null,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'impersonation', 'other')),
  description text not null check (char_length(description) between 10 and 1000),
  status text not null default 'pending' check (status in ('pending', 'resolved', 'dismissed')),
  admin_notes text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index user_reports_status_idx on public.user_reports (status, id desc);
create index user_reports_reporter_idx on public.user_reports (reporter_user_id, created_at desc);
alter table public.user_reports enable row level security;
revoke all on public.user_reports from anon, authenticated;

create function public.submit_report(p_meeting uuid, p_user uuid, p_reason text, p_description text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); note text := left(btrim(coalesce(p_description, '')), 1000);
begin
  if uid is null or not private.is_member(p_meeting) then raise insufficient_privilege; end if;
  if char_length(note) < 10 or p_reason is null or p_reason not in ('spam', 'harassment', 'inappropriate', 'impersonation', 'other') then
    raise exception 'bad_value';
  end if;
  if p_user is not null and (p_user = uid or not exists (select 1 from public.meeting_participants where meeting_id = p_meeting and user_id = p_user)) then
    raise exception 'bad_value';
  end if;
  perform pg_advisory_xact_lock(hashtext('report:' || uid::text));
  if (select count(*) from public.user_reports where reporter_user_id = uid and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'rate_limited';
  end if;
  insert into public.user_reports (reporter_user_id, reported_user_id, meeting_id, reason, description)
  values (uid, p_user, p_meeting, p_reason, note);
end $$;

create function public.admin_reports(p_status text default 'pending', p_page int default 1) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare page int := greatest(coalesce(p_page, 1), 1);
begin
  perform private.require_admin();
  return jsonb_build_object(
    'total', (select count(*) from public.user_reports where p_status is null or status = p_status),
    'rows', coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
      select r.id, r.reason, r.description, r.status, r.admin_notes, r.reviewed_at, r.created_at, r.meeting_id, r.reported_user_id,
        a.display_name as reporter, b.display_name as reported, c.display_name as reviewer, m.title as meeting
      from public.user_reports r
      left join public.profiles a on a.id = r.reporter_user_id
      left join public.profiles b on b.id = r.reported_user_id
      left join public.profiles c on c.id = r.reviewed_by
      left join public.meetings m on m.id = r.meeting_id
      where p_status is null or r.status = p_status
      order by r.id desc limit 20 offset (page - 1) * 20) x), '[]'::jsonb));
end $$;

create function public.admin_review_report(p_id bigint, p_status text, p_notes text, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); note text := left(btrim(coalesce(p_notes, '')), 1000);
begin
  perform private.require_admin();
  if p_status is null or p_status not in ('pending', 'resolved', 'dismissed') then raise exception 'bad_value'; end if;
  if char_length(note) < 3 then raise exception 'reason_required'; end if;
  update public.user_reports set status = p_status, admin_notes = note, reviewed_by = uid, reviewed_at = now()
  where id = p_id and reported_user_id is distinct from uid;
  if not found then raise exception 'not_found'; end if;
  perform public.record_admin_event(uid, 'report_reviewed', p_id::text, 'success', p_ip, p_request, p_status);
end $$;

-- 8. Analytics. One reporting time zone for every date boundary.
create function private.report_tz() returns text language sql immutable set search_path = '' as $$ select 'Asia/Makassar'::text $$;

create function public.admin_analytics(p_period text default 'day') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tz text := private.report_tz(); unit text; step interval; points int; last timestamp; cur text; result jsonb;
begin
  perform private.require_admin();
  unit := case when p_period in ('week', 'month') then p_period else 'day' end;
  step := case unit when 'day' then interval '1 day' when 'week' then interval '1 week' else interval '1 month' end;
  points := case unit when 'day' then 30 else 12 end;
  last := date_trunc(unit, now() at time zone tz);
  select currency into cur from public.premium_transactions where status = 'approved' group by currency order by count(*) desc limit 1;
  cur := coalesce(cur, 'IDR');
  with buckets as (
    select b as local_from, b at time zone tz as from_at, (b + step) at time zone tz as to_at
    from generate_series(last - step * (points - 1), last, step) b
  )
  select jsonb_build_object('tz', tz, 'period', unit, 'currency', cur,
    'users', (select count(*) from auth.users),
    'premium', (select count(*) from public.profiles where private.has_premium(id)),
    'approved', (select count(*) from public.premium_transactions where status = 'approved'),
    'revenue', coalesce((select jsonb_agg(jsonb_build_object('currency', currency, 'amount', amount) order by currency)
      from (select currency, sum(amount_minor) as amount from public.premium_transactions where status = 'approved' group by currency) r), '[]'::jsonb),
    'today', (select count(*) from public.meetings where created_at >= date_trunc('day', now() at time zone tz) at time zone tz),
    'week', (select count(*) from public.meetings where created_at >= date_trunc('week', now() at time zone tz) at time zone tz),
    'month', (select count(*) from public.meetings where created_at >= date_trunc('month', now() at time zone tz) at time zone tz),
    'series', (select jsonb_agg(jsonb_build_object('from', to_char(local_from, 'YYYY-MM-DD'),
      'meetings', (select count(*) from public.meetings where created_at >= from_at and created_at < to_at),
      'users', (select count(*) from auth.users where created_at >= from_at and created_at < to_at),
      'premium', (select count(*) from public.premium_entitlements where created_at >= from_at and created_at < to_at),
      'revenue', (select coalesce(sum(amount_minor), 0) from public.premium_transactions
        where status = 'approved' and currency = cur and reviewed_at >= from_at and reviewed_at < to_at)
    ) order by local_from) from buckets))
  into result;
  return result;
end $$;

-- 9. CSV data. Dates are inclusive, in the reporting time zone. Every export is written to the audit log.
create function public.admin_export(p_type text, p_from date, p_to date, p_ip text default null, p_request text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare tz text := private.report_tz(); a timestamptz; b timestamptz; result jsonb; n bigint;
begin
  if p_type = 'payments' then perform private.require_super(); else perform private.require_admin(); end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 3660 then raise exception 'bad_value'; end if;
  a := p_from::timestamp at time zone tz;
  b := (p_to + 1)::timestamp at time zone tz;
  if p_type = 'payments' then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb), count(*) into result, n from (
      select t.id, to_char(t.reviewed_at at time zone tz, 'YYYY-MM-DD HH24:MI') as approved_at, u.email, t.plan_id as plan,
        t.amount_minor as amount, t.currency
      from public.premium_transactions t left join auth.users u on u.id = t.user_id
      where t.status = 'approved' and t.reviewed_at >= a and t.reviewed_at < b order by t.id limit 20001) x;
  elsif p_type = 'meetings' then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]'::jsonb), count(*) into result, n from (
      select to_char(m.created_at at time zone tz, 'YYYY-MM-DD HH24:MI') as created_at, m.status,
        to_char(m.started_at at time zone tz, 'YYYY-MM-DD HH24:MI') as started_at,
        round(extract(epoch from (m.ended_at - m.started_at)) / 60)::int as minutes,
        (select count(*) from public.meeting_participants mp where mp.meeting_id = m.id and mp.joined_at is not null) as participants
      from public.meetings m where m.created_at >= a and m.created_at < b order by m.created_at limit 20001) x;
  elsif p_type = 'users' then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.registered_at), '[]'::jsonb), count(*) into result, n from (
      select u.id, to_char(u.created_at at time zone tz, 'YYYY-MM-DD HH24:MI') as registered_at,
        private.current_state(u.id) as state, private.has_premium(u.id) as premium,
        (select count(*) from public.meetings m where m.host_id = u.id) as meetings_hosted
      from auth.users u where u.created_at >= a and u.created_at < b order by u.created_at limit 20001) x;
  else raise exception 'bad_value';
  end if;
  -- Never hand out a silently shortened file.
  if n > 20000 then raise exception 'too_many_rows'; end if;
  perform public.record_admin_event(auth.uid(), 'report_exported', p_type, 'success', p_ip, p_request, p_from || ' .. ' || p_to || ', ' || n || ' rows');
  return result;
end $$;

-- 10. Permissions
revoke all on function private.notify(uuid, text, text, text, jsonb, text, text), private.send_meeting_reminders(),
  private.notify_payment(), private.report_tz() from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['invite_user(uuid,text)', 'admin_publish_announcement(text,text,text,text,text,text)', 'admin_announcements()',
    'admin_meetings(text,public.meeting_status,text,int)', 'admin_meeting(uuid)', 'admin_close_meeting(uuid,text,text,text,text)',
    'submit_report(uuid,uuid,text,text)', 'admin_reports(text,int)', 'admin_review_report(bigint,text,text,text,text)',
    'admin_analytics(text)', 'admin_export(text,date,date,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 11. Reminder schedule: every minute with pg_cron (part of Supabase). If this prints a notice,
--     enable pg_cron under Database > Extensions, then run the two statements in this block again.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('azla-reminders', '* * * * *', 'select private.send_meeting_reminders()');
  else
    raise notice 'pg_cron is not available: meeting reminders are not scheduled';
  end if;
exception when others then
  raise notice 'Meeting reminders were not scheduled: %', sqlerrm;
end $$;

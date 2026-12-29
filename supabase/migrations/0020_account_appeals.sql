-- Account status notices, appeals, and report time zone for the dashboard.
-- Run once, after 0019. No rows are changed or removed.

-- 1. A restricted account keeps its sign-in (to read why and to appeal) and nothing else.
create or replace function public.admin_set_account(p_user uuid, p_state public.account_state, p_reason text,
  p_until timestamptz default null, p_ip text default null, p_request text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); note text := left(btrim(coalesce(p_reason, '')), 500); mail text;
  ends timestamptz := case when p_state = 'suspended' then p_until end;
  blocked boolean; ended uuid[] := '{}'; revoked boolean := true;
begin
  perform private.require_admin();
  select email into mail from auth.users where id = p_user;
  if mail is null or p_state is null then raise exception 'not_found'; end if;
  -- Nobody acts on themselves; administrators must be demoted first.
  if p_user = uid or exists (select 1 from public.admin_roles where user_id = p_user and role in ('admin', 'super_admin')) then
    raise insufficient_privilege;
  end if;
  if char_length(note) < 3 then raise exception 'reason_required'; end if;
  if ends <= now() then raise exception 'past_time'; end if;
  if p_state = 'active' then
    delete from public.account_status where user_id = p_user;
  else
    insert into public.account_status (user_id, state, reason, until) values (p_user, p_state, note, ends)
    on conflict (user_id) do update set state = excluded.state, reason = excluded.reason, until = excluded.until, updated_at = now();
  end if;
  insert into public.account_reviews (user_id, actor_id, state, reason, until) values (p_user, uid, p_state, note, ends);

  blocked := private.is_blocked(p_user);
  if blocked then
    with closed as (
      update public.meetings set status = 'ended', ended_at = now() where host_id = p_user and status = 'live' returning id)
    select coalesce(array_agg(id), '{}') into ended from closed;
    update public.meeting_participants set left_at = now() where meeting_id = any(ended) and left_at is null and status = 'admitted';
    -- Suspended and banned people stay able to sign in, only to read why and to appeal.
    if p_state = 'deleted' then
      begin
        delete from auth.sessions where user_id = p_user;
      exception when insufficient_privilege or undefined_table then revoked := false;
      end;
    end if;
  end if;

  perform public.record_admin_event(uid, case p_state when 'active' then 'account_reactivated' when 'under_review' then 'account_under_review'
    when 'suspended' then 'account_suspended' when 'banned' then 'account_banned' else 'account_soft_deleted' end,
    mail, 'success', p_ip, p_request, note);
  return jsonb_build_object('blocked', blocked, 'ended', to_jsonb(ended), 'sessions_revoked', revoked);
end $$;

create or replace function public.meeting_lobby(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m public.meetings; st public.admission_status;
begin
  if uid is null or private.is_blocked(uid) then raise insufficient_privilege; end if;
  select * into m from public.meetings where code = lower(btrim(p_code));
  if m.id is null then return null; end if;
  select status into st from public.meeting_participants where meeting_id = m.id and user_id = uid;
  return jsonb_build_object('id', m.id, 'code', m.code, 'title', m.title, 'status', m.status, 'locked', m.is_locked,
    'invite_only', m.invite_only,
    'host', (select display_name from public.profiles where id = m.host_id),
    'has_password', exists (select 1 from private.meeting_secrets where meeting_id = m.id),
    'mine', st);
end $$;

create or replace function public.invite_preview(p_code text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.is_blocked(auth.uid()) then raise insufficient_privilege; end if;
  return (select jsonb_build_object('title', m.title, 'host', p.display_name)
    from public.meeting_invitations i join public.meetings m on m.id = i.meeting_id join public.profiles p on p.id = m.host_id
    where i.code = p_code and i.revoked_at is null and (i.expires_at is null or i.expires_at > now()));
end $$;

drop policy avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated with check (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text and not private.is_blocked((select auth.uid())));

-- 2. Every status change is announced to the account, whatever wrote it.
create function private.notify_account_status() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform private.notify(old.user_id, 'account_status', 'account:' || extract(epoch from clock_timestamp()), '/suspended',
      jsonb_build_object('state', 'active'));
    return old;
  end if;
  perform private.notify(new.user_id, 'account_status', 'account:' || extract(epoch from clock_timestamp()), '/suspended',
    jsonb_build_object('state', new.state));
  return new;
end $$;
create trigger account_status_notify after insert or update or delete on public.account_status
  for each row execute function private.notify_account_status();

-- 3. Appeals. Like account_reviews, no foreign keys to accounts: the history must survive deletion.
create table public.account_appeals (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  account_status_at_submission public.account_state not null,
  restriction_at timestamptz not null, -- which restriction is appealed
  subject text not null check (char_length(subject) between 3 and 120),
  message text not null check (char_length(message) between 20 and 4000),
  attachment_path text unique,
  status text not null default 'pending' check (status in ('pending', 'under_review', 'approved', 'rejected')),
  admin_response text check (char_length(admin_response) <= 2000),
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index account_appeals_one_open on public.account_appeals (user_id) where status in ('pending', 'under_review');
create index account_appeals_user_idx on public.account_appeals (user_id, id desc);
create index account_appeals_status_idx on public.account_appeals (status, created_at desc);
alter table public.account_appeals enable row level security;
revoke all on public.account_appeals from anon, authenticated;
grant select (id, attachment_path) on public.account_appeals to service_role;
create trigger account_appeals_touch before update on public.account_appeals for each row execute function private.touch();

create function private.can_appeal(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.current_state(uid) in ('suspended', 'banned')
$$;
create function private.appeal_file_room(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select (select count(*) from storage.objects where bucket_id = 'appeal-attachments' and name like uid::text || '/%') < 5
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('appeal-attachments', 'appeal-attachments', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
create policy appeal_files_read on storage.objects for select to authenticated using (
  bucket_id = 'appeal-attachments' and ((storage.foldername(name))[1] = (select auth.uid())::text or private.is_admin_session()));
create policy appeal_files_add on storage.objects for insert to authenticated with check (
  bucket_id = 'appeal-attachments' and (storage.foldername(name))[1] = (select auth.uid())::text and name ~ '\.(jpg|png|webp|pdf)$'
  and private.can_appeal((select auth.uid())) and private.appeal_file_room((select auth.uid())));

-- The caller's own status, reason and appeals. Nothing about other accounts or who acted.
create function public.my_account_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); st public.account_state; s public.account_status;
begin
  if uid is null then raise insufficient_privilege; end if;
  st := private.current_state(uid);
  select * into s from public.account_status where user_id = uid;
  return jsonb_build_object(
    'state', st,
    'reason', case when st <> 'active' then s.reason end,
    'until', case when st = 'suspended' then s.until end,
    'since', case when st <> 'active' then s.updated_at end,
    'can_appeal', private.can_appeal(uid) and not exists
      (select 1 from public.account_appeals where user_id = uid and status in ('pending', 'under_review')),
    'appeals', coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
      select id, subject, message, status, admin_response, reviewed_at, created_at, attachment_path is not null as has_attachment
      from public.account_appeals where user_id = uid order by id desc limit 20) x), '[]'::jsonb));
end $$;

create function public.submit_appeal(p_subject text, p_message text, p_attachment text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.account_status; subj text := btrim(coalesce(p_subject, '')); msg text := btrim(coalesce(p_message, ''));
begin
  if uid is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtext('appeal:' || uid::text));
  if not private.can_appeal(uid) then raise exception 'not_restricted'; end if;
  if char_length(subj) not between 3 and 120 or char_length(msg) not between 20 and 4000 then raise exception 'bad_value'; end if;
  if p_attachment is not null and ((storage.foldername(p_attachment))[1] is distinct from uid::text
     or not exists (select 1 from storage.objects where bucket_id = 'appeal-attachments' and name = p_attachment)
     or exists (select 1 from public.account_appeals where attachment_path = p_attachment)) then
    raise exception 'bad_attachment';
  end if;
  if exists (select 1 from public.account_appeals where user_id = uid and status in ('pending', 'under_review')) then raise exception 'already_open'; end if;
  if (select count(*) from public.account_appeals where user_id = uid and created_at > now() - interval '30 days') >= 3 then
    raise exception 'rate_limited';
  end if;
  select * into s from public.account_status where user_id = uid;
  insert into public.account_appeals (user_id, account_status_at_submission, restriction_at, subject, message, attachment_path)
  values (uid, s.state, s.updated_at, subj, msg, p_attachment);
end $$;

-- A restriction set by a super admin can only be reviewed by a super admin.
create function private.restricted_by_super(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select r.actor_id in (select user_id from public.admin_roles where role = 'super_admin')
    from public.account_reviews r where r.user_id = uid and r.state <> 'active' order by r.id desc limit 1), false)
$$;

create function public.admin_appeals(p_search text default '', p_status text default null, p_sort text default 'newest',
  p_page int default 1, p_id bigint default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(btrim(coalesce(p_search, ''))); page int := greatest(coalesce(p_page, 1), 1); result jsonb;
begin
  perform private.require_admin();
  with found as (
    select a.id, a.user_id, a.account_status_at_submission, a.subject, a.message, a.attachment_path, a.status, a.admin_response,
      a.reviewed_at, a.created_at, p.display_name as name, u.email, v.display_name as reviewer,
      private.current_state(a.user_id) as account_state, s.reason as restriction_reason,
      private.restricted_by_super(a.user_id) as super_only
    from public.account_appeals a
    left join public.profiles p on p.id = a.user_id
    left join auth.users u on u.id = a.user_id
    left join public.profiles v on v.id = a.reviewed_by
    left join public.account_status s on s.user_id = a.user_id
    where (p_id is null or a.id = p_id) and (p_status is null or a.status = p_status)
      and (q = '' or a.id::text = ltrim(q, '#') or position(q in lower(coalesce(p.display_name, ''))) > 0
        or position(q in lower(coalesce(u.email, ''))) > 0)
  ), ordered as (
    select f.*, row_number() over (order by case when p_sort = 'oldest' then f.created_at end asc, f.created_at desc, f.id desc) as n from found f
  )
  select jsonb_build_object('total', (select count(*) from found), 'rows', coalesce((
    select jsonb_agg(to_jsonb(o) - 'n' order by o.n) from ordered o where o.n > (page - 1) * 20 and o.n <= page * 20), '[]'::jsonb))
  into result;
  return result;
end $$;

-- Review and reactivation happen in one transaction. Returns whether the account is active afterwards.
create function public.admin_review_appeal(p_id bigint, p_status text, p_response text default null, p_ip text default null, p_request text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); a public.account_appeals; s public.account_status; note text := nullif(left(btrim(coalesce(p_response, '')), 2000), '');
  activated boolean := false; mail text;
begin
  perform private.require_admin();
  if p_status is null or p_status not in ('under_review', 'approved', 'rejected') then raise exception 'bad_value'; end if;
  if p_status in ('approved', 'rejected') and char_length(coalesce(note, '')) < 3 then raise exception 'reason_required'; end if;
  select * into a from public.account_appeals where id = p_id for update;
  if a.id is null then raise exception 'not_found'; end if;
  if a.user_id = uid then raise insufficient_privilege; end if;
  if a.status not in ('pending', 'under_review') then raise exception 'already_reviewed'; end if;
  if private.restricted_by_super(a.user_id) and public.my_admin_role() <> 'super_admin' then raise insufficient_privilege; end if;
  update public.account_appeals set status = p_status, admin_response = coalesce(note, admin_response), reviewed_by = uid, reviewed_at = now()
  where id = a.id;
  if p_status = 'approved' then
    select * into s from public.account_status where user_id = a.user_id for update;
    if s.user_id is null then
      activated := true;
    -- A restriction set or changed after this appeal is a separate one and stays.
    elsif s.state in ('suspended', 'banned') and s.updated_at = a.restriction_at then
      delete from public.account_status where user_id = a.user_id;
      insert into public.account_reviews (user_id, actor_id, state, reason) values (a.user_id, uid, 'active', 'Appeal #' || a.id || ' approved');
      activated := true;
    end if;
  end if;
  perform private.notify(a.user_id, 'appeal_' || p_status, 'appeal:' || a.id || ':' || p_status, '/suspended', jsonb_build_object('title', a.subject));
  select email into mail from auth.users where id = a.user_id;
  perform public.record_admin_event(uid, 'appeal_' || p_status, coalesce(mail, a.user_id::text), 'success', p_ip, p_request, '#' || a.id);
  return jsonb_build_object('activated', activated, 'user', a.user_id);
end $$;

-- 4. Dashboard sign-ups follow the reporting time zone instead of UTC.
create or replace function public.admin_stats() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'users', (select count(*) from auth.users),
    'active_30d', (select count(*) from auth.users where last_sign_in_at > now() - interval '30 days'),
    'live', (select count(*) from public.meetings where status = 'live'),
    'ended', (select count(*) from public.meetings where status = 'ended'),
    'scheduled', (select count(*) from public.meetings where status = 'scheduled'),
    'participants', (select count(*) from public.meeting_participants where joined_at is not null),
    'failed_logins_24h', (select count(*) from public.admin_audit_logs where action in ('admin_login_failed', 'admin_mfa_failed') and at > now() - interval '24 hours'),
    'suspended', (select count(*) from public.account_status where state = 'banned' or (state = 'suspended' and (until is null or until > now()))),
    'deleted', (select count(*) from public.account_status where state = 'deleted'),
    'premium', (select count(*) from public.profiles where private.has_premium(id)),
    'tz', private.report_tz(),
    'signups', (select jsonb_agg(jsonb_build_object('day', d::date,
        'count', (select count(*) from auth.users u where (u.created_at at time zone private.report_tz())::date = d::date)) order by d)
      from generate_series((now() at time zone private.report_tz())::date - 13, (now() at time zone private.report_tz())::date, interval '1 day') d));
end $$;

revoke all on function private.notify_account_status(), private.can_appeal(uuid), private.appeal_file_room(uuid),
  private.restricted_by_super(uuid) from public, anon, authenticated;
grant execute on function private.can_appeal(uuid), private.appeal_file_room(uuid) to authenticated;
do $$
declare f text;
begin
  foreach f in array array['my_account_status()', 'submit_appeal(text,text,text)', 'admin_appeals(text,text,text,int,bigint)',
    'admin_review_appeal(bigint,text,text,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

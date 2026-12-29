-- Account states, suspension, deletion, roles and security events. Run once, after 0007.
create type public.account_state as enum ('active', 'under_review', 'suspended', 'banned', 'deleted');

-- No row means "active".
create table public.account_status (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  state public.account_state not null,
  reason text not null,
  until timestamptz,
  updated_at timestamptz not null default now()
);

-- History of every state change. No foreign keys: it survives permanent deletion.
create table public.account_reviews (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid not null,
  actor_id uuid not null,
  state public.account_state not null,
  reason text not null,
  until timestamptz
);
create index account_reviews_user_idx on public.account_reviews (user_id, id desc);

create table public.user_security_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (char_length(kind) <= 40)
);
create index user_security_events_idx on public.user_security_events (user_id, at desc);

alter table public.account_status enable row level security;
alter table public.account_reviews enable row level security;
alter table public.user_security_events enable row level security;
revoke all on public.account_status, public.account_reviews, public.user_security_events from anon, authenticated;

create function private.is_blocked(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_status
    where user_id = uid and (state in ('banned', 'deleted') or (state = 'suspended' and (until is null or until > now()))))
$$;

create function public.my_account_blocked() returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_blocked(auth.uid())
$$;

-- Blocked accounts lose meeting membership everywhere these helpers are used.
create or replace function private.is_host(mid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select not private.is_blocked((select auth.uid()))
    and exists (select 1 from public.meetings where id = mid and host_id = (select auth.uid()))
$$;
create or replace function private.is_member(mid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select not private.is_blocked((select auth.uid())) and (private.is_host(mid) or exists (
    select 1 from public.meeting_participants
    where meeting_id = mid and user_id = (select auth.uid()) and status = 'admitted'))
$$;
create or replace function private.is_moderator(mid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select not private.is_blocked((select auth.uid())) and (private.is_host(mid) or exists (
    select 1 from public.meeting_participants
    where meeting_id = mid and user_id = (select auth.uid()) and role = 'cohost' and status = 'admitted'))
$$;

-- Creating, reopening or joining meetings.
create function private.refuse_blocked() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.is_blocked(auth.uid()) then raise insufficient_privilege; end if;
  return new;
end $$;
create trigger meetings_refuse_blocked before insert or update on public.meetings
  for each row execute function private.refuse_blocked();
create trigger participants_refuse_blocked before insert or update on public.meeting_participants
  for each row execute function private.refuse_blocked();

drop policy profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()) and not private.is_blocked((select auth.uid()))) with check (id = (select auth.uid()));

drop policy meetings_select on public.meetings;
create policy meetings_select on public.meetings for select to authenticated
  using ((host_id = (select auth.uid()) and not private.is_blocked((select auth.uid()))) or private.is_member(id));

-- Blocked people disappear from rooms, so no video token is issued and open rooms evict them.
create or replace function public.meeting_people(p_meeting uuid) returns table (user_id uuid, display_name text, avatar_url text, role public.meeting_role, status public.admission_status)
language sql stable security definer set search_path = '' as $$
  select mp.user_id, pr.display_name, pr.avatar_url, mp.role, mp.status
  from public.meeting_participants mp join public.profiles pr on pr.id = mp.user_id
  where mp.meeting_id = p_meeting and private.is_member(p_meeting) and not private.is_blocked(mp.user_id)
    and (mp.status = 'admitted' or (mp.status = 'waiting' and private.is_moderator(p_meeting)))
  order by mp.status, mp.role, pr.display_name
$$;

create function private.note_join_failure() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_security_events (user_id, kind) values (new.user_id, 'join_failed');
  return new;
end $$;
create trigger join_attempts_note after insert on private.join_attempts
  for each row execute function private.note_join_failure();

create or replace function private.require_admin() returns void language plpgsql stable security definer set search_path = '' as $$
declare claims jsonb := auth.jwt();
begin
  if private.is_blocked(auth.uid())
     or not exists (select 1 from public.admin_roles where user_id = auth.uid() and role in ('admin', 'super_admin'))
     or claims ->> 'aal' is distinct from 'aal2'
     or not exists (
       select 1 from jsonb_array_elements(coalesce(claims -> 'amr', '[]'::jsonb)) m
       where m ->> 'method' in ('totp', 'mfa/totp') and (m ->> 'timestamp')::bigint > extract(epoch from now()) - 8 * 3600) then
    raise insufficient_privilege;
  end if;
end $$;

-- An expired suspension counts as active.
create function private.current_state(uid uuid) returns public.account_state language sql stable security definer set search_path = '' as $$
  select coalesce((select case when state = 'suspended' and until <= now() then 'active'::public.account_state else state end
    from public.account_status where user_id = uid), 'active')
$$;

create function public.admin_users(p_search text default '', p_state public.account_state default null, p_page int default 1)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(btrim(coalesce(p_search, ''))); result jsonb;
begin
  perform private.require_admin();
  with found as (
    select u.id, u.email, p.display_name, u.created_at, u.last_sign_in_at,
      private.current_state(u.id) as state, coalesce(r.role, 'user') as role,
      (select count(*) from public.user_security_events e where e.user_id = u.id and e.at > now() - interval '24 hours') >= 8
        or (select count(*) from public.meetings m where m.host_id = u.id and m.created_at > now() - interval '24 hours') >= 20 as flagged
    from auth.users u
    join public.profiles p on p.id = u.id
    left join public.admin_roles r on r.user_id = u.id
    where q = '' or position(q in lower(u.email)) > 0 or position(q in lower(p.display_name)) > 0 or position(q in p.personal_meeting_id) > 0
  ), filtered as (select * from found where p_state is null or state = p_state)
  select jsonb_build_object('total', (select count(*) from filtered), 'rows', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc) from
      (select * from filtered order by created_at desc limit 20 offset (greatest(coalesce(p_page, 1), 1) - 1) * 20) x), '[]'::jsonb))
  into result;
  return result;
end $$;

create function public.admin_user(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform private.require_admin();
  select jsonb_build_object(
    'id', u.id, 'email', u.email, 'display_name', p.display_name, 'created_at', u.created_at,
    'last_sign_in_at', u.last_sign_in_at, 'confirmed', u.email_confirmed_at is not null,
    'state', private.current_state(u.id), 'reason', s.reason, 'until', s.until,
    'role', coalesce(r.role, 'user'),
    'hosted', (select count(*) from public.meetings where host_id = u.id),
    'joined', (select count(*) from public.meeting_participants where user_id = u.id and joined_at is not null),
    'join_failures_24h', (select count(*) from public.user_security_events where user_id = u.id and at > now() - interval '24 hours'),
    'meetings_24h', (select count(*) from public.meetings where host_id = u.id and created_at > now() - interval '24 hours'),
    'history', coalesce((select jsonb_agg(to_jsonb(h) order by h.id desc) from
      (select id, at, state, reason, until from public.account_reviews where user_id = u.id order by id desc limit 20) h), '[]'::jsonb))
  into result
  from auth.users u
  join public.profiles p on p.id = u.id
  left join public.admin_roles r on r.user_id = u.id
  left join public.account_status s on s.user_id = u.id
  where u.id = p_user;
  return result;
end $$;

-- Changes the state and writes history and audit in one transaction.
create function public.admin_set_account(p_user uuid, p_state public.account_state, p_reason text,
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
    begin
      delete from auth.sessions where user_id = p_user;
    exception when insufficient_privilege or undefined_table then revoked := false;
    end;
  end if;

  perform public.record_admin_event(uid, case p_state when 'active' then 'account_reactivated' when 'under_review' then 'account_under_review'
    when 'suspended' then 'account_suspended' when 'banned' then 'account_banned' else 'account_soft_deleted' end,
    mail, 'success', p_ip, p_request, note);
  return jsonb_build_object('blocked', blocked, 'ended', to_jsonb(ended), 'sessions_revoked', revoked);
end $$;

create function public.admin_set_role(p_user uuid, p_role public.app_role, p_reason text, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); note text := left(btrim(coalesce(p_reason, '')), 500); mail text; old public.app_role;
begin
  perform private.require_admin();
  if public.my_admin_role() <> 'super_admin' or p_user = uid then raise insufficient_privilege; end if;
  select email into mail from auth.users where id = p_user and email_confirmed_at is not null;
  if mail is null or p_role is null then raise exception 'not_confirmed'; end if;
  if char_length(note) < 3 then raise exception 'reason_required'; end if;
  if p_role <> 'user' and private.current_state(p_user) <> 'active' then raise exception 'not_active'; end if;
  select role into old from public.admin_roles where user_id = p_user;
  if p_role = 'user' then
    delete from public.admin_roles where user_id = p_user;
  else
    insert into public.admin_roles (user_id, role) values (p_user, p_role) on conflict (user_id) do update set role = excluded.role;
  end if;
  perform public.record_admin_event(uid, 'role_change', mail, 'success', p_ip, p_request,
    coalesce(old, 'user') || ' -> ' || p_role || ': ' || note);
end $$;

-- Permission check before the server deletes an account for good. Returns the email.
create function public.admin_check_delete(p_user uuid, p_email text) returns text language plpgsql security definer set search_path = '' as $$
declare mail text;
begin
  perform private.require_admin();
  if public.my_admin_role() <> 'super_admin' or p_user = auth.uid()
     or exists (select 1 from public.admin_roles where user_id = p_user) then
    raise insufficient_privilege;
  end if;
  select email into mail from auth.users where id = p_user;
  if mail is null or lower(mail) <> lower(btrim(coalesce(p_email, ''))) then raise exception 'email_mismatch'; end if;
  if private.current_state(p_user) <> 'deleted' then raise exception 'soft_delete_first'; end if;
  return mail;
end $$;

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
    'signups', (select jsonb_agg(jsonb_build_object('day', d::date,
        'count', (select count(*) from auth.users u where (u.created_at at time zone 'utc')::date = d::date)) order by d)
      from generate_series((now() at time zone 'utc')::date - 13, (now() at time zone 'utc')::date, interval '1 day') d));
end $$;

revoke all on function private.is_blocked(uuid), private.current_state(uuid), private.refuse_blocked(), private.note_join_failure() from public;
grant execute on function private.is_blocked(uuid) to authenticated;
do $$
declare f text;
begin
  foreach f in array array['my_account_blocked()', 'admin_users(text,public.account_state,int)', 'admin_user(uuid)',
    'admin_set_account(uuid,public.account_state,text,timestamptz,text,text)', 'admin_set_role(uuid,public.app_role,text,text,text)',
    'admin_check_delete(uuid,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Administrators, their audit trail and dashboard. Run once, after 0006.
create type public.app_role as enum ('user', 'moderator', 'admin', 'super_admin');

create table public.admin_roles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now()
);

create table public.admin_audit_logs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,          -- no foreign key: history must survive account deletion
  actor_role text,
  action text not null check (char_length(action) <= 60),
  target text,
  note text,
  result text not null check (result in ('success', 'failure')),
  request_id text,
  ip text
);
create index admin_audit_at_idx on public.admin_audit_logs (at desc);
create index admin_audit_target_idx on public.admin_audit_logs (action, target, at desc);

-- No client ever touches these tables directly.
alter table public.admin_roles enable row level security;
alter table public.admin_audit_logs enable row level security;
revoke all on public.admin_roles, public.admin_audit_logs from anon, authenticated;
revoke update, delete, truncate on public.admin_audit_logs from service_role;

create function private.audit_is_permanent() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'audit log cannot be changed'; end $$;
create trigger admin_audit_no_change before update or delete on public.admin_audit_logs
  for each row execute function private.audit_is_permanent();

create function private.keep_a_super_admin() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'super_admin' and (tg_op = 'DELETE' or new.role <> 'super_admin') then
    perform pg_advisory_xact_lock(hashtext('super_admin'));
    if (select count(*) from public.admin_roles where role = 'super_admin' and user_id <> old.user_id) = 0 then
      raise exception 'cannot remove the last super admin';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger admin_roles_keep_super before update or delete on public.admin_roles
  for each row execute function private.keep_a_super_admin();

create function public.my_admin_role() returns public.app_role language sql stable security definer set search_path = '' as $$
  select role from public.admin_roles where user_id = auth.uid()
$$;

-- Admin data needs an admin role AND a two-factor check made in the last 8 hours.
create function private.require_admin() returns void language plpgsql stable security definer set search_path = '' as $$
declare claims jsonb := auth.jwt();
begin
  if not exists (select 1 from public.admin_roles where user_id = auth.uid() and role in ('admin', 'super_admin'))
     or claims ->> 'aal' is distinct from 'aal2'
     or not exists (
       select 1 from jsonb_array_elements(coalesce(claims -> 'amr', '[]'::jsonb)) m
       where m ->> 'method' in ('totp', 'mfa/totp') and (m ->> 'timestamp')::bigint > extract(epoch from now()) - 8 * 3600) then
    raise insufficient_privilege;
  end if;
end $$;

create function public.admin_stats() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'users', (select count(*) from auth.users),
    'active_30d', (select count(*) from auth.users where last_sign_in_at > now() - interval '30 days'),
    'live', (select count(*) from public.meetings where status = 'live'),
    'ended', (select count(*) from public.meetings where status = 'ended'),
    'scheduled', (select count(*) from public.meetings where status = 'scheduled'),
    'participants', (select count(*) from public.meeting_participants where joined_at is not null),
    'failed_logins_24h', (select count(*) from public.admin_audit_logs where result = 'failure' and at > now() - interval '24 hours'),
    'signups', (select jsonb_agg(jsonb_build_object('day', d::date,
        'count', (select count(*) from auth.users u where (u.created_at at time zone 'utc')::date = d::date)) order by d)
      from generate_series((now() at time zone 'utc')::date - 13, (now() at time zone 'utc')::date, interval '1 day') d));
end $$;

create function public.admin_audit(p_action text default null) returns setof public.admin_audit_logs
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query select * from public.admin_audit_logs where p_action is null or action = p_action order by id desc limit 100;
end $$;

-- The next three are for the server (service role) only.
create function public.record_admin_event(p_actor uuid, p_action text, p_target text, p_result text, p_ip text, p_request text, p_note text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_audit_logs (actor_id, actor_role, action, target, note, result, ip, request_id)
  values (p_actor, (select role::text from public.admin_roles where user_id = p_actor), p_action,
    left(lower(p_target), 254), left(p_note, 500), p_result, left(p_ip, 64), left(p_request, 128))
$$;

create function public.admin_login_allowed(p_email text, p_ip text) returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) filter (where ip = left(p_ip, 64) and at > now() - interval '15 minutes') < 5 and count(*) < 30
  from public.admin_audit_logs
  where action in ('admin_login_failed', 'admin_mfa_failed') and target = lower(p_email) and at > now() - interval '1 hour'
$$;

-- Works once: only while no super admin exists.
create function public.bootstrap_super_admin(p_email text) returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  perform pg_advisory_xact_lock(hashtext('super_admin'));
  if exists (select 1 from public.admin_roles where role = 'super_admin') then return 'already_exists'; end if;
  select id into uid from auth.users where lower(email) = lower(btrim(p_email)) and email_confirmed_at is not null;
  if uid is null then return 'no_confirmed_account'; end if;
  insert into public.admin_roles (user_id, role) values (uid, 'super_admin')
    on conflict (user_id) do update set role = 'super_admin';
  insert into public.admin_audit_logs (actor_id, actor_role, action, target, result) values (uid, 'super_admin', 'role_change', lower(p_email), 'success');
  return 'created';
end $$;

revoke all on function private.require_admin(), private.audit_is_permanent(), private.keep_a_super_admin() from public;
do $$
declare f text;
begin
  foreach f in array array['my_admin_role()', 'admin_stats()', 'admin_audit(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['record_admin_event(uuid,text,text,text,text,text,text)', 'admin_login_allowed(text,text)', 'bootstrap_super_admin(text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

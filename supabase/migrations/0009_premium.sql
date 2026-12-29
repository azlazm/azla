-- Premium plans, entitlements and transactions. Run once, after 0008.
create table public.premium_plans (
  id text primary key,
  duration_days int not null check (duration_days > 0),
  price_minor bigint check (price_minor >= 0), -- smallest currency unit; null until a price is decided
  currency text not null default 'IDR',
  is_active boolean not null default true
);
insert into public.premium_plans (id, duration_days) values ('monthly', 30), ('yearly', 365);

-- ends_at null means lifetime. Extending adds a row, so history is never rewritten.
create table public.premium_entitlements (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz check (ends_at > starts_at),
  source text not null check (source in ('admin', 'payment')),
  note text,
  granted_by uuid,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid,
  revoke_reason text
);
create index premium_entitlements_user_idx on public.premium_entitlements (user_id, id desc);

-- Written only by a future payment webhook running as the service role.
create table public.premium_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null, -- no foreign key: payment records outlive accounts
  plan_id text not null references public.premium_plans (id),
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null,
  status text not null check (status in ('pending', 'paid', 'failed', 'refunded')),
  provider text not null,
  provider_ref text not null,
  created_at timestamptz not null default now(),
  unique (provider, provider_ref)
);

alter table public.premium_plans enable row level security;
alter table public.premium_entitlements enable row level security;
alter table public.premium_transactions enable row level security;
revoke all on public.premium_plans, public.premium_entitlements, public.premium_transactions from anon, authenticated;
grant select on public.premium_plans to authenticated;
create policy plans_read on public.premium_plans for select to authenticated using (is_active);

-- The one place that decides whether an account is Premium right now.
create function private.has_premium(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select not private.is_blocked(uid) and exists (select 1 from public.premium_entitlements
    where user_id = uid and revoked_at is null and starts_at <= now() and (ends_at is null or ends_at > now()))
$$;

create function private.premium_summary(uid uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'active', private.has_premium(uid),
    'lifetime', private.has_premium(uid) and exists (select 1 from public.premium_entitlements where user_id = uid and revoked_at is null and ends_at is null),
    'until', case when private.has_premium(uid) then (select max(ends_at) from public.premium_entitlements where user_id = uid and revoked_at is null) end)
$$;

-- Own status and history. Administrators' notes are not included.
create function public.my_premium() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise insufficient_privilege; end if;
  return private.premium_summary(uid) || jsonb_build_object(
    'entitlements', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'starts_at', starts_at, 'ends_at', ends_at, 'source', source, 'revoked_at', revoked_at) order by id desc)
      from public.premium_entitlements where user_id = uid), '[]'::jsonb),
    'transactions', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'created_at', created_at, 'plan_id', plan_id, 'amount_minor', amount_minor, 'currency', currency, 'status', status) order by id desc)
      from public.premium_transactions where user_id = uid), '[]'::jsonb));
end $$;

create function public.admin_premium(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return private.premium_summary(p_user) || jsonb_build_object('entitlements', coalesce((
    select jsonb_agg(to_jsonb(e) order by e.id desc) from public.premium_entitlements e where e.user_id = p_user), '[]'::jsonb));
end $$;

create function public.admin_premium_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email, 'display_name', p.display_name)
      || private.premium_summary(u.id) order by u.email)
    from auth.users u join public.profiles p on p.id = u.id where private.has_premium(u.id)), '[]'::jsonb);
end $$;

-- Exactly one of: p_days, p_until, p_lifetime. p_days is added after any time already granted.
create function public.admin_grant_premium(p_user uuid, p_note text, p_days int default null, p_until timestamptz default null,
  p_lifetime boolean default false, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); note_text text := left(btrim(coalesce(p_note, '')), 500); mail text; begins timestamptz := now(); ends timestamptz;
begin
  perform private.require_admin();
  if public.my_admin_role() <> 'super_admin' then raise insufficient_privilege; end if;
  select email into mail from auth.users where id = p_user;
  if mail is null then raise exception 'not_found'; end if;
  if char_length(note_text) < 3 then raise exception 'reason_required'; end if;
  if private.is_blocked(p_user) then raise exception 'not_active'; end if;
  if (p_days is not null)::int + (p_until is not null)::int + coalesce(p_lifetime, false)::int <> 1
     or p_days not between 1 and 3660 then raise exception 'bad_period'; end if;
  if p_until <= now() then raise exception 'past_time'; end if;
  perform pg_advisory_xact_lock(hashtext('premium:' || p_user::text));
  if exists (select 1 from public.premium_entitlements where user_id = p_user and revoked_at is null and ends_at is null) then
    raise exception 'already_lifetime';
  end if;
  if p_days is not null then
    select greatest(now(), coalesce(max(ends_at), now())) into begins from public.premium_entitlements where user_id = p_user and revoked_at is null;
    ends := begins + make_interval(days => p_days);
  else
    ends := p_until;
  end if;
  insert into public.premium_entitlements (user_id, starts_at, ends_at, source, note, granted_by)
  values (p_user, begins, ends, 'admin', note_text, uid);
  perform public.record_admin_event(uid, 'premium_granted', mail, 'success', p_ip, p_request,
    coalesce('until ' || ends::text, 'lifetime') || ': ' || note_text);
end $$;

create function public.admin_revoke_premium(p_user uuid, p_note text, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); note_text text := left(btrim(coalesce(p_note, '')), 500); mail text;
begin
  perform private.require_admin();
  if public.my_admin_role() <> 'super_admin' then raise insufficient_privilege; end if;
  select email into mail from auth.users where id = p_user;
  if mail is null then raise exception 'not_found'; end if;
  if char_length(note_text) < 3 then raise exception 'reason_required'; end if;
  update public.premium_entitlements set revoked_at = now(), revoked_by = uid, revoke_reason = note_text
  where user_id = p_user and revoked_at is null and (ends_at is null or ends_at > now());
  if not found then raise exception 'nothing_to_revoke'; end if;
  perform public.record_admin_event(uid, 'premium_revoked', mail, 'success', p_ip, p_request, note_text);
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
    'premium', (select count(*) from public.profiles where private.has_premium(id)),
    'signups', (select jsonb_agg(jsonb_build_object('day', d::date,
        'count', (select count(*) from auth.users u where (u.created_at at time zone 'utc')::date = d::date)) order by d)
      from generate_series((now() at time zone 'utc')::date - 13, (now() at time zone 'utc')::date, interval '1 day') d));
end $$;

revoke all on function private.has_premium(uuid), private.premium_summary(uuid) from public;
do $$
declare f text;
begin
  foreach f in array array['my_premium()', 'admin_premium(uuid)', 'admin_premium_list()',
    'admin_grant_premium(uuid,text,int,timestamptz,boolean,text,text)', 'admin_revoke_premium(uuid,text,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

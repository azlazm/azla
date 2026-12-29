-- Invitation links, invite-only meetings and participant capacity. Run once, after 0010.
alter table public.meetings
  add column invite_only boolean not null default false,
  add column max_participants int check (max_participants between 2 and 1000);

-- max_uses (how many people may join through a link) is independent of capacity (how many at the same time).
alter table public.meeting_invitations
  alter column email drop not null,
  alter column expires_at drop not null,
  add column code text unique,
  add column label text,
  add column max_uses int check (max_uses in (10, 50, 100, 200, 500, 1000)),
  add column uses int not null default 0,
  add column needs_approval boolean not null default false,
  add column revoked_at timestamptz;

create table public.meeting_invite_uses (
  invite_id uuid not null references public.meeting_invitations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (invite_id, user_id)
);

create table public.meeting_capacity_policies (
  tier text primary key check (tier in ('free', 'premium', 'platform')),
  max_participants int not null check (max_participants between 2 and 1000),
  updated_at timestamptz not null default now()
);
-- 'platform' is the ceiling for everyone; keep it within what the video plan can carry.
insert into public.meeting_capacity_policies (tier, max_participants) values ('free', 20), ('premium', 50), ('platform', 100);

alter table public.meeting_invite_uses enable row level security;
alter table public.meeting_capacity_policies enable row level security;
revoke all on public.meeting_invite_uses, public.meeting_capacity_policies from anon, authenticated;
grant select on public.meeting_capacity_policies to authenticated;
create policy capacity_read on public.meeting_capacity_policies for select to authenticated using (true);

create function private.capacity(mid uuid) returns int language sql stable security definer set search_path = '' as $$
  select least(
    (select max_participants from public.meeting_capacity_policies where tier = 'platform'),
    (select max_participants from public.meeting_capacity_policies where tier = case when private.has_premium(m.host_id) then 'premium' else 'free' end),
    coalesce(m.max_participants, 1000))
  from public.meetings m where m.id = mid
$$;
create function public.meeting_capacity(p_meeting uuid) returns int language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_member(p_meeting) then raise insufficient_privilege; end if;
  return private.capacity(p_meeting);
end $$;

create or replace function public.meeting_lobby(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m public.meetings; st public.admission_status;
begin
  if uid is null then raise insufficient_privilege; end if;
  select * into m from public.meetings where code = lower(btrim(p_code));
  if m.id is null then return null; end if;
  select status into st from public.meeting_participants where meeting_id = m.id and user_id = uid;
  return jsonb_build_object('id', m.id, 'code', m.code, 'title', m.title, 'status', m.status, 'locked', m.is_locked,
    'invite_only', m.invite_only,
    'host', (select display_name from public.profiles where id = m.host_id),
    'has_password', exists (select 1 from private.meeting_secrets where meeting_id = m.id),
    'mine', st);
end $$;

create or replace function public.join_meeting(p_code text, p_password text default null) returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m public.meetings; p public.meeting_participants; secret text; next_status public.admission_status;
begin
  if uid is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text));
  delete from private.join_attempts where user_id = uid and at < now() - interval '5 minutes';
  if (select count(*) from private.join_attempts where user_id = uid) >= 10 then return 'rate_limited'; end if;
  select * into m from public.meetings where code = lower(btrim(p_code));
  if m.id is null then insert into private.join_attempts (user_id) values (uid); return 'not_found'; end if;
  if m.status in ('ended', 'cancelled') then return 'ended'; end if;
  select * into p from public.meeting_participants where meeting_id = m.id and user_id = uid;
  if m.host_id = uid then
    update public.meetings set status = 'live', started_at = coalesce(started_at, now()) where id = m.id and status = 'scheduled';
    return 'admitted';
  end if;
  if p.status in ('admitted', 'removed', 'rejected', 'waiting') then return p.status::text; end if;
  if m.is_locked then return 'locked'; end if;
  if m.invite_only then return 'invite_only'; end if;
  select password_hash into secret from private.meeting_secrets where meeting_id = m.id;
  if secret is not null and extensions.crypt(coalesce(p_password, ''), secret) <> secret then
    insert into private.join_attempts (user_id) values (uid); return 'wrong_password';
  end if;
  next_status := case when m.waiting_room then 'waiting' else 'admitted' end;
  insert into public.meeting_participants (meeting_id, user_id, status, joined_at)
  values (m.id, uid, next_status, case when next_status = 'admitted' then now() end);
  return next_status::text;
end $$;

create function private.require_open_moderator(mid uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_moderator(mid) or not exists (select 1 from public.meetings where id = mid and status in ('scheduled', 'live')) then
    raise insufficient_privilege;
  end if;
end $$;

create function public.create_invite(p_meeting uuid, p_label text default null, p_max_uses int default null,
  p_hours int default null, p_needs_approval boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare c text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  perform private.require_open_moderator(p_meeting);
  if p_hours is not null and p_hours not between 1 and 720 then raise exception 'bad_expiry'; end if;
  if (select count(*) from public.meeting_invitations where meeting_id = p_meeting and revoked_at is null) >= 50 then raise exception 'too_many'; end if;
  insert into public.meeting_invitations (meeting_id, invited_by, code, label, max_uses, expires_at, needs_approval)
  values (p_meeting, auth.uid(), c, nullif(left(btrim(coalesce(p_label, '')), 60), ''), p_max_uses,
    now() + make_interval(hours => p_hours), coalesce(p_needs_approval, false));
  return c;
end $$;

create function public.revoke_invite(p_invite uuid) returns void language plpgsql security definer set search_path = '' as $$
declare mid uuid;
begin
  select meeting_id into mid from public.meeting_invitations where id = p_invite;
  if mid is null or not private.is_moderator(mid) then raise insufficient_privilege; end if;
  update public.meeting_invitations set revoked_at = coalesce(revoked_at, now()) where id = p_invite;
end $$;

create function public.list_invites(p_meeting uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_moderator(p_meeting) then raise insufficient_privilege; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'code', i.code, 'label', i.label, 'max_uses', i.max_uses, 'uses', i.uses,
      'expires_at', i.expires_at, 'needs_approval', i.needs_approval, 'revoked_at', i.revoked_at,
      'people', coalesce((select jsonb_agg(p.display_name order by u.at) from public.meeting_invite_uses u
        join public.profiles p on p.id = u.user_id where u.invite_id = i.id), '[]'::jsonb)) order by i.created_at desc)
    from public.meeting_invitations i where i.meeting_id = p_meeting and i.code is not null), '[]'::jsonb);
end $$;

create function public.set_access(p_meeting uuid, p_invite_only boolean, p_max int default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_open_moderator(p_meeting);
  if p_invite_only is null or p_max not between 2 and 1000 then raise exception 'bad_value'; end if;
  update public.meetings set invite_only = p_invite_only, max_participants = p_max where id = p_meeting;
end $$;

-- What a signed-in holder of the link sees before accepting.
create function public.invite_preview(p_code text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  return (select jsonb_build_object('title', m.title, 'host', p.display_name)
    from public.meeting_invitations i join public.meetings m on m.id = i.meeting_id join public.profiles p on p.id = m.host_id
    where i.code = p_code and i.revoked_at is null and (i.expires_at is null or i.expires_at > now()));
end $$;

-- The link replaces the meeting password. Lock, removal and the waiting room still apply.
create function public.redeem_invite(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); i public.meeting_invitations; m public.meetings; st public.admission_status; used boolean;
begin
  if uid is null or private.is_blocked(uid) then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text));
  delete from private.join_attempts where user_id = uid and at < now() - interval '5 minutes';
  if (select count(*) from private.join_attempts where user_id = uid) >= 10 then return jsonb_build_object('result', 'rate_limited'); end if;
  -- The row lock makes the usage limit exact when many people click at once.
  select * into i from public.meeting_invitations where code = p_code for update;
  if i.id is null then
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

create function public.admin_set_capacity(p_tier text, p_max int, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();
  if p_max is null or p_max not between 2 and 1000 then raise exception 'bad_value'; end if;
  update public.meeting_capacity_policies set max_participants = p_max, updated_at = now() where tier = p_tier;
  if not found then raise exception 'not_found'; end if;
  perform public.record_admin_event(auth.uid(), 'capacity_updated', p_tier, 'success', p_ip, p_request, p_max::text);
end $$;

revoke all on function private.capacity(uuid), private.require_open_moderator(uuid) from public;
do $$
declare f text;
begin
  foreach f in array array['meeting_capacity(uuid)', 'create_invite(uuid,text,int,int,boolean)', 'revoke_invite(uuid)', 'list_invites(uuid)',
    'set_access(uuid,boolean,int)', 'invite_preview(text)', 'redeem_invite(text)', 'admin_set_capacity(text,int,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

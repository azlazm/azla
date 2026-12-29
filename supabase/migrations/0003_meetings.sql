-- Meeting management. All writes go through these functions; each one checks the caller.
create extension if not exists pgcrypto with schema extensions;

create table private.join_attempts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now()
);
create index join_attempts_idx on private.join_attempts (user_id, at);

create function private.is_moderator(mid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_host(mid) or exists (
    select 1 from public.meeting_participants
    where meeting_id = mid and user_id = (select auth.uid()) and role = 'cohost' and status = 'admitted')
$$;
revoke all on function private.is_moderator(uuid) from public;
grant execute on function private.is_moderator(uuid) to authenticated;

-- Waiting and removed rows are visible to their owner and to moderators only.
drop policy participants_select on public.meeting_participants;
create policy participants_select on public.meeting_participants for select to authenticated using (
  user_id = (select auth.uid()) or private.is_moderator(meeting_id) or (status = 'admitted' and private.is_member(meeting_id)));

create function private.new_code() returns text language plpgsql volatile set search_path = '' as $$
declare
  letters constant text := 'abcdefghjkmnpqrstuvwxyz';
  bytes bytea; c text; i int;
begin
  loop
    bytes := extensions.gen_random_bytes(10); c := '';
    for i in 0..9 loop c := c || substr(letters, get_byte(bytes, i) % length(letters) + 1, 1); end loop;
    c := substr(c, 1, 3) || '-' || substr(c, 4, 4) || '-' || substr(c, 8, 3);
    exit when not exists (select 1 from public.meetings where code = c);
  end loop;
  return c;
end $$;

create function public.create_meeting(p_title text, p_password text default null, p_waiting_room boolean default true,
  p_starts_at timestamptz default null, p_duration int default 60, p_timezone text default 'UTC')
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); mid uuid; c text;
begin
  if uid is null then raise insufficient_privilege; end if;
  if (select count(*) from public.meetings where host_id = uid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited';
  end if;
  if p_password is not null and p_password <> '' and char_length(p_password) not between 4 and 64 then raise exception 'bad_password'; end if;
  if p_starts_at is not null and p_starts_at < now() - interval '5 minutes' then raise exception 'past_time'; end if;
  c := private.new_code();
  insert into public.meetings (host_id, code, title, status, waiting_room, started_at)
  values (uid, c, btrim(p_title), case when p_starts_at is null then 'live' else 'scheduled' end::public.meeting_status,
    coalesce(p_waiting_room, true), case when p_starts_at is null then now() end)
  returning id into mid;
  insert into public.meeting_participants (meeting_id, user_id, role, status, joined_at) values (mid, uid, 'host', 'admitted', now());
  insert into public.meeting_permissions (meeting_id) values (mid);
  if coalesce(p_password, '') <> '' then
    insert into private.meeting_secrets (meeting_id, password_hash) values (mid, extensions.crypt(p_password, extensions.gen_salt('bf', 10)));
  end if;
  if p_starts_at is not null then
    insert into public.meeting_schedules (meeting_id, starts_at, duration_minutes, timezone) values (mid, p_starts_at, p_duration, left(p_timezone, 64));
  end if;
  return c;
end $$;

-- The personal room keeps one permanent code (the personal meeting ID).
create function public.start_personal_meeting() returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.profiles; m public.meetings;
begin
  if uid is null then raise insufficient_privilege; end if;
  select * into p from public.profiles where id = uid;
  select * into m from public.meetings where code = p.personal_meeting_id for update;
  if m.id is null then
    insert into public.meetings (host_id, code, title, status, started_at)
    values (uid, p.personal_meeting_id, left(p.display_name, 100) || ' - Personal room', 'live', now()) returning * into m;
    insert into public.meeting_participants (meeting_id, user_id, role, status, joined_at) values (m.id, uid, 'host', 'admitted', now());
    insert into public.meeting_permissions (meeting_id) values (m.id);
  elsif m.host_id <> uid then
    raise insufficient_privilege;
  elsif m.status <> 'live' then
    delete from public.meeting_participants where meeting_id = m.id and user_id <> uid;
    update public.meetings set status = 'live', is_locked = false, started_at = now(), ended_at = null where id = m.id;
  end if;
  return m.code;
end $$;

-- What a signed-in visitor with the link may know before being admitted.
create function public.meeting_lobby(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m public.meetings; st public.admission_status;
begin
  if uid is null then raise insufficient_privilege; end if;
  select * into m from public.meetings where code = lower(btrim(p_code));
  if m.id is null then return null; end if;
  select status into st from public.meeting_participants where meeting_id = m.id and user_id = uid;
  return jsonb_build_object('id', m.id, 'code', m.code, 'title', m.title, 'status', m.status, 'locked', m.is_locked,
    'host', (select display_name from public.profiles where id = m.host_id),
    'has_password', exists (select 1 from private.meeting_secrets where meeting_id = m.id),
    'mine', st);
end $$;

-- Returns a result code instead of raising, so failed password attempts stay recorded.
create function public.join_meeting(p_code text, p_password text default null) returns text language plpgsql security definer set search_path = '' as $$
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
  select password_hash into secret from private.meeting_secrets where meeting_id = m.id;
  if secret is not null and extensions.crypt(coalesce(p_password, ''), secret) <> secret then
    insert into private.join_attempts (user_id) values (uid); return 'wrong_password';
  end if;
  next_status := case when m.waiting_room then 'waiting' else 'admitted' end;
  insert into public.meeting_participants (meeting_id, user_id, status, joined_at)
  values (m.id, uid, next_status, case when next_status = 'admitted' then now() end);
  return next_status::text;
end $$;

create function public.meeting_people(p_meeting uuid) returns table (user_id uuid, display_name text, avatar_url text, role public.meeting_role, status public.admission_status)
language sql stable security definer set search_path = '' as $$
  select mp.user_id, pr.display_name, pr.avatar_url, mp.role, mp.status
  from public.meeting_participants mp join public.profiles pr on pr.id = mp.user_id
  where mp.meeting_id = p_meeting and private.is_member(p_meeting)
    and (mp.status = 'admitted' or (mp.status = 'waiting' and private.is_moderator(p_meeting)))
  order by mp.status, mp.role, pr.display_name
$$;

-- actions: admit, reject, remove, cohost, uncohost, transfer
create function public.manage_participant(p_meeting uuid, p_user uuid, p_action text) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); host uuid; target public.meeting_participants;
begin
  select host_id into host from public.meetings where id = p_meeting and status in ('scheduled', 'live') for update;
  if host is null or not private.is_moderator(p_meeting) then raise insufficient_privilege; end if;
  select * into target from public.meeting_participants where meeting_id = p_meeting and user_id = p_user;
  if target.id is null or p_user = host or p_user = uid then raise insufficient_privilege; end if;
  -- Only the host may act on a co-host or change roles.
  if uid <> host and (target.role = 'cohost' or p_action in ('cohost', 'uncohost', 'transfer')) then raise insufficient_privilege; end if;
  if p_action in ('admit', 'reject') then
    if target.status <> 'waiting' then return; end if;
    update public.meeting_participants set status = case when p_action = 'admit' then 'admitted' else 'rejected' end::public.admission_status,
      joined_at = case when p_action = 'admit' then now() end where id = target.id;
  elsif p_action = 'remove' then
    update public.meeting_participants set status = 'removed', role = 'participant', left_at = now() where id = target.id;
  elsif p_action in ('cohost', 'uncohost', 'transfer') and target.status = 'admitted' then
    if p_action = 'transfer' then
      update public.meetings set host_id = p_user where id = p_meeting and code !~ '^[0-9]{10}$';
      if not found then raise insufficient_privilege; end if;
      update public.meeting_participants set role = 'host' where id = target.id;
      update public.meeting_participants set role = 'cohost' where meeting_id = p_meeting and user_id = uid;
    else
      update public.meeting_participants set role = case when p_action = 'cohost' then 'cohost' else 'participant' end::public.meeting_role where id = target.id;
    end if;
  else
    raise exception 'bad_action';
  end if;
end $$;

create function public.update_meeting(p_meeting uuid, p_key text, p_value boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_moderator(p_meeting) or p_value is null then raise insufficient_privilege; end if;
  if p_key = 'locked' then update public.meetings set is_locked = p_value where id = p_meeting;
  elsif p_key = 'waiting_room' then update public.meetings set waiting_room = p_value where id = p_meeting;
  elsif p_key in ('allow_screen_share', 'allow_chat', 'allow_private_chat', 'allow_unmute') then
    execute format('update public.meeting_permissions set %I = $1 where meeting_id = $2', p_key) using p_value, p_meeting;
  else raise exception 'bad_key';
  end if;
end $$;

create function public.end_meeting(p_meeting uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_host(p_meeting) then raise insufficient_privilege; end if;
  update public.meetings set status = case when status = 'scheduled' then 'cancelled' else 'ended' end::public.meeting_status, ended_at = now()
  where id = p_meeting and status in ('scheduled', 'live');
  update public.meeting_participants set left_at = now() where meeting_id = p_meeting and left_at is null and status = 'admitted';
end $$;

do $$
declare f text;
begin
  foreach f in array array['create_meeting(text,text,boolean,timestamptz,int,text)','start_personal_meeting()','meeting_lobby(text)','join_meeting(text,text)',
    'meeting_people(uuid)','manage_participant(uuid,uuid,text)','update_meeting(uuid,text,boolean)','end_meeting(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function private.new_code() from public;

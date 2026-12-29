-- Personal history cleanup and meeting code reset. Run once, after 0014. Adds only; no existing data is removed.

-- 1. History: each user hides entries from their own list. Meetings, codes and records stay as they are.
create table public.meeting_history_hidden (
  user_id uuid not null references public.profiles (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (user_id, meeting_id)
);
alter table public.meeting_history_hidden enable row level security;
revoke all on public.meeting_history_hidden from anon, authenticated;
grant select on public.meeting_history_hidden to authenticated;
create policy history_hidden_own on public.meeting_history_hidden for select to authenticated using (user_id = (select auth.uid()));

-- p_meeting null clears the whole history. Returns how many entries were cleared.
create function public.clear_history(p_meeting uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null or private.is_blocked(uid) then raise insufficient_privilege; end if;
  insert into public.meeting_history_hidden (user_id, meeting_id)
  select uid, m.id from public.meetings m
  where m.status in ('ended', 'cancelled') and (p_meeting is null or m.id = p_meeting) and private.is_member(m.id)
  on conflict (user_id, meeting_id) do update set hidden_at = now();
  get diagnostics n = row_count;
  if p_meeting is not null and n = 0 then raise insufficient_privilege; end if;
  return n;
end $$;

-- 2. Meeting code reset. Every retired code is remembered so that it is never issued or accepted again.
create table private.revoked_codes (
  code text primary key,
  meeting_id uuid, -- no foreign key: the record must outlive the meeting
  revoked_by uuid not null,
  revoked_at timestamptz not null default now()
);
create index revoked_codes_by_idx on private.revoked_codes (revoked_by, revoked_at);

create function private.code_revoked(c text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.revoked_codes where code = c)
$$;

create or replace function private.new_code() returns text language plpgsql volatile set search_path = '' as $$
declare
  letters constant text := 'abcdefghjkmnpqrstuvwxyz';
  bytes bytea; c text; i int;
begin
  loop
    bytes := extensions.gen_random_bytes(10); c := '';
    for i in 0..9 loop c := c || substr(letters, get_byte(bytes, i) % length(letters) + 1, 1); end loop;
    c := substr(c, 1, 3) || '-' || substr(c, 4, 4) || '-' || substr(c, 8, 3);
    exit when not exists (select 1 from public.meetings where code = c) and not private.code_revoked(c);
  end loop;
  return c;
end $$;

create function private.new_personal_id() returns text language plpgsql volatile security definer set search_path = '' as $$
declare c text;
begin
  loop
    c := (1000000000 + floor(random() * 9000000000))::bigint::text;
    exit when not exists (select 1 from public.profiles where personal_meeting_id = c)
      and not exists (select 1 from public.meetings where code = c) and not private.code_revoked(c);
  end loop;
  return c;
end $$;

create or replace function private.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare name text := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 60);
begin
  if name = '' then name := 'User'; end if;
  insert into public.profiles (id, display_name, personal_meeting_id) values (new.id, name, private.new_personal_id());
  insert into public.user_settings (user_id) values (new.id);
  return new;
end $$;

-- Last line of defence, whatever writes the row.
create function private.refuse_revoked_code() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.code_revoked(to_jsonb(new) ->> tg_argv[0]) then raise unique_violation using message = 'revoked_code'; end if;
  return new;
end $$;
create trigger meetings_revoked_code before insert or update of code on public.meetings
  for each row execute function private.refuse_revoked_code('code');
create trigger profiles_revoked_code before insert or update of personal_meeting_id on public.profiles
  for each row execute function private.refuse_revoked_code('personal_meeting_id');

-- p_code is the code the caller sees. If it changed in the meantime, nothing happens.
create function public.reset_meeting_code(p_code text) returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.profiles; m public.meetings; mid uuid; fresh text; personal boolean;
begin
  if uid is null or private.is_blocked(uid) then raise insufficient_privilege; end if;
  -- One reset (or personal room start) at a time per user.
  select * into p from public.profiles where id = uid for update;
  personal := coalesce(p.personal_meeting_id = p_code, false);
  select * into m from public.meetings where code = p_code;
  if m.id is null and not personal then
    if exists (select 1 from private.revoked_codes where code = p_code and revoked_by = uid) then raise exception 'code_changed'; end if;
    raise insufficient_privilege;
  end if;
  if m.id is not null and m.host_id <> uid then raise insufficient_privilege; end if;
  if (select count(*) from private.revoked_codes where revoked_by = uid and revoked_at > now() - interval '1 hour') >= 10 then
    raise exception 'rate_limited';
  end if;
  mid := m.id;
  if mid is not null then
    -- Invitation rows first, then the meeting row: the same order redeem_invite takes them in.
    update public.meeting_invitations set revoked_at = now() where meeting_id = mid and revoked_at is null;
    select * into m from public.meetings where id = mid for update;
    if m.code <> p_code then raise exception 'code_changed'; end if;
    if m.status = 'live' then raise exception 'meeting_live'; end if;
    if not personal and m.status <> 'scheduled' then raise exception 'meeting_over'; end if;
  end if;
  fresh := case when personal then private.new_personal_id() else private.new_code() end;
  insert into private.revoked_codes (code, meeting_id, revoked_by) values (p_code, mid, uid);
  if personal then update public.profiles set personal_meeting_id = fresh where id = uid; end if;
  if mid is not null then
    update public.meetings set code = fresh where id = mid;
    -- People who got in with the old code must use the new one. Bans and co-hosts stay.
    delete from public.meeting_participants
      where meeting_id = mid and user_id <> uid and role = 'participant' and status in ('admitted', 'waiting');
  end if;
  return fresh;
end $$;

-- Same as before, with the profile row locked so it cannot overlap a reset.
create or replace function public.start_personal_meeting() returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.profiles; m public.meetings;
begin
  if uid is null then raise insufficient_privilege; end if;
  select * into p from public.profiles where id = uid for update;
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

create or replace function public.join_meeting(p_code text, p_password text default null) returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m public.meetings; p public.meeting_participants; secret text; next_status public.admission_status;
begin
  if uid is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text));
  delete from private.join_attempts where user_id = uid and at < now() - interval '5 minutes';
  if (select count(*) from private.join_attempts where user_id = uid) >= 10 then return 'rate_limited'; end if;
  -- Waits for a code reset in progress, then re-reads: the old code no longer matches.
  select * into m from public.meetings where code = lower(btrim(p_code)) for key share;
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

revoke all on function private.code_revoked(text), private.new_code(), private.new_personal_id(), private.refuse_revoked_code() from public;
do $$
declare f text;
begin
  foreach f in array array['clear_history(uuid)', 'reset_meeting_code(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

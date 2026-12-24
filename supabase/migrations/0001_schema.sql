-- AZLA core schema. Every table has RLS enabled; writes not granted here
-- are reserved for server-side functions added in later phases.
create schema if not exists private;

create type public.meeting_status as enum ('scheduled', 'live', 'ended', 'cancelled');
create type public.meeting_role as enum ('host', 'cohost', 'participant');
create type public.admission_status as enum ('waiting', 'admitted', 'rejected', 'removed');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  avatar_url text check (avatar_url is null or avatar_url like '%/storage/v1/object/public/avatars/' || id::text || '/%'),
  personal_meeting_id text not null unique check (personal_meeting_id ~ '^[0-9]{10}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  locale text not null default 'en' check (locale in ('en', 'id')),
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Za-z0-9-]{8,32}$'),
  title text not null check (char_length(title) between 1 and 120),
  status public.meeting_status not null default 'scheduled',
  is_locked boolean not null default false,
  waiting_room boolean not null default true,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ended_at is null or started_at is null or ended_at >= started_at)
);
create index meetings_host_idx on public.meetings (host_id, created_at desc);

-- Password hashes live apart so that no client role can ever select them.
create table private.meeting_secrets (
  meeting_id uuid primary key references public.meetings (id) on delete cascade,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table public.meeting_schedules (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null unique references public.meetings (id) on delete cascade,
  starts_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes between 5 and 1440),
  timezone text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index meeting_schedules_start_idx on public.meeting_schedules (starts_at);

create table public.meeting_participants (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.meeting_role not null default 'participant',
  status public.admission_status not null default 'waiting',
  joined_at timestamptz,
  left_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (meeting_id, user_id)
);
create index meeting_participants_user_idx on public.meeting_participants (user_id);

create table public.meeting_permissions (
  meeting_id uuid primary key references public.meetings (id) on delete cascade,
  allow_screen_share boolean not null default true,
  allow_chat boolean not null default true,
  allow_private_chat boolean not null default true,
  allow_unmute boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.meeting_invitations (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  email text not null check (char_length(email) <= 254),
  invited_by uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (meeting_id, email)
);

create table public.meeting_messages (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index meeting_messages_meeting_idx on public.meeting_messages (meeting_id, created_at);

create table public.meeting_recordings (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  storage_path text not null unique,
  duration_seconds integer check (duration_seconds >= 0),
  created_at timestamptz not null default now()
);
create index meeting_recordings_meeting_idx on public.meeting_recordings (meeting_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (char_length(kind) <= 40),
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- updated_at
create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','user_settings','meetings','meeting_schedules','meeting_participants','meeting_permissions'] loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function private.touch()', t, t);
  end loop;
end $$;

-- profile + settings for every new account
create function private.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  pmi text;
  name text := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 60);
begin
  if name = '' then name := 'User'; end if;
  loop
    pmi := (1000000000 + floor(random() * 9000000000))::bigint::text;
    exit when not exists (select 1 from public.profiles where personal_meeting_id = pmi);
  end loop;
  insert into public.profiles (id, display_name, personal_meeting_id) values (new.id, name, pmi);
  insert into public.user_settings (user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- membership helpers (security definer avoids recursive policies)
create function private.is_host(mid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.meetings where id = mid and host_id = (select auth.uid()))
$$;
create function private.is_member(mid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_host(mid) or exists (
    select 1 from public.meeting_participants
    where meeting_id = mid and user_id = (select auth.uid()) and status = 'admitted')
$$;

revoke all on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function private.is_host(uuid), private.is_member(uuid) to authenticated;

-- privileges: start from nothing, grant only what clients need
do $$
declare t text;
begin
  foreach t in array array['profiles','user_settings','meetings','meeting_schedules','meeting_participants','meeting_permissions','meeting_invitations','meeting_messages','meeting_recordings','notifications'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

grant update (display_name, avatar_url) on public.profiles to authenticated;
grant update (locale, theme) on public.user_settings to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant delete on public.notifications to authenticated;

create policy profiles_select_own on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy settings_select_own on public.user_settings for select to authenticated using (user_id = (select auth.uid()));
create policy settings_update_own on public.user_settings for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy meetings_select on public.meetings for select to authenticated using (host_id = (select auth.uid()) or private.is_member(id));
create policy schedules_select on public.meeting_schedules for select to authenticated using (private.is_member(meeting_id));
create policy permissions_select on public.meeting_permissions for select to authenticated using (private.is_member(meeting_id));
create policy participants_select on public.meeting_participants for select to authenticated using (user_id = (select auth.uid()) or private.is_member(meeting_id));
create policy invitations_select_host on public.meeting_invitations for select to authenticated using (private.is_host(meeting_id));
create policy recordings_select_host on public.meeting_recordings for select to authenticated using (private.is_host(meeting_id));
create policy messages_select on public.meeting_messages for select to authenticated using (
  private.is_member(meeting_id) and (recipient_id is null or (select auth.uid()) in (sender_id, recipient_id)));
create policy notifications_select_own on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete_own on public.notifications for delete to authenticated using (user_id = (select auth.uid()));

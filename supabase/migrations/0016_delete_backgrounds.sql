-- Delete meeting, and virtual background library. Run once, after 0015. No existing rows are removed.

-- 1. Delete meeting: the row and its records are kept (retention), access and codes are withdrawn.
alter table public.meetings add column deleted_at timestamptz, add column deleted_by uuid;

create or replace function private.is_host(mid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select not private.is_blocked((select auth.uid()))
    and exists (select 1 from public.meetings where id = mid and host_id = (select auth.uid()) and deleted_at is null)
$$;
create or replace function private.is_member(mid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select not private.is_blocked((select auth.uid()))
    and exists (select 1 from public.meetings where id = mid and deleted_at is null)
    and (private.is_host(mid) or exists (select 1 from public.meeting_participants
      where meeting_id = mid and user_id = (select auth.uid()) and status = 'admitted'))
$$;
create or replace function private.is_moderator(mid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select not private.is_blocked((select auth.uid()))
    and exists (select 1 from public.meetings where id = mid and deleted_at is null)
    and (private.is_host(mid) or exists (select 1 from public.meeting_participants
      where meeting_id = mid and user_id = (select auth.uid()) and role = 'cohost' and status = 'admitted'))
$$;
create policy meetings_not_deleted on public.meetings as restrictive for select to authenticated using (deleted_at is null);

create function public.delete_meeting(p_meeting uuid) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m public.meetings; owner boolean;
begin
  if uid is null or private.is_blocked(uid) then raise insufficient_privilege; end if;
  select * into m from public.meetings where id = p_meeting and deleted_at is null;
  if m.id is null then raise insufficient_privilege; end if;
  owner := m.host_id = uid;
  if not owner and not private.is_super_session() then raise insufficient_privilege; end if;
  -- Same lock order as a code reset: profile, invitations, meeting.
  perform 1 from public.profiles where id = m.host_id for update;
  update public.meeting_invitations set revoked_at = coalesce(revoked_at, now()) where meeting_id = m.id;
  select * into m from public.meetings where id = p_meeting and deleted_at is null for update;
  if m.id is null then raise insufficient_privilege; end if;
  -- The all-zero author keeps deletions out of the hourly reset limit.
  insert into private.revoked_codes (code, meeting_id, revoked_by)
    values (m.code, m.id, '00000000-0000-0000-0000-000000000000') on conflict (code) do nothing;
  update public.profiles set personal_meeting_id = private.new_personal_id() where id = m.host_id and personal_meeting_id = m.code;
  update public.meetings set deleted_at = now(), deleted_by = uid,
    code = 'del-' || encode(extensions.gen_random_bytes(12), 'hex'),
    status = case when status = 'scheduled' then 'cancelled' when status = 'live' then 'ended' else status end,
    ended_at = coalesce(ended_at, now())
  where id = m.id;
  update public.meeting_participants set left_at = coalesce(left_at, now()) where meeting_id = m.id;
  update public.meeting_participants set status = 'rejected' where meeting_id = m.id and status = 'waiting';
  if not owner then
    perform public.record_admin_event(uid, 'meeting_deleted', m.id::text, 'success', null, null, null);
  end if;
end $$;
revoke all on function public.delete_meeting(uuid) from public, anon;
grant execute on function public.delete_meeting(uuid) to authenticated;

-- 2. Virtual backgrounds. owner_id null = library managed by administrators.
create function private.is_admin_session() returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return true;
exception when insufficient_privilege then return false;
end $$;

create table public.backgrounds (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  category text not null default '' check (char_length(category) <= 40),
  path text not null unique,
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create index backgrounds_owner_idx on public.backgrounds (owner_id, created_at desc);
alter table public.backgrounds enable row level security;
revoke all on public.backgrounds from anon, authenticated;
grant select, insert, delete on public.backgrounds to authenticated;
grant update (name, category, published) on public.backgrounds to authenticated;

create function private.background_room(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select (select count(*) from storage.objects where bucket_id = 'backgrounds' and name like uid::text || '/%') < 20
$$;

create policy backgrounds_read on public.backgrounds for select to authenticated using (
  not private.is_blocked((select auth.uid()))
  and (owner_id = (select auth.uid()) or (owner_id is null and (published or private.is_admin_session()))));
create policy backgrounds_add on public.backgrounds for insert to authenticated with check (
  not private.is_blocked((select auth.uid())) and (
    (owner_id = (select auth.uid()) and path like (select auth.uid())::text || '/%' and not published)
    or (owner_id is null and path like 'library/%' and private.is_admin_session())));
create policy backgrounds_edit on public.backgrounds for update to authenticated
  using (owner_id is null and private.is_admin_session()) with check (owner_id is null and private.is_admin_session());
create policy backgrounds_remove on public.backgrounds for delete to authenticated using (
  owner_id = (select auth.uid()) or (owner_id is null and private.is_admin_session()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('backgrounds', 'backgrounds', false, 3145728, array['image/png', 'image/jpeg', 'image/webp']);

create policy bg_files_read on storage.objects for select to authenticated using (
  bucket_id = 'backgrounds' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or ((storage.foldername(name))[1] = 'library'
      and (private.is_admin_session() or exists (select 1 from public.backgrounds b where b.path = storage.objects.name and b.published)))));
create policy bg_files_add on storage.objects for insert to authenticated with check (
  bucket_id = 'backgrounds' and name ~ '\.(jpg|png|webp)$' and not private.is_blocked((select auth.uid())) and (
    ((storage.foldername(name))[1] = (select auth.uid())::text and private.background_room((select auth.uid())))
    or ((storage.foldername(name))[1] = 'library' and private.is_admin_session())));
create policy bg_files_remove on storage.objects for delete to authenticated using (
  bucket_id = 'backgrounds' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or ((storage.foldername(name))[1] = 'library' and private.is_admin_session())));

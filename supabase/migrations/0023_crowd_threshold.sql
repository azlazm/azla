-- The 40-minute limit now starts with the sixth person (host included) instead of the eleventh.
-- Run once, after 0022. Only the head-count function changes; no rows are touched.
create or replace function private.note_crowd() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'admitted' then
    perform 1 from public.meetings where id = new.meeting_id and crowded_at is null for update;
    if found and (select count(*) from public.meeting_participants where meeting_id = new.meeting_id and status = 'admitted') > 5 then
      update public.meetings set crowded_at = now() where id = new.meeting_id;
    end if;
  end if;
  return null;
end $$;
revoke all on function private.note_crowd() from public, anon, authenticated;

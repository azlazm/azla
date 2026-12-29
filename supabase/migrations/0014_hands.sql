-- Instant raised hands. Run once, after 0013.
create function public.clear_hands(p_meeting uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_moderator(p_meeting) then raise insufficient_privilege; end if;
  update public.meeting_participants set hand_raised_at = null where meeting_id = p_meeting and hand_raised_at is not null;
end $$;
revoke all on function public.clear_hands(uuid) from public, anon;
grant execute on function public.clear_hands(uuid) to authenticated;

-- Realtime still applies row level security to what each person receives.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'meeting_participants') then
    alter publication supabase_realtime add table public.meeting_participants;
  end if;
end $$;

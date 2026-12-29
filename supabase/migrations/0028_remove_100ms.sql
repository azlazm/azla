-- Removes the 100ms objects created by 0026. Run once, after 0027.
-- Nothing belonging to LiveKit, meetings, accounts or maintenance is changed.
begin;

-- Stops, and changes nothing, if 100ms was ever actually used.
do $$ begin
  if exists (select 1 from public.hms_meetings) or exists (select 1 from public.hms_presence)
     or exists (select 1 from public.hms_events) then
    raise exception '100ms tables contain data; nothing was removed';
  end if;
end $$;

drop trigger meetings_hms_restrict on public.meetings;
drop trigger meetings_hms_reset on public.meetings;
drop trigger permissions_hms_restrict on public.meeting_permissions;

drop function public.admin_set_video_providers(boolean, text, int, int, int, int, int, text, text);
drop function public.admin_video_providers();
drop function public.hms_heartbeat(uuid);
drop function public.hms_livekit_failed();
drop function public.hms_rooms(uuid);
drop function public.hms_seat(uuid, uuid, int);
drop function public.hms_set_room(uuid, text);
drop function public.hms_choose(uuid, boolean);
drop function private.hms_reset();
drop function private.hms_restrict();
drop function private.hms_in_use(uuid);
drop function private.hms_eligible(uuid);
drop function private.hms_usage();
drop function private.lk_usage();

drop table public.hms_events;
drop table public.hms_presence;
drop table public.hms_meetings;
drop table public.hms_settings;

commit;

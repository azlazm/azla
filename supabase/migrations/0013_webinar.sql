-- Webinar mode: only hosts, co-hosts and chosen presenters may publish. Run once, after 0012.
alter table public.meetings add column webinar boolean not null default false;
alter table public.meeting_participants add column is_presenter boolean not null default false;

create or replace function public.update_meeting(p_meeting uuid, p_key text, p_value boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_moderator(p_meeting) or p_value is null then raise insufficient_privilege; end if;
  if p_key = 'locked' then update public.meetings set is_locked = p_value where id = p_meeting;
  elsif p_key = 'waiting_room' then update public.meetings set waiting_room = p_value where id = p_meeting;
  elsif p_key = 'webinar' then update public.meetings set webinar = p_value where id = p_meeting;
  elsif p_key in ('allow_screen_share', 'allow_chat', 'allow_private_chat', 'allow_unmute', 'allow_whiteboard') then
    execute format('update public.meeting_permissions set %I = $1 where meeting_id = $2', p_key) using p_value, p_meeting;
  else raise exception 'bad_key';
  end if;
end $$;

create function public.set_presenter(p_meeting uuid, p_user uuid, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_moderator(p_meeting) or p_on is null
     or not exists (select 1 from public.meetings where id = p_meeting and status in ('scheduled', 'live')) then
    raise insufficient_privilege;
  end if;
  update public.meeting_participants set is_presenter = p_on
  where meeting_id = p_meeting and user_id = p_user and status = 'admitted' and role = 'participant';
  if not found then raise insufficient_privilege; end if;
end $$;
revoke all on function public.set_presenter(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_presenter(uuid, uuid, boolean) to authenticated;

-- A removed person does not keep the presenter mark.
create function private.clear_presenter() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status <> 'admitted' then new.is_presenter := false; end if;
  return new;
end $$;
create trigger clear_presenter before update on public.meeting_participants for each row execute function private.clear_presenter();

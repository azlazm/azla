-- Chat, reactions and raised hands. Safe to run once, after 0003.
alter table public.meeting_messages
  add column kind text not null default 'text' check (kind in ('text', 'reaction')),
  add column sender_name text not null default '',
  add column recipient_name text;
alter table public.meeting_participants add column hand_raised_at timestamptz;

-- All messages go through this function; it returns a result code.
create function public.send_message(p_meeting uuid, p_body text, p_recipient uuid default null, p_kind text default 'text')
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); rules public.meeting_permissions; moderator boolean; text_body text := btrim(coalesce(p_body, '')); to_name text;
begin
  if uid is null or not private.is_member(p_meeting) then raise insufficient_privilege; end if;
  if not exists (select 1 from public.meetings where id = p_meeting and status = 'live') then return 'not_live'; end if;
  if p_kind is null or p_kind not in ('text', 'reaction') or char_length(text_body) not between 1 and 2000 then return 'invalid'; end if;
  if p_kind = 'reaction' and (p_recipient is not null or text_body not in ('👍', '👏', '❤️', '😂', '🎉')) then return 'invalid'; end if;
  moderator := private.is_moderator(p_meeting);
  select * into rules from public.meeting_permissions where meeting_id = p_meeting;
  if not moderator and not rules.allow_chat then return 'chat_disabled'; end if;
  if p_recipient is not null then
    if not moderator and not rules.allow_private_chat then return 'private_disabled'; end if;
    select pr.display_name into to_name from public.meeting_participants mp join public.profiles pr on pr.id = mp.user_id
    where mp.meeting_id = p_meeting and mp.user_id = p_recipient and mp.status = 'admitted' and p_recipient <> uid;
    if to_name is null then return 'invalid_recipient'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('message:' || uid::text));
  if (select count(*) from public.meeting_messages where meeting_id = p_meeting and sender_id = uid and created_at > clock_timestamp() - interval '10 seconds') >= 10 then
    return 'rate_limited';
  end if;
  insert into public.meeting_messages (meeting_id, sender_id, sender_name, recipient_id, recipient_name, kind, body, created_at)
  values (p_meeting, uid, (select display_name from public.profiles where id = uid), p_recipient, to_name, p_kind, text_body, clock_timestamp());
  return 'sent';
end $$;

-- Anyone may raise or lower their own hand; moderators may lower other hands.
create function public.set_hand(p_meeting uuid, p_user uuid, p_raised boolean) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or p_raised is null or not private.is_member(p_meeting) then raise insufficient_privilege; end if;
  if p_user <> uid and (p_raised or not private.is_moderator(p_meeting)) then raise insufficient_privilege; end if;
  update public.meeting_participants set hand_raised_at = case when p_raised then coalesce(hand_raised_at, clock_timestamp()) end
  where meeting_id = p_meeting and user_id = p_user and status = 'admitted';
end $$;

-- A reopened personal room starts with an empty chat.
create function private.clear_chat() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.meeting_messages where meeting_id = new.id;
  update public.meeting_participants set hand_raised_at = null where meeting_id = new.id;
  return new;
end $$;
create trigger meetings_clear_chat after update of status on public.meetings
  for each row when (old.status = 'ended' and new.status = 'live') execute function private.clear_chat();

revoke all on function private.clear_chat() from public;
revoke all on function public.send_message(uuid, text, uuid, text), public.set_hand(uuid, uuid, boolean) from public, anon;
grant execute on function public.send_message(uuid, text, uuid, text), public.set_hand(uuid, uuid, boolean) to authenticated;

-- Instant delivery through Supabase Realtime (row level security still applies).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.meeting_messages;
  end if;
end $$;

-- Reactions through AZLA's own database, so they reach everyone whichever video provider is in use.
-- Run once, after 0030. No existing rows are changed.
begin;

create table public.meeting_reactions (
  id bigint generated always as identity primary key,
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  user_id uuid not null,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '👏', '🎉', '😮', '😢', '🔥', '🙌', '❤️‍🔥')),
  created_at timestamptz not null default now()
);
create index meeting_reactions_recent on public.meeting_reactions (meeting_id, created_at);
alter table public.meeting_reactions enable row level security;
revoke all on public.meeting_reactions from anon, authenticated;
grant select on public.meeting_reactions to authenticated;
create policy meeting_reactions_read on public.meeting_reactions for select to authenticated using (private.is_member(meeting_id));

create function public.send_reaction(p_meeting uuid, p_emoji text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_live_member(p_meeting);
  if private.in_maintenance() then return; end if;
  -- At most one a second for each person; extra ones are dropped.
  perform pg_advisory_xact_lock(hashtext('reaction:' || auth.uid()::text));
  if exists (select 1 from public.meeting_reactions where meeting_id = p_meeting and user_id = auth.uid()
      and created_at > clock_timestamp() - interval '1 second') then return; end if;
  -- They are only shown for a few seconds, so old ones are not kept.
  delete from public.meeting_reactions where meeting_id = p_meeting and created_at < now() - interval '1 minute';
  insert into public.meeting_reactions (meeting_id, user_id, emoji, created_at) values (p_meeting, auth.uid(), p_emoji, clock_timestamp());
end $$;
revoke all on function public.send_reaction(uuid, text) from public, anon;
grant execute on function public.send_reaction(uuid, text) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.meeting_reactions;
  end if;
end $$;
commit;

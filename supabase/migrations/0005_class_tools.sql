-- Polls, whiteboard and attendance. Run once, after 0004.
alter table public.meeting_permissions add column allow_whiteboard boolean not null default false;

create table public.meeting_polls (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  question text not null check (char_length(question) between 1 and 300),
  options text[] not null check (cardinality(options) between 2 and 6),
  is_open boolean not null default true,
  created_at timestamptz not null default now()
);
create index meeting_polls_meeting_idx on public.meeting_polls (meeting_id, created_at);

create table public.meeting_poll_votes (
  poll_id uuid not null references public.meeting_polls (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  choice int not null check (choice between 0 and 5),
  primary key (poll_id, user_id)
);

-- A row with null points marks "board cleared".
create table public.meeting_strokes (
  id bigint generated always as identity primary key,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  points jsonb,
  color text not null default '#000000',
  width int not null default 4
);
create index meeting_strokes_meeting_idx on public.meeting_strokes (meeting_id, id);

alter table public.meeting_polls enable row level security;
alter table public.meeting_poll_votes enable row level security;
alter table public.meeting_strokes enable row level security;
revoke all on public.meeting_polls, public.meeting_poll_votes, public.meeting_strokes from anon, authenticated;
-- Polls are read through poll_results() so that counts stay hidden while voting is open.
grant select on public.meeting_strokes to authenticated;
create policy strokes_select on public.meeting_strokes for select to authenticated using (private.is_member(meeting_id));

create function private.require_live_member(mid uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_member(mid)
     or not exists (select 1 from public.meetings where id = mid and status = 'live') then
    raise insufficient_privilege;
  end if;
end $$;

create function public.create_poll(p_meeting uuid, p_question text, p_options text[]) returns void language plpgsql security definer set search_path = '' as $$
declare cleaned text[];
begin
  perform private.require_live_member(p_meeting);
  if not private.is_moderator(p_meeting) then raise insufficient_privilege; end if;
  select array_agg(btrim(o) order by n) into cleaned from unnest(p_options) with ordinality as x(o, n) where btrim(o) <> '';
  if cleaned is null or cardinality(cleaned) not between 2 and 6 or exists (select 1 from unnest(cleaned) o where char_length(o) > 120) then
    raise exception 'bad_poll';
  end if;
  if (select count(*) from public.meeting_polls where meeting_id = p_meeting) >= 30 then raise exception 'too_many'; end if;
  insert into public.meeting_polls (meeting_id, question, options) values (p_meeting, btrim(p_question), cleaned);
end $$;

create function public.vote_poll(p_poll uuid, p_choice int) returns void language plpgsql security definer set search_path = '' as $$
declare p public.meeting_polls;
begin
  select * into p from public.meeting_polls where id = p_poll for share;
  if p.id is null then raise insufficient_privilege; end if;
  perform private.require_live_member(p.meeting_id);
  if not p.is_open or p_choice is null or p_choice < 0 or p_choice >= cardinality(p.options) then raise exception 'bad_vote'; end if;
  insert into public.meeting_poll_votes (poll_id, user_id, choice) values (p_poll, auth.uid(), p_choice)
  on conflict (poll_id, user_id) do update set choice = excluded.choice;
end $$;

create function public.close_poll(p_poll uuid) returns void language plpgsql security definer set search_path = '' as $$
declare mid uuid;
begin
  select meeting_id into mid from public.meeting_polls where id = p_poll;
  if mid is null or not private.is_moderator(mid) then raise insufficient_privilege; end if;
  update public.meeting_polls set is_open = false where id = p_poll;
end $$;

create function public.poll_results(p_meeting uuid)
returns table (id uuid, question text, options text[], is_open boolean, mine int, counts int[])
language sql stable security definer set search_path = '' as $$
  select p.id, p.question, p.options, p.is_open,
    (select v.choice from public.meeting_poll_votes v where v.poll_id = p.id and v.user_id = auth.uid()),
    case when not p.is_open or private.is_moderator(p_meeting) then
      array(select (select count(*)::int from public.meeting_poll_votes v where v.poll_id = p.id and v.choice = i)
            from generate_series(0, cardinality(p.options) - 1) i order by i)
    end
  from public.meeting_polls p
  where p.meeting_id = p_meeting and private.is_member(p_meeting)
  order by p.created_at desc
$$;

create function public.add_stroke(p_meeting uuid, p_points jsonb, p_color text, p_width int) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_live_member(p_meeting);
  if not private.is_moderator(p_meeting) and not (select allow_whiteboard from public.meeting_permissions where meeting_id = p_meeting) then
    raise insufficient_privilege;
  end if;
  if p_points is null or jsonb_typeof(p_points) <> 'array' then raise exception 'bad_stroke'; end if;
  if jsonb_array_length(p_points) not between 2 and 1000 or jsonb_array_length(p_points) % 2 <> 0
     or exists (select 1 from jsonb_array_elements(p_points) e where
       case when jsonb_typeof(e) = 'number' then e::text::numeric not between 0 and 1 else true end)
     or p_color is null or p_color !~ '^#[0-9a-f]{6}$' or p_width is null or p_width not between 1 and 60 then
    raise exception 'bad_stroke';
  end if;
  -- One writer at a time per board, so ids become visible in order.
  perform pg_advisory_xact_lock(hashtext('board:' || p_meeting::text));
  if (select count(*) from public.meeting_strokes where meeting_id = p_meeting) >= 3000 then raise exception 'board_full'; end if;
  insert into public.meeting_strokes (meeting_id, points, color, width) values (p_meeting, p_points, p_color, p_width);
end $$;

create function public.clear_board(p_meeting uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_live_member(p_meeting);
  if not private.is_moderator(p_meeting) then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtext('board:' || p_meeting::text));
  delete from public.meeting_strokes where meeting_id = p_meeting;
  insert into public.meeting_strokes (meeting_id) values (p_meeting);
end $$;

-- Who was let into the room, and when. Moderators only.
create function public.attendance(p_meeting uuid)
returns table (display_name text, role public.meeting_role, status public.admission_status, joined_at timestamptz, left_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_moderator(p_meeting) then raise insufficient_privilege; end if;
  return query select pr.display_name, mp.role, mp.status, mp.joined_at, mp.left_at
  from public.meeting_participants mp join public.profiles pr on pr.id = mp.user_id
  where mp.meeting_id = p_meeting and mp.joined_at is not null order by mp.joined_at;
end $$;

create or replace function public.update_meeting(p_meeting uuid, p_key text, p_value boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_moderator(p_meeting) or p_value is null then raise insufficient_privilege; end if;
  if p_key = 'locked' then update public.meetings set is_locked = p_value where id = p_meeting;
  elsif p_key = 'waiting_room' then update public.meetings set waiting_room = p_value where id = p_meeting;
  elsif p_key in ('allow_screen_share', 'allow_chat', 'allow_private_chat', 'allow_unmute', 'allow_whiteboard') then
    execute format('update public.meeting_permissions set %I = $1 where meeting_id = $2', p_key) using p_value, p_meeting;
  else raise exception 'bad_key';
  end if;
end $$;

-- A reopened personal room also starts without old polls and drawings.
create or replace function private.clear_chat() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.meeting_messages where meeting_id = new.id;
  delete from public.meeting_polls where meeting_id = new.id;
  delete from public.meeting_strokes where meeting_id = new.id;
  update public.meeting_participants set hand_raised_at = null where meeting_id = new.id;
  return new;
end $$;

revoke all on function private.require_live_member(uuid) from public;
do $$
declare f text;
begin
  foreach f in array array['create_poll(uuid,text,text[])','vote_poll(uuid,int)','close_poll(uuid)','poll_results(uuid)',
    'add_stroke(uuid,jsonb,text,int)','clear_board(uuid)','attendance(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.meeting_strokes;
  end if;
end $$;

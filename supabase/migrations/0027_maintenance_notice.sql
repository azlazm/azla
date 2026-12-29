-- The maintenance announcement, delivered through the existing notification bell.
-- Run once, after 0024. Adds notification rows only. It never changes the maintenance switch,
-- and it removes nothing.

-- One row per person, always under the same key, so it can never be duplicated.
-- p_user null means everyone. A null message means "show the standard text in the reader's language".
create function private.announce_maintenance(p_message text, p_user uuid default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, dedupe_key, payload, message)
  select p.id, 'maintenance', 'maintenance', '{"active": true}'::jsonb, nullif(btrim(p_message), '')
  from public.profiles p
  where (p_user is null or p.id = p_user) and not private.is_blocked(p.id)
  on conflict (user_id, dedupe_key) do update
    set payload = excluded.payload, message = excluded.message, read_at = null, created_at = now()
$$;

create function private.maintenance_notice() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.enabled and not old.enabled then
    perform private.announce_maintenance(new.message);
  elsif new.enabled and new.message is distinct from old.message then
    -- New wording only: what each person has read stays read.
    update public.notifications set message = nullif(btrim(new.message), '') where dedupe_key = 'maintenance';
  elsif old.enabled and not new.enabled then
    -- Kept as history, shown as finished.
    update public.notifications set payload = '{"active": false}'::jsonb, message = null where dedupe_key = 'maintenance';
  end if;
  return new;
end $$;
create trigger maintenance_announce after update on public.maintenance
  for each row execute function private.maintenance_notice();

-- Someone who registers during maintenance is told too. A failure here must never stop a registration.
create function private.maintenance_newcomer() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    if private.in_maintenance() then
      perform private.announce_maintenance((select message from public.maintenance), new.id);
    end if;
  exception when others then
    raise warning 'maintenance notice not created: %', sqlerrm;
  end;
  return new;
end $$;
create trigger profiles_maintenance_notice after insert on public.profiles
  for each row execute function private.maintenance_newcomer();

revoke all on function private.announce_maintenance(text, uuid), private.maintenance_notice(), private.maintenance_newcomer()
  from public, anon, authenticated;

-- If maintenance is already on, tell the people who are registered now.
select private.announce_maintenance(message) from public.maintenance where enabled;

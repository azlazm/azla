-- System maintenance: one global switch that stops new meetings and new connections.
-- Run once, after 0023. No rows are changed or removed.

create table public.maintenance (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  message text not null default '' check (char_length(message) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.maintenance default values;

-- Row level security with no policy, and no grants: only the functions below reach the row.
alter table public.maintenance enable row level security;
revoke all on public.maintenance from anon, authenticated;

create function private.in_maintenance() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled from public.maintenance), false)
$$;

-- What everyone may know: the switch and the announcement, nothing about who set them.
create function public.maintenance_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('enabled', enabled, 'message', case when enabled then message else '' end) from public.maintenance
$$;
grant execute on function public.maintenance_status() to anon, authenticated;

create function public.admin_maintenance() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object('enabled', enabled, 'message', message, 'updated_at', updated_at,
    'live', (select count(*) from public.meetings where status = 'live')) from public.maintenance);
end $$;

create function public.admin_set_maintenance(p_enabled boolean, p_message text, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare was boolean; note text := btrim(coalesce(p_message, ''));
begin
  perform private.require_admin();
  if p_enabled is null or char_length(note) > 500 then raise exception 'invalid'; end if;
  select enabled into was from public.maintenance for update;
  update public.maintenance set enabled = p_enabled, message = note, updated_at = now(), updated_by = auth.uid() where id;
  perform public.record_admin_event(auth.uid(),
    case when p_enabled and not was then 'maintenance_enabled' when was and not p_enabled then 'maintenance_disabled' else 'maintenance_updated' end,
    'system', 'success', p_ip, p_request, note);
end $$;
revoke all on function public.admin_maintenance(), public.admin_set_maintenance(boolean, text, text, text) from public, anon;
grant execute on function public.admin_maintenance(), public.admin_set_maintenance(boolean, text, text, text) to authenticated;

-- The rules sit on the tables, so every way of creating, starting or joining obeys them,
-- including direct calls from a browser. Ending and leaving stay possible.
create function private.maintenance_meetings() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.in_maintenance() and (tg_op = 'INSERT' or (new.status = 'live' and old.status is distinct from 'live')) then
    raise exception 'maintenance';
  end if;
  return new;
end $$;
create trigger meetings_maintenance before insert or update on public.meetings
  for each row execute function private.maintenance_meetings();

create function private.maintenance_participants() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.in_maintenance() and new.status in ('admitted', 'waiting')
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    raise exception 'maintenance';
  end if;
  return new;
end $$;
create trigger participants_maintenance before insert or update on public.meeting_participants
  for each row execute function private.maintenance_participants();

revoke all on function private.in_maintenance(), private.maintenance_meetings(), private.maintenance_participants() from public, anon, authenticated;

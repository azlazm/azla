-- Accounts created through Google carry their name as full_name or name. Only new accounts are affected;
-- no existing row is changed and nothing is removed.
create or replace function private.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare name text := left(btrim(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), 60);
begin
  if name = '' then name := 'User'; end if;
  insert into public.profiles (id, display_name, personal_meeting_id) values (new.id, name, private.new_personal_id());
  insert into public.user_settings (user_id) values (new.id);
  return new;
end $$;

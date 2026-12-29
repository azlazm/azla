-- Language preference per account. Run once, after 0016. Existing rows are not changed.
alter table public.user_settings add column preferred_locale text
  check (preferred_locale in ('en', 'id', 'es', 'ar', 'zh'));
grant update (preferred_locale) on public.user_settings to authenticated;

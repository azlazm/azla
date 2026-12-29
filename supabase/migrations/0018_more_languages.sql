-- Allows every planned language, so later translation batches need no database change. Run once, after 0017.
alter table public.user_settings drop constraint user_settings_preferred_locale_check;
alter table public.user_settings add constraint user_settings_preferred_locale_check check (preferred_locale in
  ('en', 'id', 'es', 'pt', 'fr', 'de', 'ja', 'ko', 'zh', 'zh-Hant', 'ar', 'hi', 'ru', 'tr', 'th', 'vi', 'it', 'nl'));

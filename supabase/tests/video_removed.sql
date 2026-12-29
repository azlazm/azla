do $$ begin
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname like 'hms\_%')
     or exists (select 1 from pg_proc where proname like '%hms%' or proname in ('lk_usage', 'admin_video_providers', 'admin_set_video_providers'))
     or exists (select 1 from pg_trigger where tgname like '%hms%') then
    raise exception 'FAIL 100ms objects remain';
  end if;
  raise notice 'ok no 100ms objects remain';
end $$;

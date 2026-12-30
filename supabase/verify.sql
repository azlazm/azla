-- Read-only. Shows which migrations are in place; every row should say true.
select '0001 schema' as migration, to_regclass('public.meetings') is not null as installed
union all select '0003 meetings', to_regprocedure('public.join_meeting(text,text)') is not null
union all select '0004 chat', to_regprocedure('public.send_message(uuid,text,uuid,text)') is not null
union all select '0005 class tools', to_regprocedure('public.attendance(uuid)') is not null
union all select '0006 security', to_regprocedure('public.allow_video_token()') is not null
union all select '0007 admin', to_regprocedure('public.admin_stats()') is not null
union all select '0008 users', to_regprocedure('public.admin_users(text,public.account_state,int)') is not null
union all select '0009 premium', to_regprocedure('public.my_premium()') is not null
union all select '0010 payments', to_regprocedure('public.submit_payment(text,bigint,text,text)') is not null
union all select '0011 invites', to_regprocedure('public.redeem_invite(text)') is not null
union all select '0012 server reads', has_table_privilege('service_role', 'public.premium_plans', 'select')
union all select '0013 webinar', to_regprocedure('public.set_presenter(uuid,uuid,boolean)') is not null
union all select '0014 hands', to_regprocedure('public.clear_hands(uuid)') is not null
union all select '0015 history and codes', to_regprocedure('public.reset_meeting_code(text)') is not null and to_regprocedure('public.clear_history(uuid)') is not null
union all select '0016 delete and backgrounds', to_regprocedure('public.delete_meeting(uuid)') is not null and to_regclass('public.backgrounds') is not null
union all select '0017 languages', has_column_privilege('authenticated', 'public.user_settings', 'preferred_locale', 'update')
union all select '0018 more languages', exists (select 1 from pg_constraint where conname = 'user_settings_preferred_locale_check' and pg_get_constraintdef(oid) like '%zh-Hant%')
union all select '0019 notifications and reports', to_regprocedure('public.admin_analytics(text)') is not null and to_regclass('public.user_reports') is not null
union all select '0019 reminder schedule (pg_cron)', case when to_regclass('cron.job') is null then false
  else (xpath('/row/c/text()', query_to_xml('select count(*) as c from cron.job where jobname = ''azla-reminders''', false, true, '')))[1]::text::int > 0 end
union all select '0020 account appeals', to_regprocedure('public.submit_appeal(text,text,text)') is not null and to_regclass('public.account_appeals') is not null
union all select '0021 meeting time limit', to_regprocedure('public.check_time_limit(text)') is not null
union all select '0022 limit for large meetings', to_regprocedure('private.note_crowd()') is not null
union all select '0023 five-person threshold', coalesce((select prosrc like '%> 5 then%' from pg_proc where oid = to_regprocedure('private.note_crowd()')), false)
union all select '0024 maintenance mode', to_regprocedure('public.maintenance_status()') is not null
union all select '0028 100ms removed', to_regclass('public.hms_settings') is null and to_regprocedure('public.hms_choose(uuid,boolean)') is null
union all select '0027 maintenance notice', to_regprocedure('private.maintenance_notice()') is not null
union all select '0029 video failover', to_regprocedure('public.video_heartbeat(uuid)') is not null
union all select '0030 video disconnect', to_regprocedure('public.video_rotate(uuid,text,text)') is not null
union all select '0031 reactions', to_regprocedure('public.send_reaction(uuid,text)') is not null;

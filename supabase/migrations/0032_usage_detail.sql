-- Shows the administrator which part of the LiveKit figure was confirmed and which part AZLA counted.
-- Run once, after 0031. Only replaces one read-only function: no table, row, limit or failover rule changes.
begin;

create or replace function public.admin_video_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object('enabled', failover_enabled, 'livekitLimit', lk_limit, 'reserve', lk_reserve,
      'livekitUsed', private.video_usage(false), 'usageKnown', private.video_usage_known(),
      'backupLimit', samba_limit, 'backupUsed', private.video_usage(true),
      'livekitConfirmed', case when date_trunc('month', lk_baseline_at) = date_trunc('month', now()) then lk_baseline end,
      'livekitConfirmedAt', case when date_trunc('month', lk_baseline_at) = date_trunc('month', now()) then lk_baseline_at end,
      'livekitCounted', case when date_trunc('month', lk_counted_at) = date_trunc('month', now()) then lk_counted else 0 end,
      'trackingSince', tracking_since) from public.video_settings)
    || jsonb_build_object('events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'state', e.state, 'title', m.title) order by e.id desc)
      from (select * from public.video_events order by id desc limit 50) e left join public.meetings m on m.id = e.meeting_id), '[]'::jsonb));
end $$;

commit;

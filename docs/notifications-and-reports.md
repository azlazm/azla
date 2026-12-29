# Notifications, meeting management and reports

## Setup
1. Run `supabase/migrations/0019_notifications_reports.sql` once in the SQL editor.
2. Run `supabase/verify.sql`. The row `0019 reminder schedule (pg_cron)` must be true. If it is false,
   enable `pg_cron` under Database > Extensions and run:
   `select cron.schedule('azla-reminders', '* * * * *', 'select private.send_meeting_reminders()');`
3. Realtime: the migration adds `notifications` to the `supabase_realtime` publication.

## Notifications
- `read_at` is the read flag and `kind` is the type. Users can read their own rows and change only `read_at`
  (they can also delete their own). Rows are created only by database functions and triggers.
- System notifications are translated when shown. Announcements stay as the administrator wrote them.
- Reminders go to the host, participants and invited accounts, once per meeting start time.

## Admin
- Meetings: list, search, filter, detail with who is connected, force end (live) and cancel (scheduled).
  Neither deletes records nor changes codes. Monitoring is read only; it does not join the call.
- Reports: totals, charts, user reports and CSV export. Date boundaries use Asia/Makassar
  (`private.report_tz()`). Payment export is for super admins. Exports are limited to 20,000 rows and audited.

## Known limits
- A person who already holds a video token (valid 5 minutes) could reconnect to a force-ended room.
  This also applies to the existing End Meeting button.
- The browser tab title and page description are English only.

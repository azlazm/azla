# Phase 18: one-hour limit for free meetings

- The host decides: a meeting whose host is Premium or an administrator has no time limit.
  Otherwise it ends 60 minutes after it started, for everyone.
- Run `supabase/migrations/0021_meeting_time_limit.sql` once (after 0020), then `bash scripts/deploy.sh`.
- Meetings that are already live, hosted by a free account and older than an hour, end after the migration.
- The database ends overdue meetings. The video room is closed when the server next serves the
  meeting page or a token, which every open meeting does every few seconds.
- Limitation: a modified client that never contacts AZLA again could stay connected to LiveKit
  after the meeting is ended.

## Larger meetings (0022)
Run `0022_crowded_time_limit.sql` after 0021. A free meeting keeps 60 minutes for up to 10 admitted
accounts, host included. The eleventh changes the limit to 40 minutes from the start, with at least
5 minutes' notice and never beyond 60. It stays that way even if people leave.

## Threshold change (0023)
Run `0023_crowd_threshold.sql` after 0022: the 40-minute limit starts with the sixth person, not the eleventh.

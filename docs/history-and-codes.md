# History cleanup and meeting code reset

Migration: `supabase/migrations/0015_history_codes.sql` (run once, after 0014; it removes no data).

## History
- `clear_history(p_meeting uuid default null)` adds rows to `meeting_history_hidden` for the caller only. Null clears all.
- Only ended or cancelled meetings. Meetings, codes, chat and attendance are untouched.
- A personal room shows again after it is used and ended again.

## Code reset
- `reset_meeting_code(p_code text)` returns the new code. Host only; scheduled meetings and the personal room, never while live.
- The old code is stored in `private.revoked_codes` and triggers refuse to issue it again.
- Invitation links of that meeting are revoked. Admitted and waiting participants are removed; co-hosts and bans stay.
- 10 resets per user per hour. A stale code returns `code_changed`, so two requests cannot both reset.
- Calendar files downloaded earlier still contain the old link.

## Tests
`supabase/tests/history_codes.sql`, `tests/history.test.ts`.

## Brand
Mark: `src/components/brand.tsx` (app), `docs/brand/` (SVG and PNG, light and dark), `src/app/icon.svg`, `src/app/apple-icon.png`.

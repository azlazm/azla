# Phase 16 — account status, appeals, time zones, language flags

## Deploy order
1. Run `supabase/migrations/0020_account_appeals.sql` once in the Supabase SQL Editor (after 0019).
2. Run `supabase/verify.sql`; every row must be true.
3. Deploy the app. Run the migration first: the new pages call its functions.
4. Optional: `supabase/optional/allow-existing-restricted-users-to-appeal.sql` for accounts
   suspended or banned before this update (they are still blocked from signing in).

## Behaviour change
Suspended and banned accounts can now sign in, and reach only `/suspended`. The database refuses
everything else. Closed (deleted) accounts still cannot sign in.

## Status values
`active`, `under_review` (notice only, nothing is blocked), `suspended` (with or without an end date),
`banned` (shown as "Blocked"), `deleted` (shown as "Closed", not appealable).
There is no separate "temporarily restricted" value: that is a suspension with an end date.

## Appeals
One open appeal per account, at most 3 in 30 days, optional PNG/JPG/WebP/PDF up to 5 MB.
Approval lifts only the restriction the appeal was about. A newer one stays.
Restrictions set by a Super Admin can be decided only by a Super Admin.

## Time zones
Screens use the device's IANA zone (fallback Asia/Makassar). Reports, dashboard sign-ups, CSV files
and the custom Premium end date use Asia/Makassar.

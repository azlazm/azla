# Super Admin (Phase 9)

1. Run `supabase/migrations/0007_admin.sql` in the Supabase SQL editor.
2. `npm install @supabase/supabase-js server-only`
3. Add to `.env.local`: `SUPABASE_SERVICE_ROLE_KEY` (Supabase > Project Settings > API keys, secret key) and `SUPER_ADMIN_EMAIL` (an account that already exists and is confirmed).
4. `node --env-file=.env.local scripts/bootstrap-admin.mjs`
5. Add the service key to Vercel as a secret: `npx vercel env add SUPABASE_SERVICE_ROLE_KEY production`
6. `bash scripts/deploy.sh`, then sign in at `/admin/login` straight away and set up the authenticator.

## Notes
- Until the authenticator is set up, anyone who knows the admin password could set up their own. Do step 6 immediately and use a unique, long password.
- Admin data requires a two-factor check made within the last 8 hours. The database enforces this on every query.
- Audit entries cannot be updated or deleted through the application.
- Lost authenticator: a project owner removes the MFA factor in the Supabase dashboard, then the admin sets it up again.

## Accounts (Phase 10)

Run `supabase/migrations/0008_users.sql` once in the SQL Editor.

- `/admin/users`: search, filter, details, status changes, roles (Super Admin only).
- Blocking an account ends its live meetings, removes it from rooms, revokes sessions and bans new sign-ins.
- Permanent deletion needs: Super Admin, a soft-deleted ordinary account and the typed email.
- "Unusual activity" means 8 or more failed joins or 20 or more meetings created in 24 hours. Nothing is automatic.
- Limits: the IP address written by account actions is as reported by the caller of the database function; a blocked
  account's existing access token can still upload an avatar file until it expires (it cannot change its profile).

## Premium (Phase 11)

Run `supabase/migrations/0009_premium.sql` once.

- Only a Super Admin grants or revokes Premium, from an account's page.
- Status is decided by the database (`private.has_premium`). Nothing in the app is limited by it yet.
- No payment provider is connected; payments are manual (below).

## Manual QRIS payments

Run `supabase/migrations/0010_payments.sql` once, after 0009. It creates the `qris` (public) and `payment-proofs` (private) buckets.

1. `/admin/premium` (Super Admin): upload the QRIS and set whole-rupiah prices.
2. Users choose a plan, pay, and send a proof image plus details.
3. Check that the money arrived, then approve or reject. Approval grants Premium once.

- One pending payment per account, at most 5 submissions a day and 20 stored proofs.
- Refunds are not handled by the app. Permanently deleting an account removes its proof files; the transaction row stays.

## Invitations and capacity (Phase 12)

Run `supabase/migrations/0011_invites.sql` once, after 0010.

- Hosts and co-hosts manage links at `/m/<code>/invites`: use limit, expiry, approval, revocation, who used it.
- "Invitation links only" makes the limits meaningful, because the meeting code alone no longer admits anyone new.
- Participant limit = lowest of: platform ceiling, the host's plan limit, the meeting's own limit. Super Admin sets the first two at `/admin/premium`.
- Enforced when a video token is issued, and by LiveKit's `maxParticipants`. A room already open keeps its LiveKit limit until it closes.
- The limit covers video. It does not cap who may be admitted to chat and class tools.
- Not load tested. Do not advertise a capacity before measuring it.

Then run `supabase/migrations/0012_server_reads.sql`. Without it, projects that do not grant new tables to the
server role show no price form at `/admin/premium` and no plans at `/pricing`.

## Webinar mode (Phase 13)

Run `supabase/migrations/0013_webinar.sql` once, after 0012, before deploying the code.

- Hosts and co-hosts switch "Webinar mode" on in the meeting settings.
- Viewers can watch, listen, chat, raise a hand and answer polls. Their video token has `canPublish: false`, so LiveKit refuses their microphone, camera and screen.
- "Make presenter" lets one participant publish, even when the class-wide microphone and screen switches are off. Removing the person clears it.
- A token stays valid for 5 minutes. A viewer who reconnects with an old one is corrected within 30 seconds while a host or co-host has the meeting page open.
- Viewers still count towards the participant limit and use connection minutes. This mode saves bandwidth; it does not raise any limit.
- Not load tested.

## Raised hands and meeting stage (Phase 13 enhancement, part 1)

Run `supabase/migrations/0014_hands.sql` once, after 0013.

- Hands are stored in the database and pushed by Supabase Realtime, with polling as fallback. Order is first raised, first served.
- Hosts and co-hosts get a toast and an optional sound, a queue, "Lower all hands" and, in webinar mode, "Invite to present".
- A hand stays up until lowered, cleared, or the person is removed.
- Click a video to enlarge it; click again to go back. Tiles are reordered with CSS so video elements are not re-created.
- Chat and raise hand call Supabase directly from the browser; database functions enforce permissions and rate limits.

## Meeting room and real-time signals

- No new migration. Video tokens now allow data messages (topics `azla.raise_hand.v1`, `azla.room.v1`); the sender identity comes from LiveKit and permissions are checked by each receiver. The database stays the source of truth.
- "Meeting info → Speed measurements" shows timings recorded on that device.
- For low latency, run Vercel Functions close to the Supabase region (`vercel.json`, for example `{ "regions": ["sin1"] }` for Singapore).

## Navigation speed

- Menu pages are dynamic. Each has a `loading.tsx` skeleton, sidebar links prefetch fully, and `staleTimes` keeps a page for 30 seconds in the tab.
- Data changed by someone else (for example a payment approval) can take up to 30 seconds to show.
- "Settings → Speed measurements" shows click-to-content times on that device.

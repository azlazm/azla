# Phase 21: 100ms as a backup video provider

LiveKit stays the primary provider and is unchanged for every meeting that uses it. 100ms is **off** until an administrator turns it on.

## What has and has not been tested
Tested with mocked data only: database rules and token signing. **No 100ms account was contacted, no room was created and no participant minutes were used.** The SDK package was not installed where this was written, so `next build`, lint, the real type check and all browser behaviour (join, reconnect, screen share, ending) are untested.

## Set up (after class, not before)
1. `npm install @100mslive/hms-video-store` (100ms's React package does not support React 19, so the core SDK is used).
2. In Supabase SQL Editor run 0021 to 0024 if not yet run, then `0026_video_provider_100ms.sql`. Check with `verify.sql`.
3. In the 100ms dashboard create a template with two roles named exactly `host` and `guest`, both allowed to publish audio, video and screen and to subscribe to both roles. Give `guest` no rights to end rooms, remove peers or change roles. Leave recording off.
4. Add these variables in Vercel (Production), never with `NEXT_PUBLIC_`:

| Name | Where to find it |
|---|---|
| `HMS_ACCESS_KEY` | 100ms Dashboard → Developer |
| `HMS_SECRET` | 100ms Dashboard → Developer |
| `HMS_TEMPLATE_ID` | 100ms Dashboard → Templates |
| `SUPABASE_SERVICE_ROLE_KEY` | already needed by AZLA |

5. `bash scripts/deploy.sh`.
6. Test with two devices: Admin → Video providers → turn on, "Always 100ms", start a **new** meeting, join, toggle microphone and camera, share the screen, switch network, remove a participant, end the meeting. This uses real 100ms minutes. Then set the mode back to Automatic.

## Cost and limits (https://www.100ms.live/pricing, checked 29 December 2026)
- 10,000 conferencing minutes per month free, then USD 0.004 per participant minute.
- The page does not state a participant limit or whether a card is required. Check your account, including whether usage beyond the free minutes is billed or blocked.
- AZLA stops sending new meetings to 100ms once its own estimate reaches the 100ms limit. This is an **estimate**, not a billing cap: a meeting already running continues, and minutes can differ from the dashboard.

## How the choice is made
The server chooses when the first person asks for a token; everyone in the meeting then shares that provider. It does not change while anyone was connected in the last three minutes. In Automatic mode a new meeting goes to 100ms only when the LiveKit estimate reaches the threshold or the server could not reach LiveKit three times. A failure seen only in participants' browsers is not detected; use "Always 100ms" then.

## On 100ms
Works: AZLA sign-in, waiting room, names, host/co-host, participant limit and free time limit, camera, microphone, screen share (no tab audio option), chat, raised hands, polls, whiteboard, attendance, removing people, ending, maintenance mode.

Not available (buttons hidden or a message shown): virtual backgrounds, live emoji reactions, speaker view, device picker, HD toggle, muting or stopping another person's camera. Webinar mode and "participants may not unmute/share" keep a meeting on LiveKit, and cannot be switched on while it is on 100ms. Running meetings are never moved between providers.

## Remaining risks
- Screen layout, autoplay and reconnecting on phones are unverified.
- A join token lasts 5 minutes; after a long outage a participant may need to press Join again.
- Raised hands may appear a little later, because they arrive through the database only.

## Files
New: `src/lib/video/{types,hms-token,hms,use-hms}.ts`, `src/components/meetings/hms-stage.tsx`, `src/lib/admin/video.ts`, `src/app/admin/video/page.tsx`, `src/components/admin/video.tsx`, `supabase/migrations/0026_video_provider_100ms.sql`, `supabase/tests/video.sql`, `tests/hms.test.ts`, this file.

Changed: `src/lib/livekit.ts`, `src/app/api/livekit/token/route.ts`, `src/lib/meetings/actions.ts`, `src/components/meetings/meeting-room.tsx`, `src/components/admin/shell.tsx`, `src/lib/admin/types.ts`, the nine files in `src/lib/i18n`, `supabase/verify.sql`.

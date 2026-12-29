# Phase 19: System Maintenance

## Install
1. Run any migrations you have not run yet, in order: 0021, 0022, 0023, 0024 (Supabase SQL Editor, one new query tab each).
   "already exists" means that file was run before.
2. Only then deploy: `bash scripts/deploy.sh`. The token route refuses to hand out video tokens if it cannot
   read the maintenance status, so deploying before 0024 stops all video.

## Use
Admin Dashboard > System Maintenance (`/admin/maintenance`), admin or super admin with two-step sign-in.
Turn the switch on, write an optional announcement, Save Changes, confirm.
"Disconnect everyone now" also closes every LiveKit room. Turn the switch off and save to restore.

## What is enforced
- Database triggers: no new meetings, no starting, no joining, no admitting. Applies to every role, admins included.
- Token route: no LiveKit tokens, so no new connections or reconnects.
- No data is deleted. Meetings are not marked ended.
- Changes are written to the audit log.

## Limits
- Without "disconnect", people already in a video room stay connected, and LiveKit itself may restore a brief
  network drop without asking AZLA.
- A token issued just before the switch stays valid for up to 5 minutes.
- Free-meeting time limits keep counting during maintenance.

## Manual test checklist (browser, after deploy)
1. Turn on: a notice appears top right within about 20 seconds, on phone and desktop, light and dark.
2. Free, Premium and admin accounts cannot create, start or join.
3. With one meeting running, turn on with "disconnect": participants see the maintenance notice and cannot rejoin.
4. A normal account cannot open `/admin/maintenance`.
5. Turn off: create, join and video work again.

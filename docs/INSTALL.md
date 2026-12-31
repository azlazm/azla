# Installing AZLA (https://azlazm.my.id)

Installing is optional; the website works without it.

| Device | Browser | Steps |
|---|---|---|
| Android | APK, or Chrome | Install the APK, or ⋮ > Install app |
| iPhone, iPad | Safari | Share > Add to Home Screen |
| Windows | Chrome, Edge | Install icon in the address bar |
| macOS | Chrome, Edge | Install icon in the address bar |
| macOS 14+ | Safari | File > Add to Dock |
| Linux | Chrome, Chromium, Edge | Install icon in the address bar |

## Updates
Website, installed web app and APK all show the same deployed website, so nothing has to be reinstalled.
- Opening or reloading AZLA loads the newest version.
- An app left open asks `/api/version` when it returns to the front and every 10 minutes, then offers
  **Update now**. It never reloads by itself and hides the offer during a call.
- The call screen reads `/api/meetings/[code]`, so a deployment does not reload it.
- Still avoid deploying during meetings: buttons on an older page may stop working until it is reloaded,
  and a part loaded on demand may fail to load.
- Versions installed before this change get it after the app is next closed and opened or reloaded.

## Limits
- The installed app is the website in its own window. Meetings need a connection.
- iPhone, iPad and Android browsers cannot share the screen from a web page. Joining and watching works.
- Captions need the browser's speech recognition. Firefox has none.
- An app installed from `azla.vercel.app` is a separate app. Remove it before installing from the new domain.
- The existing APK is unchanged and still opens `azla.vercel.app` (see DOMAIN.md for an update).

## Check on each device
Install, open from the icon, sign in, allow camera and microphone, join a meeting, rotate or resize,
close and reopen. Record the result and browser version.

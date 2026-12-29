# Phase 17 — dashboard, landing page, installable app

No database migration and no new packages.

## Deploy
`bash scripts/deploy.sh`, as usual. The new `public/` folder (icons, `sw.js`, `offline.html`) is required.

## Design tokens
All colours are variables in `src/app/globals.css` (:root and .dark). The palette is the earlier black and
white one; the colour redesign is postponed. Change the variables there to recolour the new screens.

## Install from Chrome
Manifest: `/manifest.webmanifest` (from `src/app/manifest.ts`). Service worker: `/sw.js`.
It stores only hashed build files, icons and the offline page. Pages and data always come from the network.
If a release changes `offline.html` or an icon, raise `CACHE` in `sw.js`.

## Android APK
Needs a deployed site, then on your computer:

    npm install -g @bubblewrap/cli
    bash scripts/build-apk.sh

Bubblewrap offers to download the JDK and Android SDK on first run. The project is created in
`~/azla-android`, outside the web project, so the signing key is never committed or uploaded.

Without tooling: enter the site address at https://www.pwabuilder.com and download the Android package.

### Remove the address bar (Digital Asset Links)
1. Get the SHA-256 fingerprint of the signing certificate.
2. `vercel env add ANDROID_PACKAGE_NAME production` (for example `app.vercel.azla.twa`)
3. `vercel env add ANDROID_CERT_SHA256 production` (several may be separated by commas)
4. Deploy again and check `https://azla.vercel.app/.well-known/assetlinks.json`.
If Google Play signs the app, add the Play certificate's fingerprint too.

### Install on a phone
Copy `app-release-signed.apk` to the phone, open it, and allow installing from that source.
The phone needs Chrome. Camera and microphone permission are asked as on the website.

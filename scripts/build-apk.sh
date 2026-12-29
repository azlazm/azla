#!/usr/bin/env bash
# Builds the AZLA Android app (Trusted Web Activity) from the deployed site with Bubblewrap.
# Run on your own computer after the web app is deployed. Keys and APKs stay outside the project.
set -euo pipefail
SITE="${AZLA_SITE:-https://azla.vercel.app}"
DIR="${AZLA_ANDROID_DIR:-$HOME/azla-android}"

command -v bubblewrap >/dev/null || { echo "Install Bubblewrap first: npm install -g @bubblewrap/cli"; exit 1; }
curl -fsS "$SITE/manifest.webmanifest" >/dev/null || { echo "No manifest at $SITE. Deploy the app first."; exit 1; }

mkdir -p "$DIR"
cd "$DIR"
if [ ! -f twa-manifest.json ]; then
  echo "First run. Suggested package name: app.vercel.azla.twa"
  echo "Back up the keystore file and its passwords: without them the app cannot be updated."
  bubblewrap init --manifest="$SITE/manifest.webmanifest"
fi
bubblewrap build
echo
echo "Test APK: $DIR/app-release-signed.apk"
echo "Certificate fingerprint for ANDROID_CERT_SHA256:"
bubblewrap fingerprint list 2>/dev/null || echo "  keytool -list -v -keystore $DIR/android.keystore"

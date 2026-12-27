#!/bin/bash
# Builds nightingale-mic.apk with only the Android SDK (platform 35, build-tools 35) and a JDK 17 or newer: no Gradle.
# Usage: ./build.sh [version]
# Signs with KEYSTORE (default ~/.android/nightingale-mic.jks) and the password in KEYSTORE.pass next to it. Keep both:
# Android refuses an update that is signed with another key.
set -euo pipefail
cd "$(dirname "$0")"
VERSION="${1:-0.1.0}"
SDK="${ANDROID_HOME:-$HOME/Android/Sdk}"
TOOLS="$SDK/build-tools/35.0.0" JAR="$SDK/platforms/android-35/android.jar"
KEYSTORE="${KEYSTORE:-$HOME/.android/nightingale-mic.jks}"
IFS=. read -r major minor patch <<< "$VERSION"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT

"$TOOLS/aapt2" compile --dir res -o "$OUT/res.zip"
"$TOOLS/aapt2" link -I "$JAR" --manifest AndroidManifest.xml --min-sdk-version 26 --target-sdk-version 35 \
  --version-code $((major * 10000 + minor * 100 + patch)) --version-name "$VERSION" \
  --java "$OUT/gen" -o "$OUT/app.apk" "$OUT/res.zip"
javac -nowarn -Xlint:-options --release 17 -cp "$JAR" -d "$OUT/classes" $(find src "$OUT/gen" -name '*.java')
"$TOOLS/d8" --release --min-api 26 --lib "$JAR" --output "$OUT" $(find "$OUT/classes" -name '*.class')
(cd "$OUT" && zip -q app.apk classes.dex)
"$TOOLS/zipalign" -f 4 "$OUT/app.apk" "$OUT/aligned.apk"
"$TOOLS/apksigner" sign --ks "$KEYSTORE" --ks-pass "file:${KEYSTORE%.jks}.pass" --out nightingale-mic.apk "$OUT/aligned.apk"
rm -f nightingale-mic.apk.idsig
echo "Built: $PWD/nightingale-mic.apk"

#!/bin/bash
# Builds nightingale-mic.apk with only the Android SDK (platform 35, build-tools 35) and a JDK 17 or newer: no Gradle.
# Downloads one library, ZXing, to read QR codes (Apache License 2.0).
# Usage: ./build.sh [version]
# Signs with KEYSTORE (default ~/.android/nightingale-mic.jks) and the password in KEYSTORE.pass next to it. Keep both:
# Android refuses an update that is signed with another key.
set -euo pipefail
cd "$(dirname "$0")"
VERSION="${1:-0.1.0}"
SDK="${ANDROID_HOME:-$HOME/Android/Sdk}"
TOOLS="$SDK/build-tools/35.0.0" JAR="$SDK/platforms/android-35/android.jar"
KEYSTORE="${KEYSTORE:-$HOME/.android/nightingale-mic.jks}"
ZXING=core-3.6.0.jar ZXING_SHA256=79f35eddfe9d72b3a0c84324a712d6fd4c14263e34cff15cb2ab1f3fad6e5392
IFS=. read -r major minor patch <<< "$VERSION"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT

[ -f "$ZXING" ] || curl -fsSL -o "$ZXING" "https://repo1.maven.org/maven2/com/google/zxing/core/3.6.0/$ZXING"
sha256sum -c --quiet <<< "$ZXING_SHA256  $ZXING"

"$TOOLS/aapt2" compile --dir res -o "$OUT/res.zip"
"$TOOLS/aapt2" link -I "$JAR" --manifest AndroidManifest.xml --min-sdk-version 26 --target-sdk-version 35 \
  --version-code $((major * 10000 + minor * 100 + patch)) --version-name "$VERSION" \
  --proguard "$OUT/keep.txt" --java "$OUT/gen" -o "$OUT/app.apk" "$OUT/res.zip"
javac -nowarn -Xlint:-options --release 17 -cp "$JAR:$ZXING" -d "$OUT/classes" $(find src "$OUT/gen" -name '*.java')
# R8 leaves out what the app does not use, which is most of ZXing. Readable names keep crash reports useful.
# Android looks up values() of an enum by name, so R8 must not remove it: without this, reading a code crashes.
printf -- '-dontobfuscate\n-dontwarn\n-keepclassmembers enum * { public static **[] values(); public static ** valueOf(java.lang.String); }\n' >> "$OUT/keep.txt"
java -cp "$TOOLS/lib/d8.jar" com.android.tools.r8.R8 --release --min-api 26 --lib "$JAR" --pg-conf "$OUT/keep.txt" \
  --output "$OUT" "$ZXING" $(find "$OUT/classes" -name '*.class')
(cd "$OUT" && zip -q app.apk classes.dex)
"$TOOLS/zipalign" -f 4 "$OUT/app.apk" "$OUT/aligned.apk"
"$TOOLS/apksigner" sign --ks "$KEYSTORE" --ks-pass "file:${KEYSTORE%.jks}.pass" --out nightingale-mic.apk "$OUT/aligned.apk"
rm -f nightingale-mic.apk.idsig
echo "Built: $PWD/nightingale-mic.apk"

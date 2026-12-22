#!/usr/bin/env bash
# Builds and signs LMS-Admin.apk without Gradle / Android Studio.
# Needs (Debian/Ubuntu):  sudo apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 default-jdk
#   usage:  ./build.sh            (uses signing/release.jks, creates it the first time)
set -euo pipefail
cd "$(dirname "$0")"

ANDROID_JAR="$(ls /usr/lib/android-sdk/platforms/android-*/android.jar | sort -V | tail -1)"
OUT="${OUT:-dist}"
B=build
APP_NAME="LMS-Admin"

rm -rf "$B" && mkdir -p "$B/classes" "$OUT" signing

# 1) signing key (created once; KEEP signing/ SAFE - updates must use the same key)
if [ ! -f signing/release.jks ]; then
  PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 16)"
  keytool -genkeypair -keystore signing/release.jks -alias lmsadmin -keyalg RSA -keysize 2048 -validity 12000 \
    -storepass "$PASS" -keypass "$PASS" -dname "CN=LMS Admin, O=School LMS, C=IN" >/dev/null 2>&1
  printf 'keystore: release.jks\nalias: lmsadmin\npassword: %s\n' "$PASS" > signing/keystore-info.txt
  echo "Created new signing key (password saved in signing/keystore-info.txt)"
fi
PASS="$(grep '^password:' signing/keystore-info.txt | cut -d' ' -f2)"

# 2) package resources + assets
aapt package -f -M AndroidManifest.xml -S res -A assets -I "$ANDROID_JAR" \
  --min-sdk-version 29 --target-sdk-version 30 -F "$B/app.unsigned.apk"

# 3) compile Java -> dex
javac -nowarn -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d "$B/classes" $(find src -name '*.java') 2>&1 | grep -v "^warning\|^Note\|JAVA_TOOL_OPTIONS\|_JAVA_OPTIONS" || true
dalvik-exchange --dex --min-sdk-version=29 --output="$B/classes.dex" "$B/classes" 2>&1 | grep -v "JAVA_TOOL_OPTIONS\|_JAVA_OPTIONS" || true
[ -f "$B/classes.dex" ] || { echo "dex step failed"; exit 1; }
( cd "$B" && aapt add app.unsigned.apk classes.dex >/dev/null )

# 4) align + sign (v2/v3 schemes - required for Android 10+)
zipalign -f -p 4 "$B/app.unsigned.apk" "$B/app.aligned.apk"
apksigner sign --ks signing/release.jks --ks-pass "pass:$PASS" --key-pass "pass:$PASS" --out "$OUT/$APP_NAME.apk" "$B/app.aligned.apk" 2>&1 | grep -v "JAVA_TOOL_OPTIONS\|_JAVA_OPTIONS" || true
apksigner verify --verbose --min-sdk-version 29 "$OUT/$APP_NAME.apk" 2>&1 | grep -v "JAVA_TOOL_OPTIONS\|_JAVA_OPTIONS" | head -8
echo "Built: $OUT/$APP_NAME.apk ($(du -h "$OUT/$APP_NAME.apk" | cut -f1))"

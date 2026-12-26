#!/bin/sh
# Builds Runout.apk. Needs a JDK and, on Debian/Ubuntu:
#   apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
set -e
cd "$(dirname "$0")"
JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
rm -rf out && mkdir -p out/gen out/cls
aapt2 compile --dir res -o out/res.zip
aapt2 link -o out/a.apk -I "$JAR" --manifest AndroidManifest.xml --java out/gen -A assets \
  --min-sdk-version 26 --target-sdk-version 28 --version-code "${CODE:-15}" --version-name "${NAME:-2.2.2}" -0 woff2 out/res.zip
javac -nowarn -Xlint:-options -encoding UTF-8 -source 8 -target 8 -bootclasspath "$JAR" -d out/cls $(find src out/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=out/classes.dex out/cls
(cd out && zip -q a.apk classes.dex)
zipalign -f 4 out/a.apk out/b.apk
# Android only installs an update signed with the same key as the version already on the phone.
# Official builds use a key kept out of this repository; without it, one is made for your own builds.
KEY=${CRATE_KEY:-crate.keystore}; export CRATE_KEY_PASS=${CRATE_KEY_PASS:-android}
[ -f "$KEY" ] || keytool -genkeypair -keystore "$KEY" -storetype PKCS12 -storepass:env CRATE_KEY_PASS -alias crate -keyalg RSA -keysize 2048 -validity 20000 -dname CN=Runout
apksigner sign --ks "$KEY" --ks-pass env:CRATE_KEY_PASS --min-sdk-version 26 --out Runout.apk out/b.apk
apksigner verify --min-sdk-version 26 Runout.apk && ls -l Runout.apk

#!/bin/sh
# Builds Runout for iPhone. Needs a Mac with Xcode.
#   ./build.sh          out/Runout.ipa, unsigned: AltStore or Sideloadly sign it with your own Apple account
#   ./build.sh sim      out/sim/Runout.app, for the simulator, with the self-test built in
set -e
cd "$(dirname "$0")"
VER=${NAME:-0.1}; NUM=${CODE:-1}
if [ "$1" = sim ]; then SDK=iphonesimulator; TARGET=$(uname -m)-apple-ios15.0-simulator; APP=out/sim/Runout.app; MORE=-DTESTING
else SDK=iphoneos; TARGET=arm64-apple-ios15.0; APP=out/Payload/Runout.app; MORE=-Os; fi
rm -rf "$APP"; mkdir -p "$APP/web"
xcrun -sdk $SDK clang -target $TARGET -fobjc-arc -fmodules -Wall -Wno-deprecated-declarations $MORE \
  App.m Player.m Library.m Store.m -o "$APP/Runout" \
  -framework UIKit -framework Foundation -framework WebKit -framework AVFoundation -framework CoreMedia -framework QuartzCore -framework MediaPlayer -framework ImageIO -framework CoreGraphics -framework UniformTypeIdentifiers
cp Info.plist "$APP/"; cp icons/*.png "$APP/"; cp ios.js "$APP/"; cp -R ../assets/* "$APP/web/"
P=/usr/libexec/PlistBuddy
$P -c "Set :CFBundleShortVersionString $VER" -c "Set :CFBundleVersion $NUM" "$APP/Info.plist"
$P -c "Add :DTPlatformName string $SDK" -c "Add :DTSDKName string $SDK$(xcrun -sdk $SDK --show-sdk-version)" -c "Add :CFBundleSupportedPlatforms array" "$APP/Info.plist"
if [ "$1" = sim ]; then $P -c "Add :CFBundleSupportedPlatforms:0 string iPhoneSimulator" "$APP/Info.plist"; cat test.js >> "$APP/ios.js"
else $P -c "Add :CFBundleSupportedPlatforms:0 string iPhoneOS" "$APP/Info.plist"; fi
plutil -convert binary1 "$APP/Info.plist"; printf 'APPL????' > "$APP/PkgInfo"
codesign --force --sign - "$APP" # a placeholder signature; the sideloading app replaces it
if [ "$1" != sim ]; then (cd out && rm -f Runout.ipa && zip -qry Runout.ipa Payload); ls -l out/Runout.ipa; fi

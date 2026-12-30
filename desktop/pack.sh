#!/bin/sh
# Assembles runout-mac.zip and runout-linux.zip next to this project. Both hold the same files. Needs mutagen from pip.
set -e
cd "$(dirname "$0")"; OUT=../../runout-mac
rm -rf $OUT ../../runout-mac.zip; mkdir -p $OUT/web $OUT/vendor
cp runout.py lookup.py instrumental.py presence.py update.py bar.py topbar.py window.py Runout.m $OUT/; cp -r gnome $OUT/; cp icon.icns $OUT/; cp -r ../assets/fonts ../assets/app.js ../assets/lang.js ../assets/theme.js ../assets/play.js ../assets/forms.js ../assets/tone.js ../assets/viz.js ../assets/alarm.js ../assets/update.js ../assets/languages.json ../assets/bergamot.js ../assets/bergamot.wasm ../assets/more.js ../assets/look.js ../assets/fix.js ../assets/app.css desktop.js instrumental.js discord.js space.js pitch.js mini.js desktop.css runout.webmanifest icon.png $OUT/web/
cp ../LICENSE $OUT/; python3 index.html.py $OUT/web/index.html
rm -rf /tmp/mg; pip download mutagen==1.47.0 --no-deps -q -d /tmp/mg >/dev/null 2>&1; unzip -q -o /tmp/mg/mutagen-*.whl -d $OUT/vendor
sed -i 's/\([0-9]\)\.500/\1.5/g' $OUT/web/index.html
(cd ../.. && rm -rf runout-linux runout-linux.zip && cp -r runout-mac runout-linux && zip -qr runout-mac.zip runout-mac && zip -qr runout-linux.zip runout-linux && rm -rf runout-linux && ls -l runout-mac.zip runout-linux.zip)

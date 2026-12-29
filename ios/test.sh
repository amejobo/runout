#!/bin/sh
# Runs the self-test in an iPhone simulator. Results: out/results/test.log and pictures of the screens.
cd "$(dirname "$0")" && rm -rf out/results && mkdir -p out/results || exit 1
./build.sh sim || exit 1
DEV=$(xcrun simctl list devices available | grep -oE 'iPhone [^(]*\([0-9A-F-]{36}\)' | tail -1 | grep -oE '[0-9A-F-]{36}')
[ -n "$DEV" ] || { echo "No iPhone simulator here"; exit 1; }
xcrun simctl boot "$DEV"; xcrun simctl bootstatus "$DEV" -b >/dev/null || exit 1
ID=app.runout.ios; xcrun simctl install "$DEV" out/sim/Runout.app || exit 1
DOC="$(xcrun simctl get_app_container "$DEV" $ID data)/Documents"; mkdir -p "$DOC/Album"
cp samples/[123]* "$DOC/Album/"; cp samples/Lone.wav "$DOC/"
xcrun simctl launch "$DEV" $ID || exit 1
seen=0; i=0
TMP="$(xcrun simctl get_app_container "$DEV" $ID data)/tmp"; mkdir -p "$TMP"
while [ $i -lt 1800 ]; do
  sleep .5; i=$((i+1)); [ -f "$DOC/test.log" ] || continue
  n=$(grep -c '^SHOT ' "$DOC/test.log")
  if [ "$n" -gt "$seen" ]; then seen=$n; xcrun simctl io "$DEV" screenshot "out/results/$n-$(grep '^SHOT ' "$DOC/test.log" | tail -1 | cut -c6-).png" >/dev/null 2>&1; touch "$TMP/shot$n"; fi
  grep -q '^DONE' "$DOC/test.log" && break
done
[ -f "$DOC/test.log" ] && cp "$DOC/test.log" out/results/ || echo "The app never started its test" > out/results/test.log
xcrun simctl spawn "$DEV" log show --last 12m --style compact --predicate 'process == "Runout" AND (eventMessage CONTAINS "Runout" OR messageType == fault)' 2>/dev/null | tail -150 > out/results/system.log
cp ~/Library/Logs/DiagnosticReports/Runout* out/results/ 2>/dev/null
cat out/results/test.log; grep -q '^ALL PASSED' out/results/test.log

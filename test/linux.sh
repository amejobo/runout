#!/bin/bash
# The Linux app from install to quit, on a virtual display. Run inside: dbus-run-session -- xvfb-run -s "-screen 0 1400x900x24" bash test/linux.sh
PK=${PK:-$(cd "$(dirname "$0")/../.." && pwd)/runout-linux}; P=${SYSPY:-/usr/bin/python3.12}; T=$(mktemp -d); echo "$T" > /tmp/linux-test-dir; export HOME=$T/home CRATE_PORT=27204 XDG_RUNTIME_DIR=$T/run XDG_DATA_HOME=$T/home/.local/share no_proxy=127.0.0.1,localhost GSK_RENDERER=cairo
unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY CRATE_DATA; mkdir -p "$HOME/Crate Music/Al" $XDG_RUNTIME_DIR $XDG_DATA_HOME/crate; chmod 700 $XDG_RUNTIME_DIR
bad=0; ok(){ if [ "$2" = 1 ]; then echo "ok   $1"; else echo "FAIL $1 $3"; bad=1; fi; }
until_(){ for _ in $(seq 60); do eval "$1" >/dev/null 2>&1 && return 0; sleep .25; done; return 1; }
for i in 1 2 3; do ffmpeg -v error -f lavfi -i "sine=frequency=$((i*200)):duration=40" -metadata title="Track $i" -metadata artist=Tester -metadata album=Al -metadata track=$i "$HOME/Crate Music/Al/$i.mp3"; done
ffmpeg -v error -f lavfi -i "sine=duration=40" -c:a aac -metadata title="Track 4" -metadata artist=Tester -metadata album=Al -metadata track=4 "$HOME/Crate Music/Al/4.m4a"
echo "{\"folder\":\"$HOME/Crate Music\",\"device\":\"asahi-t\"}" > $XDG_DATA_HOME/crate/config.json
pulseaudio --start --exit-idle-time=-1; pactl load-module module-null-sink sink_name=v >/dev/null; pactl set-default-sink v
openbox 2>/dev/null & sleep 1
$P $PK/runout.py install > $T/out 2>&1 & 
until_ 'xdotool search --onlyvisible --class app.crate.Crate'; W=$(xdotool search --onlyvisible --class app.crate.Crate | tail -1); ok "own window opens" $([ -n "$W" ] && echo 1) "$(cat $T/out)"
ok "menu entry and icon" $([ -f $XDG_DATA_HOME/applications/app.crate.Crate.desktop ] && [ -f $XDG_DATA_HOME/icons/hicolor/512x512/apps/app.crate.Crate.png ] && echo 1)
desktop-file-validate $XDG_DATA_HOME/applications/app.crate.Crate.desktop 2>/dev/null
sleep 5; import -window root $T/lx1.png; eval $(xdotool getwindowgeometry --shell $W)
xdotool key --clearmodifiers Escape; sleep 1 # the language question
xdotool mousemove $((X+${CX:-380})) $((Y+${CY:-107})) click 1
until_ '[ "$(playerctl status)" = Playing ]'; ok "plays, and media keys see it" $([ "$(playerctl status 2>/dev/null)" = Playing ] && echo 1) "$(playerctl -l 2>&1)"
playerctl metadata --format '{{title}} by {{artist}}, {{album}}'; A=$(playerctl metadata title); playerctl next; sleep 2; ok "media key: next" $([ "$(playerctl metadata title)" != "$A" ] && echo 1)
sleep 1; import -window root $T/lx2.png
xdotool key --clearmodifiers ctrl+w; sleep 2; ok "closing keeps the music" $([ -z "$(xdotool search --onlyvisible --class app.crate.Crate)" ] && [ "$(playerctl status)" = Playing ] && echo 1) "$(playerctl status 2>&1)"
$P $XDG_DATA_HOME/crate/app/runout.py open & sleep 3; ok "opening again brings it back" $([ -n "$(xdotool search --onlyvisible --class app.crate.Crate)" ] && [ "$(pgrep -fc 'window.py 27204')" = 1 ] && echo 1) "$(pgrep -fa window.py)"
playerctl pause; sleep 1; ok "media key: pause" $([ "$(playerctl status)" = Paused ] && echo 1)
xdotool search --onlyvisible --class app.crate.Crate windowactivate --sync; xdotool key --clearmodifiers ctrl+w; sleep 2; ok "closing while paused quits" $(! pgrep -f 'window.py 27204' >/dev/null && echo 1)
curl -s -XPOST -H 'X-Crate: 1' http://127.0.0.1:27204/api/quit >/dev/null; pulseaudio --kill; grep -viE 'gtk-warning|mesa|dri|theme|^$' $T/out | tail -8; [ $bad = 0 ] && echo ALL PASSED || echo FAILED

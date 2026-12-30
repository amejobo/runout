#!/bin/bash
# The mini player in the real Linux window. Run inside: dbus-run-session -- xvfb-run -s "-screen 0 1400x900x24" bash test/mini.sh
PK=${PK:-$(cd "$(dirname "$0")/../.." && pwd)/runout-linux}; P=${SYSPY:-/usr/bin/python3.12}; T=$(mktemp -d); export HOME=$T/home CRATE_PORT=27206 XDG_RUNTIME_DIR=$T/run XDG_DATA_HOME=$T/home/.local/share no_proxy=127.0.0.1,localhost GSK_RENDERER=cairo WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1
unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY CRATE_DATA; mkdir -p "$HOME/Crate Music" $XDG_RUNTIME_DIR $XDG_DATA_HOME/crate; chmod 700 $XDG_RUNTIME_DIR; bad=0
ok(){ if [ "$2" = 1 ]; then echo "ok   $1"; else echo "FAIL $1 $3"; bad=1; fi; }
until_(){ for _ in $(seq 60); do eval "$1" >/dev/null 2>&1 && return 0; sleep .25; done; return 1; }
for i in 1 2; do ffmpeg -v error -f lavfi -i "sine=frequency=$((i*200)):duration=60" -metadata title="Track $i" -metadata artist=Tester -metadata album=Al -metadata track=$i "$HOME/Crate Music/$i.mp3"; done
echo "{\"folder\":\"$HOME/Crate Music\",\"device\":\"asahi-t\"}" > $XDG_DATA_HOME/crate/config.json
pulseaudio --start --exit-idle-time=-1; pactl load-module module-null-sink sink_name=v >/dev/null; pactl set-default-sink v
openbox 2>/dev/null & sleep 1
$P $PK/runout.py install > $T/out 2>&1 &
until_ 'xdotool search --onlyvisible --class app.crate.Crate'; W=$(xdotool search --onlyvisible --class app.crate.Crate | tail -1); sleep 5; g(){ eval $(xdotool getwindowgeometry --shell $W); }; g; w0=$WIDTH; h0=$HEIGHT
xdotool key --clearmodifiers Escape; sleep 1; xdotool mousemove $((X+380)) $((Y+107)) click 1; until_ '[ "$(playerctl status)" = Playing ]'; ok "a song plays" $([ "$(playerctl status 2>/dev/null)" = Playing ] && echo 1)
import -window root $T/a.png; B=${AT:-1052}; xdotool mousemove $((X+B)) $((Y+h0-42)) click 1; sleep 3; g; ok "the button makes it small" $([ $WIDTH -lt 460 ] && [ $HEIGHT -lt 260 ] && echo 1) "$WIDTH x $HEIGHT"
ok "named for window rules" $([ "$(xdotool getwindowname $W)" = "Runout mini player" ] && echo 1) "$(xdotool getwindowname $W)"; import -window root $T/b.png
xdotool windowfocus $W; xdotool key --clearmodifiers space; sleep 1; ok "Space still pauses" $([ "$(playerctl status)" = Paused ] && echo 1); xdotool key --clearmodifiers space; sleep 1
xdotool windowsize $W 330 480; sleep 2; import -window root $T/c.png; xdotool key --clearmodifiers Escape; sleep 3; g; ok "Escape brings the full window back" $([ $WIDTH -ge 1000 ] && [ $HEIGHT -ge 600 ] && echo 1) "$WIDTH x $HEIGHT, was $w0 x $h0"; import -window root $T/d.png
ok "still playing" $([ "$(playerctl status)" = Playing ] && echo 1); curl -s -XPOST -H 'X-Crate: 1' http://127.0.0.1:$CRATE_PORT/api/quit >/dev/null; pulseaudio --kill; mkdir -p ${OUT:-/tmp/mini}; cp $T/?.png ${OUT:-/tmp/mini}; pkill -f 'window.py 27206'; [ $bad = 0 ] && echo ALL PASSED || echo FAILED

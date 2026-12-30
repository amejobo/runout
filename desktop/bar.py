"""What the Waybar module runs. Prints one line of JSON each time something changes: the song, or with --lyrics the line being sung."""
import json, re, sys, time
from html import escape
from urllib.parse import quote
from urllib.request import urlopen


def timed(text):
    out = []
    for line in (text or "").splitlines():
        m = re.match(r"^((?:\[\d+:\d+(?:[.:]\d+)?\]\s*)+)(.*)$", line)
        for a, b in re.findall(r"\[(\d+):(\d+(?:[.:]\d+)?)\]", m.group(1)) if m else ():
            out.append(((int(a) * 60 + float(b.replace(":", "."))) * 1000, re.sub(r"<\d+:[\d.]+>", "", m.group(2)).strip()))
    return sorted(out)


def clock(ms):
    s = int(ms / 1000)
    return "%d:%02d" % (s // 60, s % 60)


def look(n, line):
    """The JSON Waybar wants. Titles are escaped, since it reads them as markup."""
    if not n or not n.get("title"):
        return {"text": "", "alt": "stopped", "class": "stopped", "tooltip": "Open Runout", "percentage": 0}
    name = n["title"] + (" – " + n["artist"] if n.get("artist") else "")
    tip = "\n".join(x for x in (n["title"], n.get("artist"), n.get("album"), "Liked" if n.get("liked") else "") if x)
    state = "playing" if n.get("playing") else "paused"
    return {"text": escape(line or name, quote=False), "alt": state, "class": [state] + (["liked"] if n.get("liked") else []) + (["lyrics"] if line else []), "tooltip": escape(tip, quote=False)}


def run(port, lyrics):
    base, rev, now, key, L, last = "http://127.0.0.1:%d" % port, -1, None, None, [], None

    def say(d):
        nonlocal last
        s = json.dumps(d, ensure_ascii=False)
        if s != last:
            last = s
            print(s, flush=True)
    while True:
        wait = 20.0
        line = ""
        if lyrics and now and now.get("title"):
            if now.get("key") != key:
                key = now.get("key")
                try:
                    with urlopen(base + "/api/lyrics?k=" + quote(key or ""), timeout=5) as r:
                        L = timed(json.loads(r.read().decode("utf-8")).get("synced"))
                except (OSError, ValueError):
                    L = []
            if L and now.get("playing"):
                pos = time.time() * 1000 - now.get("start", 0) + 150
                line = next((t for at, t in reversed(L) if at <= pos), "")
                nxt = next((at for at, _ in L if at > pos), None)
                if nxt is not None:
                    wait = max(.05, min(wait, (nxt - pos) / 1000))
        say(look(now, line))
        try:
            with urlopen(base + "/api/now?rev=%d&wait=%.2f" % (rev, wait), timeout=wait + 10) as r:
                d = json.loads(r.read().decode("utf-8"))
            rev, now = d["rev"], d["now"]
        except (OSError, ValueError):
            rev, now, key = -1, None, None
            say(look(None, ""))
            time.sleep(3)


def setup(py, script):
    do = '%s %s' % (py, script)
    module = {"exec": do + " waybar", "return-type": "json", "format": "{icon} {}", "format-icons": {"playing": "▶", "paused": "⏸", "stopped": "♪"}, "max-length": 48, "on-click": do + " do toggle", "on-click-right": do + " open", "on-click-middle": do + " do like", "on-scroll-up": do + " do next", "on-scroll-down": do + " do prev", "smooth-scrolling-threshold": 5}
    css = "#custom-runout {\n    padding: 0 12px;\n}\n#custom-runout.playing {\n    color: #f7c948;\n}\n#custom-runout.liked {\n    border-bottom: 2px solid #ff8a7a;\n}\n#custom-runout.lyrics {\n    font-style: italic;\n}\n"
    return {"config": '"custom/runout": ' + json.dumps(module, indent=4, ensure_ascii=False), "css": css}

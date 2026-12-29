"""Shows what's playing on Discord, the way it shows Spotify. Talks only to the Discord app on this computer, over the private line it
keeps open for this. Nothing happens until someone turns it on in Settings."""
import json, os, re, struct, sys, threading, time, uuid
from pathlib import Path

APP_ID = os.environ.get("CRATE_DISCORD_ID", "1587615647297179650")  # Runout's own number at discord.com/developers. It's public, not a secret
WIN = sys.platform == "win32"
LOGO = "https://raw.githubusercontent.com/amejobo/runout/main/docs/logo.png"


class Refused(Exception):
    """Discord answered, and said no: most likely the number is wrong."""


def lines():
    """Where the Discord app may be listening. Each kind of install has its own place."""
    if WIN:
        return [r"\\?\pipe\discord-ipc-%d" % i for i in range(10)]
    homes = [os.environ.get(k) for k in ("CRATE_DISCORD_AT", "XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP")] + ["/tmp"]
    inside = ("", "app/com.discordapp.Discord", "app/com.discordapp.DiscordCanary", "app/dev.vencord.Vesktop", ".flatpak/com.discordapp.Discord/xdg-run", ".flatpak/dev.vencord.Vesktop/xdg-run", "snap.discord", "snap.discord-canary")
    out = [str(Path(h) / d / ("discord-ipc-%d" % i)) for h in dict.fromkeys(x for x in homes if x) for d in inside for i in range(10)]
    return [p for p in out if os.path.exists(p)]


class Line:
    def __init__(self, path, app):
        if WIN:
            self.f = open(path, "r+b", buffering=0)
            self.read, self.write, self.close = self.f.read, self.f.write, self.f.close
        else:
            import socket
            s = self.f = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            s.settimeout(8)
            try:
                s.connect(path)
            except OSError:
                s.close()
                raise
            self.read, self.write, self.close = s.recv, s.sendall, s.close
        try:
            if self.ask(0, {"v": 1, "client_id": app}).get("evt") != "READY":
                raise Refused
        except Exception:
            self.close()
            raise

    def some(self, n):
        b = b""
        while len(b) < n:
            x = self.read(n - len(b))
            if not x:
                raise OSError("Discord closed")
            b += x
        return b

    def ask(self, op, d):
        b = json.dumps(d).encode("utf-8")
        self.write(struct.pack("<II", op, len(b)) + b)
        while True:
            op, n = struct.unpack("<II", self.some(8))
            r = self.some(n)
            if op == 3:  # still there?
                self.write(struct.pack("<II", 4, n) + r)
                continue
            r = json.loads(r.decode("utf-8")) if r else {}
            if op == 2:
                raise Refused if r.get("code") == 4000 else OSError("Discord closed")
            return r


def text(s):
    """Discord wants 2 to 128 characters."""
    s = re.sub(r"\s+", " ", s or "").strip()
    return s[:127] + "…" if len(s) > 128 else s.ljust(2, "\u2800") if s else ""


class Presence:
    def __init__(self, app, find_cover, log):
        self.app, self.find_cover, self.log = app, find_cover, log
        self.want, self.state, self.line, self.covers = None, "off", None, {}
        self.bell, self.thread = threading.Condition(), None

    def tell(self, d):
        """What the window says is playing: {on, cover, id, song: {title, artist, album, key, start, end} or nothing}."""
        d["id"] = APP_ID or re.sub(r"\D", "", str(d.get("id") or ""))[:24]
        with self.bell:
            self.want = d if d.get("on") and d["id"] else None
            if self.want and not self.thread:
                self.state = "waiting"
                self.thread = threading.Thread(target=self.work, daemon=True)
                self.thread.start()
            self.bell.notify()

    def status(self):
        return {"state": self.state if self.want else "off", "own": bool(APP_ID)}

    def activity(self, w):
        s = w.get("song")
        if not s:
            return None
        art = ""
        if w.get("cover"):
            k = (s.get("artist"), s.get("album") or s.get("title"))
            if k not in self.covers:
                try:
                    self.covers[k] = self.find_cover(s) or ""
                except Exception as e:  # no internet: try again with the next song
                    self.log("discord cover", repr(e))
            art = self.covers.get(k, "")
        a = {"type": 2, "status_display_type": 2, "details": text(s.get("title")), "timestamps": {"start": int(s["start"]), "end": int(s["end"])}, "assets": {"large_image": art or LOGO}, "instance": False}
        if s.get("artist"):
            a["state"] = text(s["artist"])
        if s.get("album"):
            a["assets"]["large_text"] = text(s["album"])
        if art:
            a["assets"].update(small_image=LOGO, small_text="Runout")
        return a

    def drop(self):
        if self.line:
            try:
                self.line.close()
            except OSError:
                pass
        self.line = None

    def work(self):
        said = given = None
        while True:
            with self.bell:
                while self.want is said and (self.line or not self.want):
                    self.bell.wait()
                w = self.want
            if not w:
                self.drop()
                said, self.state = None, "off"
                continue
            try:
                if self.line and given != w["id"]:
                    self.drop()
                if not self.line:
                    self.line = self.find(w["id"])
                    given = w["id"]
                r = self.line.ask(1, {"cmd": "SET_ACTIVITY", "args": {"pid": os.getpid(), "activity": self.activity(w)}, "nonce": str(uuid.uuid4())})
                if r.get("evt") == "ERROR":
                    self.log("discord", str(r.get("data"))[:300])
                self.state, said = "on", w
                time.sleep(float(os.environ.get("CRATE_DISCORD_WAIT", 4)))  # it takes five changes in twenty seconds. What came meanwhile is sent next
            except Refused:
                self.drop()
                self.state, said = "refused", w
                self.nap(60, w)
            except (OSError, ValueError, struct.error) as e:
                if self.line:
                    self.log("discord", repr(e))
                self.drop()
                self.state = "waiting"
                self.nap(float(os.environ.get("CRATE_DISCORD_WAIT", 12)), None)

    def nap(self, secs, unless):
        end = time.time() + secs
        with self.bell:
            while time.time() < end and self.want and (unless is None or self.want.get("id") == unless.get("id")):
                self.bell.wait(end - time.time())
                if unless is None:
                    time.sleep(1)

    def find(self, app):
        for p in lines():
            try:
                return Line(p, app)
            except OSError:
                continue
        raise OSError("Discord isn't open")

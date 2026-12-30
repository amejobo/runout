#!/usr/bin/env python3
"""Runout for the computer: serves the player to a window on this machine only.

  runout.py install   put Runout in ~/Applications (macOS) or the app menu (Linux), then open it
  runout.py open      open it, starting it if needed
  runout.py start     start it without opening a window (what the Mac app does)
  runout.py do X      toggle, next, prev or like, for keyboard shortcuts and bars
  runout.py waybar    what's playing, for Waybar; --lyrics for the words, --setup for what to put in its config
  runout.py gnome     add Runout to GNOME's top bar; gnome --remove takes it away
  runout.py serve     run in the foreground (what "open" starts, and what the Windows app does)
"""
import base64, hashlib, json, mimetypes, os, re, shutil, signal, socket, subprocess, sys, tempfile, threading, time, unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "vendor"))
import mutagen  # noqa: E402
import lookup  # noqa: E402
import instrumental  # noqa: E402
import presence  # noqa: E402
import update  # noqa: E402
import bar  # noqa: E402
import topbar  # noqa: E402

VERSION = "3.0.1"
MAC = sys.platform == "darwin"
WIN = sys.platform == "win32"
HOME = Path.home()
DATA = Path(os.environ.get("CRATE_DATA") or (HOME / "Library/Application Support/Crate" if MAC else Path(os.environ.get("LOCALAPPDATA", HOME)) / "Runout" if WIN else Path(os.environ.get("XDG_DATA_HOME", HOME / ".local/share")) / "crate"))
CACHE = DATA / "cache"
os.environ["PATH"] = os.pathsep.join([os.environ.get("PATH", "")] + ([str(HERE.parent / "tools")] if WIN else ["/opt/homebrew/bin", "/usr/local/bin"]))  # apps don't get the terminal's PATH
PORT = int(os.environ.get("CRATE_PORT", 47113))
LANG_AT = tuple(x for x in os.environ.get("CRATE_LANGS", "").split() if x)  # the tests' stand-ins
RELEASE = "https://api.github.com/repos/amejobo/runout/releases/latest"
AUDIO = {".mp3", ".m4a", ".aac", ".flac", ".ogg", ".oga", ".opus", ".wav", ".aiff", ".aif", ".mka"}
TYPES = {".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".flac": "audio/flac", ".ogg": "audio/ogg", ".oga": "audio/ogg", ".opus": "audio/ogg", ".wav": "audio/wav", ".mka": "audio/x-matroska"}
nfc = lambda s: unicodedata.normalize("NFC", s)


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, file=sys.stderr, flush=True)


def load(path, default):
    try:
        return json.loads(Path(path).read_text("utf-8"))
    except (OSError, ValueError):
        return default


def put(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=".crate-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data if isinstance(data, bytes) else data.encode("utf-8"))
        os.chmod(tmp, 0o644)
        for n in range(40):
            try:
                os.replace(tmp, str(path))
                break
            except PermissionError:  # Windows won't replace a file while anything, like Syncthing, has it open
                if not WIN or n == 39:
                    raise
                time.sleep(.05)
    except BaseException:
        os.unlink(tmp)
        raise


# ---------- settings

def suggest():
    """Where music goes unless you say otherwise. It was "Crate Music" before the app was renamed, and that still counts."""
    new, old = HOME / "Runout Music", HOME / "Crate Music"
    try:
        used = new.is_dir() and any(not n.startswith(".") and n != "Crate" for n in os.listdir(str(new)))
    except OSError:
        used = False
    return old if old.is_dir() and not used else new


class Config:
    def __init__(self):
        self.d = load(DATA / "config.json", {})
        if "device" not in self.d:
            name = re.sub(r"[^a-z0-9]+", "-", socket.gethostname().split(".")[0].lower()).strip("-") or "computer"
            self.d["device"] = name + "-" + hashlib.sha1(os.urandom(8)).hexdigest()[:4]
            self.save()

    def save(self):
        put(DATA / "config.json", json.dumps(self.d))

    @property
    def folder(self):
        if not self.d.get("folder"):
            return None
        p = Path(self.d["folder"])
        if p.name == "Crate Music" and not p.is_dir() and (p.parent / "Runout Music").is_dir():
            p = p.parent / "Runout Music"  # renamed to match the app: follow it
            self.d["folder"] = str(p)
            self.save()
        return p

    @property
    def device(self):
        return self.d["device"]


# ---------- reading tags

RAW = {"title": ("TIT2",), "artist": ("TPE1",), "album": ("TALB",), "albumartist": ("TPE2",), "date": ("TDRC", "TYER"), "tracknumber": ("TRCK",), "discnumber": ("TPOS",), "genre": ("TCON",)}


def number(s):
    m = re.match(r"\s*(\d+)", s or "")
    return int(m.group(1)) if m else 0


def advisory(tags):
    """1 for explicit, 2 for clean, 0 when the file doesn't say."""
    raw = getattr(tags, "_EasyID3__id3", None) or getattr(tags, "_EasyMP4Tags__mp4", None) or tags
    try:
        v = []
        if hasattr(raw, "getall"):
            v = [x for f in raw.getall("TXXX") if f.desc.upper() == "ITUNESADVISORY" for x in f.text]
        else:
            for k in ("rtng", "----:com.apple.iTunes:ITUNESADVISORY", "itunesadvisory"):
                v = v or raw.get(k) or []
        v = v[0] if isinstance(v, list) and v else v
        return {"1": 1, "4": 1, "2": 2}.get(v.decode() if isinstance(v, bytes) else str(v).strip(), 0)
    except (AttributeError, KeyError, ValueError, TypeError):
        return 0


def read_song(path, root):
    """One song in the same shape the phone sends, plus whether browsers need it converted."""
    st = path.stat()
    f = mutagen.File(str(path), easy=True)
    if f is None or not getattr(f, "info", None) or not getattr(f.info, "length", 0):
        return None
    tags = f.tags or {}

    def get(k):
        for name in (k,) + RAW[k] + (("album artist",) if k == "albumartist" else ()):
            try:
                v = tags[name]
            except (KeyError, ValueError):
                continue
            v = v if isinstance(v, list) else getattr(v, "text", None) or [v]
            v = "; ".join(str(x).strip() for x in v if str(x).strip())
            if v:
                return nfc(v)
        return ""

    rel = nfc(path.relative_to(root).as_posix())
    year = re.search(r"\d{4}", get("date"))
    disc, track = number(get("discnumber")), number(get("tracknumber"))
    added = getattr(st, "st_birthtime", 0) or st.st_mtime
    parent = path.parent.name if path.parent != root else ""
    convert = path.suffix.lower() in (".aiff", ".aif") or str(getattr(f.info, "codec", "")).lower().startswith("alac")
    return {"tagged": [bool(get("title")), bool(get("artist")), bool(get("album"))],
            "row": [song_id(rel), rel, get("title") or nfc(path.stem), get("artist"), get("album") or nfc(parent), get("albumartist"),
                    disc * 1000 + track, int(f.info.length * 1000), int(year.group()) if year else 0, int(added), int(st.st_mtime), round(st.st_size * 8 / f.info.length / 1000), advisory(tags), get("genre")],
            "convert": convert}


def song_id(rel):
    return int(hashlib.sha1(rel.encode("utf-8")).hexdigest()[:12], 16)  # fits a JavaScript number


class Library:
    """Keeps an index of the music folder and notices when anything in it changes."""

    def __init__(self, cfg, changed):
        self.cfg, self.changed = cfg, changed
        self.lock = threading.Lock()
        self.scan_lock = threading.Lock()
        self.songs, self.paths, self.seen, self.notes = {}, {}, {}, {}
        self.pending = None

    def reset(self):
        with self.scan_lock, self.lock:
            self.songs, self.paths, self.seen, self.notes, self.pending = {}, {}, {}, {}, None

    def walk(self):
        """{path: (mtime, size)} for songs, and the same for the notes other devices left in Crate/."""
        root, files, notes = self.cfg.folder, {}, {}
        if not root:
            return files, notes
        for d, dirs, names in os.walk(str(root)):
            dirs[:] = [x for x in dirs if not x.startswith(".")]
            home = Path(d) in (root / "Crate", root / "Crate" / "now")
            for n in names:
                if n.startswith("."):
                    continue
                p = os.path.join(d, n)
                ext = os.path.splitext(n)[1].lower()
                if ext in AUDIO or (home and ext == ".json" and n != self.cfg.device + ".json"):
                    try:
                        st = os.stat(p)
                    except OSError:
                        continue
                    (files if ext in AUDIO else notes)[p] = (st.st_mtime, st.st_size)
        return files, notes

    def scan(self, settle=False):
        """Brings the index up to date. With settle, waits until files stop changing (they may be mid-copy)."""
        with self.scan_lock:
            files, notes = self.walk()
            if settle and (files, notes) != self.pending:
                self.pending = (files, notes)
                return
            self.pending = (files, notes)
            if files == self.seen and notes == self.notes:
                return
            if not self.seen:
                saved = load(DATA / "index.json", {})
                if saved.get("folder") == str(self.cfg.folder) and saved.get("v") == 5:
                    with self.lock:
                        for p, (m, s, song) in saved["files"].items():
                            if files.get(p) == (m, s):
                                self.seen[p] = (m, s)
                                if song:
                                    self.songs[p] = song
                                    self.paths[song["row"][0]] = p
            root, told = self.cfg.folder, time.time()
            for p in [p for p in self.seen if p not in files]:
                with self.lock:
                    song = self.songs.pop(p, None)
                    self.seen.pop(p)
                    if song:
                        self.paths.pop(song["row"][0], None)
            for p, sig in files.items():
                if self.seen.get(p) == sig:
                    continue
                try:
                    song = read_song(Path(p), root)
                except Exception as e:  # one damaged file must not stop the rest
                    log("skipped", p, repr(e))
                    song = None
                with self.lock:
                    self.seen[p] = sig
                    if song:
                        self.songs[p] = song
                        self.paths[song["row"][0]] = p
                    else:
                        self.songs.pop(p, None)
                if time.time() - told > 2:
                    told = time.time()
                    self.changed()
            self.notes = notes
            put(DATA / "index.json", json.dumps({"v": 5, "folder": str(root), "files": {p: [s[0], s[1], self.songs.get(p)] for p, s in self.seen.items()}}))
        self.changed()

    def json(self):
        if not self.cfg.folder:
            return json.dumps({"denied": True})
        with self.lock:
            return json.dumps({"songs": [s["row"] for s in self.songs.values()]})

    def by_key(self, key):
        return self.find(song_id(key))

    def find(self, sid):
        with self.lock:
            p = self.paths.get(sid)
            return (Path(p), self.songs[p]) if p else (None, None)


# ---------- covers and conversion

def run(*cmd, slow=False, wait=120):
    """Runs a tool out of sight. slow is for work that gives way to everything else."""
    how = {"creationflags": 0x08000000 | (0x4000 if slow else 0)} if WIN else {}
    if slow and not WIN:
        cmd = ("nice", "-n", "15") + cmd
    try:
        return subprocess.run(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=wait * 5 if slow else wait, **how).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def embedded(path):
    f = mutagen.File(str(path))
    if f is None:
        return None
    if getattr(f, "pictures", None):
        return f.pictures[0].data
    t = f.tags
    if not t:
        return None
    if hasattr(t, "getall") and t.getall("APIC"):
        pics = t.getall("APIC")
        return next((p for p in pics if p.type == 3), pics[0]).data
    if "covr" in t and t["covr"]:
        return bytes(t["covr"][0])
    if "metadata_block_picture" in t:
        from mutagen.flac import Picture
        return Picture(base64.b64decode(t["metadata_block_picture"][0])).data
    return None


def embedded_lyrics(path):
    t = getattr(mutagen.File(str(path)), "tags", None)
    if not t:
        return ""
    if hasattr(t, "getall"):
        return next((x.text for x in t.getall("USLT") if x.text), "")
    for k in ("\xa9lyr", "lyrics", "unsyncedlyrics"):
        try:
            if t[k]:
                return str(t[k][0])
        except (KeyError, ValueError):
            pass
    return ""


def art(path, name):
    """Cover for a song: inside the file, else an image beside it. An empty cache file means none."""
    out = CACHE / "art" / name
    if not out.exists():
        try:
            data = embedded(path)
        except Exception as e:
            log("cover", path, repr(e))
            data = None
        if not data:
            for want in (r"cover\.", r"folder\.", r"(front|album|albumart.*)\."):
                hit = [x for x in path.parent.iterdir() if re.fullmatch(want + r"(jpe?g|png|webp)", x.name.lower())]
                if hit:
                    data = hit[0].read_bytes()
                    break
        data = data or b""
        if len(data) > 300000:  # big scans make scrolling slow
            CACHE.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(dir=str(CACHE)) as d:
                a, b = os.path.join(d, "a"), os.path.join(d, "b.jpg")
                Path(a).write_bytes(data)
                if run("sips", "-Z", "900", "-s", "format", "jpeg", a, "--out", b) or run("ffmpeg", "-v", "error", "-i", a, "-vf", "scale=900:900:force_original_aspect_ratio=decrease", b):
                    data = Path(b).read_bytes() or data
        put(out, data)
    data = out.read_bytes()
    kind = "image/png" if data[:4] == b"\x89PNG" else "image/webp" if data[8:12] == b"WEBP" else "image/jpeg"
    return data, kind


convert_lock = threading.Lock()


def playable(path, song, force=False):
    """Browsers can't all play Apple Lossless or AIFF: hand them a lossless FLAC copy instead. force is for
    a format this particular browser turned down."""
    if not song["convert"] and not force:
        return path
    out = CACHE / "audio" / "{}-{}.flac".format(song["row"][0], song["row"][10])
    with convert_lock:
        if not out.exists():
            out.parent.mkdir(parents=True, exist_ok=True)
            tmp = out.with_suffix(".part.flac")
            if not (run("afconvert", "-f", "flac", "-d", "flac", str(path), str(tmp)) or run("ffmpeg", "-v", "error", "-y", "-i", str(path), "-vn", "-c:a", "flac", str(tmp))):
                log("could not convert", path)
                return path
            os.replace(str(tmp), str(out))
            old = sorted(out.parent.glob("*.flac"), key=lambda p: p.stat().st_mtime)[:-60]
            for p in old:
                p.unlink()
    return out


pcm_lock = threading.Lock()


def unpack(path):
    """A song as plain samples for measuring: (file, where they start, rate, channels). None if nothing here can read it."""
    fd, tmp = tempfile.mkstemp(prefix=".pcm-", suffix=".wav", dir=str(CACHE))
    os.close(fd)
    if run("afconvert", "-f", "WAVE", "-d", "LEI16@32000", str(path), tmp, slow=True) or run("ffmpeg", "-v", "error", "-y", "-i", str(path), "-vn", "-ar", "32000", "-c:a", "pcm_s16le", "-f", "wav", tmp, slow=True):
        with open(tmp, "rb") as f:
            head = f.read(12)
            rate = channels = 0
            while head[:4] == b"RIFF":
                h = f.read(8)
                if len(h) < 8:
                    break
                size = int.from_bytes(h[4:], "little")
                if h[:4] == b"fmt ":
                    b = f.read(size)
                    channels, rate = int.from_bytes(b[2:4], "little"), int.from_bytes(b[4:8], "little")
                    f.seek(size % 2, 1)
                elif h[:4] == b"data":
                    if rate and channels:
                        return tmp, f.tell(), rate, channels
                    break
                else:
                    f.seek(size + size % 2, 1)
    os.unlink(tmp)
    return None


# ---------- server

class App:
    def __init__(self):
        self.cfg = Config()
        self.clients, self.last_client, self.rev = 0, time.time() + 60, 0
        self.bell = threading.Condition()
        self.lib = Library(self.cfg, self.changed)
        self.save_lock = threading.Lock()
        self.discord = presence.Presence(self, lookup.cover_url, log)
        self.inst = instrumental.Instrumentals(self, DATA, CACHE, run, art)
        self.update = update.Update(DATA, instrumental.Net, log)
        self.now, self.now_rev, self.asked = None, 0, []  # what's playing, and what a shortcut or bar asked for

    log = staticmethod(log)
    peek = staticmethod(lambda p: mutagen.File(str(p)))
    job = None

    # Covers wait in the cache until approved; then they join the shared folder and reach the phone.
    def shared(self, *parts):
        return self.cfg.folder.joinpath("Crate", *parts)

    def share(self, data, *parts):
        if not self.cfg.folder or not self.cfg.folder.is_dir():
            return
        quiet = self.shared(".nomedia")  # keeps the covers out of the phone's photo gallery
        if not quiet.exists():
            put(quiet, "")
        if not self.shared(*parts).exists() or self.shared(*parts).read_bytes() != data:
            put(self.shared(*parts), data)

    def stage_cover(self, data):
        name = lookup.cover_name(data)
        put(CACHE / "covers" / (name + ".jpg"), data)
        return name

    def found_cover(self, name):
        for p in ([self.shared("covers", name + ".jpg")] if self.cfg.folder else []) + [CACHE / "covers" / (name + ".jpg")]:
            if p.exists():
                return p.read_bytes()
        return b""

    def has_art(self, path, song):
        return bool(art(path, "%d-%d" % (song["row"][0], song["row"][10]))[0])

    def lyrics(self, key):
        path, song = self.lib.by_key(key)
        if not path:
            return {}
        got = load(self.shared("lyrics", lookup.lyrics_name(key)), None)
        if got:
            return got
        side = path.with_suffix(".lrc")
        try:
            text = side.read_text("utf-8", "replace") if side.exists() else embedded_lyrics(path)
        except Exception as e:
            log("lyrics", path, repr(e))
            text = ""
        return {} if not text.strip() else {"synced": text} if re.search(r"^\[\d+:\d", text, re.M) else {"plain": text}

    def save_lyrics(self, key, d):
        self.share(json.dumps(d, ensure_ascii=False).encode("utf-8"), "lyrics", lookup.lyrics_name(key))

    def changed(self):
        with self.bell:
            self.rev += 1
            self.bell.notify_all()

    def playing(self, d):
        with self.bell:
            self.now = d
            self.now_rev += 1
            self.bell.notify_all()

    def ask(self, what):
        """Passes a command to the window. False if none is open."""
        with self.bell:
            if self.clients <= 0:
                return False
            self.asked.append(what)
            self.bell.notify_all()
            return True

    def wait_now(self, rev, wait):
        end = time.time() + wait
        with self.bell:
            while self.now_rev == rev and time.time() < end:
                self.bell.wait(max(.01, end - time.time()))
            return {"rev": self.now_rev, "now": self.now if self.clients > 0 else None}

    def watch(self):
        while True:
            try:
                self.lib.scan(settle=True)
            except Exception as e:
                log("scan", repr(e))
            time.sleep(3)

    def read_all(self):
        out = [load(DATA / "library.json", None)]
        if self.cfg.folder:
            out += [load(p, None) for p in sorted((self.cfg.folder / "Crate").glob("*.json")) if not p.name.startswith(".")]
        return json.dumps([x for x in out if isinstance(x, dict)])

    def write(self, text):
        json.loads(text)
        with self.save_lock:
            put(DATA / "library.json", text)
            if not self.cfg.folder or not self.cfg.folder.is_dir():
                return False
            try:
                put(self.cfg.folder / "Crate" / (self.cfg.device + ".json"), text)
                return True
            except OSError as e:
                log("shared save", e)
                return False

    # Small files each device keeps for the others: loudness, what's playing, when songs were played, lyrics.
    def read_dir(self, name):
        if not self.cfg.folder or name not in ("loudness", "mix", "now", "history", "lyrics"):
            return "[]"
        out = []
        for p in sorted(self.shared(name).glob("*")):
            if not p.name.startswith(".") and p.suffix in (".json", ".tsv"):
                try:
                    out.append([p.name, p.read_text("utf-8")])
                except (OSError, ValueError):
                    pass
        return json.dumps(out)

    def write_own(self, name, text, month=None):
        if not self.cfg.folder or not self.cfg.folder.is_dir():
            return False
        with self.save_lock:
            if month:
                p = self.shared(name, "%s-%s.tsv" % (self.cfg.device, month))
                p.parent.mkdir(parents=True, exist_ok=True)
                with p.open("a", encoding="utf-8", newline="\n") as f:
                    f.write(text)
            else:
                put(self.shared(name, self.cfg.device + ".json"), text)
        return True

    def set_folder(self, how):
        if how == "suggested":
            path = suggest()
            path.mkdir(exist_ok=True)
        elif how.startswith("path:"):  # the Windows app asks in its own window
            path = Path(how[5:])
            if not path.is_dir():
                return None
        else:
            path = pick_folder(self.cfg.folder or HOME)
            if not path:
                return path
        self.cfg.d["folder"] = str(path)
        self.cfg.save()
        self.lib.reset()
        if (DATA / "library.json").exists():
            self.write((DATA / "library.json").read_text("utf-8"))
        self.changed()
        threading.Thread(target=self.lib.scan, daemon=True).start()
        return True


def pick_folder(start):
    """The folder someone picks, False if they cancel, None if the picker couldn't open."""
    while not start.is_dir() and start != start.parent:  # a picker told to begin in a missing folder won't open at all
        start = start.parent
    if MAC:
        cmd = ["osascript", "-e", 'on run argv', "-e", "try", "-e", "tell current application to activate", "-e", "end try", "-e", 'POSIX path of (choose folder with prompt "Choose the folder that holds your music" default location (POSIX file (item 1 of argv)))', "-e", "end run", str(start)]
    elif shutil.which("zenity"):
        cmd = ["zenity", "--file-selection", "--directory", "--filename", str(start) + "/"]
    elif shutil.which("kdialog"):
        cmd = ["kdialog", "--getexistingdirectory", str(start)]
    else:
        cmd = [window_python() or sys.executable, str(HERE / "window.py"), "pick", str(start)]
    try:
        p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
    except OSError as e:
        log("folder picker", e)
        return None
    got = p.stdout.strip()
    if p.returncode == 0 and got and os.path.isdir(got):
        return Path(got)
    if MAC and "-128" not in p.stderr or p.returncode not in (0, 1):  # -128: Cancel
        log("folder picker", p.returncode, p.stderr.strip())
        return None
    return False


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    app = None

    def log_message(self, *a):
        pass

    def reply(self, body=b"", kind="application/json", code=200, cache="no-store"):
        body = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", kind + ("; charset=utf-8" if kind.startswith("text/") else ""))
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def ours(self):
        """Only this machine's own Runout window: refuses other sites, whatever name they reach us by."""
        port = self.server.server_port
        return self.headers.get("Host") in ("127.0.0.1:%d" % port, "localhost:%d" % port)

    def do_GET(self):
        if not self.ours():
            return self.reply("Not allowed", "text/plain", 403)
        p = unquote(urlsplit(self.path).path)
        try:
            if p == "/api/hello":
                return self.reply(json.dumps({"crate": VERSION}))
            if p == "/api/library":
                return self.reply(self.app.lib.json())
            if p == "/api/data":
                return self.reply(self.app.read_all())
            if p == "/api/events":
                return self.events()
            m = re.fullmatch(r"/art/(\d+)-(\d+)", p)
            if m:
                path, song = self.app.lib.find(int(m.group(1)))
                data, kind = art(path, m.group(0)[5:]) if path else (b"", "")
                return self.reply(data, kind, 200, "max-age=31536000") if data else self.reply("", "text/plain", 404)
            if p == "/api/lyrics":
                return self.reply(json.dumps(self.app.lyrics(parse_qs(urlsplit(self.path).query).get("k", [""])[0])))
            if p.startswith("/api/shared/"):
                return self.reply(self.app.read_dir(p[12:]))
            if p in ("/net", "/big"):  # a language, or a model for translating lyrics
                return self.fetched(parse_qs(urlsplit(self.path).query).get("u", [""])[0], p == "/big")
            if p == "/api/lookup":
                return self.reply(json.dumps(self.app.job.state() if self.app.job else {}))
            if p == "/api/instrumental":
                return self.reply(json.dumps(self.app.inst.state()))
            if p == "/api/discord":
                return self.reply(json.dumps(self.app.discord.status()))
            if p == "/api/update":
                return self.reply(json.dumps(self.app.update.now))
            if p == "/api/now":
                q = parse_qs(urlsplit(self.path).query)
                return self.reply(json.dumps(self.app.wait_now(int(q.get("rev", ["-1"])[0]), min(25, max(0, float(q.get("wait", ["0"])[0]))))))
            if p == "/api/waybar":
                return self.reply(json.dumps(bar.setup(sys.executable, HERE / "runout.py")))
            m = re.fullmatch(r"/art/(c[0-9a-f]{16})", p)
            if m:
                data = self.app.found_cover(m.group(1))
                return self.reply(data, "image/jpeg", 200, "max-age=31536000") if data else self.reply("", "text/plain", 404)
            m = re.fullmatch(r"/audio/(\d+)", p)
            if m:
                path, song = self.app.lib.find(int(m.group(1)))
                return self.audio(playable(path, song, urlsplit(self.path).query == "convert")) if path else self.reply("", "text/plain", 404)
            m = re.fullmatch(r"/pcm/(\d+)", p)
            if m:
                path, song = self.app.lib.find(int(m.group(1)))
                return self.pcm(path) if path else self.reply("", "text/plain", 404)
            return self.page("index.html" if p == "/" else p[1:])
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            self.close_connection = True

    do_HEAD = do_GET

    def fetched(self, url, big):
        """Passes on a file from the two places languages come from, and nowhere else."""
        homes = LANG_AT if LANG_AT else ("https://firefox-settings-attachments.cdn.mozilla.net/",) if big else ("https://raw.githubusercontent.com/amejobo/runout/main/languages/", RELEASE)
        if not url.startswith(tuple(homes)) or ".." in url:
            return self.reply("" if big else "404\n", "text/plain", 404 if big else 200)
        try:
            with instrumental.Net().open(url) as r:
                if not big:
                    return self.reply("200\n" + r.read(4 << 20).decode("utf-8"), "text/plain")
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Length", r.headers["Content-Length"])
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                shutil.copyfileobj(r, self.wfile, 1 << 17)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            raise
        except (OSError, ValueError) as e:
            log("language", repr(e))
            return self.reply("" if big else "0\n", "text/plain", 404 if big else 200)

    def page(self, name):
        web = HERE / "web"
        f = (web / name).resolve()
        if web not in f.parents or not f.is_file():
            return self.reply("Not found", "text/plain", 404)
        body = f.read_bytes()
        if name == "index.html":
            info = {"device": self.app.cfg.device, "folder": str(self.app.cfg.folder or ""), "label": "Mac" if MAC else "Windows PC" if WIN else socket.gethostname().split(".")[0], "suggest": str(suggest()) if WIN else str(suggest()).replace(str(HOME), "~"), "other": suggest().is_dir() and suggest() != self.app.cfg.folder, "mac": MAC, "win": WIN, "linux": not MAC and not WIN, "gnome": not MAC and not WIN and topbar.here(), "topbar": not MAC and not WIN and topbar.on()}
            body = body.replace(b"/*INFO*/", ("window.DESKTOP=" + json.dumps(info).replace("<", "\\u003c")).encode("utf-8"))
        kind = {".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json"}.get(f.suffix) or mimetypes.guess_type(name)[0] or "application/octet-stream"
        self.reply(body, kind, 200, "no-cache")

    def pcm(self, path):
        CACHE.mkdir(parents=True, exist_ok=True)
        with pcm_lock:
            got = unpack(path)
        if not got:
            return self.reply("", "text/plain", 415)
        tmp, start, rate, channels = got
        try:
            with open(tmp, "rb") as f:
                if not WIN:
                    os.unlink(tmp)  # gone from the disk as soon as it's been read, whatever happens
                left = os.fstat(f.fileno()).st_size - start
                f.seek(start)
                self.send_response(200)
                for k, v in (("Content-Type", "application/octet-stream"), ("Content-Length", left), ("X-Rate", rate), ("X-Channels", channels), ("Cache-Control", "no-store")):
                    self.send_header(k, str(v))
                self.end_headers()
                shutil.copyfileobj(f, self.wfile, 262144)
        except OSError:
            self.close_connection = True
        finally:
            if WIN:
                os.unlink(tmp)

    def audio(self, path):
        size, start, code = path.stat().st_size, 0, 200
        end = size - 1
        m = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
        if m and (m.group(1) or m.group(2)):
            code = 206
            if m.group(1):
                start, end = int(m.group(1)), min(int(m.group(2) or end), end)
            else:
                start = max(0, size - int(m.group(2)))
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", "bytes */%d" % size)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
        self.send_response(code)
        self.send_header("Content-Type", TYPES.get(path.suffix.lower(), "application/octet-stream"))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Cache-Control", "no-cache")
        if code == 206:
            self.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
        self.end_headers()
        if self.command == "HEAD":
            return
        with path.open("rb") as f:
            f.seek(start)
            left = end - start + 1
            while left > 0:
                b = f.read(min(262144, left))
                if not b:
                    self.close_connection = True
                    break
                self.wfile.write(b)
                left -= len(b)

    def events(self):
        """Stays open while the window is. Tells it when the folder changes; tells us when it closes."""
        a = self.app
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        with a.bell:
            a.clients += 1
            seen, heard = a.rev, len(a.asked)
        try:
            self.wfile.write(b": hi\n\n")
            while True:
                with a.bell:
                    if a.rev == seen and len(a.asked) == heard:
                        a.bell.wait(5)
                    news, seen, todo, heard = a.rev != seen, a.rev, a.asked[heard:], len(a.asked)
                for x in todo:
                    self.wfile.write(b"event: do\ndata: " + x.encode("ascii") + b"\n\n")
                self.wfile.write(b"data: changed\n\n" if news else b": still here\n\n")
        finally:
            with a.bell:
                a.clients -= 1
                a.last_client = time.time()
                a.now_rev += 1
                a.bell.notify_all()

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        # The custom header can't be sent by another website without our permission, which is never given.
        if not self.ours() or self.headers.get("X-Crate") != "1" or n > 64 << 20:
            self.close_connection = True
            return self.reply("Not allowed", "text/plain", 403)
        body, p, a = self.rfile.read(n).decode("utf-8"), self.path, self.app
        if p == "/api/save":
            try:
                return self.reply(json.dumps(a.write(body)))
            except ValueError:
                return self.reply("Bad data", "text/plain", 400)
        if p == "/api/lookup":
            d = json.loads(body)
            if a.job:
                a.job.stop = True
            a.job = lookup.CoverHunt(a, d["albums"]) if d.get("albums") else lookup.Lookup(a, d["songs"], bool(d.get("lyricsOnly")), bool(d.get("labelsOnly")), bool(d.get("genresOnly"))) if d.get("songs") else None
            return self.reply("true")
        if p == "/api/lookup/stop":
            if a.job:
                a.job.stop = True
            return self.reply("true")
        if p == "/api/now":
            a.playing(json.loads(body))
            return self.reply("true")
        if p == "/api/do":
            return self.reply(json.dumps(body in ("toggle", "next", "prev", "like") and a.ask(body)))
        if p == "/api/topbar":
            try:
                return self.reply(json.dumps(topbar.here() and (topbar.add(sys.executable, HERE) if body == "add" else topbar.remove())))
            except (OSError, ValueError, SyntaxError) as e:
                log("top bar", repr(e))
                return self.reply("false")
        if p == "/api/update":
            try:
                a.update.start(json.loads(body))
                return self.reply("true")
            except (ValueError, TypeError):
                return self.reply("false")
        if p == "/api/discord":
            a.discord.tell(json.loads(body))
            return self.reply("true")
        if p == "/api/instrumental":
            d = json.loads(body)
            return self.reply(json.dumps(a.inst.start(d.get("model"), d.get("songs"))))
        m = re.fullmatch(r"/api/instrumental/(stop|clear|remove)", p)
        if m:
            return self.reply(json.dumps(getattr(a.inst, m.group(1))() is not False))
        if p == "/api/covers":
            for name in json.loads(body):
                data = a.found_cover(name) if re.fullmatch(r"c[0-9a-f]{16}", name) else b""
                if data:
                    a.share(data, "covers", name + ".jpg")
            return self.reply("true")
        m = re.fullmatch(r"/api/own/(loudness|mix|now|history)(?:/(\d{4}-\d\d))?", p)
        if m:
            return self.reply(json.dumps(a.write_own(m.group(1), body, m.group(2))))
        if p == "/api/cover":
            try:
                data = base64.b64decode(body, validate=True)
            except ValueError:
                data = b""
            if data[:2] != b"\xff\xd8" or not a.cfg.folder:
                return self.reply("null")
            name = a.stage_cover(data)
            a.share(data, "covers", name + ".jpg")
            return self.reply(json.dumps(name))
        if p == "/api/picture":
            d = json.loads(body)
            try:
                data = base64.b64decode(d["b"], validate=True)
            except ValueError:
                data = b""
            if data[:4] != b"\x89PNG":
                return self.reply("false")
            out, name, n = HOME / "Pictures" / "Runout", re.sub(r"[^\w -]+", "", str(d["name"]))[:60].strip() or "Runout", 1
            while (out / ("%s%s.png" % (name, "" if n == 1 else " %d" % n))).exists():
                n += 1
            f = out / ("%s%s.png" % (name, "" if n == 1 else " %d" % n))
            try:
                put(f, data)
            except OSError as e:
                log("picture", e)
                return self.reply("false")
            if not os.environ.get("CRATE_QUIET"):
                try:
                    subprocess.Popen(["open", "-R", str(f)] if MAC else 'explorer /select,"%s"' % f if WIN else ["xdg-open", str(out)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                except OSError:
                    pass
            return self.reply("true")
        if p == "/api/coversearch":
            d = json.loads(body)
            try:
                return self.reply(json.dumps(lookup.find_covers(a, d.get("artist", ""), d.get("album", ""), d.get("titles", []), d.get("q", ""))))
            except lookup.Offline as e:
                log("covers", e)
                return self.reply("null")
        if p in ("/api/photosearch", "/api/tracklist"):
            d = json.loads(body)
            try:
                return self.reply(json.dumps(lookup.find_photos(a, str(d["name"])) if p == "/api/photosearch" else lookup.find_tracks(a, d.get("artist", ""), d.get("album", ""), d.get("title", ""), int(d["dur"]))))
            except lookup.Offline as e:
                log("lookup", e)
                return self.reply("null")
        if p == "/api/quit":
            self.reply("true")
            threading.Thread(target=self.server.shutdown, daemon=True).start()
            return
        if p == "/api/rescan":
            a.lib.scan()
            return self.reply("true")
        if p == "/api/folder":
            return self.reply(json.dumps(a.set_folder(body)))
        if p == "/api/show":
            if a.cfg.folder and WIN:
                os.startfile(str(a.cfg.folder))
            elif a.cfg.folder:
                subprocess.Popen(["open" if MAC else "xdg-open", str(a.cfg.folder)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return self.reply("true")
        self.reply("Not found", "text/plain", 404)


class Server(ThreadingHTTPServer):
    daemon_threads = True
    def handle_error(self, request, address):
        if not isinstance(sys.exc_info()[1], ConnectionError):  # a window that closed mid-request is nothing to report
            super().handle_error(request, address)

    allow_reuse_address = not WIN  # there it would let a second copy share the port


def serve():
    if sys.stderr is None:  # started without a console
        DATA.mkdir(parents=True, exist_ok=True)
        sys.stderr = (DATA / "log.txt").open("w", encoding="utf-8")
    for old in CACHE.glob(".pcm-*"):
        old.unlink()
    app = App()
    Handler.app = app
    srv = Server(("127.0.0.1", PORT), Handler)
    threading.Thread(target=app.watch, daemon=True).start()

    def leave():  # no window for a while: nothing left running in the background
        while True:
            time.sleep(5)
            if app.clients <= 0 and time.time() - app.last_client > 60 and not app.inst.busy:
                log("no window open, closing")
                srv.shutdown()
                return
    threading.Thread(target=leave, daemon=True).start()
    log("Runout on http://127.0.0.1:%d" % PORT)
    srv.serve_forever()


# ---------- opening and installing

def alive():
    try:
        with urlopen("http://127.0.0.1:%d/api/hello" % PORT, timeout=2) as r:
            return json.loads(r.read().decode("utf-8")).get("crate")
    except (OSError, ValueError):
        return None


def retire():
    """Stops an older version that is still running after an update."""
    try:
        urlopen(Request("http://127.0.0.1:%d/api/quit" % PORT, data=b"", headers={"X-Crate": "1"}), timeout=3).read()
    except OSError:  # 1.1 had no such request
        try:
            for pid in subprocess.run(["lsof", "-nP", "-t", "-iTCP:%d" % PORT, "-sTCP:LISTEN"], stdout=subprocess.PIPE).stdout.split():
                os.kill(int(pid), signal.SIGTERM)
        except OSError:
            pass
    for _ in range(40):
        if not alive():
            return
        time.sleep(.1)


def start():
    if alive() not in (None, VERSION):
        retire()
    if not alive():
        DATA.mkdir(parents=True, exist_ok=True)
        with (DATA / "log.txt").open("w") as f:
            subprocess.Popen([sys.executable, str(HERE / "runout.py"), "serve"], stdin=subprocess.DEVNULL, stdout=f, stderr=f, start_new_session=True)
        for _ in range(60):
            if alive():
                break
            time.sleep(.25)
        else:
            sys.exit("Runout didn't start. Details: %s" % (DATA / "log.txt"))


def open_app():
    start()
    url = "http://127.0.0.1:%d/" % PORT
    if MAC:  # reached only if the app couldn't be built: the default browser shows it instead
        subprocess.call(["open", url])
        return
    py = window_python()
    if py:
        sys.stdout.flush()
        os.execv(py, [py, str(HERE / "window.py"), str(PORT), str(DATA / "window")])
    subprocess.call(["xdg-open", url])


def do():
    """One command to the window that's open. With none open, playing opens it."""
    what = sys.argv[2] if len(sys.argv) > 2 else ""
    try:
        with urlopen(Request("http://127.0.0.1:%d/api/do" % PORT, data=what.encode("utf-8"), headers={"X-Crate": "1"}), timeout=3) as r:
            if json.loads(r.read().decode("utf-8")):
                return
    except OSError:
        pass
    if what == "toggle":
        return open_app()
    sys.exit("Runout isn't open" if what in ("next", "prev", "like") else __doc__)


def gnome():
    if not topbar.here():
        sys.exit("This works in GNOME. For Waybar, see: runout.py waybar --setup")
    try:
        if "--remove" in sys.argv:
            topbar.remove()
            print("Removed Runout from the top bar.")
        else:
            topbar.add(sys.executable, HERE)
            print("Added Runout to the top bar. Log out and back in once, and it shows up when a song plays.")
    except OSError as e:
        sys.exit("Couldn't do it: %s" % e)


def waybar():
    if "--setup" in sys.argv:
        s = bar.setup(sys.executable, HERE / "runout.py")
        print("In ~/.config/waybar/config.jsonc, add \"custom/runout\" to one of the module lists, and this at the top level:\n\n%s\n\nIn ~/.config/waybar/style.css:\n\n%s" % (s["config"], s["css"]))
        return
    try:
        bar.run(PORT, "--lyrics" in sys.argv)
    except (KeyboardInterrupt, BrokenPipeError):
        pass


def window_python():
    """A Python that can show Runout's own window on Linux. The system's usually can when another can't."""
    for py in (sys.executable, "/usr/bin/python3", "/usr/bin/python3.12"):
        if os.path.exists(py) and run(py, str(HERE / "window.py"), "check"):
            return py
    return None


NEEDS = {"dnf": "sudo dnf install python3-gobject webkitgtk6.0 gstreamer1-plugins-good gstreamer1-plugin-libav ffmpeg-free",
         "apt": "sudo apt install python3-gi gir1.2-webkit-6.0 gstreamer1.0-plugins-good gstreamer1.0-libav ffmpeg",
         "pacman": "sudo pacman -S python-gobject webkitgtk-6.0 gst-plugins-good gst-libav ffmpeg"}


def build_mac(app, py, script):
    """Compiles Runout's window. False if this Mac has no compiler or it fails, with the reason in build.txt."""
    exe = app / "Contents/MacOS/Runout"
    try:
        if subprocess.run(["xcode-select", "-p"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
            return False
        r = subprocess.run(["xcrun", "clang", "-fobjc-arc", "-O2", "-mmacosx-version-min=12.0", "-framework", "Cocoa", "-framework", "WebKit", str(HERE / "Runout.m"), "-o", str(exe)],
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, universal_newlines=True)
    except OSError:
        return False
    (DATA / "build.txt").write_text(r.stdout or "")
    return r.returncode == 0 and exe.exists()


def install():
    dest = DATA / "app"
    if HERE != dest.resolve():
        new = DATA / "app.new"
        shutil.rmtree(str(new), ignore_errors=True)
        shutil.copytree(str(HERE), str(new), copy_function=shutil.copyfile, ignore=shutil.ignore_patterns("__pycache__", ".DS_Store"))
        shutil.rmtree(str(dest), ignore_errors=True)
        os.replace(str(new), str(dest))
    py = sys.executable
    q = lambda s: "'" + str(s).replace("'", "'\\''") + "'"
    if MAC:
        app, old = HOME / "Applications/Runout.app", HOME / "Applications/Crate.app"  # the app's name before 2.2
        for exe in (app / "Contents/MacOS/Runout", old / "Contents/MacOS/Crate"):
            subprocess.call(["pkill", "-f", str(exe)])  # an older copy still open
        if (old / "Contents/Info.plist").exists() and b"app.crate.desktop" in (old / "Contents/Info.plist").read_bytes():
            shutil.rmtree(str(old), ignore_errors=True)
        shutil.rmtree(str(app), ignore_errors=True)
        (app / "Contents/MacOS").mkdir(parents=True)
        (app / "Contents/Resources").mkdir()
        shutil.copyfile(str(dest / "icon.icns"), str(app / "Contents/Resources/icon.icns"))
        native = build_mac(app, py, dest / "runout.py")
        import plistlib
        with (app / "Contents/Info.plist").open("wb") as f:
            plistlib.dump({"CFBundleName": "Runout", "CFBundleIdentifier": "app.crate.desktop", "CFBundleExecutable": "Runout", "CFBundleIconFile": "icon", "CFBundlePackageType": "APPL",
                           "CFBundleShortVersionString": VERSION, "CFBundleVersion": VERSION, "LSUIElement": not native, "LSMinimumSystemVersion": "12.0", "NSHighResolutionCapable": True, "NSPrincipalClass": "NSApplication", "LSApplicationCategoryType": "public.app-category.music",
                           "NSAppTransportSecurity": {"NSAllowsArbitraryLoads": True},  # the page is plain http, from this Mac only
                           "CratePython": str(py), "CrateScript": str(dest / "runout.py"), "CratePort": str(PORT)}, f)
        exe = app / "Contents/MacOS/Runout"
        if native:
            run("codesign", "--force", "--sign", "-", str(app))
        else:
            exe.write_text("#!/bin/sh\nexec %s %s open\n" % (q(py), q(dest / "runout.py")))
            exe.chmod(0o755)
            print("Couldn't build Runout's own window, so it will open in your default browser. Details:", DATA / "build.txt")
        run("/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister", "-f", str(app))
        os.utime(str(app))
        print("Installed Runout in", app)
        if native:
            sys.stdout.flush()
            os.execvp("open", ["open", str(app)])
    else:
        d = Path(os.environ.get("XDG_DATA_HOME", HOME / ".local/share")) / "applications"
        d.mkdir(parents=True, exist_ok=True)
        for old in (d / "crate.desktop",):  # its name before 1.5
            if old.exists():
                old.unlink()
        icons = d.parent / "icons/hicolor/512x512/apps"
        icons.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(str(dest / "web/icon.png"), str(icons / "app.crate.Crate.png"))
        (d / "app.crate.Crate.desktop").write_text('[Desktop Entry]\nType=Application\nName=Runout\nComment=Play your own music\nExec="%s" "%s" open\nIcon=app.crate.Crate\nStartupWMClass=app.crate.Crate\nCategories=AudioVideo;Audio;Player;\nKeywords=music;songs;player;\n' % (py, dest / "runout.py"))
        if topbar.on():
            topbar.copy(py, dest)  # keep the one in GNOME's top bar in step
        print("Installed Runout in your app menu")
        if os.environ.get("CRATE_UPDATE"):  # the old window is still up, showing the old page
            retire()
            subprocess.call(["pkill", "-f", "window.py %d " % PORT])
            time.sleep(1)
        if not window_python():
            print("To give Runout its own window, install what it needs and run this again. Until then it opens in your browser.")
            print("  " + next((c for t, c in NEEDS.items() if shutil.which(t)), "PyGObject, GTK 4 and WebKitGTK 6.0"))
    sys.stdout.flush()
    os.execv(py, [py, str(dest / "runout.py"), "open"])


if __name__ == "__main__":
    {"install": install, "open": open_app, "start": start, "serve": serve, "do": do, "waybar": waybar, "gnome": gnome}.get(sys.argv[1] if len(sys.argv) > 1 else "open", lambda: sys.exit(__doc__))()

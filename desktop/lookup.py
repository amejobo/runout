"""Finds better titles, albums and covers (Deezer) and lyrics (LRCLIB) for songs in the library.

Only the song's title, artist, album and length are sent. Audio files are never changed: text and covers
are suggestions the person approves, and lyrics are saved beside the likes and playlists.

Phones do the same in assets/look.js. Keep the two in step: test/look.py compares them."""
import difflib, hashlib, json, os, re, ssl, threading, time, unicodedata
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

DEEZER = os.environ.get("CRATE_DEEZER", "https://api.deezer.com")
LRCLIB = os.environ.get("CRATE_LRCLIB", "https://lrclib.net")
AGENT = "Runout/3.0.1 (music player for local files)"

NOISE = re.compile(r"\b(official|video|audio|lyrics?|letra|visuali[sz]er|hd|hq|4k|explicit|mv|m/v|prod\.?|colou?r coded|full song|free download|con letra|video ?clip|music video)\b", re.I)
VERSIONS = {"live": r"\b(live|en vivo|ao vivo|unplugged)\b", "remix": r"\b(remix|rmx|mashup|bootleg)\b", "acoustic": r"\b(acoustic|ac[uú]stic[oa])\b", "instrumental": r"\b(instrumental|karaoke|backing track)\b",
            "cover": r"\b(cover|tribute|made famous|originally performed)\b", "speed": r"\b(sped up|speed up|slowed|nightcore|reverb|8d|chopped)\b", "demo": r"\bdemo\b", "extended": r"\b(extended|a cappella|acapella)\b"}
FILLER = re.compile(r"\b(greatest hits|best of|top \d+|hits|playlist|party|fiesta|workout|now that's|\d{4} mix)\b", re.I)


def flat(s):
    s = unicodedata.normalize("NFKD", s or "").lower().replace("&", " and ")
    s = "".join(c for c in s if not unicodedata.combining(c))
    return " ".join(re.sub(r"['’`]", "", s).translate({ord(c): " " for c in "!\"#$%()*+,-./:;<=>?@[\\]^_{|}~–—·•“”¿¡"}).split())


def tidy(s):
    """A title without the clutter downloads carry: track numbers, "(Official Video)", video ids."""
    s = s.replace("_", " ") if " " not in s else s
    s = re.sub(r"[\(\[【]([^()\[\]【】]*)[\)\]】]", lambda m: "" if NOISE.search(m.group(1)) and not versions(m.group(1)) or re.fullmatch(r"[\w-]{11}", m.group(1)) and re.search(r"[\d_-]|[a-z][A-Z]", m.group(1)) else m.group(0), s)
    s = re.sub(r"\s*[|｜].*$", "", s)
    s = re.sub(r"\s*[-–]?\s*\bofficial (music |lyric |hd )?(video|audio|visuali[sz]er)\b.*$", "", s, flags=re.I)
    s = re.sub(r"^\d{1,3}\s*[.\-_)]\s+|^0\d\s+(?=\D)", "", s)
    return re.sub(r"\s{2,}", " ", s).strip(" -–_") or s


def plain(s):
    """A title without its (feat. X), for comparing."""
    return re.sub(r"\s*[\(\[]?\b(feat|ft|featuring|con|with)\b\.? .*$", "", s, flags=re.I) or s


def tidy_artist(s):
    return re.sub(r"\s*-\s*topic$|\s*vevo$|\s+official$", "", s or "", flags=re.I).strip()


# Words that make a song explicit wherever it's sold, in English and Spanish.
SWEARS = re.compile(r"\b(\w*fuck\w*|(bull|horse)?shit(s|ty|tin|ting|ted|head|heads|hole)?|bitch\w*|nigg(a|er)[sz]?|cunts?|puss(y|ies)|put[oa]s?|mierdas?|vergas?|cabr[oó]n(es|as?)?|pendej[oa]s?|chinga\w*|culer[oa]s?)\b", re.I)


def label(h):
    """E or C from a Deezer entry; nothing when they don't know."""
    n = h.get("explicit_content_lyrics")
    return "E" if h.get("explicit_lyrics") or n in (1, 4) else "C" if n in (0, 3) else ""


def genres(al):
    """What Deezer files an album under, the first two."""
    return "; ".join([g["name"].replace(";", ",") for g in ((al or {}).get("genres") or {}).get("data", []) if g.get("name")][:2])


def versions(s):
    return {k for k, r in VERSIONS.items() if re.search(r, s, re.I)}


def alike(a, b):
    a, b = flat(a), flat(b)
    if not a or not b:
        return 0
    if a == b or a.replace(" ", "") == b.replace(" ", ""):
        return 1
    sort = lambda s: " ".join(sorted(s.split()))
    return max(difflib.SequenceMatcher(None, a, b).ratio(), difflib.SequenceMatcher(None, sort(a), sort(b)).ratio())


def alike_artist(a, b):
    best = alike(a, b)
    for x in re.split(r"\s*(?:;|,|&|/|\bx\b|\bfeat\.?|\bft\.?|\by\b|\band\b)\s*", a, flags=re.I):
        best = max(best, alike(x, b))
    return best


def guesses(song):
    """Ways to read a song as (artist, title), likeliest first."""
    title, artist = tidy(song["title"]), tidy_artist(song["artist"])
    if artist == "Unknown artist":
        artist = ""
    out = []
    parts = re.split(r"\s+[-–—]\s+", title, maxsplit=1)
    if len(parts) == 2 and not versions(parts[1]):
        out.append((parts[0], parts[1], True))
        if artist and alike(parts[1], artist) > .8:
            out.insert(0, (parts[1], parts[0], True))
        elif not artist:
            out.append((parts[1], parts[0], True))
    if artist:
        out.insert(0 if len(parts) == 1 else len(out), (artist, title, False))
    return out or [("", title, False)]


def judge(artist, title, song, hit):
    """0 to 1: how likely this catalog entry is this recording."""
    full = hit["title"]
    t = max(alike(plain(title), plain(full)), alike(title, full))
    s = .6 * t + .4 * alike_artist(artist, hit["artist"]["name"]) if artist else .75 * t
    if versions(song["title"] + " " + song.get("album", "")) != versions(full + " " + hit["album"]["title"]):
        s -= .3
    off = abs(hit["duration"] - song["dur"] / 1000)
    return s - (0 if off <= 4 else .06 if off <= 9 else .2 if off <= 25 else .45), off


class Offline(Exception):
    pass


class Net:
    def __init__(self):
        self.lock, self.next = threading.Lock(), 0
        self.ctx = ssl.create_default_context()
        # Some Python installs on the Mac come without certificates; the system keeps a set here.
        if not self.ctx.get_ca_certs() and os.path.exists("/etc/ssl/cert.pem"):
            self.ctx.load_verify_locations("/etc/ssl/cert.pem")

    def get(self, url, raw=False, limit=12 << 20):
        for tries in range(3):
            try:
                with urlopen(Request(url, headers={"User-Agent": AGENT}), timeout=20, context=self.ctx if url.startswith("https") else None) as r:
                    b = r.read(limit + 1)
                return b if raw else json.loads(b.decode("utf-8"))
            except HTTPError as e:
                if e.code == 404:
                    return None
                err = e
            except (OSError, ValueError) as e:
                err = e
            time.sleep(1 + tries * 2)
        raise Offline(repr(err))

    def deezer(self, path, **q):
        for tries in range(4):
            with self.lock:  # their limit is 50 requests in 5 seconds; stay well under
                wait = self.next - time.time()
                self.next = max(time.time(), self.next) + .14
            if wait > 0:
                time.sleep(wait)
            d = self.get(DEEZER + path + ("?" + urlencode(q) if q else ""))
            code = ((d or {}).get("error") or {}).get("code")
            if code == 4:
                time.sleep(3 + tries * 3)
                continue
            return None if code else d
        raise Offline("Deezer is busy")


class Lookup:
    """One batch of songs, looked up in the background."""

    def __init__(self, app, items, lyrics_only=False, labels_only=False, genres_only=False):
        self.app, self.items, self.lyrics_only = app, items, lyrics_only
        self.labels_only = labels_only
        self.genres_only = genres_only
        self.kind = "labels" if labels_only else "genres" if genres_only else self.kind
        self.net, self.done, self.running, self.stop, self.error = Net(), 0, True, False, ""
        self.results, self.bad, self.albums, self.covers = [None] * len(items), 0, {}, {}
        threading.Thread(target=self.run, daemon=True).start()

    kind = "songs"

    def state(self):
        s = {"kind": self.kind, "running": self.running, "done": self.done, "total": len(self.items), "error": self.error}
        if not self.running:
            s["results"] = [r for r in self.results if r]
        return s

    def run(self):
        with ThreadPoolExecutor(4) as pool:
            list(pool.map(self.one, range(len(self.items))))
        self.running = False

    def one(self, n):
        if self.stop:
            return
        song = self.items[n]
        try:
            self.results[n] = self.look(song)
            self.bad = 0
        except Offline as e:
            self.app.log("lookup", song["key"], e)
            self.bad += 1
            if self.bad >= 4:
                self.stop, self.error = True, "offline"
        except Exception as e:  # odd data for one song must not end the batch
            self.app.log("lookup", song["key"], repr(e))
        self.done += 1

    def look(self, song):
        path, entry = self.app.lib.by_key(song["key"])
        if not path:
            return None
        out = {"key": song["key"], "set": {}, "sure": False, "found": False, "lyrics": "", "ex": "", "genre": ""}
        hit, read, score, off = (None, None, 0, 0) if self.lyrics_only else self.match(song)
        if hit and score >= .62:
            out["found"] = True
            out["sure"] = bool(score >= .86 and off <= 6 and read[0])
            if not self.labels_only and not self.genres_only:
                out["set"] = self.suggest(song, path, entry, hit, read)
            if out["sure"]:
                out["ex"] = label(hit)
                if song.get("genre") or self.genres_only:
                    out["genre"] = genres(self.album(hit["album"]["id"]))
        if self.genres_only:
            return out
        artist, title = (hit["artist"]["name"], hit["title"]) if out["sure"] else guesses(song)[0][:2]
        if not self.labels_only:
            out["lyrics"] = self.lyrics(song, path, artist, title)
        if not self.lyrics_only:  # the words themselves settle it
            have = self.app.lyrics(song["key"])
            if SWEARS.search((have.get("synced") or "") + "\n" + (have.get("plain") or "")):
                out["ex"] = "E"
        return out

    def match(self, song):
        best = (None, None, 0, 0)
        for artist, title, split in guesses(song):
            d = self.net.deezer("/search", q=" ".join(x for x in (artist, plain(title)) if x)[:200], limit=15)
            hits = []
            for h in (d or {}).get("data", []):
                if h.get("type", "track") == "track" and h.get("title") and h.get("artist") and h.get("album"):
                    s, off = judge(artist, title, song, h)
                    own = alike(song.get("album", ""), h["album"]["title"]) if song.get("album") else 0
                    hits.append((round(s, 2) + .04 * (own > .85) - .04 * bool(FILLER.search(h["album"]["title"])), h, off))
            if hits:
                s, h, off = max(hits, key=lambda x: x[0])  # the first of equals: Deezer lists the best known first
                if s > best[2]:
                    # The explicit and the clean release often look the same from here. When both fit, call it explicit.
                    if any(label(x) == "E" for v, x, o in hits if v >= s - .05 and o <= max(4, off)):
                        h = dict(h, explicit_lyrics=True)
                    best = (h, (artist, title, split), s, off)
            if best[2] >= .9:
                break
        return best

    def suggest(self, song, path, entry, hit, read):
        has_title, has_artist, has_album = entry["tagged"]
        new = {}
        if not song.get("locked"):
            if hit["title"] != song["title"] and (not has_title or read[2] or tidy(song["title"]) != song["title"]):
                new["title"] = hit["title"]
            name = hit["artist"]["name"]
            if name != song["artist"] and (not has_artist or tidy_artist(song["artist"]) != song["artist"] or alike_artist(song["artist"], name) < .7):
                new["artist"] = name
            same = has_album and alike(song["album"], hit["album"]["title"]) > .8
            if not has_album or (same and not (entry["row"][6] and entry["row"][8])):
                al = self.album(hit["album"]["id"])
                track = self.net.deezer("/track/%d" % int(hit["id"])) or {}
                if not has_album:
                    new["album"] = hit["album"]["title"]
                    new["aa"] = ((al.get("artist") or {}).get("name")) or name
                if track.get("track_position"):
                    new["track"], new["disc"] = int(track["track_position"]), int(track.get("disk_number") or 1)
                year = re.match(r"\d{4}", str(al.get("release_date") or track.get("release_date") or ""))
                if year and int(year.group()):
                    new["year"] = int(year.group())
        if not song.get("hasCover") and (not has_album or not self.app.has_art(path, entry) and alike(song["album"], hit["album"]["title"]) > .6):
            c = self.cover(hit["album"].get("cover_xl") or hit["album"].get("cover_big"))
            if c:
                new["cover"] = c
        return new

    def album(self, i):
        if i not in self.albums:
            self.albums[i] = self.net.deezer("/album/%d" % int(i)) or {}
        return self.albums[i]

    def cover(self, url):
        u = urlsplit(url or "")
        home = u.scheme == "https" and re.search(r"(^|\.)(dzcdn\.net|deezer\.com)$", u.hostname or "")
        if not home and not (url or "").startswith(DEEZER + "/"):
            return None
        if url not in self.covers:
            b = self.net.get(url, raw=True)
            self.covers[url] = self.app.stage_cover(b) if b and b[:2] == b"\xff\xd8" else None
        return self.covers[url]

    def lyrics(self, song, path, artist, title):
        have = self.app.lyrics(song["key"])
        if have.get("synced") or have.get("plain") or have.get("instrumental"):
            self.app.save_lyrics(song["key"], have)  # so a copy inside the audio file reaches the phone too
            return "had"
        secs, title = round(song["dur"] / 1000), title.strip()
        if not artist or not title:
            return "none"
        d = self.net.get(LRCLIB + "/api/get?" + urlencode({"artist_name": artist, "track_name": title, "duration": secs}))
        if not d or not (d.get("syncedLyrics") or d.get("plainLyrics") or d.get("instrumental")):
            near = self.net.get(LRCLIB + "/api/search?" + urlencode({"artist_name": artist, "track_name": plain(title)})) or []
            near = [x for x in near if (x.get("syncedLyrics") or x.get("plainLyrics")) and alike(plain(x.get("trackName") or ""), plain(title)) > .8 and alike_artist(x.get("artistName") or "", artist) > .7
                    and versions(x.get("trackName") or "") == versions(title)]
            # Timed lyrics only fit a recording of the same length; words alone fit any.
            timed = [x for x in near if x.get("syncedLyrics") and abs((x.get("duration") or 0) - secs) <= 3]
            d = min(timed, key=lambda x: abs(x["duration"] - secs)) if timed else dict(near[0], syncedLyrics=None) if near else None
            if d and not d.get("syncedLyrics") and not d.get("plainLyrics"):
                d = None
        if not d:
            return "none"
        self.app.save_lyrics(song["key"], {"synced": d.get("syncedLyrics") or "", "plain": d.get("plainLyrics") or "", "instrumental": bool(d.get("instrumental"))})
        return "synced" if d.get("syncedLyrics") else "plain"


class CoverHunt(Lookup):
    """The same kind of batch, over albums: other editions' covers and the covers of singles."""
    kind = "covers"

    def look(self, album):
        return {"key": album["key"], "found": find_covers(self.app, album["artist"], album["album"], album["titles"], net=self.net, close=True)}


def find_covers(app, artist, album, titles, q="", net=None, close=False):
    """Covers for an album: its own editions first, then singles named after its songs, then the artist's other records."""
    look = Lookup.__new__(Lookup)
    look.app, look.net, look.covers = app, net or Net(), {}
    various = artist in ("", "Various artists", "Unknown artist")
    name = "" if various else artist
    asks = [("/search/album", q, 0, ""), ("/search", q, 1, "")] if q else (
        ([("/search/album", (name + " " + album).strip(), 0, "")] if album else []) + [("/search", (name + " " + plain(tidy(t))).strip(), 1, tidy(t)) for t in titles[:24]] + ([("/search/album", name, 2, "")] if name and not close else []))

    def one(a):
        path, text, rank, title = a
        out = []
        for h in (look.net.deezer(path, q=text[:200], limit=25) or {}).get("data", []):
            al = h if path == "/search/album" else h.get("album") or {}
            who = (h.get("artist") or {}).get("name", "")
            if not al.get("title") or not (al.get("cover_xl") or al.get("cover_big")):
                continue
            if not q and (not various and alike_artist(who, artist) < .7 and alike_artist(artist, who) < .7 or title and alike(plain(title), plain(h["title"])) < .75):
                continue
            near = alike(al["title"], album) if album else 0
            single = title and alike(plain(title), plain(al["title"])) > .75
            kind = (0 if rank == 0 and (q or near > .6) else 1 if single or q else 2 if near > .6 else 3)
            if kind < 3 or not close:  # close: only this album and its singles
                out.append((kind, al.get("cover_xl") or al["cover_big"], al["title"]))
        return out

    with ThreadPoolExecutor(6) as pool:
        found, urls = [], set()
        for hit in sorted((h for r in pool.map(one, asks) for h in r), key=lambda h: h[0]):  # stable: Deezer's order within each kind
            if hit[1] not in urls:
                urls.add(hit[1])
                found.append(hit)

        def fetch(hit):
            try:
                return look.cover(hit[1])
            except Offline:
                return None
        out, names = [], set()
        for hit, c in zip(found[:16 if close else 36], pool.map(fetch, found[:16 if close else 36])):
            if c and c not in names:
                names.add(c)
                out.append({"c": c, "label": hit[2]})
    return out


def find_photos(app, name, net=None):
    """Photos of artists with this name, or close to it. "same" marks an exact name; the best known comes first."""
    look = Lookup.__new__(Lookup)
    look.app, look.net, look.covers = app, net or Net(), {}
    hits = []
    for h in (look.net.deezer("/search/artist", q=name[:200], limit=20) or {}).get("data", []):
        url = h.get("picture_xl") or h.get("picture_big") or ""
        if not url or "/artist//" in url or alike(h.get("name", ""), name) < .55:  # "//": Deezer's grey stand-in for no photo
            continue
        hits.append((flat(h["name"]).strip() != flat(name).strip(), -int(h.get("nb_fan") or 0), url, h["name"]))
    out, seen = [], set()
    for other, _, url, who in sorted(hits)[:12]:
        c = look.cover(url)
        if c and c not in seen:
            seen.add(c)
            out.append({"c": c, "label": who, "same": not other})
    return out


def find_tracks(app, artist, album, title, ms, net=None):
    """[[start in ms, title], ...] for a whole album kept in one file: the edition whose length is closest to the file's."""
    net, wants = net or Net(), []
    name = "" if artist in ("", "Unknown artist", "Various artists") else tidy_artist(artist)
    for t in (album, title):
        t = re.sub(r"(?i)[\[(]?\b(full album|complete album|album completo|álbum completo|disco completo|full lp|full ep)\b[\])]?", " ", tidy(t or "")).strip(" -|")
        if t and t.lower() not in ("unknown album", "download"):
            wants += [(name + " " + t).strip()] + ([t] if name else [])
    best, tried = None, set()
    for q in dict.fromkeys(wants):
        for h in (net.deezer("/search/album", q=q[:200], limit=8) or {}).get("data", []):
            if not h.get("id") or h["id"] in tried:
                continue
            tried.add(h["id"])
            L = [(t["title"], int(t.get("duration") or 0)) for t in ((net.deezer("/album/%d" % int(h["id"])) or {}).get("tracks") or {}).get("data", [])]
            off = abs(sum(d for _, d in L) * 1000 - ms)
            if len(L) > 1 and off <= max(20000, ms * .03) and (best is None or off < best[0]):
                best = (off, L)
        if best:
            break
    out, at = [], 0
    for t, d in best[1] if best else []:
        out.append([at, t])
        at += d * 1000
    return out


def cover_name(data):
    return "c" + hashlib.sha1(data).hexdigest()[:16]


def lyrics_name(key):
    return hashlib.sha1(key.encode("utf-8")).hexdigest()[:16] + ".json"


def cover_url(song):
    """The address of an album's picture in Deezer's catalog, for showing on Discord. Nothing when it isn't clearly the same song."""
    artist, title = song.get("artist") or "", song.get("title") or ""
    if not artist or not title:
        return ""
    best = (0, "")
    for h in (Net().deezer("/search", q=("%s %s" % (artist, plain(title)))[:200], limit=15) or {}).get("data", []):
        al = h.get("album") or {}
        url = al.get("cover_big") or al.get("cover_medium") or ""
        if url.startswith("https://") and alike_artist(artist, h["artist"]["name"]) > .8 and alike(plain(title), plain(h["title"])) > .8:
            best = max(best, (1 + alike(song.get("album") or "", al.get("title") or ""), url))
    return best[1]

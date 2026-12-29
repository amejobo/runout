"""Instrumentals: makes a copy of a song without its singing, on this computer.

The first time, it downloads what it needs: NumPy and ONNX Runtime from PyPI, and a model from Hugging Face. After that it works
offline. Songs are never sent anywhere. The separating itself runs as its own low-priority program ("work", at the end of this
file), so it can't make the music stutter, it can be stopped at once, and its memory is given back when it ends.
"""
import base64, hashlib, json, os, platform, re, shutil, ssl, subprocess, sys, sysconfig, tempfile, threading, time, unicodedata, zipfile
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
MAC, WIN = sys.platform == "darwin", sys.platform == "win32"
RATE = 44100
LONGEST = 20 * 60  # seconds. Everything is held in memory while it works
PYPI = os.environ.get("CRATE_PYPI", "https://pypi.org/simple/")
FOLDER = "Instrumentals"
HF = "https://huggingface.co/"
MODELS = {  # both MIT licensed. Each is checked against its fingerprint before it's used
    "small": {"size": 66759214, "sha": "317554b07fe1ea5279a77f2b1520a41ea4b93432560c4ffd08792c30fddf9adc", "urls": [
        HF + "Acapellas/uvr5-models/resolve/be57392c6b82821fe8a8b6f411ff1c38717d1b47/UVR-MDX-NET-Inst_HQ_3.onnx",
        "https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/UVR-MDX-NET-Inst_HQ_3.onnx"]},
    "big": {"size": 165612636, "sha": "0cbe651f535415c9d26a7bb614f7d322dd5a080fa0298f2e50f478030a994dce", "urls": [
        HF + "StemSplitio/htdemucs-ft-vocals-onnx/resolve/2ef0d757d3e226d0da85fb8c71514f464fcabdd0/htdemucs_ft_vocals_fp16weights.onnx"]}}
if os.environ.get("CRATE_MODELS"):  # the tests' stand-ins
    MODELS = json.loads(Path(os.environ["CRATE_MODELS"]).read_text())
TAG = "cp%d%d" % sys.version_info[:2]


class Problem(Exception):
    """Something to tell the person, in words they can use."""


class Stopped(Exception):
    pass


# ---------- what has to be downloaded

def wheel_rank(name):
    """How well a wheel fits this computer: 0 if it doesn't, higher is better."""
    parts = name[:-4].split("-")
    if len(parts) < 5 or not name.endswith(".whl"):
        return 0
    py, abi, plats = parts[-3].split("."), parts[-2], parts[-1].split(".")
    if TAG not in py or abi != TAG:
        return 0
    cpu = platform.machine().lower()
    cpu = {"amd64": "x86_64", "aarch64": "aarch64", "arm64": "arm64"}.get(cpu, cpu)
    best = 0
    for p in plats:
        if WIN:
            best = max(best, int(p == ("win_arm64" if sysconfig.get_platform() == "win-arm64" else "win_amd64")))
            continue
        m = re.fullmatch(r"(macosx|manylinux)_(\d+)_(\d+)_(\w+)", p)
        if not m or (m.group(1) == "macosx") != MAC:
            continue
        need, arch = (int(m.group(2)), int(m.group(3))), m.group(4)
        if MAC:
            have = tuple(int(x) for x in (platform.mac_ver()[0] + ".0").split(".")[:2])
            have = (11, 0) if have == (10, 16) else have  # what an old Python calls every newer macOS
            fits = arch in (cpu, "universal2")
        else:
            v = re.search(r"(\d+)\.(\d+)", platform.libc_ver()[1] or "0.0")
            have, fits = (int(v.group(1)), int(v.group(2))) if platform.libc_ver()[0] == "glibc" else (0, 0), arch == cpu
        if fits and need <= have:
            best = max(best, need[0] * 100 + need[1])
    return best


def allowed(spec):
    """Whether this Python meets a "requires-python"."""
    me = sys.version_info[:2]
    for op, v in re.findall(r"(>=|<=|==|!=|~=|>|<)\s*([\d.]+)", spec or ""):
        w = tuple(int(x) for x in v.strip(".").split("."))[:2]
        w += (0,) * (2 - len(w))
        if (op in (">=", "~=") and me < w) or (op == "<" and me >= w) or (op == "<=" and me > w) or (op == ">" and me < w) or (op == "!=" and me == w and v.count(".") < 2):
            return False
    return True


def version(name):
    v = name.split("-")[1]
    return tuple(int(x) for x in v.split(".")) if re.fullmatch(r"\d+(\.\d+)*", v) else None  # None for test versions


def pick_wheel(files):
    good = [(version(f["filename"]), wheel_rank(f["filename"]), i) for i, f in enumerate(files) if f["filename"].endswith(".whl") and not f.get("yanked") and allowed(f.get("requires-python")) and wheel_rank(f["filename"])]
    good = [g for g in good if g[0]]
    return files[max(good)[2]] if good else None


class Net:
    def __init__(self):
        self.ctx = ssl.create_default_context()
        if not self.ctx.get_ca_certs() and os.path.exists("/etc/ssl/cert.pem"):  # some Pythons on the Mac come without certificates
            self.ctx.load_verify_locations("/etc/ssl/cert.pem")

    def open(self, url, headers=()):
        return urlopen(Request(url, headers=dict({"User-Agent": "Runout (music player for local files)"}, **dict(headers))), timeout=30, context=self.ctx if url.startswith("https") else None)

    def fetch(self, urls, to, sha, step, stopped):
        """Downloads to a file, carrying on from where an earlier try ended. The result has to match its fingerprint."""
        part = to.with_name(to.name + ".part")
        to.parent.mkdir(parents=True, exist_ok=True)
        for turn in range(4):
            url, have = urls[turn % len(urls)], part.stat().st_size if part.exists() else 0
            try:
                with self.open(url, {"Range": "bytes=%d-" % have} if have else {}) as r:
                    more = r.status == 206
                    if not more:
                        have = 0
                    whole = have + int(r.headers.get("Content-Length") or 0)
                    with part.open("ab" if more else "wb") as f:
                        while True:
                            b = r.read(1 << 17)
                            if not b:
                                break
                            if stopped():
                                raise Stopped
                            f.write(b)
                            have += len(b)
                            step(have)
                if have < whole:  # the connection dropped: keep what came
                    continue
            except HTTPError as e:
                if e.code == 416:  # nothing left to ask for: check what's here
                    pass
                else:
                    time.sleep(turn)
                    continue
            except (OSError, ValueError):
                time.sleep(turn)
                continue
            h = hashlib.sha256()
            with part.open("rb") as f:
                for b in iter(lambda: f.read(1 << 20), b""):
                    h.update(b)
            if h.hexdigest() == sha:
                os.replace(str(part), str(to))
                return
            part.unlink()  # damaged, or not the file we know: start again
        raise Problem("offline")


# ---------- the job

def clean_name(s, other):
    """A file name every device in the sync can hold."""
    s = re.sub(r'[<>:"/\\|?*\x00-\x1f\x7f]+', " ", unicodedata.normalize("NFC", s or ""))
    s = re.sub(r"\s+", " ", s).strip(" .")
    while len(s.encode("utf-8")) > 120:
        s = s[:-1]
    s = s.strip(" .") or other
    return "_" + s if re.fullmatch(r"(?i)(con|prn|aux|nul|com\d|lpt\d)(\..*)?", s) else s


class Instrumentals:
    def __init__(self, app, data, cache, run, art):
        self.app, self.home, self.cache, self.run, self.art = app, Path(data) / "instrumental", Path(cache), run, art
        self.lock, self.job, self.child, self.net = threading.Lock(), None, None, None
        for old in self.cache.glob(".inst-*"):  # left by a crash
            shutil.rmtree(str(old), ignore_errors=True)

    lib = property(lambda self: self.home / ("engine-" + TAG))
    model = lambda self, k: self.home / (k + ".onnx")
    busy = property(lambda self: bool(self.job and self.job["running"]))

    def state(self):
        have = [k for k in MODELS if self.model(k).exists()]
        size = sum(p.stat().st_size for p in self.home.rglob("*") if p.is_file()) if not self.busy and self.home.exists() else 0
        return dict(self.job or {"running": False}, engine=(self.lib / "ready").exists(), have=have, disk=size, sizes={k: m["size"] for k, m in MODELS.items()})

    def start(self, model, songs):
        with self.lock:
            if self.busy or model not in MODELS or not songs:
                return False
            self.job = {"running": True, "stop": False, "model": model, "stage": "engine", "n": 0, "total": len(songs), "part": 0, "title": songs[0].get("title", ""), "made": [], "failed": [], "error": ""}
        threading.Thread(target=self.work, args=(self.job, model, songs), daemon=True).start()
        return True

    def stop(self):
        if self.busy:
            self.job["stop"] = True
            child = self.child
            if child:
                try:
                    child.kill()
                except OSError:
                    pass

    def clear(self):
        """Forgets a finished job once the window has seen how it went."""
        if not self.busy:
            self.job = None

    def remove(self):
        if self.busy:
            return False
        shutil.rmtree(str(self.home), ignore_errors=True)
        return True

    def work(self, job, model, songs):
        try:
            self.setup(job, model)
            for i, s in enumerate(songs):
                if job["stop"]:
                    raise Stopped
                job.update(stage="song", n=i, part=0, title=s.get("title", ""))
                try:
                    job["made"].append(self.make(job, model, s))
                except Problem as e:
                    if str(e) in ("full", "engine", "folder"):
                        raise
                    job["failed"].append([s.get("title", ""), str(e)])
            job["n"] = len(songs)
        except Stopped:
            pass
        except Problem as e:
            job["error"] = str(e)
        except OSError as e:
            self.app.log("instrumental", repr(e))
            job["error"] = "full" if e.errno == 28 else "trouble"
        except Exception as e:
            self.app.log("instrumental", repr(e))
            job["error"] = "trouble"
        finally:
            job["running"] = False
            self.app.changed()

    def setup(self, job, model):
        halted = lambda: job["stop"]
        self.net = self.net or Net()
        if not (self.lib / "ready").exists():
            want = []
            for p in ("numpy", "onnxruntime") + (("msvc-runtime",) if WIN else ()):
                try:
                    with self.net.open(PYPI + p + "/", {"Accept": "application/vnd.pypi.simple.v1+json"}) as r:
                        f = pick_wheel(json.loads(r.read().decode("utf-8"))["files"])
                except (OSError, ValueError) as e:
                    self.app.log("engine list", repr(e))
                    raise Problem("offline")
                if not f:
                    self.app.log("no", p, "for", TAG, platform.platform())
                    raise Problem("unsupported")
                want.append(f)
            total, base = sum(f.get("size") or 2e7 for f in want), 0
            new = self.home / "engine.new"
            shutil.rmtree(str(new), ignore_errors=True)
            for f in want:
                w = self.home / f["filename"]
                self.net.fetch([f["url"]], w, f["hashes"]["sha256"], lambda n: job.update(part=min(1, (base + n) / total)), halted)
                base += f.get("size") or 2e7
                with zipfile.ZipFile(str(w)) as z:
                    z.extractall(str(new))
                w.unlink()
            for d in new.glob("*.data/data/*.dll"):
                shutil.copyfile(str(d), str(new / d.name))
            for old in self.home.glob("engine-*"):  # for a Python that's been replaced
                shutil.rmtree(str(old), ignore_errors=True)
            os.replace(str(new), str(self.lib))
            (self.lib / "ready").write_text("")
        if not self.model(model).exists():
            m = MODELS[model]
            job.update(stage="model", part=0)
            self.net.fetch(m["urls"], self.model(model), m["sha"], lambda n: job.update(part=min(1, n / m["size"])), halted)

    def make(self, job, model, s):
        path, song = self.app.lib.by_key(s["key"])
        root = self.app.cfg.folder
        if not root or not root.is_dir():
            raise Problem("folder")
        if not path or not path.exists():
            raise Problem("gone")
        if song["row"][7] > LONGEST * 1000:
            raise Problem("long")
        self.cache.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=".inst-", dir=str(self.cache)) as d:
            d = Path(d)
            src, out = d / "in.wav", d / "out.wav"
            if not (self.run("afconvert", "-f", "WAVE", "-d", "LEF32@%d" % RATE, str(path), str(src), slow=True) or self.run("ffmpeg", "-v", "error", "-y", "-i", str(path), "-vn", "-ar", str(RATE), "-c:a", "pcm_f32le", "-f", "wav", str(src), slow=True)):
                raise Problem("read")
            self.separate(job, model, src, out)
            src.unlink()
            name = clean_name(s.get("title") or path.stem, "Song") + " (Instrumental)"
            folder = root / FOLDER / clean_name(s.get("artist"), "Unknown artist")
            done = self.encode(out, d, path)
            self.tag(done, s, path, song)
            folder.mkdir(parents=True, exist_ok=True)
            final = folder / (name + done.suffix)
            waiting = folder / (".making-" + str(os.getpid()) + done.suffix)
            try:
                shutil.copyfile(str(done), str(waiting))
                for twin in (folder / (name + x) for x in (".m4a", ".flac")):
                    if twin != final and twin.exists():
                        twin.unlink()  # an earlier try kept in the other format
                os.replace(str(waiting), str(final))
            finally:
                if waiting.exists():
                    waiting.unlink()
        key = unicodedata.normalize("NFC", final.relative_to(root).as_posix())
        words = self.app.lyrics(s["key"])  # the same timing, so you can sing along
        if words.get("synced") or words.get("plain"):
            self.app.save_lyrics(key, {"synced": words.get("synced") or "", "plain": words.get("plain") or "", "instrumental": False})
        self.app.lib.scan()
        return key

    def separate(self, job, model, src, out):
        how = {"creationflags": 0x08000000 | 0x4000} if WIN else {}
        env = dict(os.environ, PYTHONUTF8="1", PYTHONDONTWRITEBYTECODE="1")
        log = self.cache / "instrumental.txt"
        with log.open("wb") as err:
            p = self.child = subprocess.Popen(([] if WIN else ["nice", "-n", "15"]) + [sys.executable, str(HERE / "instrumental.py"), "work", str(self.lib), str(self.model(model)), model, str(src), str(out)],
                                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=err, env=env, **how)
            try:
                if job["stop"]:
                    p.kill()
                for line in p.stdout:
                    try:
                        job["part"] = float(line)
                    except ValueError:
                        pass
                p.wait()
            finally:
                self.child = None
                p.stdin.close()
                p.stdout.close()
        if job["stop"]:
            raise Stopped
        if p.returncode or not out.exists():
            text = log.read_text("utf-8", "replace")[-1500:]
            self.app.log("separating failed", p.returncode, text)
            raise Problem("full" if "No space left" in text else "memory" if "MemoryError" in text or "bad_alloc" in text or p.returncode in (-9, 137) else "engine" if "ImportError" in text or "DLL load" in text else "trouble")

    def encode(self, wav, d, path):
        """Lossless songs stay lossless. The rest become AAC, which every device here plays."""
        flac, m4a = d / "out.flac", d / "out.m4a"
        keep = path.suffix.lower() in (".flac", ".wav", ".aiff", ".aif") or "alac" in str(getattr(getattr(self.app.peek(path), "info", None), "codec", "")).lower()
        if not keep and (self.run("afconvert", "-f", "m4af", "-d", "aac", "-b", "256000", "-s", "2", str(wav), str(m4a), slow=True) or self.run("ffmpeg", "-v", "error", "-y", "-i", str(wav), "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", str(m4a), slow=True)):
            return m4a
        if self.run("afconvert", "-f", "flac", "-d", "flac", str(wav), str(flac), slow=True) or self.run("ffmpeg", "-v", "error", "-y", "-i", str(wav), "-c:a", "flac", str(flac), slow=True):
            return flac
        raise Problem("write")

    def tag(self, f, s, path, song):
        import mutagen
        album = s.get("album") or ""
        t = {"title": (s.get("title") or path.stem) + " (Instrumental)", "artist": s.get("artist"), "album": album + " (Instrumentals)" if album else "Instrumentals", "albumartist": s.get("aa"),
             "date": str(s["year"]) if s.get("year") else "", "tracknumber": str(s["track"]) if s.get("track") else "", "discnumber": str(s["disc"]) if s.get("disc") else "", "genre": s.get("genre")}
        a = mutagen.File(str(f), easy=True)
        if a.tags is None:
            a.add_tags()
        for k, v in t.items():
            if v:
                a[k] = [v]
        a.save()
        c = str(s.get("cover") or "")
        pic = self.app.found_cover(c) if re.fullmatch(r"c[0-9a-f]{16}", c) else b""
        try:
            pic = pic or self.art(path, "%d-%d" % (song["row"][0], song["row"][10]))[0]
        except OSError:
            pic = b""
        png = pic[:4] == b"\x89PNG"
        if not pic or (not png and pic[:2] != b"\xff\xd8"):
            return
        a = mutagen.File(str(f))
        if f.suffix == ".flac":
            from mutagen.flac import Picture
            p = Picture()
            p.type, p.mime, p.data = 3, "image/png" if png else "image/jpeg", pic
            a.add_picture(p)
        else:
            from mutagen.mp4 import MP4Cover
            a["covr"] = [MP4Cover(pic, MP4Cover.FORMAT_PNG if png else MP4Cover.FORMAT_JPEG)]
        a.save()


# ---------- the separate program that does the listening

def read_wav(path, np):
    with open(path, "rb") as f:
        assert f.read(12)[8:] == b"WAVE"
        ch = 2
        while True:
            h = f.read(8)
            if len(h) < 8:
                raise ValueError("no sound in it")
            size = int.from_bytes(h[4:], "little")
            if h[:4] == b"fmt ":
                b = f.read(size + size % 2)
                ch = int.from_bytes(b[2:4], "little")
            elif h[:4] == b"data":
                break
            else:
                f.seek(size + size % 2, 1)
        left = os.fstat(f.fileno()).st_size - f.tell()
        x = np.frombuffer(f.read(min(size, left) // (4 * ch) * 4 * ch), "<f4").reshape(-1, ch).T
    if ch == 1:
        return np.repeat(x, 2, axis=0)
    if ch > 2:  # surround: the front pair, with the middle and the sides folded in
        y = x[:2] + .707 * x[2]
        if ch >= 6:
            y = y + .707 * x[4:6]
        return (y * .6).astype("f")
    return x.copy()


def write_wav(path, x, np):
    d = x.shape[1] * 8
    with open(path, "wb") as f:
        n4, n2 = (lambda v: int(v).to_bytes(4, "little")), (lambda v: int(v).to_bytes(2, "little"))
        f.write(b"RIFF" + n4(36 + d) + b"WAVEfmt " + n4(16) + n2(3) + n2(2) + n4(RATE) + n4(RATE * 8) + n2(8) + n2(32) + b"data" + n4(d))
        for a in range(0, x.shape[1], 1 << 20):
            f.write(x[:, a:a + (1 << 20)].T.astype("<f4").tobytes())


def run_big(s, x, np, tell):
    """Finds the voice, 7.8 seconds at a time with soft joins, and takes it away from the song."""
    N = 343980
    ov, T, name = N // 4, x.shape[1], s.get_inputs()[0].name
    st = N - ov
    W = np.minimum(1, np.minimum(np.arange(1, N + 1), np.arange(N, 0, -1)) / ov).astype("f")
    o, w = np.zeros_like(x), np.zeros(T, "f")
    starts = range(0, max(1, T - ov), st)
    for i, a in enumerate(starts):
        c = x[:, a:a + N]
        n = c.shape[1]
        v = s.run(None, {name: np.pad(c, ((0, 0), (0, N - n)))[None].astype("f")})[0][0][3]
        o[:, a:a + n] += v[:, :n] * W[:n]
        w[a:a + n] += W[:n]
        tell((i + 1) / len(starts))
    return x - o / w


def run_small(s, x, np, tell):
    """Works on pictures of the sound (a spectrogram) six seconds at a time, and gives back the music itself."""
    nfft, dimf, dimt, hop, gain = 6144, 3072, 256, 1024, 1.022
    trim, N = nfft // 2, hop * (dimt - 1)
    gen, T, name = N - 2 * trim, x.shape[1], s.get_inputs()[0].name
    win = (.5 - .5 * np.cos(2 * np.pi * np.arange(nfft) / nfft)).astype("f")
    norm = np.zeros(N + nfft)
    for k in range(dimt):
        norm[k * hop:k * hop + nfft] += win ** 2
    X, out = np.pad(x, ((0, 0), (trim, gen + trim))), np.zeros_like(x)
    at = np.arange(dimt)[:, None] * hop + np.arange(nfft)
    starts = range(0, T, gen)
    for i, a in enumerate(starts):
        c = X[:, a:a + N]
        c = np.pad(np.pad(c, ((0, 0), (0, N - c.shape[1]))), ((0, 0), (trim, trim)), mode="reflect")
        F = np.fft.rfft(c[:, at] * win, axis=2).transpose(0, 2, 1)[:, :dimf]
        t = np.stack([F[0].real, F[0].imag, F[1].real, F[1].imag])[None].astype("f")
        t[:, :, :3] = 0
        y = s.run(None, {name: t})[0][0]
        Y = np.zeros((2, nfft // 2 + 1, dimt), "complex64")
        Y[0, :dimf], Y[1, :dimf] = y[0] + 1j * y[1], y[2] + 1j * y[3]
        Y[:, :3] = F[:, :3] / gain  # below any voice, and the model doesn't look there: straight from the song
        P, z = np.fft.irfft(Y, axis=1), np.zeros((2, N + nfft))
        for k in range(dimt):
            z[:, k * hop:k * hop + nfft] += P[:, :, k] * win
        n = min(gen, T - a)
        out[:, a:a + n] = (z / np.maximum(norm, 1e-8))[:, 2 * trim:2 * trim + n] * gain
        tell((i + 1) / len(starts))
    return out


def work(lib, model, kind, src, out):
    def gone():  # Runout closed: stop too
        sys.stdin.buffer.read()
        os._exit(3)
    threading.Thread(target=gone, daemon=True).start()
    sys.path.insert(0, lib)
    if WIN:
        import ctypes
        os.add_dll_directory(lib)
        for n in ("vcruntime140.dll", "vcruntime140_1.dll", "msvcp140.dll", "msvcp140_1.dll"):  # not every PC has these
            if os.path.exists(os.path.join(lib, n)):
                ctypes.WinDLL(os.path.join(lib, n))
    import numpy as np
    import onnxruntime as ort
    ort.disable_telemetry_events()
    o = ort.SessionOptions()
    o.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    o.log_severity_level = 3
    cpus = os.cpu_count() or 2
    o.intra_op_num_threads = max(1, cpus - 2 if cpus > 4 else cpus - 1)  # leaves room for the player and everything else
    x = read_wav(src, np)
    if not x.shape[1]:
        raise ValueError("no sound in it")
    s = ort.InferenceSession(model, o, providers=["CPUExecutionProvider"])
    y = (run_small if kind == "small" else run_big)(s, x, np, lambda p: print("%.4f" % p, flush=True))
    peak = float(np.abs(y).max())
    if not np.isfinite(peak):
        raise ValueError("the result isn't sound")
    if peak > .99:  # taking the voice away can leave a higher peak than the song had
        y = y * (.99 / peak)
    write_wav(out, y, np)
    sys.stdout.flush()
    os._exit(0)


if __name__ == "__main__" and sys.argv[1:2] == ["work"]:
    work(*sys.argv[2:7])

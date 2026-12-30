"""Updates Runout from its own releases on GitHub. The page finds out what's new; this fetches the file, checks its fingerprint and installs it."""
import json, os, re, shutil, subprocess, sys, threading, zipfile
from pathlib import Path

FROM = os.environ.get("CRATE_RELEASES") or "https://github.com/amejobo/runout/releases/download/"


class Update:
    def __init__(self, data, net, log):
        self.at, self.net, self.log = Path(data) / "update", net, log
        self.now = {"state": "idle", "p": 0}
        self.lock = threading.Lock()

    def start(self, d):
        name, url, sha, size = str(d.get("name")), str(d.get("url")), str(d.get("sha")), int(d.get("size") or 0)
        want = "Runout-Setup.exe" if sys.platform == "win32" else "runout-mac.zip" if sys.platform == "darwin" else "runout-linux.zip"
        if name != want or not url.startswith(FROM) or ".." in url or not re.fullmatch(r"[0-9a-f]{64}", sha) or not 0 < size < 300 << 20:
            raise ValueError("not one of ours")
        with self.lock:
            if self.now["state"] in ("getting", "installing"):
                return
            self.now = {"state": "getting", "p": 0}
        threading.Thread(target=self.work, args=(url, sha, size, name), daemon=True).start()

    def work(self, url, sha, size, name):
        try:
            shutil.rmtree(str(self.at), ignore_errors=True)
            to = self.at / name
            self.net().fetch([url], to, sha, lambda n: self.now.update(p=min(1, n / size)), lambda: False)
            self.now = {"state": "installing", "p": 1}
            self.install(to)
        except Exception as e:
            self.log("update", repr(e))
            self.now = {"state": "failed", "p": 0}

    def install(self, to):
        if sys.platform == "win32":
            subprocess.Popen([str(to), "/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/relaunch=1"], creationflags=0x00000008 | 0x00000200, close_fds=True)  # on its own: it closes Runout, and this with it
            return
        out = self.at / "new"
        with zipfile.ZipFile(str(to)) as z:
            z.extractall(str(out))
        new = next(out.glob("*/runout.py"))
        with (self.at.parent / "update.txt").open("w") as f:
            subprocess.Popen([sys.executable, str(new), "install"], env=dict(os.environ, CRATE_UPDATE="1"), stdin=subprocess.DEVNULL, stdout=f, stderr=f, start_new_session=True)

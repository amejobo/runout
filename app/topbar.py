"""Puts Runout in GNOME's top bar: an extension in the person's own folder, switched on and off through GNOME's settings."""
import ast, json, os, shutil, subprocess
from pathlib import Path

ID = "runout@amejobo.github.io"


def here():
    return "GNOME" in os.environ.get("XDG_CURRENT_DESKTOP", "").upper() and bool(shutil.which("gsettings"))


def place():
    return Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share") / "gnome-shell/extensions" / ID


def setting(key, value=None):
    """Reads one of GNOME's lists of extensions, or writes it."""
    if value is not None:
        return subprocess.run(["gsettings", "set", "org.gnome.shell", key, str(value) if value else "@as []"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
    r = subprocess.run(["gsettings", "get", "org.gnome.shell", key], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, universal_newlines=True)
    if r.returncode:
        raise OSError("GNOME's settings can't be read")
    return ast.literal_eval(r.stdout.strip().replace("@as ", ""))


def copy(py, app):
    to = place()
    shutil.rmtree(str(to), ignore_errors=True)
    shutil.copytree(str(app / "gnome"), str(to))
    (to / "run.json").write_text(json.dumps({"run": [str(py), str(app / "runout.py")]}))


def on():
    return place().is_dir()


def add(py, app):
    names, off = setting("enabled-extensions"), setting("disabled-extensions")  # read first: nothing is changed if they can't be
    copy(py, app)
    if ID in off:
        setting("disabled-extensions", [x for x in off if x != ID])
    return ID in names or setting("enabled-extensions", names + [ID])


def remove():
    names = setting("enabled-extensions")
    if ID in names:
        setting("enabled-extensions", [x for x in names if x != ID])
    shutil.rmtree(str(place()), ignore_errors=True)
    return True

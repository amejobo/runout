#!/usr/bin/env python3
"""Runout's own window on Linux: GTK 4 and WebKitGTK around the page crate.py serves.

  window.py PORT PROFILE_DIR   show the player (a second launch brings the first one forward)
  window.py pick START_DIR     ask for a folder and print it
  window.py check              exit 0 if this Python has what the window needs
"""
import os, re, sys

import gi

gi.require_version("Gdk", "4.0")
gi.require_version("Gtk", "4.0")
gi.require_version("WebKit", "6.0")
from gi.repository import Gdk, Gio, GLib, Gtk, WebKit  # noqa: E402

APP = "app.crate.Crate"
TILING = any(x in os.environ.get("XDG_CURRENT_DESKTOP", "").lower() for x in ("hyprland", "sway", "river", "niri", "i3"))


class Runout(Gtk.Application):
    def __init__(self, port, profile):
        super().__init__(application_id=APP)
        self.home, self.profile, self.window, self.tries = "http://127.0.0.1:%s/" % port, profile, None, 0

    def do_startup(self):
        Gtk.Application.do_startup(self)
        Gtk.Settings.get_default().set_property("gtk-application-prefer-dark-theme", True)
        for name, keys, run in (("quit", ["<Control>q"], self.leave), ("close", ["<Control>w"], lambda: self.window.close())):
            a = Gio.SimpleAction.new(name, None)
            a.connect("activate", lambda _a, _v, run=run: run())
            self.add_action(a)
            self.set_accels_for_action("app." + name, keys)

    def do_activate(self):
        if self.window:
            if self.held:
                self.held = False
                self.release()
            self.playing_changed()
            self.window.present()
            return
        self.last = os.path.join(self.profile, "tint")
        store = WebKit.NetworkSession.new(os.path.join(self.profile, "data"), os.path.join(self.profile, "cache"))
        rules = WebKit.WebsitePolicies(autoplay=WebKit.AutoplayPolicy.ALLOW)  # the next song starts by itself
        self.web = WebKit.WebView(network_session=store, website_policies=rules)
        try:
            with open(self.last) as f:
                left = f.read()
        except OSError:
            left = ""
        self.tint(left) or self.tint("#0d1d21:#12262b:0")
        ucm = self.web.get_user_content_manager()
        ucm.connect("script-message-received::tint", self.themed)
        ucm.register_script_message_handler("tint", None)
        ucm.connect("script-message-received::mini", self.shrink)
        ucm.register_script_message_handler("mini", None)
        self.web.connect("decide-policy", self.only_ours)
        self.web.connect("load-failed", self.retry)
        self.web.connect("web-process-terminated", lambda *_: self.web.load_uri(self.home))
        self.web.connect("notify::is-playing-audio", self.playing_changed)
        self.window = Gtk.ApplicationWindow(application=self, title="Runout", default_width=1240, default_height=800, child=self.web)
        self.window.set_icon_name(APP)
        self.window.set_size_request(620, 440)
        self.window.set_decorated(not TILING)  # tiling desktops draw their own borders
        self.window.connect("close-request", self.closing)
        self.web.load_uri(self.home)
        self.window.present()

    def tint(self, s):
        """The window around the page follows its theme: "#edge:#page:1", 1 for a light one."""
        if not re.fullmatch(r"#[0-9a-f]{6}:#[0-9a-f]{6}:[01]", s):
            return False
        look = Gdk.RGBA()
        look.parse(s[8:15])
        self.web.set_background_color(look)
        Gtk.Settings.get_default().set_property("gtk-application-prefer-dark-theme", s[-1] == "0")
        return True

    def themed(self, _ucm, said):
        s = said.to_string()
        if self.tint(s):
            try:
                with open(self.last, "w") as f:
                    f.write(s)
            except OSError:
                pass

    small = None

    def shrink(self, _ucm, said):
        """The mini player is this same window, made small. Its name tells GNOME's extension, or your own window rules, to keep it on top."""
        want, w = said.to_string() == "1", self.window
        if want == bool(self.small):
            return
        if want:
            self.small = (w.get_width(), w.get_height(), w.is_maximized())
            w.unmaximize()
            w.set_size_request(280, 104)
            w.set_default_size(*self.mini)
            w.set_title("Runout mini player")
        else:
            self.mini = (max(280, w.get_width()), max(104, w.get_height()))
            wide, tall, most = self.small
            self.small = None
            w.set_title("Runout")
            w.set_size_request(620, 440)
            w.set_default_size(max(620, wide), max(440, tall))
            if most:
                w.maximize()

    mini = (380, 132)

    def only_ours(self, _web, decision, kind):
        if kind == WebKit.PolicyDecisionType.RESPONSE:
            return False
        uri = decision.get_navigation_action().get_request().get_uri()
        if uri.startswith(self.home):
            return False
        if uri.startswith(("http://", "https://")):
            Gio.AppInfo.launch_default_for_uri(uri, None)
        decision.ignore()
        return True

    def retry(self, _web, _event, _uri, _error):
        self.tries += 1
        if self.tries <= 10:
            GLib.timeout_add(1000, lambda: self.web.load_uri(self.home) or False)
        return True

    # Closing the window while a song plays keeps it going. Opening Runout again brings the window back.
    def closing(self, _w):
        if not self.web.is_playing_audio():
            return False  # last window gone: the application ends
        if not self.held:
            self.hold()
            self.held = True
        self.window.set_visible(False)
        return True

    held, waiting = False, 0

    def playing_changed(self, *_):
        if self.waiting:
            GLib.source_remove(self.waiting)
            self.waiting = 0
        if self.held and not self.web.is_playing_audio():
            self.waiting = GLib.timeout_add_seconds(600, self.leave)  # paused and out of sight: don't linger

    def leave(self):
        self.waiting = 0
        self.quit()
        return False


def pick(start):
    loop, got = GLib.MainLoop(), []
    d = Gtk.FileDialog(title="Choose the folder that holds your music", initial_folder=Gio.File.new_for_path(start))

    def done(dialog, result):
        try:
            got.append(dialog.select_folder_finish(result).get_path())
        except GLib.Error:
            pass
        loop.quit()
    Gtk.init()
    d.select_folder(None, None, done)
    loop.run()
    print(got[0] if got else "")
    return 0 if got else 1


if __name__ == "__main__":
    if sys.argv[1:2] == ["check"]:
        sys.exit(0)
    if sys.argv[1:2] == ["pick"]:
        sys.exit(pick(sys.argv[2]))
    GLib.set_prgname(APP)  # what window rules and the app menu's icon go by
    GLib.set_application_name("Runout")
    sys.exit(Runout(sys.argv[1], sys.argv[2]).run([]))

// Runout in GNOME's top bar. All it knows comes from "runout.py waybar", the same command Waybar uses, which only talks to Runout on this computer.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

export default class RunoutExtension extends Extension {
    enable() {
        this._run = this._read('run.json')?.run ?? ['python3', `${GLib.get_user_data_dir()}/crate/app/runout.py`];
        this._keep = GLib.build_filenamev([GLib.get_user_data_dir(), 'crate', 'topbar.json']);
        this._lyrics = !!this._read(this._keep)?.lyrics;
        this._tries = 0;
        this._raised = new WeakSet();

        this._button = new PanelMenu.Button(0.5, 'Runout', true); // no menu of its own: a click plays or pauses
        const box = new St.BoxLayout({style_class: 'panel-status-menu-box'});
        this._icon = new St.Icon({icon_name: 'media-playback-start-symbolic', style_class: 'system-status-icon'});
        this._label = new St.Label({style_class: 'runout-label', y_align: Clutter.ActorAlign.CENTER});
        this._label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._heart = new St.Label({text: '♥', style_class: 'runout-heart', y_align: Clutter.ActorAlign.CENTER, visible: false});
        for (const x of [this._icon, this._label, this._heart])
            box.add_child(x);
        this._button.add_child(box);
        this._button.visible = false;

        this._menu = new PopupMenu.PopupMenu(this._button, 0.5, St.Side.TOP);
        this._menu.addAction('Open Runout', () => this._do('open'));
        this._like = this._menu.addAction('Like', () => this._do('do', 'like'));
        this._menu.addAction('Next song', () => this._do('do', 'next'));
        this._menu.addAction('Previous song', () => this._do('do', 'prev'));
        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const lyrics = new PopupMenu.PopupSwitchMenuItem('Show lyrics', this._lyrics);
        lyrics.connect('toggled', (_item, on) => {
            this._lyrics = on;
            try {
                GLib.file_set_contents(this._keep, JSON.stringify({lyrics: on}));
            } catch (e) {
                console.warn(`Runout: ${e.message}`);
            }
            this._listen();
        });
        this._menu.addMenuItem(lyrics);
        this._menu.actor.hide();
        Main.uiGroup.add_child(this._menu.actor);
        this._menus = new PopupMenu.PopupMenuManager(this._button);
        this._menus.addMenu(this._menu);

        this._button.connect('button-press-event', (_actor, event) => {
            const b = event.get_button();
            if (b === 1)
                this._do('do', 'toggle');
            else if (b === 2)
                this._do('do', 'like');
            else if (b === 3)
                this._menu.toggle();
            return Clutter.EVENT_STOP;
        });
        this._button.connect('scroll-event', (_actor, event) => {
            const d = event.get_scroll_direction(), now = GLib.get_monotonic_time(), quiet = now - (this._moved ?? 0) > 250000;
            this._moved = now;
            if (quiet)
                this._far = this._done = 0;
            let way = d === Clutter.ScrollDirection.UP || d === Clutter.ScrollDirection.LEFT ? -1 : 1;
            if (d === Clutter.ScrollDirection.SMOOTH) { // a touchpad: many small steps, so one swipe is one song
                const [x, y] = event.get_scroll_delta();
                this._far += Math.abs(y) >= Math.abs(x) ? y : x;
                if (Math.abs(this._far) < 1)
                    return Clutter.EVENT_STOP;
                way = Math.sign(this._far);
            }
            if (!this._done) {
                this._done = 1;
                this._do('do', way < 0 ? 'prev' : 'next');
            }
            return Clutter.EVENT_STOP;
        });

        // The mini player is Runout's own window with this name: keep it above the others while it's small.
        const watch = w => w.connectObject('notify::title', () => this._above(w), this);
        global.display.connectObject('window-created', (_d, w) => { watch(w); this._above(w); }, this);
        for (const a of global.get_window_actors()) {
            watch(a.meta_window);
            this._above(a.meta_window);
        }

        Main.panel.addToStatusArea(this.uuid, this._button, -1, 'left');
        this._listen();
    }

    _above(w) {
        const on = w.get_title() === 'Runout mini player';
        if (on && !w.is_above()) {
            this._raised.add(w);
            w.make_above();
        } else if (!on && this._raised.delete(w)) {
            w.unmake_above();
        }
    }

    disable() {
        global.display.disconnectObject(this);
        for (const a of global.get_window_actors())
            a.meta_window.disconnectObject(this);
        this._raised = null;
        this._stop();
        this._menu?.destroy();
        this._button?.destroy();
        this._menu = this._menus = this._button = this._icon = this._label = this._heart = this._like = null;
    }

    _read(name) {
        try {
            const [, bytes] = GLib.file_get_contents(name.startsWith('/') ? name : `${this.path}/${name}`);
            return JSON.parse(new TextDecoder().decode(bytes));
        } catch {
            return null;
        }
    }

    _do(...what) {
        try {
            const p = Gio.Subprocess.new([...this._run, ...what], Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
            p.wait_async(null, null);
        } catch (e) {
            console.warn(`Runout: ${e.message}`);
        }
    }

    _stop() {
        if (this._again) {
            GLib.source_remove(this._again);
            this._again = 0;
        }
        this._cancel?.cancel();
        this._cancel = null;
        this._child?.force_exit();
        this._child = null;
    }

    /** Runs the command that prints a line whenever something changes. */
    _listen() {
        this._stop();
        try {
            const child = this._child = Gio.Subprocess.new([...this._run, 'waybar', ...this._lyrics ? ['--lyrics'] : []], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
            const lines = new Gio.DataInputStream({base_stream: child.get_stdout_pipe(), close_base_stream: true}), cancel = this._cancel = new Gio.Cancellable();
            const next = () => lines.read_line_async(GLib.PRIORITY_DEFAULT, cancel, (_s, result) => {
                let line = null;
                try {
                    [line] = lines.read_line_finish_utf8(result);
                } catch {
                    if (cancel.is_cancelled())
                        return;
                }
                if (cancel.is_cancelled())
                    return;
                if (line === null) {
                    this._show(null);
                    this._later();
                    return;
                }
                this._tries = 0;
                try {
                    this._show(JSON.parse(line));
                } catch (e) {
                    console.warn(`Runout: ${e.message}`);
                }
                next();
            });
            next();
        } catch (e) {
            console.warn(`Runout: ${e.message}`);
            this._show(null);
            this._later();
        }
    }

    /** It ended, perhaps because Runout is updating: try again, less and less often. */
    _later() {
        this._again = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, Math.min(60, 3 * 2 ** this._tries++), () => {
            this._again = 0;
            this._listen();
            return GLib.SOURCE_REMOVE;
        });
    }

    _show(d) {
        const on = !!d?.text;
        this._button.visible = on;
        if (!on) {
            this._menu.close();
            return;
        }
        const is = [d.class].flat(), playing = d.alt === 'playing', liked = is.includes('liked');
        this._label.clutter_text.set_markup(d.text); // Runout has escaped it
        this._label[is.includes('lyrics') ? 'add_style_class_name' : 'remove_style_class_name']('lyrics');
        this._icon.icon_name = playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
        this._button.opacity = playing ? 255 : 170;
        this._heart.visible = liked;
        this._like.label.text = liked ? 'Remove from liked songs' : 'Like';
        this._button.accessible_name = `Runout, ${this._label.clutter_text.text}`;
    }
}

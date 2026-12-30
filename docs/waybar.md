# Runout in Waybar

In Runout, open **Settings > Show in Waybar**. It has the two pieces to paste, with the right paths for your computer. From a terminal, this prints the same:
```
python3 ~/.local/share/crate/app/runout.py waybar --setup
```
1. In `~/.config/waybar/config.jsonc`, add `"custom/runout"` to `modules-left`, `modules-center` or `modules-right`, and paste the module in at the top level.
2. In `~/.config/waybar/style.css`, paste the style. It has a class for each state: `playing`, `paused`, `stopped`, `liked` and `lyrics`.
3. Restart Waybar: `killall -SIGUSR2 waybar`

| On the module | Does |
| --- | --- |
| Click | Plays or pauses. Opens Runout if it's closed. |
| Scroll | Next or previous song |
| Middle click | Likes the song |
| Right click | Opens Runout |

**Lyrics in the bar:** add `--lyrics` after `waybar` in the `exec` line. It shows the line being sung, or the title when a song has no timed lyrics.

## Keyboard shortcuts
The same commands work from anywhere. In Hyprland:
```
bind = SUPER, P, exec, python3 ~/.local/share/crate/app/runout.py do toggle
bind = SUPER, N, exec, python3 ~/.local/share/crate/app/runout.py do next
bind = SUPER, L, exec, python3 ~/.local/share/crate/app/runout.py do like
```
There's `toggle`, `next`, `prev` and `like`. If `python3` isn't the one you installed Runout with, use the path that `--setup` prints.

## Keep the mini player on top
A window can't do this by itself on Wayland. On GNOME, Runout's top bar extension does it. On Hyprland or Sway, make the mini player float and pin it with your own shortcuts for that.

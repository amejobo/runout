# How Runout works

The app was called Crate until 2.2. Its app id (`app.crate`), data folders and `CRATE_` settings keep that name so updates and syncing carry on.

## Build
- **Phone:** `./build.sh` makes `Runout.apk` (the packages it needs are listed at the top). It signs with a key it creates for you,
  so Android will ask you to uninstall an official Runout before installing your own build. For an update, raise `CODE` and `NAME`.
- **Computers:** `desktop/pack.sh` makes `runout-mac.zip` and `runout-linux.zip` next to this folder.
- **Icons:** `python3 docs/icons.py` makes all of them from `docs/logo.png`.
- **Windows:** `windows/build.ps1` makes `windows/out/Runout-Setup.exe`. GitHub runs it, and `windows/test.py`, after each change.

## Layout
- `assets/`: the whole interface (HTML, CSS, JavaScript).
- `src/app/crate/`: the phone side. `Library` lists songs, `Player` plays them, `Art` finds covers, `Store` saves data, `Main` hosts the page.
- `test/run.py`: drives the interface in Chromium with a stand-in phone (needs Playwright and Pillow).

## Data and syncing
Likes, playlists, edits and play counts are saved in the app and in `Music/Crate/<device>.json`.
In settings the phone can be limited to one folder, `Runout Music` (`Crate Music` if it was set up before the rename), which then takes the place of Music here.
Songs are identified by their path inside the music folder. Each device writes only its own file, reads
all of them, and keeps the newest version of each entry, so any folder sync tool can carry them.

Deleting works the same way: a two-way sync removes a song everywhere.

## The computer version
`desktop/` holds it. `runout.py` is a small server that only this machine can reach; it reads tags with mutagen
(GPL-2.0-or-later, bundled) and shows the same interface as the phone, plus `desktop.js` and `desktop.css`.
`desktop/pack.sh` builds `runout-mac.zip`. `python3 runout.py install` also works on Linux.
- App and settings: `~/Library/Application Support/Crate` (macOS), `~/.local/share/crate` (Linux). `log.txt` there has any errors.
  On Windows it's `%LOCALAPPDATA%\Runout`.
- `windows/Runout.cs` is the Windows window: WebView2 around the same page, with python.org's Python and FFmpeg alongside.
- To remove it: delete that folder and `~/Applications/Runout.app`.
- `test/desktop.py` runs the real server on generated audio.

## Song info
`desktop/lookup.py` finds titles, albums and covers (Deezer) and lyrics (LRCLIB). It sends a song's title, artist and length.

`desktop/instrumental.py` makes instrumentals. The first time, it fetches NumPy and ONNX Runtime from PyPI and one of two models from Hugging Face, each checked against a fingerprint: UVR-MDX-NET Inst HQ 3 (Standard, 64 MB) or fine-tuned HT Demucs (Heavy mix, 166 MB), both MIT licensed. The separating runs on the computer itself as its own low-priority program. The result goes in `Instrumentals/` inside the music folder, tagged, with the cover and lyrics of the original. Lossless songs stay lossless, the rest become 256 kbps AAC.
Approved titles and albums are saved as edits. Covers go in `Crate/covers`, lyrics in `Crate/lyrics`, inside the music folder,
so other devices get them through sync. `test/lookup.py` runs it against stand-ins for both services.
Phones do the same in `assets/look.js`, asking through `Net.java` or `App.m`, which refuse any other address. `test/look.py` checks that both reach the same answers.

## Languages
English stays in the source, and each English sentence is its own key. `assets/lang.js` swaps sentences as they reach the page, so no other code needs to know.
Anything that belongs to the listener (titles, names, folders) is marked by `esc()` and never translated. [languages/](../languages) has the files and how to add one.

Lyrics are translated on the device by Bergamot (`assets/bergamot.js` and `.wasm`, from npm's `@browsermt/bergamot-translator` 0.4.9) with Mozilla's models, each checked
against a fingerprint and kept in the page's own storage. Most pairs go through English. `test/languages.py` tries it all with stand-ins.

## Themes
`assets/theme.js` runs before anything is drawn. It works out every color from a background and an accent, and moves them just far enough that text stays readable. Without a theme it sets nothing,
so the colors in `app.css` apply. The choice stays on the device. Each app's window or status bar is told the colors and remembers them for the next start. `test/themes.py` checks it.

## Smart playlists, radio and looping
`assets/play.js`. A smart playlist is saved with the others as `smart`, a list of rules, and worked out when it's shown. Radio scores every song against the one you picked: shared genres (rare ones count
more), artists, playlists they're both in, year, and tempo if Automix has learned it. Looping is done by each platform's player (`loop`), because the page can be asleep. `test/play.py` checks them.

## Looks
`assets/forms.js` draws the 26 formats beyond covers, books, vinyl, CDs and cassettes. Each is a stack of layers in a square of 100 by 100, sized in shares of its own width, so one drawing serves every size.
Only whole layers move (`.fmr` turns, `.fmp` is tape that grows and shrinks, `--p` is how far the song is), which lets a phone animate them without redrawing. To add one, add a line to `F`.

## Speed, pitch and the equalizer
`assets/tone.js` keeps the settings and sends them to the player as `tone`. Until something is changed, songs play exactly as they did before.
- **Computers:** speed is the browser's own. For pitch and the equalizer both players go through Web Audio, the same way as 3D sound. `desktop/pitch.js` moves the pitch: it reads the last moments of sound back faster or slower, and jumps by whole waves when it runs out. The equalizer turns the whole song down by as much as it raises the loudest band, so it can't distort.
- **Android:** `PlaybackParams` and the phone's own equalizer, with every song in one audio session. At another speed or pitch, songs can't be joined without a gap, so the next one is started when this one ends.
- **iPhone:** speed only. `AVAudioPlayer` offers nothing else.

`test/sound2.py` listens to what comes out and measures it.

## Visualizer
`assets/viz.js` decodes the song's file, works out 28 bands 30 times a second, starting from where the song is, and draws them by the clock. Songs over 20 minutes are left out, because they'd take too much memory.

## Alarm clock
Alarms belong to one device and don't sync. On Android the page hands `Alarm.java` each alarm with the songs it would play, so ringing needs no page. It uses `setAlarmClock`, plays at the alarm volume, and falls back to the phone's own alarm sound if no song can be played. On a computer `assets/alarm.js` rings from the page.

## Mini player
`desktop/mini.js` draws it, and the window program makes the window small when the page says `mini`. Wayland doesn't let an app keep itself on top, so on GNOME the extension does it, by the window's name: "Runout mini player".

## Updates
`assets/update.js` reads this project's latest release from GitHub's API. Installing is up to each platform: `Updater.java` hands the file to Android's own installer, `desktop/update.py` runs the new zip's
installer or `Runout-Setup.exe`. All of them accept only files from this project's releases that match the fingerprint GitHub gives. Android also refuses a file signed with another key. `test/update.py`
updates a real installed copy.

## Discord
`desktop/presence.py` speaks to the Discord app on the same computer over its local socket or pipe, and to nothing else. It says "Listening to Runout" with the title, artist, album and
times, and clears it when you pause. Phones can't: Discord has no such line there. `test/discord.py` plays the part of Discord.

## The Mac window
`desktop/Runout.m` is the app's own window: a web view from macOS around the page `runout.py` serves. The installer compiles it with
Apple's command line tools. Without them, or if that fails (see `build.txt` in the settings folder), Runout opens in the default browser.
Closing the window leaves music playing; Quit stops it. `test/webkit.py` runs the page in WebKitGTK, a close relative of that web view.

## The Linux window
`desktop/window.py` is a GTK 4 window around WebKitGTK. Media keys and tools such as playerctl reach it through MPRIS.
Its app id, for window rules, is `app.crate.Crate`. On tiling desktops it leaves out its own title bar.
`test/linux.sh` runs the app from install to quit on a virtual display.

`desktop/gnome/` is an extension for GNOME's top bar. `desktop/topbar.py` copies it to the person's own extensions folder and adds it to GNOME's list. It runs `runout.py waybar` and shows what that prints.
`test/gnome.py` tries it in a real GNOME Shell without a screen.

## Covers, order and hiding
- A chosen album cover and the pictures to switch between are in `albums`; a cover for one song is `own` in that song's `edits`.
  `c…` names a picture in `Crate/covers`, and `k:` plus a song's path means the picture inside that song's file.
- Song order is saved as track and disc numbers in `edits`, marked `ord`. Hidden songs are in `hidden`; the player never queues them.
- The whole-library cover search (`CoverHunt` in `lookup.py`) only adds to an album's list. Near-identical pictures are dropped by
  comparing 8 by 8 pixel versions of them.

## Sound
- **Crossfade** uses two players and an equal-power curve. The phone's version is in `Player.java` and the computer's in `desktop.js`.
  Songs that follow each other on an album play gaplessly instead, unless that's turned off.
- **Even volume** measures each song once by ITU-R BS.1770 (`loudness` in `app.js`) and turns louder ones down to -16 LUFS. Computers
  measure the whole library; phones measure what's about to play and use the computers' results for the rest.
- `test/phone/run.sh` runs the real `Player.java` on a make-believe phone with a virtual clock. `test/sound.py` covers the computer.

## What devices leave for each other
Besides each device's main file, `Crate/` holds `loudness/`, `now/` (what was playing and where, for picking up on another device) and
`history/` (when each song was played, one file per device and month). Each device writes only its own.

## Automix
`mixPoints` in `app.js` finds where a song's music starts and ends, and the tempo and a bar line near each end, by folding the song's
hits at each candidate tempo until they pile up in one place. `planMix` turns two songs into a plan: when to start, how long to mix,
where to start the next song and how fast. Tempos within about 8% (counting half and double time) are lined up bar on bar; others are
blended over 5 seconds with the silence skipped. The players follow the plan, correct small timing errors while the new song is still
quiet, and ease it back to its own tempo over 8 seconds. Results are shared in `Crate/mix/`. `test/automix.py` checks all this on drum
tracks whose beats are known.

Measuring runs in a worker (`meterKit`), which reads a song in pieces: computers unpack it with macOS's `afconvert` or ffmpeg (`/pcm/` in
`runout.py`), and phones let the web view decode it. Progress is saved every few seconds, and a song that brings Runout down is noted
beforehand (`trying`) so it's skipped next time. `test/heavy.py` learns full-length songs, one of them damaged, and checks for freezes.

## Notes, records, cards, the year, duplicates and playlists
All of these are in `app.js`.
- **Liner notes** are in `notes`, keyed `a:` plus an album or `s:` plus a song's path.
- **Records:** `sidesOf` splits each disc where the two sides' lengths come out closest. Unless "Flip by itself" is on, only one side is
  queued, so the music really stops at the end of it.
- **Pictures** (lyric cards, the year) are drawn on a canvas and saved in `Pictures/Runout`; phones then offer to share them.
- **Your year in music** is worked out from `Crate/history/` when it's opened.
- **Duplicates** share a lead artist and a title once clutter like "(Official Video)" is removed, and are within 4 seconds in length.
- **Sent playlists** are text: `crate1z:` plus deflated JSON with titles, artists, albums and lengths. Songs a friend doesn't have wait in
  the playlist's `want` list and join it when they turn up.

Songs over the "Longest song to mix" limit are never measured or mixed. `test/phase2.py` covers this section.

## Notes, designs, photos and track lists
All of these are entries in the same synced data as likes and playlists: `notes` (`a:` and `s:` for an album or song, `n:` for a moment in one),
`designs` (the recipe and the finished picture), `artists` (the photo in use and the saved ones) and `parts` (where each track of a long file starts).
Pictures go in `Crate/covers`. The code is in `assets/more.js`.

Messages for friends are `runout1`, a letter for the kind, then deflated JSON as text. Listening together sends the songs and a starting time;
each device works out from its clock where it should be, so nothing stays connected.

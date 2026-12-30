# <img src="docs/icon.png" width="56" alt=""> Runout

*The runout is the blank ring between the last song on a record and its label, where people scratch little messages.* - some random 

Shoutout @fritzzys for the new logo!

A music player for the files you already own. No account, ads or subscription (i hate those). It functions like a streaming app, with albums, playlists, a queue and lyrics that follow the song. It runs on **Android, Mac, Windows and Linux**, and your devices can share one library through sync ＼(＾▽＾)／
[How to sync them](#sync-your-music-between-devices)

![Runout on a phone: the shelf, a custom record playing, a note on a lyric, and a vinyl design](docs/phone.png)

## What it does
- **Your shelf:** albums stand as books, records, CDs or cassettes w/ custom colors taken from their covers. **Pull a record** randomly picks one for you.
- **31 ways to look at it:** show what's playing (or your whole shelf) as a 45, a 78, a flexi disc, an X-ray record, 8-track, reel-to-reel, MiniDisc, DAT, LaserDisc, floppy disk, wax cylinder, music box disc, piano roll and more. They turn and wind like the real ones.
- **Playing:** cover can change to a spinning record, a CD, or a cassette that winds as the song plays. Features Crossfade or **Automix**, which matches the tempo of two songs as they change. On a computer, **3D sound** can put the song in a room, open it out wide or circle it around your head (use headphones).
- **Instrumentals:** on a computer, make a copy of a song without the singing. There are two ways: Standard, and Heavy mix for heavier songs. The original is never touched, and the copy syncs to your phone. You may still hear a little of the voice.
- **Vinyl designs:** splatter, marble, contour lines, leaves, your own drawing or picture, for one album or all of them.
- **Lyrics and notes:** pin a note to a song, an album or a single line. It comes up when the song gets there. Android has a widget for them.
- **Smart playlists:** they fill themselves from rules, like "liked, and not played in 90 days".
- **Song radio:** start from any song, album or playlist, and Runout lines up others from your library that go with it.
- **Loop a section:** repeat just the part you love, or one line of the lyrics.
- **Speed and pitch:** slow a song down or speed it up from 0.5× to 2×, move its pitch by up to 12 half steps, or tie the two together like a record. (On an iPhone, only the speed.)
- **Equalizer:** 5 bands with ready-made settings, on Android and computers.
- **Visualizer:** bars, mirrored bars or a curve that move with the song, small or filling the screen. It reads the song's file, so it never asks for your microphone.
- **Mini player:** on a computer, shrink Runout to a small window that stays above the others. (On Linux, staying on top needs GNOME with Runout's top bar turned on.)
- **Alarm clock:** wake up to your own music. On Android it rings with Runout closed and the phone locked. On a computer, Runout has to be open and the computer awake.
- **Easier reading:** bigger text, high contrast, and letters made for low vision or dyslexia.
- **Updates:** Runout tells you when there's a new version, and installs it when you say so (on an iPhone it only tells you).
- **In your bar:** on Linux, show the song or its lyrics in GNOME's top bar (turn it on in Settings) or in [Waybar](docs/waybar.md), which also has keyboard shortcuts.
- **Themes:** Runout's own dark look, a light one, one made from album covers that changes with the song (or stays with an album you pick), or your own two colors.
- **Lyrics in your language:** open a song's lyrics and choose **Translate** to see the meaning under each line. It works on your own device in about 55 languages, after one download for each pair (20 to 60 MB). It's an automatic translation, so expect mistakes, mostly with slang.
- **Languages:** Runout asks which one you want the first time it opens, and you can change it in Settings. So far: Deutsch, English, Español, Français, Português (Brasil), 日本語 and 한국어. More are on the way, and [you can help](languages/README.md).
- **Discord:** on a computer, show the song you're playing on your Discord profile, like Spotify does. It's off until you turn it on in Settings.
- **With friends:** send notes, playlists and invitations to listen together as ordinary messages. No account or server needed!
- **Long files:** an album kept in one file can have a track list, with next and previous moving through it.
- **Things to make:** lyric cards, a cover made of all your other covers and your year in music (very original...)
- **Genres:** read from your files, and looked up for songs that don't have one. Browse them in your library, or set your own under Edit details.
- **Haven't played in a while:** the home screen brings back songs you've forgotten, with a new pick every day.
- **Explicit or clean:** songs show an E or a C, from the file, from Deezer or set by you. Turn the labels off in Settings, or have Runout make a clean version of an album as a playlist.
- **Tidying up:** edit titles, covers and artist photos, find duplicates and hide songs, all without changing your files.

## Install

Download the file for your device from **Releases**, on the right side of this page.

### Android (8 or newer)
Open `Runout.apk` on your phone and allow the install. Play Protect may warn you, because the app isn't from the Play Store.
Put music in your phone's Music folder, then open Runout and allow access.

### Mac (macOS 12 or newer)
Unzip `runout-mac.zip`, then run this in Terminal:
```
python3 ~/Downloads/runout-mac/runout.py install
```
If macOS offers to install developer tools, accept, then run it again. Runout goes in the Applications folder inside your home folder.

### Windows (10 or 11)
Open `Runout-Setup.exe`. Windows may say it protected your PC, because the app isn't signed with a paid certificate: choose **More info**, then **Run anyway**.
Runout goes in the Start menu. Closing the window while a song plays keeps it going, with an icon by the clock.

### Linux, including Fedora Asahi Remix
Install what the window needs, unzip `runout-linux.zip`, then run the installer:
```
sudo dnf install python3-gobject webkitgtk6.0 gstreamer1-plugins-good gstreamer1-plugin-libav ffmpeg-free
python3 ~/Downloads/runout-linux/runout.py install
```
On other distributions, run the installer first: it prints the command for apt or pacman.

### iPhone and iPad (early beta)
Apple only allows apps from outside its store if you sign them with your own Apple account. [Here's how](docs/iphone.md).

## Sync your music between devices
Your songs, likes, playlists, covers, lyrics and labels all live in one folder, `Runout Music`. A free app called
[Syncthing](https://syncthing.net) keeps that folder the same on each of your devices. It copies straight from one to the other, with no account and
no cloud storage. Setting it up takes about 10 minutes, once.

These steps go from a computer to an Android phone.

### 1. Install Syncthing on both

| Device | What to install |
| --- | --- |
| Windows | [Syncthing Windows Setup](https://github.com/Bill-Stewart/SyncthingWindowsSetup/releases/latest) |
| Mac | [syncthing-macos](https://github.com/syncthing/syncthing-macos/releases/latest) |
| Fedora | `sudo dnf install syncthing`, then `systemctl --user enable --now syncthing` |
| Debian, Ubuntu | `sudo apt install syncthing`, then `systemctl --user enable --now syncthing` |
| Android | [Syncthing-Fork](https://f-droid.org/packages/com.github.catfriend1.syncthingfork/) from F-Droid. The original Android app is discontinued. |

On a computer, Syncthing's controls open in your browser at `http://127.0.0.1:8384` (this address always means your own computer, so it's the same for everyone and nobody else can use it to reach yours). On the phone, allow it to use your files and to run in the background when it asks.

### 2. Pick the folder in Runout on the computer
Open Runout and press the button that says **Use** and ends in **Runout Music**. That makes the folder, inside your home folder:

| Computer | Folder |
| --- | --- |
| Windows | `C:\Users\yourname\Runout Music` |
| Mac | `/Users/yourname/Runout Music` |
| Linux | `/home/yourname/Runout Music` |

Put your music in it. Folders inside it are fine.

### 3. Introduce the two devices
1. On the computer, in Syncthing, choose **Actions > Show ID**. A QR code appears.
2. On the phone, in Syncthing-Fork, open **Devices**, add one, and scan that code.
3. Within a minute the computer's Syncthing page says a new device wants to connect. Choose **Add Device**, then **Save**.

### 4. Share the folder
1. On the computer, choose **Add Folder**. For **Folder Label** type `Runout Music`, and for **Folder Path** use the folder from step 2.
2. In the **Sharing** tab, check your phone. Then choose **Save**.
3. The phone says a folder is being shared with it. Accept it, and for its place choose `Runout Music` at the top level of the phone's storage. Make that folder if it isn't there.
4. Leave the folder type on **Send & Receive** on both, so likes and playlists travel both ways.

### 5. Point the phone at it
In Runout on the phone, open **Settings** and choose **Only the Runout Music folder**. Songs show up as they finish copying.

**To check that it works,** like a song on one device. The heart appears on the other within a minute or so, while both are on and running Syncthing.

**To add another computer,** do steps 1 to 4 again with the new one. **For an iPhone,** see [the iPhone guide](docs/iphone.md#add-music).

### Before you rely on it
- **Syncing isn't a backup.** Deleting a song on one device deletes it on all of them. Keep a copy somewhere else. Syncthing can also hold on to deleted files:
  edit the folder, open **File Versioning** and choose **Trash Can**.
- **Only share it between your own devices.** Sharing it with a friend mixes your likes, playlists and deletions together. To send a friend a playlist or a note, use Runout's own messages.

### If it isn't syncing
- **The devices don't see each other:** check that Syncthing is running on both and that both are online. On the phone, turn off battery saver, and set Syncthing-Fork's battery use to unrestricted in Android's settings.
- **It only syncs sometimes:** Syncthing-Fork has run conditions, like only on Wi-Fi or only while charging. Look at those in its settings.
- **Some songs won't copy to Windows:** Windows doesn't allow `? : " * < > |` in names, or a folder name that ends in a period. Rename those files. Titles inside Runout can still have them.
- **It copied, but Runout doesn't show it:** make sure Runout is set to the same folder that Syncthing uses, then choose **Settings > Look for new music**.

## Titles, covers, photos and lyrics
**Find titles, covers and lyrics** (and genres) looks songs up in Deezer's catalog and on [LRCLIB](https://lrclib.net), and shows you each
suggested title and cover before using it. Artist photos and the track lists of long files are looked up in Deezer's catalog too, when you ask. It sends the song's title, artist, album and length. Your audio files are never changed.
It's on the home screen on a computer, and under **Settings** on a phone. Once a day Runout asks GitHub if there's a new version; you can turn that off in Settings. Other than that it goes online only when you ask it to: to look things up, and on a computer to download what it needs for your first instrumental (about 100 to 240 MB, from PyPI and Hugging Face, removable in Settings). A language for the app comes from this project on GitHub, and one for lyrics comes from Mozilla. Lyrics are translated on your own device. Your music is never sent anywhere. If you turn on Discord, the song's title, artist and album go to the Discord app on your computer, which shows them on your profile; its cover is only looked up on Deezer if you ask for it. The phone apps can't reach anything but Deezer, LRCLIB, Mozilla's languages and this project on GitHub. Runout isn't affiliated with Deezer, LRCLIB, Mozilla or Discord.

## More
- [How it works, and how to build it](docs/how-it-works.md)
- **Update:** from 3.0 on, Runout offers new versions itself. Before that, install the new one the same way. Your library stays.
- **Older name:** until 2.2 this app was called Crate, so its data folders and app id still say `crate`. That keeps updates and syncing working.
- **Remove it from a Mac:** delete `~/Applications/Runout.app` and `~/Library/Application Support/Crate`.
- **Remove it from Windows:** uninstall it in Settings, under Apps, then delete `%LOCALAPPDATA%\Runout`.
- **Remove it from Linux:** delete `~/.local/share/crate` and `~/.local/share/applications/app.crate.Crate.desktop`.

## License
GPL-3.0-or-later. The computer downloads include [mutagen](https://github.com/quodlibet/mutagen) (GPL-2.0-or-later). Lyrics are translated by
[Bergamot](https://github.com/browsermt/bergamot-translator), the engine Firefox uses, with [Mozilla's models](https://github.com/mozilla/firefox-translations-models) (both MPL-2.0). The fonts, Bricolage
Grotesque, Instrument Sans, [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) and [OpenDyslexic](https://opendyslexic.org), are under the SIL Open Font License.

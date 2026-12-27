# <img src="docs/icon.svg" width="56" alt=""> Runout

*The runout is the blank ring between the last song on a record and its label, where people scratch little messages.*

A music player for the files you already own. It works like a streaming app, with albums, playlists, a queue and lyrics that follow
the song, but there's no account, no ads and no subscription. It runs on **Android, Mac, Windows and Linux**, and your devices can share one library.

![Runout on a phone: the shelf, a custom record playing, a note on a lyric, and a vinyl design](docs/phone.png)

## What it does
- **Your shelf:** albums stand as books, records or CDs, in colors taken from their covers. **Pull a record** picks one for you.
- **Playing:** the cover can be a spinning record or CD. Crossfade, or **Automix**, which matches the tempo of two songs as they change.
- **Vinyl designs:** splatter, marble, contour lines, leaves, your own drawing or picture, for one album or all of them.
- **Lyrics and notes:** pin a note to a song, an album or a single line. It comes up when the song gets there. Android has a widget for them.
- **With friends:** send notes, playlists and invitations to listen together as ordinary messages. There's no account and no server.
- **Long files:** an album kept in one file can have a track list, with next and previous moving through it.
- **Things to make:** lyric cards, a cover made of all your other covers, and your year in music.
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

## Share one library between devices
Runout leaves syncing to [Syncthing](https://syncthing.net), which is free and copies directly between your devices.

1. In Runout on your computer, choose **Use ~/Runout Music** (on Windows, the button that names `Runout Music`). On your phone, open settings and pick **Only the Runout Music folder**.
2. In Syncthing, share the `Runout Music` folder between them.

Songs, likes, playlists, covers and lyrics all travel in that folder. Deleting a song on one device deletes it on the others, so keep a
backup of anything you can't replace.

## Titles, covers, photos and lyrics
On a computer, **Find titles, covers and lyrics** looks songs up in Deezer's catalog and on [LRCLIB](https://lrclib.net), and shows you each
suggested title and cover before using it. Artist photos and the track lists of long files are looked up in Deezer's catalog too, when you ask. It sends the song's title, artist and length. Your audio files are never changed.
The phone app has no internet permission at all; it gets the results through syncing. Runout isn't affiliated with Deezer or LRCLIB.

## More
- [How it works, and how to build it](docs/how-it-works.md)
- **Update:** install the new version the same way. Your library stays.
- **Older name:** until 2.2 this app was called Crate, so its data folders and app id still say `crate`. That keeps updates and syncing working.
- **Remove it from a Mac:** delete `~/Applications/Runout.app` and `~/Library/Application Support/Crate`.
- **Remove it from Windows:** uninstall it in Settings, under Apps, then delete `%LOCALAPPDATA%\Runout`.
- **Remove it from Linux:** delete `~/.local/share/crate` and `~/.local/share/applications/app.crate.Crate.desktop`.

## License
GPL-3.0-or-later. The computer downloads include [mutagen](https://github.com/quodlibet/mutagen) (GPL-2.0-or-later). The fonts, Bricolage
Grotesque and Instrument Sans, are under the SIL Open Font License.

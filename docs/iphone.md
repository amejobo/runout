# Runout on iPhone and iPad

This is an early beta. It needs iOS 15 or later.

Apple doesn't let people install apps from the web the way Android does. A sideloading app gets around that by signing Runout with **your own** Apple account, for free. With a free account:
- Runout stops opening after 7 days unless it's refreshed. Your music and notes stay.
- You can have 3 apps installed this way at once.

## Install
1. On your Mac or PC, install [Sideloadly](https://sideloadly.io) or [AltStore](https://altstore.io). Get it from its own website.
2. Download `Runout.ipa` from **iPhone beta** on this project's Releases page.
3. Connect your iPhone with a cable and tap **Trust** on it.
4. Open `Runout.ipa` in Sideloadly or AltStore and sign in with your Apple account. That sign-in goes to the sideloading app and Apple, not to Runout. If you'd rather not use your main account, a second free one works too.
5. On the iPhone, open **Settings > General > VPN & Device Management**, tap your account and tap **Trust**.
6. On iOS 16 or later, turn on **Settings > Privacy & Security > Developer Mode**. The phone restarts.

To refresh, repeat step 4 within 7 days. AltStore can do it by itself while your computer is on the same Wi-Fi. Don't delete Runout first, because that deletes its music.

## Add music
- **A few songs:** in Runout, tap **Add music**.
- **Whole albums:** in the Files app, copy the folders to **On My iPhone > Runout**. On a Mac you can also drag them there in Finder, under your iPhone's **Files** tab.
- **Synced with other devices:** set up a Syncthing app such as Synctrain, then in Runout open **Settings > Use a folder from another app** and pick its folder.

MP3, M4A, AAC, FLAC, WAV and AIFF work. OGG and Opus don't. Songs from Apple Music or bought with copy protection can't be used.

## Not there yet
- Widgets, and sharing a message straight to Runout. Paste it in **Settings > Add something from a friend** instead.
- Looking up covers, titles, lyrics and artist photos. Runout on a computer does that, and the results sync.

## Build it yourself
On a Mac with Xcode, run `ios/build.sh`. `ios/test.sh` tries it in a simulator.

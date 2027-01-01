# LessTube

An Android app that looks and works like YouTube but shows only what you chose: your saved videos, your topics, your channels. It is independent of the Private Lab site (no account, no server); all data stays on the phone. The functions come from the module TimeYourTube (`src/modules/zeitfenster`), without its timer.

- **Start**: saved videos ("Später ansehen") and videos on your topics, mixed in a new random order each time (shuffle button or pull down). The chips narrow it to one source. Watched videos drop out. Subscriptions can be mixed in too (settings).
- **Abos**: the newest videos of the subscribed channels, without Shorts.
- **Statistik**: time watched over 7 days, 30 days or 12 months, the most watched channels, where the videos came from, the time of day, and how much of "Später ansehen" is done. Only seconds in which the video really played count.
- **Player**: YouTube's embedded player in the app. It can be made small, resumes where you stopped, and fills the screen when the phone is turned. Links in it to YouTube open nothing.
- **Loading videos**: Google Takeout (the ZIP or its CSV files, with playlists and subscriptions), pasted links, a public playlist, or "Teilen" in the YouTube app.
- **API key** (optional, settings): with a YouTube Data API v3 key the topics are searched as well (100 searches a day are free, each topic takes two per 12 hours), and all videos show their length. Without one, the public channel feeds and oEmbed are used. The key stays on the phone and is left out of backups.

## Layout

- `web/`: the app itself, Preact and TypeScript, built with Vite. `src/lib` holds the logic without any UI, `src/store.ts` the data, `src/youtube.ts` what is read from YouTube, `src/sync.ts` when.
- `android/`: a small Kotlin shell. It shows the build from the APK's assets in a WebView at `https://de.sndjan.lesstube/` (YouTube's player wants the app id as its referrer) and gives the page files, requests to YouTube and sharing (`web/src/bridge.ts`, `MainActivity.kt`).

## Build

Needs Node 22, JDK 21 and the Android SDK (platform 36).

```sh
cd web && npm ci && npm test && npm run build
node test/ui.mjs            # plays it through in Chromium (needs Playwright)
cd ../android && ./gradlew assembleRelease -Psigning=/path/to/keystore.properties
```

The signing key is not in the repository. Updates install over the old version only if they are signed with the same key. Raise `versionCode` in `android/app/build.gradle.kts` for each release.

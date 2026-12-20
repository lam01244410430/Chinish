# Chinish Android

The Capacitor app in `mobile/` is a local app: every screen, script and the
dictionary ship inside the APK, and nothing is loaded from the network at
start-up. The only network use is the update check below. It supports
Android 10 (API 29) and later with an up-to-date Android System WebView. The
website and its database are unchanged and stay the data authority.

Available without a network, as a guest:

- Dictionary search by Han characters, marked, numbered or plain pinyin
  (including pinyin prefixes), Vietnamese with or without accents, and English.
- Pasted sentences, split into the longest dictionary words.
- Vietnamese and English interface options in Settings.
- Word pages with meanings, Hán-Việt, HSK level, examples, pronunciation,
  copy, share and save. History and daily lookup streaks are stored locally.
- HSK 3.0 vocabulary lists (the source groups levels 7–9), flip/swipe flashcards,
  and independent offline lessons with saved lesson progress.
- Single-character handwriting recognition using local stroke templates.
- Offline HSK vocabulary games using the website's five lesson question types:
  meanings, Hanzi to pinyin, pinyin to Hanzi, listening, and matching. Each round
  starts with optional study cards, retries missed questions and scores only
  first attempts. Practice does not change web lesson progress or review cards.
- Review of saved words with the website's FSRS scheduler. Cards live in the
  app's private `study.sqlite` and are not synced; uninstalling the app or
  clearing its data deletes them.

Web lessons, exams, the website's progress leaderboard, contributions and accounts
open in the system browser. The app stays in guest mode; the community announcement
and its interactions are local and no shared rankings or community posts are fetched.

Mandarin audio uses the Android text-to-speech engine with an installed
Simplified Chinese voice that needs no network. If none is installed, the app
explains how to download one.
Voice search requests microphone access only when tapped and depends on the
device's Mandarin speech recognizer. The app prefers on-device recognition; not
every Android device or recognition service supports offline Mandarin.

Handwriting templates are derived from [Make Me a Hanzi's graphics.txt](https://github.com/skishore/makemeahanzi/blob/bddc96d41bef78427ed0e034e9f7e31d71fd1b92/graphics.txt)
(Arphic Public License; included in the app assets). To regenerate them from that
revision, run `node scripts/build-android-handwriting.mjs /path/to/graphics.txt`.
The recognizer matches stroke count, order and shape; it does not require a handwriting service.

The dictionary is a read-only SQLite file (`dictionary.sqlite`, schema 4,
FTS4 for meanings, B-tree indexes for characters and pinyin). It carries the
same curated senses as the website (Vietnamese meaning, Chinese definition,
grammar pattern, sense examples), synonyms, antonyms, near-synonym
distinctions (Phân biệt) and parts of speech. The app reads
schema 1/2/3 packs too: missing sense/synonym/distinction tables are guarded, so an older
pack still opens.
`manifest.json` next to it
records the pack id, SHA-256, sizes and row counts; the app
shows the pack counts under **Thêm**. The same local database produces the
same file byte for byte.

## Build

Use a current Node.js 22 release, pnpm, JDK 21, Android SDK Platform 35, and
Build Tools 34.0.0. Set `JAVA_HOME` and `ANDROID_HOME` to your local installations
and `DATABASE_URL` to a **local** PostgreSQL database. From the repo root:

```sh
pnpm install --frozen-lockfile
# Full-data pack: the curated dictionary entries are external input and are
# never committed to this repo. Either import them into an isolated local
# database (DATABASE_URL above) ...
CHINISH_DICTIONARY_INPUT=/absolute/path/outside/repo/entries.ndjson.gz pnpm data:offline:full
# ... or export read-only from production (only SELECTs; URL never printed):
# CHINISH_PROD_DATABASE_URL=<production url> pnpm data:offline:full
cd mobile
npm ci
npm run sync
cd android
./gradlew testReleaseUnitTest assembleRelease
```

`pnpm data:offline` writes generated assets under `mobile/www/generated/`; these
are not checked in, and neither is the dictionary input (`.gitignore` covers
`*.ndjson.gz`). `DATABASE_URL` must be set explicitly: `data:offline` never
falls back to a `.env` file, so pointing it at production is always a
deliberate read-only export. Running `db:migrate`, `db:import`,
`db:wiktionary` and `data:offline` without the external input produces a
seed-only pack; that is what CI builds when the
`CHINISH_DICTIONARY_INPUT_URL` secret is not configured (manual runs only),
and it must not ship as a full-data release. Check `manifest.json` row counts
(words, senses, examples, synonyms, antonyms) against production before
releasing. The SQLite database ships compressed inside the APK and
is extracted into the app's private storage on first use. The export excludes user contributions
and does not read user or review tables.

With no signing values, the output is `app/build/outputs/apk/release/app-release-unsigned.apk`.
It is not directly installable. For a signed APK, set all four environment
variables (or put the same property names in your private user-level
`~/.gradle/gradle.properties`):

| Name | Value |
| --- | --- |
| `CHINISH_KEYSTORE_PATH` | Absolute path to the release keystore, outside the repository |
| `CHINISH_KEY_ALIAS` | Name of the signing key |
| `CHINISH_STORE_PASSWORD` | Keystore password |
| `CHINISH_KEY_PASSWORD` | Signing key password (same as the store password for PKCS#12) |

To create a key for a **new** installation lineage, run `keytool -genkeypair
-storetype PKCS12 -keystore /absolute/path/chinish.p12 -alias chinish -keyalg RSA
-keysize 3072 -validity 10000` and enter the password at the prompt. Back up the
key and passwords securely; replacing the key prevents existing sideloaded
installs from updating. Increment `versionCode` in `mobile/android/app/build.gradle`
for each new release.

The key that signed 2.1.0 and earlier (application id `app.chinish`) was lost, so
from 2.2.0 the app uses application id `app.chinish.android` with a new key. It
installs next to 2.1.0 instead of replacing it, so learners do not have to uninstall
2.1.0 and its review cards stay on the device. The two apps cannot read each
other's data: re-save the words in the new app before uninstalling 2.1.0. Keep the
new key, because changing the key or the application id again creates another
separate app.

Version 1.0.0 (`versionCode 17`) is the first official release; the version
name restarted there after the 2.x pre-releases. Only `versionCode` decides
whether an APK updates an installed app, so it keeps increasing: 1.0.0 installs
over 2.6.1 and keeps the review cards.

Run the same Gradle command to get `app/build/outputs/apk/release/app-release.apk`.
To check and install it:

```sh
"$ANDROID_HOME/build-tools/34.0.0/apksigner" verify --verbose app/build/outputs/apk/release/app-release.apk
"$ANDROID_HOME/platform-tools/adb" install -r app/build/outputs/apk/release/app-release.apk
```

The **Android APK** GitHub Actions workflow uploads the APK and its offline pack
`manifest.json` as build artifacts. Builds on
`main` can sign with `CHINISH_KEYSTORE_BASE64` (the base64-encoded keystore) plus
the three alias/password secrets above. Other branches and pull requests build
an unsigned artifact.

To publish from Actions, manually run the workflow on `main` with **publish**
enabled. The run requires the existing signing secrets and full dictionary input.
It verifies the signed APK and publishes it with `update.json` and the matching
offline pack `manifest.json` in a new `android-vX.Y.Z` GitHub Release.

## Updates

On start-up and from **Thêm › Kiểm tra cập nhật**, `UpdatePlugin` reads
`update.json` from the latest GitHub release of this repository. When it
announces a higher `versionCode`, the app offers the update, downloads the
APK, checks its size and SHA-256, and opens the Android installer. Android
keeps the app's data and refuses an APK signed with another key. Without a
network the check fails silently. The WebView itself still loads nothing
remote; the page's Content-Security-Policy is unchanged.

To publish a signed full-data build manually as version `X.Y.Z` (the latest
release must be the Android one, and must not be a pre-release), extract the
pack manifest from that same APK:

```sh
apk=chinish-X.Y.Z.apk
cp mobile/android/app/build/outputs/apk/release/app-release.apk "$apk"
unzip -p "$apk" assets/public/generated/manifest.json > manifest.json
printf '{"versionCode":%s,"versionName":"X.Y.Z","url":"https://github.com/lam01244410430/Chinish/releases/download/android-vX.Y.Z/%s","sha256":"%s","size":%s}\n' \
  "$(grep -oP 'versionCode \K\d+' mobile/android/app/build.gradle)" "$apk" \
  "$(sha256sum "$apk" | cut -d' ' -f1)" "$(stat -c %s "$apk")" > update.json
gh release create android-vX.Y.Z "$apk" update.json manifest.json --title "Chinish Android X.Y.Z" --latest
```

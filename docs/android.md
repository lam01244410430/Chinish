# Chinish Android

The Capacitor app in `mobile/` loads [chinish.vercel.app](https://chinish.vercel.app)
over HTTPS. Next.js and its database stay on Vercel; the APK does not bundle or
export the website. It supports Android 6.0 (API 23) and later with an up-to-date
Android System WebView. Sign-in uses the same first-party Auth.js cookie session
as the website and currently offers email/password only.

When offline, the APK opens a bundled Vietnamese dictionary and HSK 3.0
vocabulary browser. Search supports Han characters, marked or unmarked pinyin,
Vietnamese with or without accents, and English. Tap **Thử kết nối lại** to
return to the online site. Lessons, exams, contributions and the leaderboard
still need Internet access.

After deploying `/api/review/offline`, sign in and open the app online to
download your review cards. Offline ratings use the same FSRS scheduler and
stay on the device until the app reconnects. Sync sends each rating once, skips
ratings whose cards changed on another device, and refreshes the local cards.
Clearing app data also clears any unsynced reviews.

Mandarin audio in the app uses the Android text-to-speech engine and needs
Simplified Chinese voice data on the device. The native plugin needs an updated
System WebView that supports document-start scripts on the production origin.
A newly built APK uses native speech once the matching web change is deployed.
Offline playback requires a downloaded, non-network Simplified Chinese voice.

## Build

Use a current Node.js 22 release, pnpm, JDK 21, Android SDK Platform 35, and
Build Tools 34.0.0. Set `JAVA_HOME` and `ANDROID_HOME` to your local installations
and `DATABASE_URL` to a **local** PostgreSQL database. From the repo root:

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm db:import
pnpm data:offline
cd mobile
npm ci
npm run sync
cd android
./gradlew testReleaseUnitTest assembleRelease
```

`pnpm data:offline` writes generated assets under `mobile/www/generated/`; these
are not checked in. The SQLite database ships compressed inside the APK and
is extracted into the app cache on first use. The public dictionary sources
and attribution are listed in [the import log](import-log.md) and the offline
app's **Nguồn dữ liệu** disclosure. The export excludes user contributions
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

Run the same Gradle command to get `app/build/outputs/apk/release/app-release.apk`.
To check and install it:

```sh
"$ANDROID_HOME/build-tools/34.0.0/apksigner" verify --verbose app/build/outputs/apk/release/app-release.apk
"$ANDROID_HOME/platform-tools/adb" install -r app/build/outputs/apk/release/app-release.apk
```

The **Android APK** GitHub Actions workflow builds and uploads the APK. Builds on
`main` can sign with `CHINISH_KEYSTORE_BASE64` (the base64-encoded keystore) plus
the three alias/password secrets above. Other branches and pull requests build
an unsigned artifact.

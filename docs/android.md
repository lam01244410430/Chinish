# Chinish Android

The Capacitor app in `mobile/` loads [chinish.vercel.app](https://chinish.vercel.app)
over HTTPS. Next.js and its database stay on Vercel; the APK does not bundle or
export the website. It supports Android 6.0 (API 23) and later with an up-to-date
Android System WebView. Sign-in uses the same first-party Auth.js cookie session
as the website and currently offers email/password only. Internet access is
required for learning and dictionary search. The bundled error screen can retry
failed page loads; it does not cache lessons or replace the site's API errors.

Mandarin audio in the app uses the Android text-to-speech engine and needs
Simplified Chinese voice data on the device. The native plugin needs an updated
System WebView that supports document-start scripts on the production origin.
A newly built APK uses native speech once the matching web change is deployed.

## Build

Use Node.js 22, JDK 21, Android SDK Platform 35, and Build Tools 34.0.0. Set
`JAVA_HOME` and `ANDROID_HOME` to your local installations, then run from the repo root:

```sh
cd mobile
npm ci
npm run sync
cd android
./gradlew testReleaseUnitTest assembleRelease
```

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

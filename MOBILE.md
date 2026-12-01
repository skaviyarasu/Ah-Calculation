# Mobile app (Android / iOS) with Capacitor

The phone app is the same web app (all modules; each user sees what their role allows),
bundled inside a native shell with [Capacitor 9](https://capacitorjs.com/docs).
Configuration: `capacitor.config.ts` (app id `com.duriyam.ahcalculation`, name `Ah-Calculation`).

| Folder | What it is |
|---|---|
| `android/` | Android Studio project (committed) |
| `ios/` | Xcode project (committed; built on a Mac) |
| `dist/` | Web build that `cap sync` copies into both (not committed) |

## What is different in the app
- **Exports** (CSV, Excel, ZIP, YAML, grading-history files): a WebView cannot download, so
  `src/lib/saveFile.ts` writes the file to the app's cache and opens the phone's **share sheet**
  (save to Files / Drive, send by WhatsApp or mail…). In the browser nothing changes.
- **Android back button** (`src/lib/backButton.ts`): closes the menu first, then goes back to
  the Job Optimizer from any other page, then puts the app in the background.
- **Status bar / notch**: handled by Capacitor (`SystemBars.insetsHandling: 'native'`); the app
  is laid out below the status bar.
- **Group cells** keeps its office-network and approved-device checks: on mobile data (not the
  office Wi-Fi) it is refused, as on any other device outside the office.

## One-time set-up (Windows, Android)
1. Install **Android Studio** (it brings the Android SDK and Java 21, which Capacitor 9 needs).
   During set-up, accept the SDK licences and install the latest *Android SDK Platform*.
2. Make sure the Supabase settings are in `.env.local` (or `.env`) — they are built into the app:
   ```
   VITE_SUPABASE_URL=https://<project>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon key>
   ```

## Run on a phone (Android)
1. On the phone: *Settings → About phone →* tap *Build number* 7 times, then
   *Developer options → USB debugging* on. Connect it by USB.
2. `npm run mobile:android` — builds the web app, copies it into `android/` and opens Android Studio.
3. In Android Studio pick the phone and press **Run ▶**.

After any web change: `npm run mobile:sync` (or `mobile:android` again), then Run.

## Build an APK to share (testing)
From the command line, Gradle needs a Java and the SDK location (Android Studio does both itself):
- `android/local.properties` (not committed): `sdk.dir=C:/Users/<you>/AppData/Local/Android/Sdk` —
  use forward slashes; a single backslash is an escape character in this file.
- `JAVA_HOME` = Android Studio's bundled Java, e.g. `C:\Program Files\Android\Android Studio\jbr`.
  The plugins compile with Java 21; if it is not installed, Gradle downloads it once into
  `~/.gradle/jdks` (foojay resolver in `android/settings.gradle`).

```
npm run mobile:sync
cd android
gradlew assembleDebug
```
The APK is `android/app/build/outputs/apk/debug/app-debug.apk` — copy it to a phone and open it
(allow *Install unknown apps*).

## Release (Play Store)
1. Create an upload key once and keep it safe (losing it means you cannot update the app):
   Android Studio → *Build → Generate Signed App Bundle / APK*.
2. Raise `versionCode` / `versionName` in `android/app/build.gradle` for every release.
3. Build the signed **App Bundle (.aab)** and upload it in the Play Console.

## iOS (needs a Mac)
1. On a Mac with **Xcode** installed: `npm ci`, then `npm run mobile:ios`.
2. In Xcode set the signing team (an Apple Developer account), pick a device and Run.
3. Release through *Product → Archive* and App Store Connect.

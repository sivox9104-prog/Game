# Bayside 3D — Android APK Wrapper (`sec/`)

Complete **Capacitor 6** native Android project configuration for **Bayside 3D** (`com.bayside.city3d`), bundling all 3D models, Draco `.wasm` decoders, textures, UI, and gameplay locally inside the APK — no browser address bar, no remote dev server required.

## App Details
- **App Name**: `Bayside 3D`
- **Application ID**: `com.bayside.city3d`
- **Version**: `1.0.0` (`versionCode 1`)
- **Min Android Version**: Android 7.0 (`minSdkVersion 24`, WebGL ES 3.0)
- **Target SDK**: Android 14 (`targetSdkVersion 34`)
- **Orientation**: Locked `sensorLandscape` (auto-flips both landscape sides)
- **Permissions**: `INTERNET` (optional Google Fonts only; 100% offline playable) + `VIBRATE`

## Included Native Features
- **Immersive Fullscreen**: Hides status & navigation bars (`WindowInsetsControllerCompat`), edge-to-edge display cutout (`shortEdges`), keeps screen awake during gameplay.
- **Hardware-Accelerated WebGL**: Tuned WebView (`LAYER_TYPE_HARDWARE`, DOM storage, zoom/overscroll disabled, media autoplay unlocked).
- **Smart Back Button**: Hardware Back closes Weapon Inventory → pauses active gameplay → requires double-tap (`"Press Back again to exit Bayside 3D"`) to prevent accidental exits.
- **Lifecycle Handling**: Auto-pauses gameplay and suspends Web Audio on app background/screen lock (`visibilitychange`).
- **Auto-Generated Icons & Splash**: Builds `mdpi`–`xxxhdpi` square/round/adaptive icons and dark coastal landscape splash screens from `public/pwa-512x512.png`.
- **Graphics Tiers**: `Low`, `Medium`, `High`, and `Ultra` inside Pause Settings.

## Build the Installable APK (2 Options)

### Option 1 — GitHub Actions (No PC / Android Studio Needed)
1. Push this project to GitHub.
2. Open **Actions → Build Bayside 3D Landscape APK → Run workflow**.
3. Download the **`Bayside-3D-Landscape-APK`** artifact (`Bayside-3D-Landscape.apk`).

### Option 2 — Local Build (Node.js 20+, JDK 17, Android SDK API 34)
```bash
chmod +x sec/build-apk.sh
./sec/build-apk.sh
```
Output file:
```
sec/Bayside-3D-Landscape.apk
```

## Installing on Your Android Phone
1. Copy `Bayside-3D-Landscape.apk` to your phone (USB, Drive, or GitHub Actions download).
2. Tap the `.apk` file in your **Files** app.
3. If prompted, allow **Install unknown apps** for your Files/browser app.
4. Tap **Install → Open**. The game launches directly into fullscreen landscape.

## Release Signing Note
`sec/build-apk.sh` builds a directly installable **debug-signed APK** (`app-debug.apk`). To publish on Google Play Store, generate a release keystore (`keytool -genkey ...`), configure `signingConfigs.release` in `sec/android/app/build.gradle`, and run `./gradlew assembleRelease` (or `bundleRelease`).

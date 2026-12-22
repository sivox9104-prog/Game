#!/usr/bin/env bash
set -euo pipefail

# Bayside 3D — One-Command Installable Landscape Fullscreen Android APK Builder
# Requires: Node.js 20.19+/22+, Java 17+, Android SDK (ANDROID_HOME set)
# Usage: chmod +x sec/build-apk.sh && ./sec/build-apk.sh

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SEC_DIR="$ROOT_DIR/sec"
STAGE_DIR="$(mktemp -d)"
trap 'rm -rf "$STAGE_DIR"' EXIT

# Ensure ANDROID_HOME / ANDROID_SDK_ROOT are normalized when either is provided
SDK_DIR="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -n "$SDK_DIR" ]; then
  export ANDROID_HOME="$SDK_DIR"
  export ANDROID_SDK_ROOT="$SDK_DIR"
fi

echo "==> 1/6 Building web bundle (dist/)..."
cd "$ROOT_DIR"
npm run build

echo "==> 2/6 Preserving custom Bayside 3D native Android overrides..."
mkdir -p "$STAGE_DIR/custom_main"
if [ -d "$SEC_DIR/android/app/src/main" ]; then
  [ -f "$SEC_DIR/android/app/src/main/AndroidManifest.xml" ] && \
    cp "$SEC_DIR/android/app/src/main/AndroidManifest.xml" "$STAGE_DIR/custom_main/"
  [ -d "$SEC_DIR/android/app/src/main/java" ] && \
    cp -r "$SEC_DIR/android/app/src/main/java" "$STAGE_DIR/custom_main/"
  [ -d "$SEC_DIR/android/app/src/main/res" ] && \
    cp -r "$SEC_DIR/android/app/src/main/res" "$STAGE_DIR/custom_main/"
  rm -f "$STAGE_DIR/custom_main/res/xml/config.xml"
fi

echo "==> 3/6 Preparing Capacitor 6 Android project in sec/..."
cd "$SEC_DIR"
cat > package.json <<'PKGEOF'
{
  "name": "bayside-3d-android",
  "private": true,
  "version": "1.0.0",
  "description": "Capacitor Android wrapper for Bayside 3D Open-World City",
  "dependencies": {
    "@capacitor/android": "^6.2.1",
    "@capacitor/cli": "^6.2.1",
    "@capacitor/core": "^6.2.1"
  }
}
PKGEOF
npm install --no-audit --no-fund --legacy-peer-deps

if [ ! -f "android/gradlew" ]; then
  rm -rf android
  npx cap add android
fi

# Re-apply custom MainActivity, AndroidManifest, styles, values-v28, strings, adaptive icons
mkdir -p android/app/src/main
cp -r "$STAGE_DIR/custom_main/"* android/app/src/main/

# Ensure minSdkVersion 24 (WebGL 2.0 / Android 7.0+) and versionName 1.0.0
python3 - <<'PYEOF'
from pathlib import Path
vg = Path("android/variables.gradle")
if vg.exists():
    txt = vg.read_text()
    txt = txt.replace("minSdkVersion = 22", "minSdkVersion = 24")
    vg.write_text(txt)
bg = Path("android/app/build.gradle")
if bg.exists():
    txt = bg.read_text()
    txt = txt.replace('versionName "1.0"', 'versionName "1.0.0"')
    bg.write_text(txt)
PYEOF

echo "==> 4/6 Generating launcher icons & dark coastal splash screens from pwa-512x512.png..."
cat > "$STAGE_DIR/GenAssets.java" <<'JEOF'
import java.awt.*;
import java.awt.geom.Ellipse2D;
import java.awt.image.BufferedImage;
import java.io.File;
import javax.imageio.ImageIO;

public class GenAssets {
    static BufferedImage resize(BufferedImage src, int w, int h, boolean round, boolean adaptivePad) {
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        if (round) g.setClip(new Ellipse2D.Double(0, 0, w, h));
        if (adaptivePad) {
            g.setColor(new Color(0x0d, 0x20, 0x33));
            g.fillRect(0, 0, w, h);
            int pad = (int)(w * 0.16);
            g.drawImage(src, pad, pad, w - pad * 2, h - pad * 2, null);
        } else {
            g.drawImage(src, 0, 0, w, h, null);
        }
        g.dispose();
        return out;
    }

    static BufferedImage makeSplash(BufferedImage icon, int w, int h) {
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        g.setPaint(new GradientPaint(0, 0, new Color(0x0f, 0x22, 0x36), 0, h, new Color(0x09, 0x10, 0x1a)));
        g.fillRect(0, 0, w, h);
        int iconSize = Math.min(w, h) * 42 / 100;
        int ix = (w - iconSize) / 2;
        int iy = (h - iconSize) / 2 - iconSize / 10;
        g.drawImage(icon, ix, iy, iconSize, iconSize, null);
        g.setColor(new Color(0xf4, 0xb9, 0x42));
        int fontSize = Math.max(16, Math.min(w, h) / 14);
        g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, fontSize));
        String title = "BAYSIDE 3D";
        FontMetrics fm = g.getFontMetrics();
        g.drawString(title, (w - fm.stringWidth(title)) / 2, iy + iconSize + fontSize + 10);
        g.dispose();
        return out;
    }

    public static void main(String[] args) throws Exception {
        BufferedImage src = ImageIO.read(new File(args[0]));
        File res = new File(args[1]);
        String[][] densities = {
            {"mdpi", "48", "108", "480", "320"},
            {"hdpi", "72", "162", "800", "480"},
            {"xhdpi", "96", "216", "1280", "720"},
            {"xxhdpi", "144", "324", "1600", "960"},
            {"xxxhdpi", "192", "432", "1920", "1280"}
        };
        for (String[] d : densities) {
            int iconSz = Integer.parseInt(d[1]);
            int fgSz = Integer.parseInt(d[2]);
            int lw = Integer.parseInt(d[3]);
            int lh = Integer.parseInt(d[4]);
            File md = new File(res, "mipmap-" + d[0]);
            md.mkdirs();
            ImageIO.write(resize(src, iconSz, iconSz, false, false), "PNG", new File(md, "ic_launcher.png"));
            ImageIO.write(resize(src, iconSz, iconSz, true, false), "PNG", new File(md, "ic_launcher_round.png"));
            ImageIO.write(resize(src, fgSz, fgSz, false, true), "PNG", new File(md, "ic_launcher_foreground.png"));
            File ld = new File(res, "drawable-land-" + d[0]);
            ld.mkdirs();
            ImageIO.write(makeSplash(src, lw, lh), "PNG", new File(ld, "splash.png"));
            File pd = new File(res, "drawable-port-" + d[0]);
            pd.mkdirs();
            ImageIO.write(makeSplash(src, lh, lw), "PNG", new File(pd, "splash.png"));
        }
        ImageIO.write(makeSplash(src, 1280, 720), "PNG", new File(res, "drawable/splash.png"));
    }
}
JEOF
java -Djava.awt.headless=true "$STAGE_DIR/GenAssets.java" "$ROOT_DIR/public/pwa-512x512.png" android/app/src/main/res

echo "==> 5/6 Syncing Capacitor Android project & local offline game assets (dist/)..."
# Use `cap sync` (NOT `cap copy`) so gitignored capacitor-cordova-android-plugins/
# and cordova.variables.gradle / config.xml are always freshly regenerated in CI.
npx cap sync android
rm -f android/app/src/main/assets/public/sw.js \
      android/app/src/main/assets/public/workbox-*.js \
      android/app/src/main/assets/public/manifest.webmanifest
echo "// Service worker disabled inside native Capacitor APK (all assets bundled locally)." \
  > android/app/src/main/assets/public/registerSW.js
python3 - <<'PYEOF'
from pathlib import Path
p = Path("android/app/src/main/assets/public/index.html")
if p.exists():
    s = p.read_text()
    s = s.replace('<link rel="manifest" href="/manifest.webmanifest">', '')
    s = s.replace('<script id="vite-plugin-pwa:register-sw" src="/registerSW.js"></script>', '')
    p.write_text(s)
PYEOF

echo "==> 6/6 Building installable signed APK with Gradle..."
if [ -n "$SDK_DIR" ] && [ -d "$SDK_DIR" ]; then
  printf 'sdk.dir=%s\n' "$SDK_DIR" > android/local.properties
else
  rm -f android/local.properties
fi
cd android
chmod +x gradlew
./gradlew assembleDebug --no-daemon --stacktrace

cp app/build/outputs/apk/debug/app-debug.apk "$SEC_DIR/Bayside-3D-Landscape.apk"
ls -lh "$SEC_DIR/Bayside-3D-Landscape.apk"
echo "DONE: $SEC_DIR/Bayside-3D-Landscape.apk"

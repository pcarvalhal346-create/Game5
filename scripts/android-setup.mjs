#!/usr/bin/env node
/**
 * Idempotent patches applied to the generated Capacitor Android project:
 *  - portrait-only, full-screen immersive game activity
 *  - VIBRATE permission for haptics
 *  - versionCode / versionName taken from package.json
 *  - dark window background (no white flash before the splash)
 *
 * Run after `npx cap add android` or `npx cap sync android`:
 *   node scripts/android-setup.mjs
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const android = join(root, 'android');
if (!existsSync(android)) {
  console.error('android/ not found — run `npx cap add android` first.');
  process.exit(1);
}
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const [maj, min, pat] = pkg.version.split('.').map((n) => parseInt(n, 10) || 0);
const versionCode = maj * 10000 + min * 100 + pat;

function patch(rel, fn) {
  const file = join(android, rel);
  const before = readFileSync(file, 'utf8');
  const after = fn(before);
  if (after !== before) {
    writeFileSync(file, after);
    console.log('patched', rel);
  } else {
    console.log('ok     ', rel);
  }
}

patch('app/src/main/AndroidManifest.xml', (s) => {
  if (!s.includes('android:screenOrientation')) {
    s = s.replace('android:name=".MainActivity"', 'android:name=".MainActivity"\n            android:screenOrientation="portrait"');
  }
  if (!s.includes('android.permission.VIBRATE')) {
    s = s.replace('<uses-permission android:name="android.permission.INTERNET" />', '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.VIBRATE" />');
  }
  if (!s.includes('android:appCategory')) {
    s = s.replace('android:supportsRtl="true"', 'android:supportsRtl="true"\n        android:appCategory="game"');
  }
  return s;
});

patch('app/build.gradle', (s) =>
  s.replace(/versionCode \d+/, `versionCode ${versionCode}`).replace(/versionName "[^"]*"/, `versionName "${pkg.version}"`),
);

patch('app/src/main/java/com/echobat/game/MainActivity.java', () => `package com.echobat.game;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

/** Full-screen, immersive game activity (system bars appear with a swipe). */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        hideSystemBars();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    private void hideSystemBars() {
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        controller.hide(WindowInsetsCompat.Type.systemBars());
    }
}
`);

patch('app/src/main/res/values/styles.xml', (s) => {
  if (s.includes('#05060c')) return s;
  return s.replace(
    '<item name="android:background">@null</item>',
    '<item name="android:background">@null</item>\n        <item name="android:windowBackground">@android:color/black</item>\n        <!-- #05060c: matches the game clear colour -->',
  );
});

console.log(`\nAndroid project ready (versionName ${pkg.version}, versionCode ${versionCode}).`);

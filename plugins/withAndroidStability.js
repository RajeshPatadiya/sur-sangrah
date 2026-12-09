/* eslint-disable @typescript-eslint/no-require-imports */
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withGradleProperties,
} = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const EXTRA_PROGUARD_RULES = `
# Sur Sangrah: keep reflection/JNI modules for Expo SDK 58 + Worklets + SVG + WebView + ViewShot
-keep class com.swmansion.reanimated.** { *; }
-keep class com.swmansion.worklets.** { *; }
-keep class com.swmansion.gesturehandler.** { *; }
-keep class com.horcrux.svg.** { *; }
-keep class fr.greweb.reactnativeviewshot.** { *; }
-keep class com.reactnativecommunity.webview.** { *; }
-keep class com.facebook.react.fabric.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }
-keep class expo.modules.** { *; }
`;

/**
 * Expo Config Plugin hardening Android phone & tablet standalone APK builds:
 * - Disables R8 code minification by default to prevent reflection/JNI startup crashes
 * - Appends comprehensive ProGuard keep rules if minification is ever turned on
 * - Enables largeHeap & full tablet resizeableActivity + supports-screens attributes
 */
function withAndroidStability(config) {
  config = withGradleProperties(config, (cfg) => {
    const upsertProp = (key, value) => {
      const idx = cfg.modResults.findIndex((item) => item.type === 'property' && item.key === key);
      if (idx >= 0) {
        cfg.modResults[idx].value = value;
      } else {
        cfg.modResults.push({ type: 'property', key, value });
      }
    };

    upsertProp('android.enableMinifyInReleaseBuilds', 'false');
    upsertProp('android.enableShrinkResourcesInReleaseBuilds', 'false');
    upsertProp('reactNativeArchitectures', 'armeabi-v7a,arm64-v8a,x86,x86_64');
    return cfg;
  });

  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    app.$['android:largeHeap'] = 'true';

    const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
    mainActivity.$['android:resizeableActivity'] = 'true';

    manifest.manifest['supports-screens'] = [
      {
        $: {
          'android:smallScreens': 'true',
          'android:normalScreens': 'true',
          'android:largeScreens': 'true',
          'android:xlargeScreens': 'true',
          'android:anyDensity': 'true',
        },
      },
    ];
    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const proguardPath = path.join(cfg.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      if (fs.existsSync(proguardPath)) {
        const current = fs.readFileSync(proguardPath, 'utf8');
        if (!current.includes('com.swmansion.worklets')) {
          fs.writeFileSync(proguardPath, `${current.trimEnd()}\n${EXTRA_PROGUARD_RULES}`);
        }
      }
      return cfg;
    },
  ]);

  return config;
}

module.exports = withAndroidStability;

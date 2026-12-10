/* eslint-disable @typescript-eslint/no-require-imports */
const {
  AndroidConfig,
  IOSConfig,
  withAndroidManifest,
  withInfoPlist,
} = require('expo/config-plugins');

function toReversedGoogleScheme(clientId) {
  if (!clientId || typeof clientId !== 'string') return null;
  const trimmed = clientId.trim();
  const suffix = '.apps.googleusercontent.com';
  if (!trimmed || trimmed.startsWith('your-') || !trimmed.endsWith(suffix)) {
    return null;
  }
  const prefix = trimmed.slice(0, -suffix.length);
  return prefix ? `com.googleusercontent.apps.${prefix}` : null;
}

/**
 * Registers Google OAuth reversed client ID URL schemes in iOS Info.plist
 * and AndroidManifest.xml during `expo prebuild` whenever
 * EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID / EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID are provided.
 */
function withGoogleOAuthSchemes(config) {
  const iosScheme = toReversedGoogleScheme(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);
  const androidScheme = toReversedGoogleScheme(process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID);

  if (iosScheme) {
    config = withInfoPlist(config, (cfg) => {
      cfg.modResults = IOSConfig.Scheme.appendScheme(iosScheme, cfg.modResults);
      return cfg;
    });
  }

  if (androidScheme) {
    config = withAndroidManifest(config, (cfg) => {
      if (!AndroidConfig.Scheme.hasScheme(androidScheme, cfg.modResults)) {
        cfg.modResults = AndroidConfig.Scheme.appendScheme(androidScheme, cfg.modResults);
      }
      return cfg;
    });
  }

  return config;
}

module.exports = withGoogleOAuthSchemes;

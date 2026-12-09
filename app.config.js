const suffix = '.apps.googleusercontent.com';

function toReversedScheme(clientId) {
  if (!clientId || typeof clientId !== 'string') return null;
  const trimmed = clientId.trim();
  if (
    !trimmed.endsWith(suffix) ||
    trimmed.includes('your-') ||
    trimmed.includes('placeholder') ||
    /\s/.test(trimmed)
  ) {
    return null;
  }
  const prefix = trimmed.slice(0, -suffix.length);
  return prefix ? `com.googleusercontent.apps.${prefix}` : null;
}

module.exports = ({ config }) => {
  const baseSchemes = Array.isArray(config.scheme)
    ? config.scheme
    : config.scheme
      ? [config.scheme]
      : ['sursangrah'];

  const extraSchemes = [
    toReversedScheme(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID),
    toReversedScheme(process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID),
  ].filter(Boolean);

  const schemes = Array.from(new Set([...baseSchemes, ...extraSchemes]));

  return {
    ...config,
    scheme: schemes.length === 1 ? schemes[0] : schemes,
  };
};

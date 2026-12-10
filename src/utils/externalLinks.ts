import { Linking, Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

/**
 * Safely opens an external HTTPS or custom scheme URL across Android, iOS, and Web.
 */
export async function openExternalUrl(url: string): Promise<void> {
  const clean = url.trim();
  if (!clean) return;
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      window.open(clean, '_blank', 'noopener,noreferrer');
    }
    return;
  }
  try {
    if (/^https?:\/\//i.test(clean)) {
      await WebBrowser.openBrowserAsync(clean);
      return;
    }
  } catch {
    // Fallback to OS URL handler (e.g. notion:// deep link)
  }
  await Linking.openURL(clean);
}

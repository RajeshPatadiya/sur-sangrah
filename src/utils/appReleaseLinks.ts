import { Linking, Platform } from 'react-native';
import type { CloudAppRelease } from '@/types/models';
import { openExternalUrl } from './externalLinks';

export type ClientDeviceOs = 'ios' | 'android' | 'desktop';

export interface ReleaseActionUrls {
  iosManifestUrl: string;
  iosItmsInstallUrl: string;
  iosDownloadUrl: string;
  iosRawUrl: string;
  altStoreSourceUrl: string;
  sideStoreInstallUrl: string;
  altStoreInstallUrl: string;
  sideStoreSourceUrl: string;
  altStoreAddSourceUrl: string;
  trollStoreInstallUrl: string;
  scarletInstallUrl: string;
  pwaInstallUrl: string;
  androidDirectUrl: string;
  androidRawUrl: string;
  isUnsignedIpa: boolean;
}

/**
 * Detects whether the active client UI is running on iOS, Android, or Desktop Web.
 */
export function detectClientDeviceOs(): ClientDeviceOs {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';

  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    const isIpadDesktopUa =
      ua.includes('Macintosh') &&
      typeof navigator.maxTouchPoints === 'number' &&
      navigator.maxTouchPoints > 1;
    if (/iphone|ipad|ipod/i.test(ua) || isIpadDesktopUa) {
      return 'ios';
    }
    if (/android/i.test(ua)) {
      return 'android';
    }
  }

  return 'desktop';
}

export function isUnsignedIpaUrl(iosUrl?: string | null): boolean {
  return Boolean(iosUrl && /unsigned/i.test(iosUrl));
}

/**
 * Builds direct download URLs, Apple OTA manifest.plist URL, and itms-services:// install URL.
 */
export function buildReleaseActionUrls(
  baseUrl: string,
  release: Pick<CloudAppRelease, 'id' | 'iosUrl' | 'androidUrl'> | null
): ReleaseActionUrls {
  const cleanBase = (baseUrl || 'https://sur-sangrah.patadiya-rajesh2013.workers.dev').replace(/\/+$/, '');
  const releaseKey = encodeURIComponent(release?.id || 'latest');

  const iosManifestUrl = `${cleanBase}/api/releases/${releaseKey}/ios-manifest.plist`;
  const iosItmsInstallUrl = `itms-services://?action=download-manifest&url=${encodeURIComponent(iosManifestUrl)}`;

  const iosDownloadUrl = `${cleanBase}/api/releases/${releaseKey}/ios.ipa`;
  const iosRawUrl = release?.iosUrl || `${cleanBase}/api/releases/latest/ios`;
  const altStoreSourceUrl = `${cleanBase}/api/releases/altstore-source.json`;
  const sideStoreInstallUrl = `sidestore://install?url=${encodeURIComponent(iosDownloadUrl)}`;
  const altStoreInstallUrl = `altstore://install?url=${encodeURIComponent(iosDownloadUrl)}`;
  const sideStoreSourceUrl = `sidestore://source?url=${encodeURIComponent(altStoreSourceUrl)}`;
  const altStoreAddSourceUrl = `altstore://source?url=${encodeURIComponent(altStoreSourceUrl)}`;
  const trollStoreInstallUrl = `apple-magnifier://install?url=${encodeURIComponent(iosDownloadUrl)}`;
  const scarletInstallUrl = `scarlet://install=${encodeURIComponent(iosDownloadUrl)}`;
  const pwaInstallUrl = `${cleanBase}/`;
  const androidDirectUrl = `${cleanBase}/api/releases/${releaseKey}/android.apk`;
  const androidRawUrl = release?.androidUrl || `${cleanBase}/api/releases/latest/android`;

  return {
    iosManifestUrl,
    iosItmsInstallUrl,
    iosDownloadUrl,
    iosRawUrl,
    altStoreSourceUrl,
    sideStoreInstallUrl,
    altStoreInstallUrl,
    sideStoreSourceUrl,
    altStoreAddSourceUrl,
    trollStoreInstallUrl,
    scarletInstallUrl,
    pwaInstallUrl,
    androidDirectUrl,
    androidRawUrl,
    isUnsignedIpa: isUnsignedIpaUrl(release?.iosUrl),
  };
}

/**
 * Triggers Apple OTA Ad-Hoc app installation via itms-services://.
 * Uses current-tab location assignment on Web so iOS Safari opens the native install dialog reliably.
 */
export async function triggerIosOtaInstall(itmsInstallUrl: string): Promise<void> {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.location.assign(itmsInstallUrl);
    return;
  }
  await Linking.openURL(itmsInstallUrl);
}

/**
 * Triggers binary (.apk / .ipa) file download without popup blockers on Web or via browser on native.
 */
export async function triggerBinaryDownload(url: string, fileName?: string): Promise<void> {
  const clean = url.trim();
  if (!clean) return;
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const a = document.createElement('a');
    a.href = clean;
    if (fileName) a.download = fileName;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }
  await openExternalUrl(clean);
}

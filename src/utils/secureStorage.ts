import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export type WebStorageScope = 'session' | 'local';

// In-memory fallback for Node/Jest tests or restricted browser storage contexts
const memoryFallback = new Map<string, string>();

function getWebStorage(scope: WebStorageScope): Storage | null {
  try {
    if (scope === 'local' && typeof localStorage !== 'undefined') {
      return localStorage;
    }
    if (typeof sessionStorage !== 'undefined') {
      return sessionStorage;
    }
  } catch {
    // Ignore browser storage security/quota errors and use memoryFallback
  }
  return null;
}

/**
 * Cross-platform key-value secret storage:
 * uses hardware-backed `expo-secure-store` on iOS/Android, Web Storage on Web,
 * and an in-memory Map fallback in headless/Jest environments.
 */
export async function getSecureItem(
  key: string,
  webScope: WebStorageScope = 'session'
): Promise<string | null> {
  if (Platform.OS === 'web') {
    const store = getWebStorage(webScope);
    if (store) {
      try {
        const val = store.getItem(key);
        if (val !== null) return val;
      } catch {
        // Fallback below
      }
    }
    return memoryFallback.get(key) ?? null;
  }

  try {
    const val = await SecureStore.getItemAsync(key);
    return val ?? memoryFallback.get(key) ?? null;
  } catch {
    return memoryFallback.get(key) ?? null;
  }
}

export async function setSecureItem(
  key: string,
  value: string,
  webScope: WebStorageScope = 'session'
): Promise<void> {
  memoryFallback.set(key, value);

  if (Platform.OS === 'web') {
    const store = getWebStorage(webScope);
    if (store) {
      try {
        store.setItem(key, value);
      } catch {
        // Already cached in memoryFallback
      }
    }
    return;
  }

  try {
    await SecureStore.setItemAsync(key, value);
  } catch {
    // Keep memoryFallback when SecureStore is unavailable in test env
  }
}

export async function deleteSecureItem(
  key: string,
  webScope: WebStorageScope = 'session'
): Promise<void> {
  memoryFallback.delete(key);

  if (Platform.OS === 'web') {
    const store = getWebStorage(webScope);
    if (store) {
      try {
        store.removeItem(key);
      } catch {
        // Ignore
      }
    }
    return;
  }

  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Ignore when SecureStore is unavailable in test env
  }
}

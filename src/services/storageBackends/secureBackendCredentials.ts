import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export interface BackendCredentials {
  mongoApiKey: string;
  mysqlAuthToken: string;
  postgresAuthToken: string;
}

const KEY_MONGO = 'sur_sangrah_mongo_secret';
const KEY_MYSQL = 'sur_sangrah_mysql_secret';
const KEY_POSTGRES = 'sur_sangrah_postgres_secret';

// In-memory fallback for Node Jest tests or web sessions when SecureStore is unavailable
const memoryFallback = new Map<string, string>();

async function readSecret(key: string): Promise<string> {
  if (Platform.OS === 'web') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        return sessionStorage.getItem(key) || '';
      }
    } catch {
      // Ignore storage access errors
    }
    return memoryFallback.get(key) || '';
  }
  try {
    return (await SecureStore.getItemAsync(key)) || memoryFallback.get(key) || '';
  } catch {
    return memoryFallback.get(key) || '';
  }
}

async function writeSecret(key: string, value: string): Promise<void> {
  const clean = value.trim();
  memoryFallback.set(key, clean);
  if (Platform.OS === 'web') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        if (clean) sessionStorage.setItem(key, clean);
        else sessionStorage.removeItem(key);
      }
    } catch {
      // Ignore
    }
    return;
  }
  try {
    if (clean) {
      await SecureStore.setItemAsync(key, clean);
    } else {
      await SecureStore.deleteItemAsync(key);
    }
  } catch {
    // Keep in-memory fallback when SecureStore unavailable in tests
  }
}

export const secureBackendCredentials = {
  async getAll(): Promise<BackendCredentials> {
    const [mongoApiKey, mysqlAuthToken, postgresAuthToken] = await Promise.all([
      readSecret(KEY_MONGO),
      readSecret(KEY_MYSQL),
      readSecret(KEY_POSTGRES),
    ]);
    return { mongoApiKey, mysqlAuthToken, postgresAuthToken };
  },

  async saveMongoApiKey(key: string): Promise<void> {
    await writeSecret(KEY_MONGO, key);
  },

  async saveMysqlAuthToken(token: string): Promise<void> {
    await writeSecret(KEY_MYSQL, token);
  },

  async savePostgresAuthToken(token: string): Promise<void> {
    await writeSecret(KEY_POSTGRES, token);
  },
};

import { deleteSecureItem, getSecureItem, setSecureItem } from '@/utils/secureStorage';

export interface BackendCredentials {
  mongoApiKey: string;
  mysqlAuthToken: string;
  postgresAuthToken: string;
  openaiApiKey?: string;
  geminiApiKey?: string;
}

const KEY_MONGO = 'sur_sangrah_mongo_secret';
const KEY_MYSQL = 'sur_sangrah_mysql_secret';
const KEY_POSTGRES = 'sur_sangrah_postgres_secret';
const KEY_OPENAI = 'sur_sangrah_openai_secret';
const KEY_GEMINI = 'sur_sangrah_gemini_secret';

async function readSecret(key: string): Promise<string> {
  return (await getSecureItem(key, 'session')) || '';
}

async function writeSecret(key: string, value: string): Promise<void> {
  const clean = value.trim();
  if (clean) {
    await setSecureItem(key, clean, 'session');
  } else {
    await deleteSecureItem(key, 'session');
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

  async getOpenAiApiKey(): Promise<string> {
    return readSecret(KEY_OPENAI);
  },

  async saveOpenAiApiKey(key: string): Promise<void> {
    await writeSecret(KEY_OPENAI, key);
  },

  async getGeminiApiKey(): Promise<string> {
    return readSecret(KEY_GEMINI);
  },

  async saveGeminiApiKey(key: string): Promise<void> {
    await writeSecret(KEY_GEMINI, key);
  },
};

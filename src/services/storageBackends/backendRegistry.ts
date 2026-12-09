import { DEFAULT_REMOTE_DB_CONFIG } from '@/db/repositories/settingsRepo';
import type {
  AppSettings,
  MediaStorageBackend,
  RemoteDatabaseConfig,
  StorageArchitecturePreset,
  StructuredDatabaseBackend,
} from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { CentralCloudAdapter } from './centralCloudAdapter';
import { MongoDbAdapter } from './mongoDbAdapter';
import { MySqlAdapter } from './mySqlAdapter';
import { PostgresRestAdapter } from './postgresRestAdapter';
import { secureBackendCredentials, type BackendCredentials } from './secureBackendCredentials';
import type { RemoteDatabaseAdapter } from './types';

export interface StoragePresetMeta {
  id: StorageArchitecturePreset;
  title: string;
  subtitle: string;
  mediaBackend: MediaStorageBackend;
  dbBackend: StructuredDatabaseBackend;
}

export const STORAGE_PRESETS: StoragePresetMeta[] = [
  {
    id: 'central_cloud_only',
    title: 'Central Cloud Database (Shared Android / iOS / Web)',
    subtitle: 'Single shared Cloudflare D1 database + common config & access control across all devices',
    mediaBackend: 'local_only',
    dbBackend: 'central_cloud',
  },
  {
    id: 'google_drive_plus_central_cloud',
    title: 'Google Drive + Central Cloud Database',
    subtitle: 'PDFs, audio & posters in Google Drive; central settings, users & master data in Cloudflare D1',
    mediaBackend: 'google_drive',
    dbBackend: 'central_cloud',
  },
  {
    id: 'google_drive_only',
    title: 'Google Drive Storage (Default)',
    subtitle: 'Files + JSON database stored in your personal Google Drive',
    mediaBackend: 'google_drive',
    dbBackend: 'google_drive_json',
  },
  {
    id: 'google_drive_plus_mongodb',
    title: 'Google Drive + MongoDB',
    subtitle: 'PDFs, audio & posters in Google Drive; structured records synced with MongoDB',
    mediaBackend: 'google_drive',
    dbBackend: 'mongodb',
  },
  {
    id: 'google_drive_plus_mysql',
    title: 'Google Drive + MySQL',
    subtitle: 'PDFs, audio & posters in Google Drive; structured records synced with MySQL',
    mediaBackend: 'google_drive',
    dbBackend: 'mysql',
  },
  {
    id: 'google_drive_plus_postgres',
    title: 'Google Drive + PostgreSQL / REST DB',
    subtitle: 'PDFs, audio & posters in Google Drive; structured records synced with PostgreSQL/REST',
    mediaBackend: 'google_drive',
    dbBackend: 'postgres_rest',
  },
  {
    id: 'mongodb_only',
    title: 'MongoDB Database Only',
    subtitle: 'Local SQLite offline cache synced directly with MongoDB (no Google Drive)',
    mediaBackend: 'local_only',
    dbBackend: 'mongodb',
  },
  {
    id: 'mysql_only',
    title: 'MySQL Database Only',
    subtitle: 'Local SQLite offline cache synced directly with MySQL (no Google Drive)',
    mediaBackend: 'local_only',
    dbBackend: 'mysql',
  },
  {
    id: 'postgres_only',
    title: 'PostgreSQL / REST Database Only',
    subtitle: 'Local SQLite offline cache synced with PostgreSQL/PostgREST/Custom REST DB',
    mediaBackend: 'local_only',
    dbBackend: 'postgres_rest',
  },
  {
    id: 'individual_local',
    title: 'Individual Local SQLite Database Only',
    subtitle: '100% private on-device SQLite storage — zero cloud connections',
    mediaBackend: 'local_only',
    dbBackend: 'local_sqlite_only',
  },
];

export function resolvePresetFromBackends(
  media: MediaStorageBackend,
  db: StructuredDatabaseBackend
): StorageArchitecturePreset | 'custom' {
  const match = STORAGE_PRESETS.find((p) => p.mediaBackend === media && p.dbBackend === db);
  return match?.id ?? 'custom';
}

export function describeStorageMode(settings: AppSettings | null): string {
  if (!settings) return 'Google Drive Storage';
  const preset = STORAGE_PRESETS.find(
    (p) =>
      p.mediaBackend === settings.mediaStorageBackend &&
      p.dbBackend === settings.structuredDatabaseBackend
  );
  if (preset) return preset.title;
  return `${settings.mediaStorageBackend} + ${settings.structuredDatabaseBackend}`;
}

export async function createRemoteDatabaseAdapter(
  settings: AppSettings,
  overrideCreds?: Partial<BackendCredentials>
): Promise<RemoteDatabaseAdapter | null> {
  const backend = settings.structuredDatabaseBackend;
  if (backend === 'local_sqlite_only' || backend === 'google_drive_json') {
    return null;
  }

  const config = safeJsonParse<RemoteDatabaseConfig>(
    settings.remoteDbConfigJson,
    DEFAULT_REMOTE_DB_CONFIG
  );
  const stored = await secureBackendCredentials.getAll();
  const creds: BackendCredentials = { ...stored, ...overrideCreds };

  if (backend === 'central_cloud') {
    return new CentralCloudAdapter(config);
  }
  if (backend === 'mongodb') {
    return new MongoDbAdapter(config, creds.mongoApiKey);
  }
  if (backend === 'mysql') {
    return new MySqlAdapter(config, creds.mysqlAuthToken);
  }
  if (backend === 'postgres_rest') {
    return new PostgresRestAdapter(config, creds.postgresAuthToken);
  }
  return null;
}

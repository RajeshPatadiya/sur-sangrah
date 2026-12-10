import { getDatabase, type DatabaseAdapter } from './client';
import { seedExtendedRaagCatalog } from './raagCatalog';
import { EVENT_BOOKINGS_TABLE_SQL, NOTION_ECOSYSTEM_TABLES_SQL, SCHEMA_V1_SQL, TAAL_KIT_TABLE_SQL } from './schema';
import { seedInitialData } from './seed';

interface Migration {
  version: number;
  name: string;
  up: (db: DatabaseAdapter) => Promise<void>;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_sur_sangrah_schema',
    up: async (db) => {
      await db.execAsync(SCHEMA_V1_SQL);
    },
  },
  {
    version: 2,
    name: 'add_configurable_storage_backends',
    up: async (db) => {
      const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(app_settings)');
      const names = new Set(cols.map((c) => c.name));
      if (!names.has('media_storage_backend')) {
        await db.execAsync(
          "ALTER TABLE app_settings ADD COLUMN media_storage_backend TEXT NOT NULL DEFAULT 'google_drive';"
        );
      }
      if (!names.has('structured_database_backend')) {
        await db.execAsync(
          "ALTER TABLE app_settings ADD COLUMN structured_database_backend TEXT NOT NULL DEFAULT 'google_drive_json';"
        );
      }
      if (!names.has('remote_db_config_json')) {
        await db.execAsync(
          "ALTER TABLE app_settings ADD COLUMN remote_db_config_json TEXT NOT NULL DEFAULT '{}';"
        );
      }
    },
  },
  {
    version: 3,
    name: 'add_event_bookings_table',
    up: async (db) => {
      await db.execAsync(EVENT_BOOKINGS_TABLE_SQL);
    },
  },
  {
    version: 4,
    name: 'add_taal_kit_and_drm_flags',
    up: async (db) => {
      await db.execAsync(TAAL_KIT_TABLE_SQL);
      const pdfCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(pdf_books)');
      if (!new Set(pdfCols.map((c) => c.name)).has('is_drm_protected')) {
        await db.execAsync(
          'ALTER TABLE pdf_books ADD COLUMN is_drm_protected INTEGER NOT NULL DEFAULT 0;'
        );
      }
      const musicCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(music_tracks)');
      if (!new Set(musicCols.map((c) => c.name)).has('is_drm_protected')) {
        await db.execAsync(
          'ALTER TABLE music_tracks ADD COLUMN is_drm_protected INTEGER NOT NULL DEFAULT 0;'
        );
      }
    },
  },
  {
    version: 5,
    name: 'expand_eight_prahar_raag_catalog',
    up: async (db) => {
      const existingCount = await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) as c FROM prahars');
      if ((existingCount?.c ?? 0) > 0) {
        await seedExtendedRaagCatalog(db, new Date().toISOString());
      }
    },
  },
  {
    version: 6,
    name: 'add_global_time_format_and_hidden_shortcuts',
    up: async (db) => {
      const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(app_settings)');
      const names = new Set(cols.map((c) => c.name));
      if (!names.has('time_format')) {
        await db.execAsync("ALTER TABLE app_settings ADD COLUMN time_format TEXT NOT NULL DEFAULT '12h';");
      }
      if (!names.has('hidden_shortcuts_json')) {
        await db.execAsync("ALTER TABLE app_settings ADD COLUMN hidden_shortcuts_json TEXT NOT NULL DEFAULT '[]';");
      }
    },
  },
  {
    version: 7,
    name: 'add_notion_ecosystem_tables',
    up: async (db) => {
      await db.execAsync(NOTION_ECOSYSTEM_TABLES_SQL);
    },
  },
];

let initialized = false;

export async function initializeDatabase(options?: { skipSeed?: boolean }): Promise<DatabaseAdapter> {
  const db = await getDatabase();
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = await db.getAllAsync<{ version: number }>('SELECT version FROM schema_migrations');
  const appliedVersions = new Set(appliedRows.map((r) => r.version));

  for (const migration of MIGRATIONS) {
    if (!appliedVersions.has(migration.version)) {
      await db.withTransactionAsync(async () => {
        await migration.up(db);
        await db.runAsync(
          'INSERT OR REPLACE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [migration.version, migration.name, new Date().toISOString()]
        );
      });
    }
  }

  if (!options?.skipSeed) {
    await seedInitialData(db);
  }

  initialized = true;
  return db;
}

export function isDatabaseInitialized(): boolean {
  return initialized;
}

export function resetDatabaseInitFlag(): void {
  initialized = false;
}

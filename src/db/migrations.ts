import { getDatabase, type DatabaseAdapter } from './client';
import { seedExtendedRaagCatalog } from './raagCatalog';
import { EVENT_BOOKINGS_TABLE_SQL, NOTION_ECOSYSTEM_TABLES_SQL, SAAKHI_TABLE_SQL, SCHEMA_V1_SQL, TAAL_KIT_TABLE_SQL } from './schema';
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
  {
    version: 8,
    name: 'add_saakhi_doha_master_and_tuner_settings',
    up: async (db) => {
      await db.execAsync(SAAKHI_TABLE_SQL);
      const bhajanCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(bhajans)');
      const bhajanColNames = new Set(bhajanCols.map((c) => c.name));
      if (!bhajanColNames.has('saakhi_doha')) {
        await db.execAsync("ALTER TABLE bhajans ADD COLUMN saakhi_doha TEXT NOT NULL DEFAULT '';");
      }
      if (!bhajanColNames.has('linked_saakhi_id')) {
        await db.execAsync('ALTER TABLE bhajans ADD COLUMN linked_saakhi_id TEXT;');
      }

      const settingsCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(app_settings)');
      const settingsColNames = new Set(settingsCols.map((c) => c.name));
      if (!settingsColNames.has('tuner_reference_hz')) {
        await db.execAsync('ALTER TABLE app_settings ADD COLUMN tuner_reference_hz REAL NOT NULL DEFAULT 440.0;');
      }

      const ts = new Date().toISOString();
      const seededSaakhis = [
        {
          id: 'saakhi-satguru-kabir',
          verseType: 'saakhi',
          title: 'સતગુરુ મહિમા સાખી (કબીર)',
          contentGujarati: 'ગુરુ ગોવિંદ દોઊ ખડે, કાકે લાગૂં પાય;\nબલિહારી ગુરુ આપને, ગોવિંદ દિયો બતાય.',
          contentHindi: 'गुरु गोविन्द दोऊ खड़े, काके लागू पाय।\nबलिहारी गुरु आपने, गोविन्द दियो बताय॥',
          meaningNotes: 'Traditional opening Guru Vandana saakhi before Bhajan / Santvani.',
          poetWriter: 'Sant Kabir (સંત કબીર)',
          raagName: 'Bhairavi',
          categoryLabel: 'Guru Vandana Saakhi',
          tags: ['Guru Vandana', 'Kabir', 'Opening Saakhi'],
        },
        {
          id: 'saakhi-ramapir-helo',
          verseType: 'doha',
          title: 'રામાપીર પ્રારંભિક દુહો',
          contentGujarati: 'સમરણ કરું શ્રી રામદેવનું, રણુજાના રાય;\nભક્તોના ભય ભાંગવા, વહેલા કરજો સહાય.',
          contentHindi: 'समरण करूं श्री रामदेव को, रुणिचा रा राय।\nभक्तों के संकट हरण, पल में करो सहाय॥',
          meaningNotes: 'Opening doha often sung right before Maro Helo Sambhalo Ramapir.',
          poetWriter: 'Paramparagat Santvani',
          raagName: 'Bhairavi',
          categoryLabel: 'Ramapir Doha',
          tags: ['Ramapir', 'Doha', 'Santvani'],
        },
        {
          id: 'saakhi-chhaand-shiv-tandav',
          verseType: 'chhaand',
          title: 'જય શંકર કૈલાસપતિ છંદ (રેણકી છંદ)',
          contentGujarati: 'જય શંકર કૈલાસપતિ, અનાદિ અવિનાશ,\nજટા જુટ માં ગંગ ધરી, કરતાં ભક્ત નિવાસ;\nડમરુ ડાક બજાવતાં, નંદી અસવાર નાથ,\nકરુણા સિંધુ કૃપા કરો, ધરો શિર ઉપર હાથ.',
          contentHindi: '',
          meaningNotes: 'Classical Gujarati Renki / Tribhangi Chhaand invoked at the opening of Santvani Mehfil.',
          poetWriter: 'Lok Sahitya / Charani Parampara',
          raagName: 'Bilawal / Desh',
          categoryLabel: 'Charani Chhaand',
          tags: ['Chhaand', 'Shiv', 'Santvani Opening'],
        },
        {
          id: 'saakhi-vaishnav-soratha',
          verseType: 'soratha',
          title: 'હરિ સમરણ સોરઠો (નરસિંહ મહેતા)',
          contentGujarati: 'જાગીને જોઉં તો જગત દીસે નહિ,\nઊંઘમાં અટપટા ભોગ ભાસે;\nચિત્ત ચૈતન્ય વિલાસ તદ્રૂપ છે,\nબ્રહ્મ લટકાં કરે બ્રહ્મ પાસે.',
          contentHindi: '',
          meaningNotes: 'Philosophical Gujarati Soratha & Pad prelude by Narsinh Mehta.',
          poetWriter: 'Narsinh Mehta (નરસિંહ મહેતા)',
          raagName: 'Bhairav',
          categoryLabel: 'Prabhatiya Prelude',
          tags: ['Narsinh Mehta', 'Soratha', 'Prabhatiya'],
        },
      ];

      for (const s of seededSaakhis) {
        await db.runAsync(
          `INSERT OR IGNORE INTO saakhi_items (
            id, verse_type, title, content_gujarati, content_hindi, content_other,
            meaning_notes, poet_writer, raag_name, category_label, linked_bhajan_id,
            tags_json, is_favorite, created_at, updated_at, version, sync_status
          ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, NULL, ?, 1, ?, ?, 1, 'synced')`,
          [
            s.id,
            s.verseType,
            s.title,
            s.contentGujarati,
            s.contentHindi,
            s.meaningNotes,
            s.poetWriter,
            s.raagName,
            s.categoryLabel,
            JSON.stringify(s.tags),
            ts,
            ts,
          ]
        );
      }

      await db.runAsync(
        `UPDATE bhajans SET saakhi_doha = ?, linked_saakhi_id = ? WHERE id = ? AND (saakhi_doha IS NULL OR saakhi_doha = '')`,
        [
          'સમરણ કરું શ્રી રામદેવનું, રણુજાના રાય;\nભક્તોના ભય ભાંગવા, વહેલા કરજો સહાય.',
          'saakhi-ramapir-helo',
          'bhajan-maro-helo',
        ]
      );
      await db.runAsync(
        `UPDATE bhajans SET saakhi_doha = ?, linked_saakhi_id = ? WHERE id = ? AND (saakhi_doha IS NULL OR saakhi_doha = '')`,
        [
          'ગુરુ ગોવિંદ દોઊ ખડે, કાકે લાગૂં પાય;\nબલિહારી ગુરુ આપને, ગોવિંદ દિયો બતાય.',
          'saakhi-satguru-kabir',
          'bhajan-payoji-maine',
        ]
      );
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

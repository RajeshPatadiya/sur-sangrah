import { getDatabase, type DatabaseAdapter } from './client';
import { seedExtendedRaagCatalog } from './raagCatalog';
import { EVENT_BOOKINGS_TABLE_SQL, NOTION_ECOSYSTEM_TABLES_SQL, POSTER_ASSETS_TABLE_SQL, SAAKHI_TABLE_SQL, SCHEMA_V1_SQL, TAAL_KIT_TABLE_SQL } from './schema';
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
  {
    version: 9,
    name: 'add_poster_assets_and_hindi_songs_seed',
    up: async (db) => {
      await db.execAsync(POSTER_ASSETS_TABLE_SQL);
      const ts = new Date().toISOString();

      const starterAssets: [string, string, string, string, string, string, string][] = [
        [
          'asset-calligraphy-santvani',
          'શ્રી સંતવાણી સુલેખન (Santvani Calligraphy)',
          'calligraphy',
          'santvani-calligraphy.svg',
          JSON.stringify(['santvani', 'gujarati', 'calligraphy', 'title']),
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 120"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FDE68A"/><stop offset="100%" stop-color="#F59E0B"/></linearGradient></defs><path d="M24 92 C110 74, 290 74, 376 92" stroke="#F59E0B" stroke-width="2.5" fill="none" opacity="0.8"/><text x="200" y="64" text-anchor="middle" fill="url(#g1)" font-size="34" font-weight="800" font-family="serif">॥ ભજન સંતવાણી ॥</text></svg>`,
          'image/svg+xml',
        ],
        [
          'asset-calligraphy-shradhanjali',
          'ભાવભીની શ્રદ્ધાંજલિ (Shradhanjali Title)',
          'calligraphy',
          'shradhanjali-title.svg',
          JSON.stringify(['shradhanjali', 'tribute', 'calligraphy']),
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 110"><text x="200" y="58" text-anchor="middle" fill="#FEF3C7" font-size="30" font-weight="800" font-family="serif">॥ ભાવભીની શ્રદ્ધાંજલિ ॥</text><circle cx="200" cy="84" r="4" fill="#FBBF24"/><path d="M90 84 L182 84 M218 84 L310 84" stroke="#FBBF24" stroke-width="2"/></svg>`,
          'image/svg+xml',
        ],
        [
          'asset-clipart-diya-mandap',
          'દિવ્ય જ્યોત દીપમાળા (Sacred Diya Cluster)',
          'clipart',
          'divine-diya.svg',
          JSON.stringify(['diya', 'jyot', 'clipart', 'ramapir']),
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220"><circle cx="110" cy="110" r="92" fill="none" stroke="#FBBF24" stroke-width="3" stroke-dasharray="6 6"/><path d="M110 42 C128 74, 132 94, 110 110 C88 94, 92 74, 110 42 Z" fill="#FDE047"/><path d="M62 118 Q110 162 158 118 L144 146 Q110 166 76 146 Z" fill="#EA580C"/></svg>`,
          'image/svg+xml',
        ],
        [
          'asset-social-live-badge',
          'YouTube / Instagram Live Badge',
          'social',
          'social-live-badge.svg',
          JSON.stringify(['youtube', 'instagram', 'social', 'live']),
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 80"><rect x="6" y="10" width="248" height="60" rx="30" fill="#B91C1C" stroke="#FDE68A" stroke-width="2.5"/><circle cx="42" cy="40" r="10" fill="#FEF08A"/><text x="148" y="47" text-anchor="middle" fill="#FFFFFF" font-size="22" font-weight="800" font-family="sans-serif">LIVE TELECAST</text></svg>`,
          'image/svg+xml',
        ],
        [
          'asset-frame-gold-arch',
          'સોનેરી મંદિર કમાન બોર્ડર (Golden Temple Frame)',
          'frame',
          'golden-temple-frame.svg',
          JSON.stringify(['frame', 'border', 'gold', 'temple']),
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><rect x="12" y="12" width="276" height="376" rx="18" fill="none" stroke="#F59E0B" stroke-width="4"/><rect x="22" y="22" width="256" height="356" rx="12" fill="none" stroke="#FDE68A" stroke-width="1.5" stroke-dasharray="8 4"/></svg>`,
          'image/svg+xml',
        ],
      ];

      for (const [id, name, cat, fileName, tagsJson, svgMarkup, mimeType] of starterAssets) {
        await db.runAsync(
          `INSERT OR IGNORE INTO poster_assets (
            id, name, asset_category, mime_type, file_name, file_size_bytes,
            local_path, svg_markup, is_downloaded, tags_json, created_at, updated_at,
            deleted_at, version, sync_status, cloud_file_id, cloud_revision, checksum
          ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 1, ?, ?, ?, NULL, 1, 'synced', NULL, NULL, NULL)`,
          [id, name, cat, mimeType, fileName, svgMarkup.length, svgMarkup, tagsJson, ts, ts]
        );
      }

      // Starter Hindi Songs Library entries (entry_type = 'song')
      await db.runAsync(
        `INSERT OR IGNORE INTO bhajans (
          id, entry_type, title, alternate_title, saakhi_doha, linked_saakhi_id,
          gujarati_lyrics, hindi_lyrics, other_lyrics, category_id, subcategory_id,
          description, poet_writer, singer, traditional_source,
          raag_id, raag_name, thaat, vadi, samvadi, aaroh, avaroh, pakad, jaati,
          prahar, recommended_singing_time, scale_sur, taal, laya,
          music_track_id, linked_pdf_book_id, linked_pdf_page, notes, tags_json,
          is_favorite, created_at, updated_at, deleted_at, version, sync_status
        ) VALUES (?, 'song', ?, ?, ?, NULL, ?, ?, '', NULL, NULL, ?, ?, ?, 'Hindi Classical & Devotional', NULL, ?, ?, '', '', '', '', '', '', ?, 'Evening / Night', ?, ?, 'Madhya Laya', NULL, NULL, NULL, ?, ?, 0, ?, ?, NULL, 1, 'pending')`,
        [
          'song-vaishnav-jana-hindi',
          'मन तड़पत हरि दर्शन को आज',
          'Man Tadpat Hari Darshan Ko Aaj',
          'प्रभु मिलन की आस में, मन रहे व्याकुल आज;\nराग मालकौंस स्वर तले, खुले भक्ति के साज.',
          'મન તડપત હરિ દર્શન કો આજ,\nમોરે તુમ બિન બિગડે સબ કાજ...',
          'मन तड़पत हरि दर्शन को आज,\nमोरे तुम बिन बिगड़े सब काज,\nबिनती करत हूँ रखियो लाज...\n\nतुम बिन मोरी कौन ख़बर ले,\nगोवर्धन गिरिधारी रे...\nमन तड़पत हरि दर्शन को आज।',
          'Classic Raag Malkauns devotional Hindi composition ideal for stage opening and classical mehfil.',
          'शकील बदायूंनी',
          'मोहम्मद रफ़ी / Classical Tradition',
          'Malkauns',
          'Bhairavi',
          'Chaturtha Prahar / Night',
          'C#',
          'Teentaal (16)',
          'Base Raag Malkauns; keep Komal Ga, Dha, Ni sustained with meend.',
          JSON.stringify(['hindi', 'classical', 'malkauns', 'song']),
          ts,
          ts,
        ]
      );

      await db.runAsync(
        `INSERT OR IGNORE INTO bhajans (
          id, entry_type, title, alternate_title, saakhi_doha, linked_saakhi_id,
          gujarati_lyrics, hindi_lyrics, other_lyrics, category_id, subcategory_id,
          description, poet_writer, singer, traditional_source,
          raag_id, raag_name, thaat, vadi, samvadi, aaroh, avaroh, pakad, jaati,
          prahar, recommended_singing_time, scale_sur, taal, laya,
          music_track_id, linked_pdf_book_id, linked_pdf_page, notes, tags_json,
          is_favorite, created_at, updated_at, deleted_at, version, sync_status
        ) VALUES (?, 'song', ?, ?, ?, NULL, ?, ?, '', NULL, NULL, ?, ?, ?, 'Hindi Light Classical', NULL, ?, ?, '', '', '', '', '', '', ?, 'First Night Prahar', ?, ?, 'Vilambit / Madhya', NULL, NULL, NULL, ?, ?, 0, ?, ?, NULL, 1, 'pending')`,
        [
          'song-jab-deep-jale-aana',
          'जब दीप जले आना, जब शाम ढले आना',
          'Jab Deep Jale Aana',
          'दीप जले मन मंदिर में, सुर की बहे बयार;\nयमन राग के मीठे सुर में, सजे संध्या सिंगार.',
          'જબ દીપ જલે આના, જબ શામ ઢલે આના...',
          'जब दीप जले आना, जब शाम ढले आना,\nसंकेत मिलन का भूल न जाना, मेरा प्यार न बिसराना...\n\nजब दीप जले आना...\nनित साँझ सवेरे राह निहारें, मन के मीत पुराने...',
          'Evergreen Raag Yaman semi-classical Hindi geet ideal for evening mehfil & sangeet programs.',
          'रवीन्द्र जैन',
          'येसुदास / Classical Tradition',
          'Yaman',
          'Kalyan',
          'Pratham Prahar (Night)',
          'D',
          'Keherwa (8)',
          'Tivra Ma in Raag Yaman; gentle harmonium & tabla theka accompaniment.',
          JSON.stringify(['hindi', 'yaman', 'semi-classical', 'song']),
          ts,
          ts,
        ]
      );
    },
  },
  {
    version: 10,
    name: 'add_keep_awake_background_audio_and_admin_theme',
    up: async (db) => {
      const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(app_settings)');
      const names = new Set(cols.map((c) => c.name));
      if (!names.has('keep_screen_awake')) {
        await db.execAsync('ALTER TABLE app_settings ADD COLUMN keep_screen_awake INTEGER NOT NULL DEFAULT 1;');
      }
      if (!names.has('background_audio_enabled')) {
        await db.execAsync('ALTER TABLE app_settings ADD COLUMN background_audio_enabled INTEGER NOT NULL DEFAULT 1;');
      }
      if (!names.has('custom_theme_json')) {
        await db.execAsync("ALTER TABLE app_settings ADD COLUMN custom_theme_json TEXT NOT NULL DEFAULT '{}';");
      }
      if (!names.has('developer_config_json')) {
        await db.execAsync("ALTER TABLE app_settings ADD COLUMN developer_config_json TEXT NOT NULL DEFAULT '{}';");
      }
    },
  },
  {
    version: 11,
    name: 'owner_user_isolation_and_saas_plan_metadata',
    up: async (db) => {
      const userOwnedTables = [
        'bhajans',
        'saakhi_items',
        'pdf_books',
        'music_tracks',
        'playlists',
        'performance_lists',
        'posters',
        'event_bookings',
        'favorites',
      ];
      for (const table of userOwnedTables) {
        const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
        const names = new Set(cols.map((c) => c.name));
        if (!names.has('owner_user_id')) {
          await db.execAsync(`ALTER TABLE ${table} ADD COLUMN owner_user_id TEXT;`);
        }
      }
    },
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 10;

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

import http from 'node:http';

jest.setTimeout(30000);

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));
jest.mock('expo-auth-session', () => ({
  makeRedirectUri: () => 'sursangrah://redirect',
  exchangeCodeAsync: jest.fn(),
}));
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => require('crypto').randomUUID(),
  digestStringAsync: async (_alg: string, input: string) =>
    require('crypto').createHash('sha256').update(input).digest('hex'),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));
jest.mock('expo-file-system', () => ({
  Paths: { document: '/tmp/docs', cache: '/tmp/cache' },
  Directory: class {},
  File: class {
    exists = true;
    size = 1024;
    uri = '';
    constructor(uri: string) {
      this.uri = uri;
    }
  },
}));
jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true, type: 'WIFI' })),
  NetworkStateType: { WIFI: 'WIFI', CELLULAR: 'CELLULAR' },
}));
jest.mock('expo-task-manager', () => ({
  isTaskDefined: () => false,
  defineTask: jest.fn(),
}));
jest.mock('expo-background-task', () => ({
  registerTaskAsync: jest.fn(),
  BackgroundTaskResult: { Success: 1, Failed: 2 },
}));
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => {
      store.set(k, v);
    }),
    deleteItemAsync: jest.fn(async (k: string) => {
      store.delete(k);
    }),
  };
});

import { setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, resetDatabaseInitFlag } from '@/db/migrations';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { DEFAULT_REMOTE_DB_CONFIG, settingsRepo } from '@/db/repositories/settingsRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { SCHEMA_V1_SQL } from '@/db/schema';
import type { DriveClient, DriveFileMeta } from '@/services/googleDriveApi';
import { createRemoteDatabaseAdapter } from '@/services/storageBackends/backendRegistry';
import { secureBackendCredentials } from '@/services/storageBackends/secureBackendCredentials';
import { syncEngine } from '@/services/syncEngine';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

interface StoredRemoteRow {
  entityType: string;
  entityId: string;
  version: number;
  updatedAt: string;
  deletedAt: string | null;
  checksum: string | null;
  remoteRevision: string;
  payload: Record<string, unknown>;
}

function startTestBackendHttpServer() {
  const store = new Map<string, StoredRemoteRow>();

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host}`);
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c);
    const bodyText = Buffer.concat(chunks).toString('utf8');
    const body = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};

    if (url.pathname === '/api/v1/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, db: url.searchParams.get('db') }));
      return;
    }

    // REST Bridge routes (MySQL / MongoDB REST / Postgres REST)
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'records' && parts[3]) {
      const col = decodeURIComponent(parts[3]);
      const id = parts[4] ? decodeURIComponent(parts[4]) : null;
      if (req.method === 'PUT' && id) {
        const key = `${col}:${id}`;
        const rev = String(body.remoteRevision || `rev_${Date.now()}`);
        store.set(key, {
          entityType: String(body.entityType || col),
          entityId: id,
          version: Number(body.version || 1),
          updatedAt: String(body.updatedAt || new Date().toISOString()),
          deletedAt: (body.deletedAt as string | null) ?? null,
          checksum: (body.checksum as string | null) ?? null,
          remoteRevision: rev,
          payload: (body.payload as Record<string, unknown>) || {},
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ remoteId: id, remoteRevision: rev }));
        return;
      }
      if (req.method === 'GET' && id) {
        const found = store.get(`${col}:${id}`);
        if (!found) {
          res.writeHead(404).end(JSON.stringify({ error: 'Not found' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ record: found }));
        return;
      }
      if (req.method === 'GET' && !id) {
        const records = Array.from(store.entries())
          .filter(([k]) => k.startsWith(`${col}:`))
          .map(([, v]) => v);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ records }));
        return;
      }
    }

    // MongoDB Atlas Data API routes
    if (url.pathname === '/action/find') {
      const col = String(body.collection || 'ss_bhajan');
      const docs = Array.from(store.entries())
        .filter(([k]) => k.startsWith(`${col}:`))
        .map(([, v]) => v);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ documents: docs }));
      return;
    }
    if (url.pathname === '/action/findOne') {
      const col = String(body.collection || 'ss_bhajan');
      const filter = (body.filter as { entityId?: string }) || {};
      const doc = filter.entityId ? store.get(`${col}:${filter.entityId}`) ?? null : null;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ document: doc }));
      return;
    }
    if (url.pathname === '/action/updateOne') {
      const col = String(body.collection || 'ss_bhajan');
      const filter = (body.filter as { entityId?: string }) || {};
      const setObj = ((body.update as { $set?: Record<string, unknown> })?.$set || {}) as Record<string, unknown>;
      const id = String(filter.entityId || setObj.entityId);
      store.set(`${col}:${id}`, {
        entityType: String(setObj.entityType || 'bhajan'),
        entityId: id,
        version: Number(setObj.version || 1),
        updatedAt: String(setObj.updatedAt || new Date().toISOString()),
        deletedAt: (setObj.deletedAt as string | null) ?? null,
        checksum: (setObj.checksum as string | null) ?? null,
        remoteRevision: String(setObj.remoteRevision || 'atlas_rev_1'),
        payload: (setObj.payload as Record<string, unknown>) || {},
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ upsertedId: id }));
      return;
    }

    // PostgREST routes (/ss_records)
    if (url.pathname === '/ss_records') {
      if (req.method === 'POST') {
        const key = `pg_${body.entity_type}:${body.entity_id}`;
        store.set(key, {
          entityType: String(body.entity_type),
          entityId: String(body.entity_id),
          version: Number(body.version || 1),
          updatedAt: String(body.updated_at || new Date().toISOString()),
          deletedAt: (body.deleted_at as string | null) ?? null,
          checksum: (body.checksum as string | null) ?? null,
          remoteRevision: String(body.remote_revision || 'pg_rev_1'),
          payload: (body.payload as Record<string, unknown>) || {},
        });
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([body]));
        return;
      }
      if (req.method === 'GET') {
        const eType = url.searchParams.get('entity_type')?.replace(/^eq\./, '') || '';
        const eId = url.searchParams.get('entity_id')?.replace(/^eq\./, '');
        const rows = Array.from(store.values())
          .filter((r) => (!eType || r.entityType === eType) && (!eId || r.entityId === eId))
          .map((r) => ({
            entity_type: r.entityType,
            entity_id: r.entityId,
            version: r.version,
            updated_at: r.updatedAt,
            deleted_at: r.deletedAt,
            checksum: r.checksum,
            remote_revision: r.remoteRevision,
            payload: r.payload,
          }));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(rows));
        return;
      }
    }

    res.writeHead(404).end();
  });

  return { server, store };
}

function createFakeDriveClient(): DriveClient & { binaryUploads: string[] } {
  const binaryUploads: string[] = [];
  let seq = 1;
  return {
    binaryUploads,
    async ensureFolderStructure() {
      return {
        root: 'drv-root',
        'pdfBooks.bhajanBooks': 'drv-pdf',
        'database.bhajans': 'drv-bhajan',
        'database.settings': 'drv-settings',
      };
    },
    async uploadJsonRecord({ fileName }) {
      return { id: `drv-json-${seq++}`, name: fileName, mimeType: 'application/json', headRevisionId: `r-${seq}` };
    },
    async uploadBinaryResumable({ fileName }) {
      binaryUploads.push(fileName);
      return { id: `drv-bin-${seq++}`, name: fileName, mimeType: 'application/pdf', headRevisionId: `r-${seq}` };
    },
    async downloadFileToLocal(_id, dest) {
      return dest;
    },
    async getFileMetadata(id) {
      return { id, name: 'meta', mimeType: 'application/json', headRevisionId: 'r-1' };
    },
    async downloadJsonFile<T>() {
      return {} as T;
    },
    async listFilesInFolder() {
      return [];
    },
    async searchFiles() {
      return [];
    },
    async renameOrMoveFile(id) {
      return { id, name: 'renamed', mimeType: 'application/json' };
    },
    async deleteFile() {
      return;
    },
    async listRevisions() {
      return [];
    },
    async downloadRevisionJson<T>() {
      return {} as T;
    },
    async refreshQuota() {
      return { limit: 1000, usage: 10 };
    },
  };
}

describe('Configurable Storage Backends (Individual SQLite, MongoDB, MySQL, Postgres & Google Drive Hybrids)', () => {
  let server: http.Server;
  let baseUrl = '';
  let remoteStore: Map<string, StoredRemoteRow>;

  beforeAll(async () => {
    const started = startTestBackendHttpServer();
    server = started.server;
    remoteStore = started.store;
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(async () => {
    remoteStore.clear();
    syncEngine.setRemoteDatabaseAdapter(null);
    resetDatabaseInitFlag();
    setDatabaseAdapter(await createSqlJsTestAdapter());
    await initializeDatabase();
  });

  test('Migration v2 upgrades an existing v1 SQLite database cleanly', async () => {
    resetDatabaseInitFlag();
    const rawAdapter = await createSqlJsTestAdapter();
    // Create pure v1 table without the new columns
    const v1SqlWithoutNewCols = SCHEMA_V1_SQL.replace(
      /media_storage_backend TEXT NOT NULL DEFAULT 'google_drive',\s*structured_database_backend TEXT NOT NULL DEFAULT 'google_drive_json',\s*remote_db_config_json TEXT NOT NULL DEFAULT '\{\}',\s*/,
      ''
    );
    await rawAdapter.execAsync(`
      CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
      ${v1SqlWithoutNewCols}
      INSERT INTO schema_migrations VALUES (1, 'initial_sur_sangrah_schema', '2026-01-01T00:00:00Z');
    `);
    setDatabaseAdapter(rawAdapter);
    await initializeDatabase();

    const s = await settingsRepo.getSettings();
    expect(s.mediaStorageBackend).toBe('google_drive');
    expect(s.structuredDatabaseBackend).toBe('google_drive_json');
  });

  test('Individual Local SQLite Only mode works completely offline without Google Drive or remote DB', async () => {
    await settingsRepo.updateSettings({
      mediaStorageBackend: 'local_only',
      structuredDatabaseBackend: 'local_sqlite_only',
    });

    const created = await bhajanRepo.create({
      title: 'લોકલ ડેટાબેઝ ભજન',
      gujaratiLyrics: 'માત્ર ફોનમાં જ સચવાયેલું ભજન',
    });
    expect((await bhajanRepo.getById(created.id))?.title).toBe('લોકલ ડેટાબેઝ ભજન');

    const res = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
    expect(res.executed).toBe(false);
    expect(res.reason).toContain('Individual Local SQLite');
  });

  test('MySQL mode: testConnection, push local Bhajan, and hydrate onto a fresh device', async () => {
    await secureBackendCredentials.saveMysqlAuthToken('mysql-secret-token');
    const settings = await settingsRepo.updateSettings({
      mediaStorageBackend: 'local_only',
      structuredDatabaseBackend: 'mysql',
      remoteDbConfigJson: JSON.stringify({
        ...DEFAULT_REMOTE_DB_CONFIG,
        mysqlEndpointUrl: baseUrl,
        mysqlDatabaseName: 'sur_sangrah_prod',
        mysqlTablePrefix: 'ss_',
      }),
    });

    const adapter = await createRemoteDatabaseAdapter(settings);
    expect(adapter).not.toBeNull();
    const health = await adapter!.testConnection();
    expect(health.ok).toBe(true);

    const created = await bhajanRepo.create({
      title: 'માયએસક્યુએલ ભજન',
      gujaratiLyrics: 'સંતવાણી શબ્દો',
      raagName: 'Yaman',
    });

    const pushRes = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
    expect(pushRes.executed).toBe(true);
    expect(pushRes.uploadedCount).toBeGreaterThanOrEqual(1);
    expect(remoteStore.has(`ss_bhajan:${created.id}`)).toBe(true);

    // Fresh install device configured with same MySQL endpoint pulls it back
    resetDatabaseInitFlag();
    setDatabaseAdapter(await createSqlJsTestAdapter());
    await initializeDatabase({ skipSeed: true });
    await settingsRepo.getSettings().catch(async () => {
      await initializeDatabase();
    });
    await settingsRepo.updateSettings({
      mediaStorageBackend: 'local_only',
      structuredDatabaseBackend: 'mysql',
      remoteDbConfigJson: JSON.stringify({
        ...DEFAULT_REMOTE_DB_CONFIG,
        mysqlEndpointUrl: baseUrl,
        mysqlDatabaseName: 'sur_sangrah_prod',
        mysqlTablePrefix: 'ss_',
      }),
    });

    const pullRes = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
    expect(pullRes.downloadedCount).toBeGreaterThanOrEqual(1);
    const hydrated = await bhajanRepo.getById(created.id);
    expect(hydrated?.title).toBe('માયએસક્યુએલ ભજન');
  });

  test('Hybrid Google Drive + MongoDB mode: PDF binary goes to Google Drive while records sync to MongoDB Atlas Data API', async () => {
    const fakeDrive = createFakeDriveClient();
    syncEngine.setDriveClient(fakeDrive);
    await syncRepo.upsertDriveAccount({
      id: 'drive-u1',
      email: 'singer@example.com',
      displayName: 'Singer',
      photoUrl: null,
      connectedAt: new Date().toISOString(),
      rootFolderId: 'drv-root',
      quotaLimitBytes: 10_000_000,
      quotaUsedBytes: 100,
      lastSyncedAt: null,
    });

    await secureBackendCredentials.saveMongoApiKey('mongo-atlas-key');
    const settings = await settingsRepo.updateSettings({
      mediaStorageBackend: 'google_drive',
      structuredDatabaseBackend: 'mongodb',
      remoteDbConfigJson: JSON.stringify({
        ...DEFAULT_REMOTE_DB_CONFIG,
        mongoMode: 'atlas_data_api',
        mongoEndpointUrl: baseUrl,
        mongoDataSource: 'Cluster0',
        mongoDatabaseName: 'sur_sangrah',
        mongoCollectionPrefix: 'ss_',
      }),
    });

    const adapter = await createRemoteDatabaseAdapter(settings);
    const health = await adapter!.testConnection();
    expect(health.ok).toBe(true);

    const pdf = await pdfRepo.createBook({
      title: 'Santvani Hybrid Book',
      fileName: 'santvani-hybrid.pdf',
      fileSizeBytes: 2048,
      localPath: '/local/santvani-hybrid.pdf',
    });
    const bhajan = await bhajanRepo.create({
      title: 'મોંગોડીબી + ડ્રાઇવ ભજન',
      raagName: 'Bhairavi',
    });

    const res = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
    expect(res.executed).toBe(true);
    expect(res.failedCount).toBe(0);
    expect(fakeDrive.binaryUploads).toContain('santvani-hybrid.pdf');
    expect(remoteStore.has(`ss_pdf_book:${pdf.id}`)).toBe(true);
    expect(remoteStore.has(`ss_bhajan:${bhajan.id}`)).toBe(true);
  });

  test('PostgreSQL PostgREST dialect connects, upserts, and lists records', async () => {
    await secureBackendCredentials.savePostgresAuthToken('pg-token');
    const settings = await settingsRepo.updateSettings({
      mediaStorageBackend: 'local_only',
      structuredDatabaseBackend: 'postgres_rest',
      remoteDbConfigJson: JSON.stringify({
        ...DEFAULT_REMOTE_DB_CONFIG,
        postgresDialect: 'postgrest',
        postgresEndpointUrl: baseUrl,
        postgresSchema: 'public',
      }),
    });

    const adapter = await createRemoteDatabaseAdapter(settings);
    expect((await adapter!.testConnection()).ok).toBe(true);

    const b = await bhajanRepo.create({ title: 'પોસ્ટગ્રેસ ભજન', raagName: 'Desh' });
    const res = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
    expect(res.executed).toBe(true);
    expect(res.uploadedCount).toBeGreaterThanOrEqual(1);

    const pulled = await adapter!.listRecords('bhajan');
    expect(pulled.some((r) => r.entityId === b.id)).toBe(true);
  });
});

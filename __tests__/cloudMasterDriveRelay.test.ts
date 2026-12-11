jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'standalone', appOwnership: null },
  ExecutionEnvironment: { Bare: 'bare', Standalone: 'standalone', StoreClient: 'storeClient' },
}));
jest.mock('expo-auth-session', () => ({
  makeRedirectUri: () => 'sursangrah://redirect',
  exchangeCodeAsync: jest.fn(),
}));
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
}));
jest.mock('expo-file-system', () => ({
  Paths: { document: '/tmp/docs', cache: '/tmp/cache' },
  Directory: class {},
  File: class {
    exists = false;
    delete() {}
  },
}));
const secureMem = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => secureMem.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    secureMem.set(k, v);
  }),
  deleteItemAsync: jest.fn(async (k: string) => {
    secureMem.delete(k);
  }),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => require('crypto').randomUUID(),
  digestStringAsync: async (_alg: string, input: string) =>
    require('crypto').createHash('sha256').update(input).digest('hex'),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));

import { setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, resetDatabaseInitFlag } from '@/db/migrations';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { googleDriveApi } from '@/services/googleDriveApi';
import { canUseCloudMasterDriveRelay, hasDirectDriveReadScope } from '@/services/googleDriveAuth';
import { SECURE_KEY_CLOUD_AUTH_TOKEN } from '@/services/storageBackends/centralCloudAdapter';
import { applyCentralGlobalSettings, useAuthStore } from '@/stores/useAuthStore';
import { setActiveUserContext } from '@/utils/activeUserContext';
import { setSecureItem } from '@/utils/secureStorage';
import { handleApiRequest } from '../worker/router';
import { resetWorkerSchemaFlag } from '../worker/schema';
import type { D1DatabaseLike, D1PreparedStatementLike, WorkerEnv } from '../worker/types';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

async function createD1TestDatabase(): Promise<D1DatabaseLike> {
  const adapter = await createSqlJsTestAdapter();
  const makeStmt = (sql: string, bound: unknown[] = []): D1PreparedStatementLike => ({
    bind: (...values: unknown[]) => makeStmt(sql, values),
    first: async <T = Record<string, unknown>>() => {
      const clean = bound.map((v) => (v === undefined ? null : (v as string | number | null)));
      return adapter.getFirstAsync<T>(sql, clean);
    },
    all: async <T = Record<string, unknown>>() => {
      const clean = bound.map((v) => (v === undefined ? null : (v as string | number | null)));
      const results = await adapter.getAllAsync<T>(sql, clean);
      return { results };
    },
    run: async () => {
      const clean = bound.map((v) => (v === undefined ? null : (v as string | number | null)));
      const trimmed = sql.trim().toUpperCase();
      if (trimmed.startsWith('CREATE ') || trimmed.startsWith('PRAGMA ')) {
        await adapter.execAsync(sql);
        return { success: true, meta: { changes: 0 } };
      }
      const res = await adapter.runAsync(sql, clean);
      return { success: true, meta: { changes: res.changes } };
    },
  });

  return {
    prepare: (query: string) => makeStmt(query, []),
    batch: async (stmts: D1PreparedStatementLike[]) => Promise.all(stmts.map((s) => s.run())),
  };
}

describe('Cloud-Wide Master Google Drive Connection & Relay', () => {
  const origFetch = globalThis.fetch;

  beforeEach(async () => {
    secureMem.clear();
    resetWorkerSchemaFlag();
    resetDatabaseInitFlag();
    const adapter = await createSqlJsTestAdapter();
    setDatabaseAdapter(adapter);
    await initializeDatabase();
    setActiveUserContext({ user: null });
    useAuthStore.setState({ user: null, token: null, globalSettings: null });
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  test('Admin connects Master Drive once in D1 -> Android/iOS/Web devices hydrate & stream files via Worker Relay without leaking tokens', async () => {
    const db = await createD1TestDatabase();
    const env: WorkerEnv = {
      DB: db,
      ADMIN_BOOTSTRAP_EMAIL: 'admin@sursangrah.test',
      ADMIN_BOOTSTRAP_USERNAME: 'adminmaster',
      ADMIN_BOOTSTRAP_PASSWORD: 'AdminPassword123',
      AUTH_TOKEN_SECRET: 'cloud-drive-master-test-secret-key-32-chars',
    };

    const callWorker = async (path: string, method = 'GET', token?: string, body?: unknown) => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await handleApiRequest(
        new Request(`https://sur-sangrah.example${path}`, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        }),
        env
      );
      return res;
    };

    // 1. Admin logs in and connects Master Google Drive + configures storage mode & root folder
    const adminLoginRes = await callWorker('/api/auth/login', 'POST', undefined, {
      identifier: 'adminmaster',
      password: 'AdminPassword123',
    });
    expect(adminLoginRes.status).toBe(200);
    const adminJson = (await adminLoginRes.json()) as { token: string };
    const adminToken = adminJson.token;

    const connectRes = await callWorker('/api/admin/drive/connect', 'POST', adminToken, {
      accessToken: 'ya29.secret_google_access_token_xyz',
      refreshToken: '1//secret_google_refresh_token_abc',
      expiresInSeconds: 3600,
      scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly',
      email: 'master@sursangrah.org',
      displayName: 'Sur Sangrah Studio Drive',
      rootFolderName: 'Sur Sangrah Cloud Root',
      rootFolderId: 'fld_root_001',
      quotaLimitBytes: 15_000_000_000,
      quotaUsedBytes: 2_500_000,
      folderMap: {
        root: 'fld_root_001',
        pdfBooks: 'fld_pdf_001',
        'posters.assets': 'fld_assets_001',
      },
    });
    expect(connectRes.status).toBe(200);
    const connectJson = (await connectRes.json()) as {
      ok: boolean;
      masterDrive: { connected: boolean; email: string; hasRefreshToken: boolean; hasDirectReadScope: boolean };
    };
    expect(connectJson.ok).toBe(true);
    expect(connectJson.masterDrive.connected).toBe(true);
    expect(connectJson.masterDrive.email).toBe('master@sursangrah.org');
    expect(connectJson.masterDrive.hasRefreshToken).toBe(true);
    expect(connectJson.masterDrive.hasDirectReadScope).toBe(true);
    expect(JSON.stringify(connectJson)).not.toContain('ya29.secret_google_access_token_xyz');
    expect(JSON.stringify(connectJson)).not.toContain('1//secret_google_refresh_token_abc');

    await callWorker('/api/admin/settings', 'PUT', adminToken, {
      defaultStorageMode: 'google_drive_plus_central_cloud',
    });
    await callWorker('/api/admin/drive/config', 'PATCH', adminToken, {
      rootFolderName: 'Sur Sangrah Cloud Root',
      driveAutoSyncEnabled: true,
      driveSyncWifiOnly: true,
    });

    // 2. End user registers & gets approved (say logging in on iPhone / Android / another browser)
    const regRes = await callWorker('/api/auth/register', 'POST', undefined, {
      email: 'mobileuser@test.local',
      username: 'mobileuser',
      displayName: 'iOS App User',
      password: 'UserPass@123',
    });
    const regJson = (await regRes.json()) as { user: { id: string } };
    await callWorker(`/api/admin/users/${regJson.user.id}`, 'PATCH', adminToken, { status: 'approved' });

    const userLoginRes = await callWorker('/api/auth/login', 'POST', undefined, {
      identifier: 'mobileuser',
      password: 'UserPass@123',
    });
    expect(userLoginRes.status).toBe(200);
    const userSession = (await userLoginRes.json()) as {
      token: string;
      user: Parameters<typeof applyCentralGlobalSettings>[1];
      globalSettings: NonNullable<Parameters<typeof applyCentralGlobalSettings>[0]>;
    };

    // Bootstrap & login carry Admin's Master Drive state + storage mode cleanly without any tokens
    expect(userSession.globalSettings.defaultStorageMode).toBe('google_drive_plus_central_cloud');
    expect(userSession.globalSettings.driveRootFolderName).toBe('Sur Sangrah Cloud Root');
    expect(userSession.globalSettings.driveSyncWifiOnly).toBe(true);
    expect(userSession.globalSettings.masterDrive?.connected).toBe(true);
    expect(userSession.globalSettings.masterDrive?.email).toBe('master@sursangrah.org');
    expect(JSON.stringify(userSession)).not.toContain('ya29.secret_google_access_token_xyz');

    // Hydrate local client (iOS/Android/Web) from cloud globalSettings
    const resolvedUser = userSession.user ?? null;
    await setSecureItem(SECURE_KEY_CLOUD_AUTH_TOKEN, userSession.token, 'session');
    setActiveUserContext({
      user: resolvedUser,
      globalSettings: userSession.globalSettings,
    });
    await applyCentralGlobalSettings(userSession.globalSettings, resolvedUser);

    const localAcc = await syncRepo.getDriveAccount();
    expect(localAcc?.id).toBe('master-cloud-drive');
    expect(localAcc?.email).toBe('master@sursangrah.org');
    const localSettings = await settingsRepo.getSettings();
    expect(localSettings.mediaStorageBackend).toBe('google_drive');
    expect(localSettings.structuredDatabaseBackend).toBe('central_cloud');
    expect(localSettings.driveRootFolderName).toBe('Sur Sangrah Cloud Root');
    expect(localSettings.syncWifiOnly).toBe(true);
    expect(await canUseCloudMasterDriveRelay()).toBe(true);
    expect(await hasDirectDriveReadScope()).toBe(true);

    // 3. Test Relay Proxy endpoints: approved user can list/search/read files, blocked from mutating Admin's Drive
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input.toString();
      if (urlStr.includes('/api/')) {
        const parsed = new URL(urlStr);
        return handleApiRequest(
          new Request(`https://sur-sangrah.example${parsed.pathname}${parsed.search}`, init),
          env
        );
      }
      // Assert Worker sent the decrypted Admin Google token to googleapis.com & URL has zero raw spaces (iOS safe)
      expect(urlStr).not.toMatch(/\s/);
      const hdrs = (init?.headers || {}) as Record<string, string>;
      expect(hdrs.Authorization).toBe('Bearer ya29.secret_google_access_token_xyz');
      if (urlStr.includes('/drive/v3/files?q=')) {
        return new Response(
          JSON.stringify({
            files: [
              { id: 'drv_bhajanyog_1', name: 'Bhajanyog Part 1.pdf', mimeType: 'application/pdf', size: '1024' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.includes('/drive/v3/files/drv_bhajanyog_1?alt=media')) {
        return new Response(JSON.stringify({ ok: true, title: 'Bhajanyog' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    const foundFiles = await googleDriveApi.searchFiles('Bhajanyog');
    expect(foundFiles.length).toBe(1);
    expect(foundFiles[0].id).toBe('drv_bhajanyog_1');

    // Verify .pdf search encodes URL cleanly and retries without orderBy if Drive returns HTTP 400
    let seenPdfOrderBy400 = false;
    const prevFetch = globalThis.fetch;
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = typeof input === 'string' ? input : input.toString();
      expect(u).not.toMatch(/\s/);
      if (u.includes('/drive/v3/files') && u.includes('orderBy=')) {
        seenPdfOrderBy400 = true;
        return new Response(JSON.stringify({ error: { message: 'Invalid orderBy field' } }), { status: 400 });
      }
      if (u.includes('/drive/v3/files') && !u.includes('orderBy=')) {
        return new Response(
          JSON.stringify({
            files: [{ id: 'drv_pdf_2', name: 'Santvani.pdf', mimeType: 'application/pdf', modifiedTime: '2026-12-10T10:00:00Z' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return prevFetch(input, init);
    }) as typeof fetch;

    const pdfFallbackRes = await googleDriveApi.searchFiles('.pdf');
    expect(seenPdfOrderBy400).toBe(true);
    expect(pdfFallbackRes[0].id).toBe('drv_pdf_2');
    globalThis.fetch = prevFetch;

    const folderMap = await googleDriveApi.ensureFolderStructure();
    expect(folderMap.pdfBooks).toBe('fld_pdf_001');

    const jsonDoc = await googleDriveApi.downloadJsonFile<{ ok: boolean; title: string }>('drv_bhajanyog_1');
    expect(jsonDoc.title).toBe('Bhajanyog');

    // End-user cannot mutate or wipe Admin Master Drive via relay
    const forbiddenDel = await callWorker('/api/cloud/drive/files/drv_bhajanyog_1', 'DELETE', userSession.token);
    expect(forbiddenDel.status).toBe(403);

    // 4. Admin disconnects Master Drive -> bootstrap clears connected state across devices
    const disconnRes = await callWorker('/api/admin/drive/disconnect', 'POST', adminToken);
    expect(disconnRes.status).toBe(200);
    const bootAfter = await callWorker('/api/bootstrap', 'GET');
    const bootJson = (await bootAfter.json()) as {
      globalSettings: { masterDrive: { connected: boolean } };
    };
    expect(bootJson.globalSettings.masterDrive.connected).toBe(false);
  });
});

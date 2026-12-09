jest.mock('react-native', () => ({
  Platform: { OS: 'web' },
}));

import { mapEntityTypeToModuleKey, resolveEffectivePermissions } from '@/config/accessControl';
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

async function callApi(
  env: WorkerEnv,
  path: string,
  options?: { method?: string; body?: unknown; token?: string }
): Promise<{ status: number; data: Record<string, unknown> }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options?.token) headers.Authorization = `Bearer ${options.token}`;
  const req = new Request(`https://sur-sangrah.test${path}`, {
    method: options?.method || 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handleApiRequest(req, env);
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

describe('Central Cloud D1 Backend, Admin Panel & Access Package RBAC', () => {
  beforeEach(() => {
    resetWorkerSchemaFlag();
  });

  test('Reports cloudConfigured=false gracefully when D1 binding is absent', async () => {
    const res = await callApi({}, '/api/bootstrap');
    expect(res.status).toBe(200);
    expect(res.data.cloudConfigured).toBe(false);
  });

  test('Bootstraps Admin, enforces registration approval, common settings & package/category RBAC', async () => {
    const db = await createD1TestDatabase();
    const env: WorkerEnv = {
      DB: db,
      ADMIN_BOOTSTRAP_EMAIL: 'admin@test.example',
      ADMIN_BOOTSTRAP_USERNAME: 'adminuser',
      ADMIN_BOOTSTRAP_PASSWORD: 'TestAdminPassword99',
      AUTH_TOKEN_SECRET: 'test-jwt-secret-key-minimum-32-chars-long',
    };

    // 1. Admin logs in using username (or email)
    const adminLogin = await callApi(env, '/api/auth/login', {
      method: 'POST',
      body: { identifier: 'adminuser', password: 'TestAdminPassword99' },
    });
    expect(adminLogin.status).toBe(200);
    const adminToken = String(adminLogin.data.token);
    expect((adminLogin.data.user as { role: string }).role).toBe('admin');

    // 2. End user self-registers -> starts in pending status
    const userReg = await callApi(env, '/api/auth/register', {
      method: 'POST',
      body: {
        username: 'bhakt1',
        email: 'bhakt1@test.example',
        displayName: 'Bhakt One',
        password: 'UserPass123',
        notes: 'Bhajan group member',
      },
    });
    expect(userReg.status).toBe(200);
    const userToken = String(userReg.data.token);
    const regUser = userReg.data.user as { id: string; status: string };
    expect(regUser.status).toBe('pending');

    // Pending user is blocked from data & admin APIs
    const blockedSync = await callApi(env, '/api/sync/pull', { token: userToken });
    expect(blockedSync.status).toBe(403);
    const blockedAdmin = await callApi(env, '/api/admin/users', { token: userToken });
    expect(blockedAdmin.status).toBe(403);

    // 3. Admin updates shared Common App Configuration
    const cfgSave = await callApi(env, '/api/admin/settings', {
      method: 'PUT',
      token: adminToken,
      body: {
        appName: 'Sur Sangrah Mandal',
        announcementBanner: 'Weekly Bhajan Sandhya at 8 PM',
        defaultAccentColor: 'indigo',
      },
    });
    expect(cfgSave.status).toBe(200);
    const bootRes = await callApi(env, '/api/bootstrap');
    expect((bootRes.data.globalSettings as { appName: string }).appName).toBe('Sur Sangrah Mandal');

    // 4. Admin creates a restricted Access Package (Bhajan only + cat_allowed only, read-only)
    const pkgRes = await callApi(env, '/api/admin/packages', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Prabhatiya Reader',
        description: 'Read-only access to Prabhatiya category Bhajans',
        modules: { bhajan_library: true, categories: true, music_library: false },
        allowedCategoryIds: ['cat_allowed'],
        capabilities: {
          canCreateEdit: false,
          canDelete: false,
          canExport: false,
          canViewMasterData: true,
          canEditMasterData: false,
        },
      },
    });
    expect(pkgRes.status).toBe(200);
    const pkgId = (pkgRes.data.package as { id: string }).id;

    // 5. Admin approves user & assigns the restricted Access Package
    const approveRes = await callApi(env, `/api/admin/users/${regUser.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'approved', packageId: pkgId },
    });
    expect(approveRes.status).toBe(200);
    expect((approveRes.data.user as { status: string }).status).toBe('approved');

    // Even an approved regular user cannot call Admin APIs
    const userTryAdmin = await callApi(env, '/api/admin/users', { token: userToken });
    expect(userTryAdmin.status).toBe(403);

    // 6. Admin pushes master records into Central Cloud D1
    const pushRes = await callApi(env, '/api/sync/push', {
      method: 'POST',
      token: adminToken,
      body: {
        records: [
          {
            entityType: 'bhajan',
            entityId: 'b_allowed',
            version: 1,
            updatedAt: '2026-12-09T10:00:00.000Z',
            deletedAt: null,
            payload: { id: 'b_allowed', title: 'Prabhatiya 1', categoryId: 'cat_allowed' },
          },
          {
            entityType: 'bhajan',
            entityId: 'b_restricted',
            version: 1,
            updatedAt: '2026-12-09T10:00:00.000Z',
            deletedAt: null,
            payload: { id: 'b_restricted', title: 'Private Bhajan', categoryId: 'cat_secret' },
          },
          {
            entityType: 'music_track',
            entityId: 'm_restricted',
            version: 1,
            updatedAt: '2026-12-09T10:00:00.000Z',
            deletedAt: null,
            payload: { id: 'm_restricted', title: 'Restricted Audio' },
          },
        ],
      },
    });
    expect(pushRes.status).toBe(200);
    expect(pushRes.data.accepted).toBe(3);

    // 7. Approved user pulls -> server enforces package modules & allowedCategoryIds
    const userPull = await callApi(env, '/api/sync/pull', { token: userToken });
    expect(userPull.status).toBe(200);
    const pulledRecords = userPull.data.records as { entityId: string }[];
    expect(pulledRecords.map((r) => r.entityId)).toEqual(['b_allowed']);

    // 8. Read-only user cannot push writes to restricted or read-only modules
    const userWriteAttempt = await callApi(env, '/api/sync/push', {
      method: 'POST',
      token: userToken,
      body: {
        records: [
          {
            entityType: 'bhajan',
            entityId: 'b_allowed',
            version: 2,
            updatedAt: '2026-12-09T11:00:00.000Z',
            deletedAt: null,
            payload: { id: 'b_allowed', title: 'Tampered', categoryId: 'cat_allowed' },
          },
        ],
      },
    });
    expect(userWriteAttempt.status).toBe(200);
    expect(userWriteAttempt.data.accepted).toBe(0);
    expect((userWriteAttempt.data.rejected as unknown[]).length).toBe(1);

    // 9. Client-side effective permission resolver aligns with server
    const meRes = await callApi(env, '/api/auth/me', { token: userToken });
    const perms = resolveEffectivePermissions(
      meRes.data.user as Parameters<typeof resolveEffectivePermissions>[0],
      meRes.data.accessPackage as Parameters<typeof resolveEffectivePermissions>[1]
    );
    expect(perms.modules.bhajan_library).toBe(true);
    expect(perms.modules.music_library).toBe(false);
    expect(perms.allowedCategoryIds).toEqual(['cat_allowed']);
    expect(mapEntityTypeToModuleKey('taal_kit_item')).toBe('taal_kit');

    // 10. DRM Read-Only + Taal Kit master module + Per-User Overrides
    const drmPush = await callApi(env, '/api/sync/push', {
      method: 'POST',
      token: adminToken,
      body: {
        records: [
          {
            entityType: 'taal_kit_item',
            entityId: 'tk_keherva_drm',
            version: 1,
            updatedAt: '2026-12-09T11:30:00.000Z',
            deletedAt: null,
            payload: {
              id: 'tk_keherva_drm',
              title: 'Master Keherva Loop',
              taalName: 'Kaharva',
              mediaType: 'audio',
              isDrmProtected: true,
            },
          },
          {
            entityType: 'pdf_book',
            entityId: 'pdf_drm_secret',
            version: 1,
            updatedAt: '2026-12-09T11:30:00.000Z',
            deletedAt: null,
            payload: {
              id: 'pdf_drm_secret',
              title: 'Exclusive DRM Book',
              isDrmProtected: true,
            },
          },
        ],
      },
    });
    expect(drmPush.status).toBe(200);
    expect(drmPush.data.accepted).toBe(2);

    // End user without taal_kit or canViewDrmContent cannot pull DRM Taal Kit
    const beforeOverridePull = await callApi(env, '/api/sync/pull', { token: userToken });
    expect((beforeOverridePull.data.records as { entityId: string }[]).map((r) => r.entityId)).toEqual(['b_allowed']);

    // Regular user cannot create/modify master Taal Kit records even if given override
    const userTaalWrite = await callApi(env, '/api/sync/push', {
      method: 'POST',
      token: userToken,
      body: {
        records: [
          {
            entityType: 'taal_kit_item',
            entityId: 'tk_illegal',
            version: 1,
            updatedAt: '2026-12-09T11:35:00.000Z',
            deletedAt: null,
            payload: { id: 'tk_illegal', title: 'Unauthorized Loop' },
          },
        ],
      },
    });
    expect(userTaalWrite.data.accepted).toBe(0);

    // Admin grants individual user override for taal_kit + DRM view without changing package
    const overrideRes = await callApi(env, `/api/admin/users/${regUser.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        customPermissions: {
          modules: { taal_kit: true },
          capabilities: { canViewDrmContent: true, canDownloadMedia: false },
        },
      },
    });
    expect(overrideRes.status).toBe(200);

    const meAfterOverride = await callApi(env, '/api/auth/me', { token: userToken });
    const permsAfter = resolveEffectivePermissions(
      meAfterOverride.data.user as Parameters<typeof resolveEffectivePermissions>[0],
      meAfterOverride.data.accessPackage as Parameters<typeof resolveEffectivePermissions>[1]
    );
    expect(permsAfter.modules.taal_kit).toBe(true);
    expect(permsAfter.capabilities.canViewDrmContent).toBe(true);
    expect(permsAfter.capabilities.canDownloadMedia).toBe(false);

    const afterOverridePull = await callApi(env, '/api/sync/pull', { token: userToken });
    expect((afterOverridePull.data.records as { entityId: string }[]).map((r) => r.entityId)).toEqual([
      'b_allowed',
      'tk_keherva_drm',
    ]);

    // 11. Admin can reset central database back to clean fresh defaults
    const resetRes = await callApi(env, '/api/admin/reset-database', {
      method: 'POST',
      token: adminToken,
      body: { clearUsers: false },
    });
    expect(resetRes.status).toBe(200);
    expect((resetRes.data.globalSettings as { appName: string }).appName).toBe('Sur Sangrah');
    const afterPull = await callApi(env, '/api/sync/pull', { token: adminToken });
    expect((afterPull.data.records as unknown[]).length).toBe(0);
  });
});

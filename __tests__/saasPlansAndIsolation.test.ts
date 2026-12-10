jest.mock('react-native', () => ({
  Platform: { OS: 'web' },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'storeClient', appOwnership: 'expo' },
  ExecutionEnvironment: { Bare: 'bare', Standalone: 'standalone', StoreClient: 'storeClient' },
}));
jest.mock('expo-auth-session', () => ({
  makeRedirectUri: ({ scheme }: { scheme?: string } = {}) => `${scheme || 'exp'}://127.0.0.1:8081`,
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
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => require('crypto').randomUUID(),
  digestStringAsync: async (_alg: string, input: string) =>
    require('crypto').createHash('sha256').update(input).digest('hex'),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));

import {
  computePlanExpiryIso,
  DEFAULT_ACCESS_PACKAGES,
  isUserPlanExpired,
  resolveEffectivePermissions,
} from '@/config/accessControl';
import { setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, resetDatabaseInitFlag } from '@/db/migrations';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { trashRepo } from '@/db/repositories/trashRepo';
import {
  buildOwnLocalBackupPayload,
  canUserDeleteRecord,
  getUserPlanSummary,
  isOwnContent,
} from '@/services/planEntitlements';
import type { AccessPackage, CloudUser } from '@/types/models';
import { setActiveUserContext } from '@/utils/activeUserContext';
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

function makePkg(id: string): AccessPackage {
  const found = DEFAULT_ACCESS_PACKAGES.find((p) => p.id === id)!;
  return {
    ...found,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeUser(overrides: Partial<CloudUser>): CloudUser {
  return {
    id: 'usr_1',
    username: 'singer1',
    email: 'singer1@test.local',
    displayName: 'Singer One',
    role: 'user',
    status: 'approved',
    packageId: 'pkg_free',
    customPermissionsJson: null,
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    approvedAt: '2026-01-01T00:00:00.000Z',
    approvedBy: 'admin',
    lastLoginAt: null,
    ...overrides,
  };
}

describe('SaaS Plan Durations, Feature Gating & Per-User Ownership Isolation', () => {
  beforeEach(async () => {
    resetWorkerSchemaFlag();
    resetDatabaseInitFlag();
    setActiveUserContext({ user: null, accessPackage: null });
    const adapter = await createSqlJsTestAdapter();
    setDatabaseAdapter(adapter);
    await initializeDatabase({ skipSeed: true });
  });

  test('Computes plan expiry dates for 1_month to lifetime and auto-downgrades expired paid users to pkg_free', () => {
    const start = '2026-01-15T10:00:00.000Z';
    expect(computePlanExpiryIso('1_month', start)).toBe('2026-02-15T10:00:00.000Z');
    expect(computePlanExpiryIso('1_year', start)).toBe('2027-01-15T10:00:00.000Z');
    expect(computePlanExpiryIso('lifetime', start)).toBeNull();

    const paidPkg = makePkg('pkg_performer');
    const freePkg = makePkg('pkg_free');

    const activePaidUser = makeUser({
      packageId: 'pkg_performer',
      planDuration: '1_year',
      planExpiresAt: '2099-01-01T00:00:00.000Z',
    });
    expect(isUserPlanExpired(activePaidUser)).toBe(false);
    const activePerms = resolveEffectivePermissions(activePaidUser, paidPkg, freePkg);
    const activeSummary = getUserPlanSummary(activePaidUser, paidPkg, activePerms);
    expect(activeSummary.isFreeMode).toBe(false);
    expect(activeSummary.canUseAi).toBe(true);
    expect(activeSummary.canUsePremiumTheme).toBe(true);
    expect(activeSummary.canUseCloudSync).toBe(true);

    const expiredPaidUser = makeUser({
      packageId: 'pkg_performer',
      planDuration: '1_month',
      planExpiresAt: '2020-01-01T00:00:00.000Z',
    });
    expect(isUserPlanExpired(expiredPaidUser)).toBe(true);
    const expiredPerms = resolveEffectivePermissions(expiredPaidUser, paidPkg, freePkg);
    expect(expiredPerms.capabilities.canUseAi).toBe(false);
    expect(expiredPerms.capabilities.canUsePremiumTheme).toBe(false);
    expect(expiredPerms.capabilities.canUseCloudSync).toBe(false);
    const expiredSummary = getUserPlanSummary(expiredPaidUser, paidPkg, expiredPerms);
    expect(expiredSummary.isFreeMode).toBe(true);
    expect(expiredSummary.isExpired).toBe(true);
  });

  test('Isolates user-created Bhajans with ownerUserId, blocks cross-user delete, scopes Trash & Free local backup', async () => {
    const freePkg = makePkg('pkg_free');
    const userA = makeUser({ id: 'usr_a', username: 'usera', packageId: 'pkg_free' });
    const userB = makeUser({ id: 'usr_b', username: 'userb', packageId: 'pkg_free' });
    const permsA = resolveEffectivePermissions(userA, freePkg, freePkg);
    const permsB = resolveEffectivePermissions(userB, freePkg, freePkg);

    setActiveUserContext({ user: userA, accessPackage: freePkg, effectivePermissions: permsA });
    const bhajanA = await bhajanRepo.create({
      title: 'User A Own Bhajan',
      entryType: 'bhajan',
      gujaratiLyrics: 'સંતવાણી...',
    });
    expect(bhajanA.ownerUserId).toBe('usr_a');
    expect(isOwnContent(userA, bhajanA.ownerUserId)).toBe(true);
    expect(isOwnContent(userB, bhajanA.ownerUserId)).toBe(false);

    // User B creates own bhajan, cannot delete User A's bhajan
    setActiveUserContext({ user: userB, accessPackage: freePkg, effectivePermissions: permsB });
    const bhajanB = await bhajanRepo.create({
      title: 'User B Own Bhajan',
      entryType: 'bhajan',
    });
    expect(canUserDeleteRecord(userB, bhajanA.ownerUserId, permsB)).toBe(false);
    await expect(bhajanRepo.softDelete(bhajanA.id)).rejects.toThrow(/only delete/i);

    // User B deletes only User B's bhajan -> Trash scopes strictly to User B
    await bhajanRepo.softDelete(bhajanB.id);
    const trashForB = await trashRepo.listAll('all');
    expect(trashForB.map((t) => t.id)).toEqual([bhajanB.id]);

    // Switching to User A sees 0 items in User A's personal trash, and personal backup contains ONLY Bhajan A
    setActiveUserContext({ user: userA, accessPackage: freePkg, effectivePermissions: permsA });
    const trashForA = await trashRepo.listAll('all');
    expect(trashForA.length).toBe(0);

    const backupA = await buildOwnLocalBackupPayload('usr_a');
    expect(backupA.totalRecords).toBe(1);
    expect((backupA.datasets.bhajans[0] as { id: string }).id).toBe(bhajanA.id);

    // Admin sees ALL deleted records across users and can restore
    const admin = makeUser({ id: 'usr_admin', username: 'admin', role: 'admin', packageId: 'pkg_full' });
    setActiveUserContext({ user: admin });
    const adminTrash = await trashRepo.listAll('all', { includeAllUsers: true });
    expect(adminTrash.map((t) => t.id)).toContain(bhajanB.id);
    await trashRepo.restoreItem('bhajan', bhajanB.id);
    const restoredB = await bhajanRepo.getById(bhajanB.id);
    expect(restoredB?.id).toBe(bhajanB.id);
  });

  test('Worker defaults new users to pkg_free, gates Cloud Sync until Paid Plan is assigned, and restores deleted D1 rows', async () => {
    const db = await createD1TestDatabase();
    const env: WorkerEnv = {
      DB: db,
      ADMIN_BOOTSTRAP_EMAIL: 'admin@saas.local',
      ADMIN_BOOTSTRAP_USERNAME: 'adminsaas',
      ADMIN_BOOTSTRAP_PASSWORD: 'AdminPassword123',
      AUTH_TOKEN_SECRET: 'test-saas-jwt-secret-key-minimum-32-chars',
    };

    const adminLogin = await callApi(env, '/api/auth/login', {
      method: 'POST',
      body: { identifier: 'adminsaas', password: 'AdminPassword123' },
    });
    const adminToken = String(adminLogin.data.token);

    // Disable approval requirement so user can log in immediately on Free tier
    await callApi(env, '/api/admin/settings', {
      method: 'PUT',
      token: adminToken,
      body: { requireAdminApproval: false },
    });

    const reg = await callApi(env, '/api/auth/register', {
      method: 'POST',
      body: {
        username: 'freetype',
        email: 'free@saas.local',
        displayName: 'Free User',
        password: 'FreePassword123',
      },
    });
    expect(reg.status).toBe(200);
    const regUser = reg.data.user as CloudUser;
    expect(regUser.packageId).toBe('pkg_free');
    const freeToken = String(reg.data.token);

    // Free Mode blocks Cloud Sync push
    const deniedSync = await callApi(env, '/api/sync/push', {
      method: 'POST',
      token: freeToken,
      body: {
        records: [
          {
            entityType: 'bhajan',
            entityId: 'bhajan_free_1',
            payload: { id: 'bhajan_free_1', title: 'Test' },
          },
        ],
      },
    });
    expect(deniedSync.status).toBe(403);

    // Admin upgrades user to Performer Paid Plan with 3_months duration
    const upgrade = await callApi(env, `/api/admin/users/${regUser.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { packageId: 'pkg_performer', planDuration: '3_months', allowCustomStorage: true },
    });
    expect(upgrade.status).toBe(200);
    const updatedUser = upgrade.data.user as CloudUser;
    expect(updatedUser.planDuration).toBe('3_months');
    expect(updatedUser.planExpiresAt).toBeTruthy();
    expect(updatedUser.allowCustomStorage).toBe(true);

    // Admin seeds a master record; paid user creates & then deletes ONLY their own record
    await callApi(env, '/api/sync/push', {
      method: 'POST',
      token: adminToken,
      body: {
        records: [
          {
            entityType: 'bhajan',
            entityId: 'bhajan_master_1',
            payload: { id: 'bhajan_master_1', title: 'Master Admin Bhajan' },
          },
        ],
      },
    });

    const createSync = await callApi(env, '/api/sync/push', {
      method: 'POST',
      token: freeToken,
      body: {
        records: [
          {
            entityType: 'bhajan',
            entityId: 'bhajan_paid_1',
            deletedAt: null,
            updatedAt: '2026-04-01T00:00:00.000Z',
            payload: { id: 'bhajan_paid_1', title: 'Paid Cloud Bhajan' },
          },
        ],
      },
    });
    expect(createSync.status).toBe(200);
    expect(createSync.data.accepted).toBe(1);

    // Paid user cannot delete master record, but CAN delete their own bhajan_paid_1
    const deleteSync = await callApi(env, '/api/sync/push', {
      method: 'POST',
      token: freeToken,
      body: {
        records: [
          {
            entityType: 'bhajan',
            entityId: 'bhajan_master_1',
            deletedAt: '2026-05-01T00:00:00.000Z',
            updatedAt: '2026-05-01T00:00:00.000Z',
            payload: { id: 'bhajan_master_1', title: 'Master Admin Bhajan' },
          },
          {
            entityType: 'bhajan',
            entityId: 'bhajan_paid_1',
            deletedAt: '2026-05-01T00:00:00.000Z',
            updatedAt: '2026-05-01T00:00:00.000Z',
            payload: { id: 'bhajan_paid_1', title: 'Paid Cloud Bhajan', ownerUserId: regUser.id },
          },
        ],
      },
    });
    expect(deleteSync.status).toBe(200);
    expect(deleteSync.data.accepted).toBe(1);
    expect((deleteSync.data.rejected as unknown[]).length).toBe(1);

    const trashedList = await callApi(env, '/api/admin/records?deletedOnly=1', { token: adminToken });
    expect((trashedList.data.records as unknown[]).length).toBe(1);

    const restoreRes = await callApi(env, '/api/admin/records/bhajan/bhajan_paid_1/restore', {
      method: 'POST',
      token: adminToken,
    });
    expect(restoreRes.status).toBe(200);
  });
});

import { DEFAULT_CLOUD_BASE_URL } from '@/config/appConfig';
import { getDatabase } from '@/db/client';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { SECURE_KEY_CLOUD_AUTH_TOKEN } from '@/services/storageBackends/centralCloudAdapter';
import type { RemoteRecordEnvelope } from '@/services/storageBackends/types';
import type {
  AccessPackage,
  AdminAboutDeveloperConfig,
  AdminIosDistributionConfig,
  CloudAppRelease,
  CloudAuthSession,
  CloudGlobalSettings,
  CloudMasterDriveStatus,
  CloudUser,
  EffectivePermissions,
  RecordEntityType,
  RemoteDatabaseConfig,
} from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { nowIso } from '@/utils/id';
import { deleteSecureItem, getSecureItem, setSecureItem } from '@/utils/secureStorage';

const SECURE_KEY_CLOUD_SESSION_CACHE = 'sur_sangrah_cloud_session_cache';

export interface CloudBootstrapResponse {
  ok: boolean;
  cloudConfigured: boolean;
  hasAdminBootstrapped: boolean;
  globalSettings: CloudGlobalSettings | null;
}

export interface AdminMasterStatsResponse {
  ok: boolean;
  recordCounts: { entity_type: string; active_count: number; trashed_count: number }[];
  userCounts: { status: string; count: number }[];
}

export interface AdminCloudRecordItem {
  entityType: RecordEntityType;
  entityId: string;
  categoryId: string | null;
  updatedByUserId?: string | null;
  isDeleted: boolean;
  deletedAt: string | null;
  updatedAt: string;
  payload: Record<string, unknown>;
}

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export async function resolveCloudApiBaseUrl(): Promise<string> {
  try {
    const settings = await settingsRepo.getSettings();
    const cfg = safeJsonParse<Partial<RemoteDatabaseConfig>>(settings.remoteDbConfigJson, {});
    if (cfg.centralCloudUrl && cfg.centralCloudUrl.trim()) {
      return stripTrailingSlash(cfg.centralCloudUrl);
    }
  } catch {
    // Fallback before DB ready or when unset
  }
  return stripTrailingSlash(DEFAULT_CLOUD_BASE_URL);
}

async function requestJson<T>(
  path: string,
  options?: {
    method?: string;
    body?: unknown;
    token?: string | null;
    baseUrl?: string;
  }
): Promise<T> {
  const baseUrl = stripTrailingSlash(options?.baseUrl || (await resolveCloudApiBaseUrl()));
  const token =
    options?.token !== undefined
      ? options.token
      : await getSecureItem(SECURE_KEY_CLOUD_AUTH_TOKEN, 'session');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: options?.method || 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Cloud request failed (HTTP ${res.status})`);
  }
  return data;
}

export async function saveCachedSession(session: CloudAuthSession | null): Promise<void> {
  if (!session) {
    await Promise.all([
      deleteSecureItem(SECURE_KEY_CLOUD_AUTH_TOKEN, 'session'),
      deleteSecureItem(SECURE_KEY_CLOUD_SESSION_CACHE, 'session'),
    ]);
    return;
  }
  await Promise.all([
    setSecureItem(SECURE_KEY_CLOUD_AUTH_TOKEN, session.token, 'session'),
    setSecureItem(SECURE_KEY_CLOUD_SESSION_CACHE, JSON.stringify(session), 'session'),
  ]);
}

export async function loadCachedSession(): Promise<CloudAuthSession | null> {
  try {
    const raw = await getSecureItem(SECURE_KEY_CLOUD_SESSION_CACHE, 'session');
    if (!raw) return null;
    return JSON.parse(raw) as CloudAuthSession;
  } catch {
    return null;
  }
}

export const cloudApi = {
  bootstrap(baseUrl?: string): Promise<CloudBootstrapResponse> {
    return requestJson<CloudBootstrapResponse>('/api/bootstrap', { token: null, baseUrl });
  },

  login(
    identifier: string,
    password: string,
    source: 'end_user_app' | 'admin_portal' = 'end_user_app'
  ): Promise<CloudAuthSession> {
    return requestJson<CloudAuthSession>('/api/auth/login', {
      method: 'POST',
      token: null,
      body: { identifier, password, source },
    });
  },

  register(params: {
    username: string;
    email: string;
    displayName: string;
    password: string;
    notes?: string;
  }): Promise<CloudAuthSession> {
    return requestJson<CloudAuthSession>('/api/auth/register', {
      method: 'POST',
      token: null,
      body: params,
    });
  },

  getMe(token?: string): Promise<{
    ok: boolean;
    user: CloudUser;
    accessPackage: AccessPackage | null;
    effectivePermissions: EffectivePermissions;
    globalSettings: CloudGlobalSettings;
  }> {
    return requestJson('/api/auth/me', { token });
  },

  // Admin APIs
  adminListUsers(status = 'all'): Promise<{ ok: boolean; users: CloudUser[] }> {
    return requestJson(`/api/admin/users?status=${encodeURIComponent(status)}`);
  },

  adminCreateUser(params: {
    username: string;
    email: string;
    displayName: string;
    password: string;
    role: CloudUser['role'];
    status: CloudUser['status'];
    packageId: string | null;
    planDuration?: CloudUser['planDuration'];
    planStartsAt?: string | null;
    planExpiresAt?: string | null;
    allowCustomStorage?: boolean;
    notes?: string;
  }): Promise<{ ok: boolean; user: CloudUser }> {
    return requestJson('/api/admin/users', { method: 'POST', body: params });
  },

  adminUpdateUser(
    userId: string,
    patch: {
      status?: CloudUser['status'];
      role?: CloudUser['role'];
      packageId?: string | null;
      planDuration?: CloudUser['planDuration'];
      planStartsAt?: string | null;
      planExpiresAt?: string | null;
      allowCustomStorage?: boolean;
      displayName?: string;
      notes?: string;
      customPermissionsJson?: string | null;
      newPassword?: string;
    }
  ): Promise<{ ok: boolean; user: CloudUser }> {
    return requestJson(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: patch,
    });
  },

  adminDeleteUser(userId: string): Promise<{ ok: boolean }> {
    return requestJson(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
  },

  adminListPackages(): Promise<{ ok: boolean; packages: AccessPackage[] }> {
    return requestJson('/api/admin/packages');
  },

  adminCreatePackage(pkg: Partial<AccessPackage>): Promise<{ ok: boolean; package: AccessPackage }> {
    return requestJson('/api/admin/packages', { method: 'POST', body: pkg });
  },

  adminUpdatePackage(
    packageId: string,
    pkg: Partial<AccessPackage>
  ): Promise<{ ok: boolean; package: AccessPackage }> {
    return requestJson(`/api/admin/packages/${encodeURIComponent(packageId)}`, {
      method: 'PUT',
      body: pkg,
    });
  },

  adminDeletePackage(packageId: string): Promise<{ ok: boolean }> {
    return requestJson(`/api/admin/packages/${encodeURIComponent(packageId)}`, {
      method: 'DELETE',
    });
  },

  adminUpdateGlobalSettings(
    patch: Partial<CloudGlobalSettings>
  ): Promise<{ ok: boolean; globalSettings: CloudGlobalSettings }> {
    return requestJson('/api/admin/settings', { method: 'PUT', body: patch });
  },

  adminGetDriveCapabilities(): Promise<{
    ok: boolean;
    serverOAuthConfigured: boolean;
    redirectUri: string;
    masterDrive: CloudMasterDriveStatus | null;
  }> {
    return requestJson('/api/admin/drive/capabilities');
  },

  adminGetDriveOAuthStartUrl(returnUrl: string): Promise<{
    ok: boolean;
    authUrl: string;
    redirectUri: string;
  }> {
    const qs = new URLSearchParams({ return_url: returnUrl });
    return requestJson(`/api/admin/drive/oauth/start?${qs.toString()}`);
  },

  adminConnectMasterDrive(payload: {
    accessToken?: string;
    refreshToken?: string | null;
    expiresInSeconds?: number;
    expiresAtMs?: number;
    scope?: string;
    email?: string;
    displayName?: string;
    photoUrl?: string | null;
    rootFolderId?: string | null;
    rootFolderName?: string;
    quotaLimitBytes?: number | null;
    quotaUsedBytes?: number | null;
    folderMap?: Record<string, string>;
  }): Promise<{ ok: boolean; masterDrive: CloudMasterDriveStatus | null }> {
    return requestJson('/api/admin/drive/connect', { method: 'POST', body: payload });
  },

  adminDisconnectMasterDrive(): Promise<{
    ok: boolean;
    masterDrive: CloudMasterDriveStatus | null;
  }> {
    return requestJson('/api/admin/drive/disconnect', { method: 'POST' });
  },

  adminUpdateMasterDriveConfig(patch: {
    rootFolderName?: string;
    rootFolderId?: string | null;
    folderMap?: Record<string, string>;
    lastSyncedAt?: string;
    driveAutoSyncEnabled?: boolean;
    driveSyncWifiOnly?: boolean;
    driveSyncOnMobileData?: boolean;
    driveSyncPaused?: boolean;
  }): Promise<{ ok: boolean; masterDrive: CloudMasterDriveStatus | null }> {
    return requestJson('/api/admin/drive/config', { method: 'PATCH', body: patch });
  },

  getCloudMasterDriveStatus(): Promise<{
    ok: boolean;
    masterDrive: CloudMasterDriveStatus | null;
  }> {
    return requestJson('/api/cloud/drive/status');
  },

  listPublicReleases(refresh = false): Promise<{
    ok: boolean;
    appName?: string;
    githubRepo: string;
    actionsUrl: string;
    releasesPageUrl: string;
    downloadPageUrl: string;
    altStoreSourceUrl?: string;
    aboutApp?: AdminAboutDeveloperConfig;
    iosDistribution?: AdminIosDistributionConfig;
    latest: CloudAppRelease | null;
    releases: CloudAppRelease[];
  }> {
    return requestJson(`/api/releases${refresh ? '?refresh=1' : ''}`);
  },

  checkAnisetteServer(url: string): Promise<{
    ok: boolean;
    reachable: boolean;
    status?: number;
    latencyMs?: number;
    url?: string;
    error?: string;
  }> {
    return requestJson(`/api/releases/anisette-check?url=${encodeURIComponent(url)}`, {
      token: null,
    });
  },

  adminListReleases(): Promise<{
    ok: boolean;
    githubRepo: string;
    actionsUrl: string;
    releasesPageUrl: string;
    releases: CloudAppRelease[];
  }> {
    return requestJson('/api/admin/releases');
  },

  adminSyncGithubReleases(): Promise<{
    ok: boolean;
    syncedCount: number;
    releases: CloudAppRelease[];
  }> {
    return requestJson('/api/admin/releases/sync-github', { method: 'POST' });
  },

  adminSaveRelease(release: Partial<CloudAppRelease> & { version: string }): Promise<{
    ok: boolean;
    releases: CloudAppRelease[];
    release: CloudAppRelease | null;
  }> {
    return requestJson('/api/admin/releases', { method: 'POST', body: release });
  },

  adminDeleteRelease(releaseId: string): Promise<{
    ok: boolean;
    releases: CloudAppRelease[];
  }> {
    return requestJson(`/api/admin/releases/${encodeURIComponent(releaseId)}`, {
      method: 'DELETE',
    });
  },

  adminGetMasterStats(): Promise<AdminMasterStatsResponse> {
    return requestJson('/api/admin/master-stats');
  },

  adminListRecords(options?: string | { entityType?: string; ownerUserId?: string; deletedOnly?: boolean }): Promise<{ ok: boolean; records: AdminCloudRecordItem[] }> {
    const opts = typeof options === 'string' ? { entityType: options } : options || {};
    const qs = new URLSearchParams();
    if (opts.entityType) qs.set('entityType', opts.entityType);
    if (opts.ownerUserId) qs.set('ownerUserId', opts.ownerUserId);
    if (opts.deletedOnly) qs.set('deletedOnly', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson(`/api/admin/records${suffix}`);
  },

  adminDeleteRecord(entityType: string, recordId: string): Promise<{ ok: boolean }> {
    return requestJson(
      `/api/admin/records/${encodeURIComponent(entityType)}/${encodeURIComponent(recordId)}`,
      { method: 'DELETE' }
    );
  },

  adminRestoreRecord(entityType: string, recordId: string): Promise<{ ok: boolean }> {
    return requestJson(
      `/api/admin/records/${encodeURIComponent(entityType)}/${encodeURIComponent(recordId)}/restore`,
      { method: 'POST' }
    );
  },

  adminResetDatabase(clearUsers = false): Promise<{
    ok: boolean;
    globalSettings: CloudGlobalSettings;
    clearedUsers: boolean;
  }> {
    return requestJson('/api/admin/reset-database', {
      method: 'POST',
      body: { clearUsers },
    });
  },

  syncPush(records: RemoteRecordEnvelope[]): Promise<{
    ok: boolean;
    accepted: number;
    rejected: { entityType: string; entityId: string; reason: string }[];
    revision: string;
  }> {
    return requestJson('/api/sync/push', { method: 'POST', body: { records } });
  },

  syncPull(entityType?: RecordEntityType, since?: string): Promise<{
    ok: boolean;
    records: RemoteRecordEnvelope[];
  }> {
    const qs = new URLSearchParams();
    if (entityType) qs.set('entityType', entityType);
    if (since) qs.set('since', since);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson(`/api/sync/pull${suffix}`);
  },
};

const MASTER_TABLES: { entityType: RecordEntityType; table: string }[] = [
  { entityType: 'category', table: 'categories' },
  { entityType: 'subcategory', table: 'subcategories' },
  { entityType: 'thaat', table: 'thaats' },
  { entityType: 'prahar', table: 'prahars' },
  { entityType: 'raag', table: 'raags' },
  { entityType: 'bhajan', table: 'bhajans' },
  { entityType: 'pdf_book', table: 'pdf_books' },
  { entityType: 'music_track', table: 'music_tracks' },
  { entityType: 'performance_list', table: 'performance_lists' },
  { entityType: 'performance_list_item', table: 'performance_list_items' },
  { entityType: 'event_booking', table: 'event_bookings' },
  { entityType: 'taal_kit_item', table: 'taal_kit_items' },
];

function rowToCamel(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    const camel = k.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
    out[camel] = v;
  }
  return out;
}

export async function pushAllLocalMasterDataToCloud(): Promise<{
  totalPushed: number;
  rejectedCount: number;
}> {
  const db = await getDatabase();
  const batch: RemoteRecordEnvelope[] = [];

  for (const { entityType, table } of MASTER_TABLES) {
    const rows = await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${table}`).catch(() => []);
    for (const raw of rows) {
      const id = String(raw.id || '');
      if (!id) continue;
      const camel = rowToCamel(raw);
      batch.push({
        entityType,
        entityId: id,
        version: Number(raw.version || 1),
        updatedAt: String(raw.updated_at || nowIso()),
        deletedAt: (raw.deleted_at as string | null) ?? null,
        checksum: (raw.checksum as string | null) ?? null,
        payload: camel,
      });
    }
  }

  let totalPushed = 0;
  let rejectedCount = 0;
  for (let i = 0; i < batch.length; i += 50) {
    const chunk = batch.slice(i, i + 50);
    const res = await cloudApi.syncPush(chunk);
    totalPushed += res.accepted;
    rejectedCount += res.rejected.length;
  }
  return { totalPushed, rejectedCount };
}

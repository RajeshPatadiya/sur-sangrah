import {
  computePlanExpiryIso,
  mapEntityTypeToModuleKey,
  PAID_PLAN_DEFAULT_HIGHLIGHTS,
  resolveEffectivePermissions,
} from '../src/config/accessControl';
import type {
  AccessPackage,
  AppModuleKey,
  CloudGlobalSettings,
  CloudUser,
  EffectivePermissions,
  RecordEntityType,
} from '../src/types/models';
import { generateId, hashPassword, signAuthToken, verifyAuthToken, verifyPassword } from './crypto';
import { getMasterDriveStatus, handleDriveRequest } from './drive';
import { handleNotionRequest } from './notion';
import { handleReleaseRequest } from './releases';
import { ensureBootstrapAdmin, ensureCloudSchema } from './schema';
import type { D1DatabaseLike, WorkerEnv } from './types';

interface RawPackageRow {
  id: string;
  name: string;
  description: string;
  modules_json: string;
  allowed_category_ids_json: string;
  can_create_edit: number;
  can_delete: number;
  can_export: number;
  can_download_media?: number;
  can_view_drm_content?: number;
  can_view_master_data: number;
  can_edit_master_data: number;
  can_use_ai?: number;
  can_use_premium_theme?: number;
  can_use_cloud_sync?: number;
  can_use_custom_storage?: number;
  is_free_plan?: number;
  max_local_items?: number | null;
  feature_highlights_json?: string;
  is_system: number;
  created_at: string;
  updated_at: string;
}

interface RawUserRow {
  id: string;
  username: string;
  email: string;
  display_name: string;
  password_hash: string;
  role: CloudUser['role'];
  status: CloudUser['status'];
  package_id: string | null;
  package_name?: string | null;
  plan_duration?: CloudUser['planDuration'];
  plan_starts_at?: string | null;
  plan_expires_at?: string | null;
  allow_custom_storage?: number;
  custom_permissions_json: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  approved_at: string | null;
  approved_by: string | null;
  last_login_at: string | null;
}

interface RawGlobalSettingsRow {
  id: string;
  app_name: string;
  announcement_banner: string;
  default_theme_mode: CloudGlobalSettings['defaultThemeMode'];
  default_accent_color: CloudGlobalSettings['defaultAccentColor'];
  default_gujarati_font: CloudGlobalSettings['defaultGujaratiFont'];
  default_font_scale: number;
  allow_self_registration: number;
  require_admin_approval: number;
  default_package_id: string;
  default_storage_mode: CloudGlobalSettings['defaultStorageMode'];
  maintenance_mode: number;
  allow_admin_self_login?: number;
  default_keep_screen_awake?: number;
  default_background_audio?: number;
  allow_per_user_custom_storage?: number;
  drive_root_folder_name?: string;
  drive_auto_sync_enabled?: number;
  drive_sync_wifi_only?: number;
  drive_sync_on_mobile_data?: number;
  drive_sync_paused?: number;
  paid_plan_feature_highlights_json?: string;
  free_plan_max_local_items?: number;
  custom_theme_json?: string;
  developer_config_json?: string;
  updated_at: string;
  updated_by: string | null;
}

interface RawCloudRecordRow {
  entity_type: RecordEntityType;
  record_id: string;
  payload_json: string;
  category_id: string | null;
  version: number;
  is_deleted: number;
  deleted_at: string | null;
  updated_at: string;
  checksum: string | null;
  updated_by_user_id: string | null;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapPackage(row: RawPackageRow): AccessPackage {
  const isFree = Boolean(row.is_free_plan || row.id === 'pkg_free');
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    modules: parseJsonSafe<Partial<Record<AppModuleKey, boolean>>>(row.modules_json, {}),
    allowedCategoryIds: parseJsonSafe<string[] | 'all'>(row.allowed_category_ids_json, 'all'),
    capabilities: {
      canCreateEdit: Boolean(row.can_create_edit),
      canDelete: Boolean(row.can_delete),
      canExport: Boolean(row.can_export),
      canDownloadMedia: Boolean(row.can_download_media),
      canViewDrmContent: row.can_view_drm_content !== 0,
      canViewMasterData: Boolean(row.can_view_master_data),
      canEditMasterData: Boolean(row.can_edit_master_data),
      canUseAi: Boolean(row.can_use_ai),
      canUsePremiumTheme: row.can_use_premium_theme !== undefined ? Boolean(row.can_use_premium_theme) : !isFree,
      canUseCloudSync: row.can_use_cloud_sync !== undefined ? Boolean(row.can_use_cloud_sync) : !isFree,
      canUseCustomStorage: Boolean(row.can_use_custom_storage),
    },
    isSystem: Boolean(row.is_system),
    isFreePlan: isFree,
    maxLocalItems: row.max_local_items ?? null,
    featureHighlights: parseJsonSafe<string[]>(row.feature_highlights_json, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapUser(row: RawUserRow): CloudUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    packageId: row.package_id,
    packageName: row.package_name ?? null,
    planDuration: row.plan_duration ?? null,
    planStartsAt: row.plan_starts_at ?? null,
    planExpiresAt: row.plan_expires_at ?? null,
    allowCustomStorage: Boolean(row.allow_custom_storage),
    customPermissionsJson: row.custom_permissions_json,
    notes: row.notes || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    approvedAt: row.approved_at,
    approvedBy: row.approved_by,
    lastLoginAt: row.last_login_at,
  };
}

function mapGlobalSettings(row: RawGlobalSettingsRow): CloudGlobalSettings {
  const highlights = parseJsonSafe<string[]>(row.paid_plan_feature_highlights_json, []);
  return {
    id: row.id,
    appName: row.app_name || 'Sur Sangrah',
    announcementBanner: row.announcement_banner || '',
    defaultThemeMode: row.default_theme_mode || 'system',
    defaultAccentColor: row.default_accent_color || 'saffron',
    defaultGujaratiFont: row.default_gujarati_font || 'noto_sans',
    defaultFontSizeScale: Number(row.default_font_scale || 1.0),
    allowSelfRegistration: Boolean(row.allow_self_registration),
    requireAdminApproval: Boolean(row.require_admin_approval),
    defaultPackageId: row.default_package_id || 'pkg_free',
    defaultStorageMode: row.default_storage_mode || 'central_cloud_only',
    maintenanceMode: Boolean(row.maintenance_mode),
    allowAdminSelfLogin: row.allow_admin_self_login !== 0,
    defaultKeepScreenAwake: row.default_keep_screen_awake !== 0,
    defaultBackgroundAudio: row.default_background_audio !== 0,
    allowPerUserCustomStorage: Boolean(row.allow_per_user_custom_storage),
    driveRootFolderName: row.drive_root_folder_name || 'Sur Sangrah',
    driveAutoSyncEnabled: row.drive_auto_sync_enabled !== 0,
    driveSyncWifiOnly: Boolean(row.drive_sync_wifi_only),
    driveSyncOnMobileData: row.drive_sync_on_mobile_data !== 0,
    driveSyncPaused: Boolean(row.drive_sync_paused),
    masterDrive: null,
    paidPlanFeatureHighlights: highlights.length ? highlights : PAID_PLAN_DEFAULT_HIGHLIGHTS,
    freePlanMaxLocalItems: Number(row.free_plan_max_local_items ?? 25),
    customThemeJson: row.custom_theme_json || '{}',
    developerConfigJson: row.developer_config_json || '{}',
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
  };
}

function resolveSigningSecret(env: WorkerEnv): string | null {
  const explicit = (env.AUTH_TOKEN_SECRET || '').trim();
  if (explicit) return explicit;
  const fallback = (env.ADMIN_BOOTSTRAP_PASSWORD || '').trim();
  return fallback ? `sursangrah:${fallback}` : null;
}

async function getGlobalSettings(db: D1DatabaseLike): Promise<CloudGlobalSettings> {
  const row = await db
    .prepare(`SELECT * FROM cloud_global_settings WHERE id = 'global' LIMIT 1`)
    .first<RawGlobalSettingsRow>();
  if (!row) {
    throw new Error('Global settings row missing');
  }
  const base = mapGlobalSettings(row);
  base.masterDrive = await getMasterDriveStatus(db);
  return base;
}

async function loadUserAuthContext(db: D1DatabaseLike, userId: string): Promise<{
  user: CloudUser;
  accessPackage: AccessPackage | null;
  effectivePermissions: EffectivePermissions;
} | null> {
  const uRow = await db
    .prepare(
      `SELECT u.*, p.name AS package_name
       FROM cloud_users u
       LEFT JOIN cloud_access_packages p ON p.id = u.package_id
       WHERE u.id = ? LIMIT 1`
    )
    .bind(userId)
    .first<RawUserRow>();
  if (!uRow) return null;

  const pkgRow = uRow.package_id
    ? await db
        .prepare(`SELECT * FROM cloud_access_packages WHERE id = ? LIMIT 1`)
        .bind(uRow.package_id)
        .first<RawPackageRow>()
    : null;

  const freePkgRow = await db
    .prepare(`SELECT * FROM cloud_access_packages WHERE is_free_plan = 1 OR id = 'pkg_free' LIMIT 1`)
    .first<RawPackageRow>();

  const user = mapUser(uRow);
  const accessPackage = pkgRow ? mapPackage(pkgRow) : null;
  const fallbackFreePkg = freePkgRow ? mapPackage(freePkgRow) : null;
  const effectivePermissions = resolveEffectivePermissions(user, accessPackage, fallbackFreePkg);
  return { user, accessPackage, effectivePermissions };
}

async function authenticateRequest(request: Request, db: D1DatabaseLike, env: WorkerEnv) {
  const secret = resolveSigningSecret(env);
  if (!secret) {
    return { error: json({ error: 'AUTH_TOKEN_SECRET is not configured on Worker.' }, 503) };
  }
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return { error: json({ error: 'Missing Authorization Bearer token.' }, 401) };
  }
  const verified = await verifyAuthToken(token, secret);
  if (!verified) {
    return { error: json({ error: 'Session expired or invalid token.' }, 401) };
  }
  const ctx = await loadUserAuthContext(db, verified.sub);
  if (!ctx) {
    return { error: json({ error: 'User account not found.' }, 401) };
  }
  return { ctx };
}

function canUserAccessEntityRead(
  ctx: { user: CloudUser; effectivePermissions: EffectivePermissions },
  entityType: RecordEntityType,
  categoryId: string | null,
  payloadJson?: string,
  rowUpdatedByUserId?: string | null
): boolean {
  if (ctx.user.role === 'admin') return true;

  // Owner always sees their own uploaded/created records
  const parsed = payloadJson ? parseJsonSafe<{ isDrmProtected?: boolean; ownerUserId?: string | null }>(payloadJson, {}) : {};
  const ownerId = parsed.ownerUserId ?? rowUpdatedByUserId ?? null;
  if (ownerId && ownerId === ctx.user.id) {
    return true;
  }

  if (!ctx.effectivePermissions.capabilities.canViewMasterData) return false;
  const mod = mapEntityTypeToModuleKey(entityType);
  if (mod && !ctx.effectivePermissions.modules[mod]) return false;

  if (parsed.isDrmProtected && !ctx.effectivePermissions.capabilities.canViewDrmContent) {
    return false;
  }

  // Personal user-created entities (if tagged with another user's ownerUserId and not marked shared/admin master) remain private to that user!
  if (
    ownerId &&
    ownerId !== ctx.user.id &&
    (entityType === 'event_booking' ||
      entityType === 'performance_list' ||
      entityType === 'performance_list_item' ||
      entityType === 'poster' ||
      entityType === 'playlist' ||
      entityType === 'favorite' ||
      entityType === 'favorite_group')
  ) {
    return false;
  }

  const allowedCats = ctx.effectivePermissions.allowedCategoryIds;
  if (allowedCats !== 'all' && categoryId) {
    return allowedCats.includes(categoryId);
  }
  return true;
}

function canUserWriteEntity(
  ctx: { user: CloudUser; effectivePermissions: EffectivePermissions },
  entityType: RecordEntityType,
  categoryId: string | null,
  isDelete: boolean,
  existingOwnerId?: string | null
): boolean {
  if (ctx.user.role === 'admin') return true;
  // End-user cannot edit or delete master/other-user records unless they own the record or hold canEditMasterData
  if (existingOwnerId && existingOwnerId !== ctx.user.id && !ctx.effectivePermissions.capabilities.canEditMasterData) {
    return false;
  }
  if (!existingOwnerId && isDelete && !ctx.effectivePermissions.capabilities.canEditMasterData) {
    return false;
  }
  const mod = mapEntityTypeToModuleKey(entityType);
  if (mod && !ctx.effectivePermissions.modules[mod]) return false;
  if (
    (entityType === 'settings' || entityType === 'taal_kit_item' || entityType === 'raag' || entityType === 'prahar' || entityType === 'thaat' || entityType === 'poster_asset') &&
    !ctx.effectivePermissions.capabilities.canEditMasterData
  ) {
    return false;
  }
  if (isDelete && !ctx.effectivePermissions.capabilities.canDelete) return false;
  if (!isDelete && !ctx.effectivePermissions.capabilities.canCreateEdit) return false;

  const allowedCats = ctx.effectivePermissions.allowedCategoryIds;
  if (allowedCats !== 'all' && categoryId) {
    return allowedCats.includes(categoryId);
  }
  return true;
}

export async function handleApiRequest(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');

  if (path === '/api/health') {
    return json({ ok: true, cloudConfigured: Boolean(env.DB), timestamp: new Date().toISOString() });
  }

  if (!env.DB) {
    if (path === '/api/bootstrap') {
      return json({
        ok: true,
        cloudConfigured: false,
        hasAdminBootstrapped: false,
        globalSettings: null,
      });
    }
    return json(
      {
        error: 'Cloudflare D1 database binding "DB" is not configured yet.',
        cloudConfigured: false,
      },
      503
    );
  }

  const db = env.DB;
  await ensureCloudSchema(db);
  const hasAdmin = await ensureBootstrapAdmin(db, env);

  // Public bootstrap endpoint
  if (request.method === 'GET' && path === '/api/bootstrap') {
    const globalSettings = await getGlobalSettings(db);
    return json({
      ok: true,
      cloudConfigured: true,
      hasAdminBootstrapped: hasAdmin,
      globalSettings,
    });
  }

  // Official Notion API Integration Endpoints (OAuth, Internal Token, Discovery, Blocks, Data Sources, Webhooks)
  if (path.startsWith('/api/notion')) {
    const notionResponse = await handleNotionRequest({
      request,
      env,
      db,
      path,
      signingSecret: resolveSigningSecret(env),
      authenticate: () => authenticateRequest(request, db, env),
    });
    if (notionResponse) return notionResponse;
  }

  // Master Google Drive Cloud Connection & Authenticated Relay Proxy (Admin Setup -> All Clients)
  if (path.startsWith('/api/admin/drive') || path.startsWith('/api/cloud/drive')) {
    const driveResponse = await handleDriveRequest({
      request,
      env,
      db,
      path,
      signingSecret: resolveSigningSecret(env),
      authenticate: () => authenticateRequest(request, db, env),
    });
    if (driveResponse) return driveResponse;
  }

  // App Version & Build Releases Registry (/api/releases* + /api/admin/releases*)
  if (path.startsWith('/api/releases') || path.startsWith('/api/admin/releases')) {
    const relResponse = await handleReleaseRequest({
      request,
      db,
      path,
      authenticate: () => authenticateRequest(request, db, env),
    });
    if (relResponse) return relResponse;
  }

  // User Registration
  if (request.method === 'POST' && path === '/api/auth/register') {
    const body = (await request.json().catch(() => ({}))) as {
      username?: string;
      email?: string;
      displayName?: string;
      password?: string;
      notes?: string;
    };
    const globalSettings = await getGlobalSettings(db);
    if (!globalSettings.allowSelfRegistration) {
      return json({ error: 'Self-registration is currently disabled by Admin.' }, 403);
    }

    const username = (body.username || '').trim().toLowerCase();
    const email = (body.email || '').trim().toLowerCase();
    const displayName = (body.displayName || body.username || '').trim();
    const password = body.password || '';

    if (!username || username.length < 3 || !/^[a-z0-9_.-]+$/.test(username)) {
      return json({ error: 'Username must be at least 3 characters (letters, numbers, _, ., -).' }, 400);
    }
    if (!email || !email.includes('@')) {
      return json({ error: 'Valid email address is required.' }, 400);
    }
    if (password.length < 6) {
      return json({ error: 'Password must be at least 6 characters.' }, 400);
    }

    const existing = await db
      .prepare(`SELECT id FROM cloud_users WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`)
      .bind(username, email)
      .first<{ id: string }>();
    if (existing) {
      return json({ error: 'Username or email is already registered.' }, 409);
    }

    const secret = resolveSigningSecret(env);
    if (!secret) {
      return json({ error: 'Server AUTH_TOKEN_SECRET / ADMIN_BOOTSTRAP_PASSWORD is not configured.' }, 503);
    }

    const now = new Date().toISOString();
    const userId = generateId('usr');
    const hash = await hashPassword(password);
    const status = globalSettings.requireAdminApproval ? 'pending' : 'approved';
    await db
      .prepare(
        `INSERT INTO cloud_users (
          id, username, email, display_name, password_hash, role, status,
          package_id, plan_duration, plan_starts_at, plan_expires_at, allow_custom_storage,
          custom_permissions_json, notes, created_at, updated_at, approved_at, approved_by
        ) VALUES (?, ?, ?, ?, ?, 'user', ?, ?, 'lifetime', ?, NULL, 0, NULL, ?, ?, ?, ?, ?)`
      )
      .bind(
        userId,
        username,
        email,
        displayName,
        hash,
        status,
        globalSettings.defaultPackageId || 'pkg_free',
        now,
        (body.notes || '').trim(),
        now,
        now,
        status === 'approved' ? now : null,
        status === 'approved' ? 'auto' : null
      )
      .run();

    const ctx = await loadUserAuthContext(db, userId);
    if (!ctx) return json({ error: 'Registration failed' }, 500);
    const token = await signAuthToken({ sub: userId, role: ctx.user.role }, secret);
    return json({
      ok: true,
      token,
      user: ctx.user,
      accessPackage: ctx.accessPackage,
      effectivePermissions: ctx.effectivePermissions,
      globalSettings,
    });
  }

  // User / Admin Login
  if (request.method === 'POST' && path === '/api/auth/login') {
    const body = (await request.json().catch(() => ({}))) as {
      identifier?: string;
      password?: string;
      source?: 'end_user_app' | 'admin_portal';
    };
    const identifier = (body.identifier || '').trim().toLowerCase();
    const password = body.password || '';
    if (!identifier || !password) {
      return json({ error: 'Username/email and password are required.' }, 400);
    }

    const uRow = await db
      .prepare(
        `SELECT * FROM cloud_users WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`
      )
      .bind(identifier, identifier)
      .first<RawUserRow>();
    if (!uRow) {
      return json({ error: 'Invalid username/email or password.' }, 401);
    }

    const valid = await verifyPassword(password, uRow.password_hash);
    if (!valid) {
      return json({ error: 'Invalid username/email or password.' }, 401);
    }

    if (uRow.role === 'admin' && body.source === 'end_user_app') {
      const gsCheck = await getGlobalSettings(db);
      if (gsCheck.allowAdminSelfLogin === false) {
        return json(
          {
            error:
              'Admin login inside the End-User App is disabled by Master Admin settings. Please sign in using the dedicated Master Admin Portal (/admin-portal).',
          },
          403
        );
      }
    }

    const secret = resolveSigningSecret(env);
    if (!secret) {
      return json({ error: 'Server AUTH_TOKEN_SECRET is not configured.' }, 503);
    }

    const now = new Date().toISOString();
    await db
      .prepare(`UPDATE cloud_users SET last_login_at = ?, updated_at = ? WHERE id = ?`)
      .bind(now, now, uRow.id)
      .run();

    const ctx = await loadUserAuthContext(db, uRow.id);
    if (!ctx) return json({ error: 'Account missing.' }, 404);
    const globalSettings = await getGlobalSettings(db);
    const token = await signAuthToken({ sub: ctx.user.id, role: ctx.user.role }, secret);
    return json({
      ok: true,
      token,
      user: ctx.user,
      accessPackage: ctx.accessPackage,
      effectivePermissions: ctx.effectivePermissions,
      globalSettings,
    });
  }

  // Authenticated routes below
  const authResult = await authenticateRequest(request, db, env);
  if ('error' in authResult || !authResult.ctx) {
    return authResult.error ?? json({ error: 'Unauthorized' }, 401);
  }
  const { ctx } = authResult;

  if (request.method === 'GET' && path === '/api/auth/me') {
    const globalSettings = await getGlobalSettings(db);
    return json({
      ok: true,
      user: ctx.user,
      accessPackage: ctx.accessPackage,
      effectivePermissions: ctx.effectivePermissions,
      globalSettings,
    });
  }

  // Require approved account for all sync & data routes
  if (ctx.user.status !== 'approved') {
    return json(
      {
        error:
          ctx.user.status === 'pending'
            ? 'Your account is pending Admin approval.'
            : `Your account is ${ctx.user.status}. Contact Administrator.`,
        status: ctx.user.status,
      },
      403
    );
  }

  // Sync routes (shared central database across Web / Android / iOS)
  if (path.startsWith('/api/sync/')) {
    if (ctx.user.role !== 'admin' && ctx.effectivePermissions.capabilities.canUseCloudSync === false) {
      return json(
        { error: 'Cloud Sync requires an active Paid Plan. Your account is currently in Free Local Mode.' },
        403
      );
    }

    if (request.method === 'POST' && path === '/api/sync/push') {
      const body = (await request.json().catch(() => ({}))) as {
        records?: {
          entityType: RecordEntityType;
          entityId: string;
          version?: number;
          updatedAt?: string;
          deletedAt?: string | null;
          checksum?: string | null;
          payload?: Record<string, unknown>;
        }[];
      };
      const records = Array.isArray(body.records) ? body.records : [];
      let accepted = 0;
      const rejected: { entityType: string; entityId: string; reason: string }[] = [];
      const now = new Date().toISOString();

      for (const rec of records) {
        if (!rec.entityType || !rec.entityId) continue;
        const catId =
          typeof rec.payload?.categoryId === 'string' ? rec.payload.categoryId : null;
        const isDelete = Boolean(rec.deletedAt);
        const existingRec = await db
          .prepare(`SELECT updated_by_user_id, payload_json FROM cloud_records WHERE entity_type = ? AND record_id = ? LIMIT 1`)
          .bind(rec.entityType, rec.entityId)
          .first<{ updated_by_user_id: string | null; payload_json: string }>();
        const existingParsed = existingRec
          ? parseJsonSafe<{ ownerUserId?: string | null }>(existingRec.payload_json, {})
          : {};
        const existingOwnerId = existingParsed.ownerUserId ?? existingRec?.updated_by_user_id ?? null;

        if (!canUserWriteEntity(ctx, rec.entityType, catId, isDelete, existingOwnerId)) {
          rejected.push({
            entityType: rec.entityType,
            entityId: rec.entityId,
            reason: 'Access package or content ownership does not permit this write or delete.',
          });
          continue;
        }
        const safePayload: Record<string, unknown> = { ...(rec.payload || {}) };
        if (ctx.user.role !== 'admin' && !safePayload.ownerUserId) {
          safePayload.ownerUserId = existingOwnerId || ctx.user.id;
        }
        await db
          .prepare(
            `INSERT INTO cloud_records (
              entity_type, record_id, payload_json, category_id, version,
              is_deleted, deleted_at, updated_at, checksum, updated_by_user_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(entity_type, record_id) DO UPDATE SET
              payload_json = excluded.payload_json,
              category_id = excluded.category_id,
              version = excluded.version,
              is_deleted = excluded.is_deleted,
              deleted_at = excluded.deleted_at,
              updated_at = excluded.updated_at,
              checksum = excluded.checksum,
              updated_by_user_id = excluded.updated_by_user_id
            WHERE excluded.updated_at >= cloud_records.updated_at`
          )
          .bind(
            rec.entityType,
            rec.entityId,
            JSON.stringify(safePayload),
            catId,
            rec.version ?? 1,
            isDelete ? 1 : 0,
            rec.deletedAt ?? null,
            rec.updatedAt || now,
            rec.checksum ?? null,
            existingOwnerId || ctx.user.id
          )
          .run();
        accepted += 1;
      }

      return json({ ok: true, accepted, rejected, revision: `d1_${now}` });
    }

    if (request.method === 'GET' && path === '/api/sync/pull') {
      const entityType = url.searchParams.get('entityType') as RecordEntityType | null;
      const since = url.searchParams.get('since') || '';

      let rows: RawCloudRecordRow[] = [];
      if (entityType && since) {
        rows = (
          await db
            .prepare(
              `SELECT * FROM cloud_records WHERE entity_type = ? AND updated_at > ? ORDER BY updated_at ASC LIMIT 1000`
            )
            .bind(entityType, since)
            .all<RawCloudRecordRow>()
        ).results;
      } else if (entityType) {
        rows = (
          await db
            .prepare(
              `SELECT * FROM cloud_records WHERE entity_type = ? ORDER BY updated_at ASC LIMIT 1000`
            )
            .bind(entityType)
            .all<RawCloudRecordRow>()
        ).results;
      } else if (since) {
        rows = (
          await db
            .prepare(
              `SELECT * FROM cloud_records WHERE updated_at > ? ORDER BY updated_at ASC LIMIT 2000`
            )
            .bind(since)
            .all<RawCloudRecordRow>()
        ).results;
      } else {
        rows = (
          await db
            .prepare(`SELECT * FROM cloud_records ORDER BY updated_at ASC LIMIT 2000`)
            .all<RawCloudRecordRow>()
        ).results;
      }

      const records = rows
        .filter((r) => canUserAccessEntityRead(ctx, r.entity_type, r.category_id, r.payload_json, r.updated_by_user_id))
        .map((r) => ({
          entityType: r.entity_type,
          entityId: r.record_id,
          version: r.version,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at,
          checksum: r.checksum,
          payload: parseJsonSafe<Record<string, unknown>>(r.payload_json, {}),
          remoteId: `${r.entity_type}:${r.record_id}`,
          remoteRevision: `d1_v${r.version}_${r.updated_at}`,
        }));

      return json({ ok: true, records });
    }

    if (request.method === 'GET' && path === '/api/sync/record') {
      const entityType = url.searchParams.get('entityType') as RecordEntityType | null;
      const entityId = url.searchParams.get('entityId');
      if (!entityType || !entityId) {
        return json({ error: 'entityType and entityId are required.' }, 400);
      }
      const r = await db
        .prepare(`SELECT * FROM cloud_records WHERE entity_type = ? AND record_id = ? LIMIT 1`)
        .bind(entityType, entityId)
        .first<RawCloudRecordRow>();
      if (!r || !canUserAccessEntityRead(ctx, r.entity_type, r.category_id, r.payload_json, r.updated_by_user_id)) {
        return json({ ok: true, record: null }, 404);
      }
      return json({
        ok: true,
        record: {
          entityType: r.entity_type,
          entityId: r.record_id,
          version: r.version,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at,
          checksum: r.checksum,
          payload: parseJsonSafe<Record<string, unknown>>(r.payload_json, {}),
          remoteId: `${r.entity_type}:${r.record_id}`,
          remoteRevision: `d1_v${r.version}_${r.updated_at}`,
        },
      });
    }
  }

  // Admin Control Panel APIs
  if (path.startsWith('/api/admin/')) {
    if (ctx.user.role !== 'admin') {
      return json({ error: 'Administrator privileges required.' }, 403);
    }

    if (request.method === 'GET' && path === '/api/admin/users') {
      const statusFilter = url.searchParams.get('status');
      const query = statusFilter && statusFilter !== 'all'
        ? db
            .prepare(
              `SELECT u.*, p.name AS package_name
               FROM cloud_users u
               LEFT JOIN cloud_access_packages p ON p.id = u.package_id
               WHERE u.status = ?
               ORDER BY u.created_at DESC`
            )
            .bind(statusFilter)
        : db.prepare(
            `SELECT u.*, p.name AS package_name
             FROM cloud_users u
             LEFT JOIN cloud_access_packages p ON p.id = u.package_id
             ORDER BY CASE u.status WHEN 'pending' THEN 0 ELSE 1 END, u.created_at DESC`
          );
      const { results } = await query.all<RawUserRow>();
      return json({ ok: true, users: results.map(mapUser) });
    }

    if (request.method === 'POST' && path === '/api/admin/users') {
      const body = (await request.json().catch(() => ({}))) as {
        username?: string;
        email?: string;
        displayName?: string;
        password?: string;
        role?: CloudUser['role'];
        status?: CloudUser['status'];
        packageId?: string | null;
        planDuration?: CloudUser['planDuration'];
        planStartsAt?: string | null;
        planExpiresAt?: string | null;
        allowCustomStorage?: boolean;
        notes?: string;
      };
      const username = (body.username || '').trim().toLowerCase();
      const email = (body.email || '').trim().toLowerCase();
      const password = body.password || '';
      if (!username || !email || password.length < 6) {
        return json({ error: 'Username, valid email, and password (6+ chars) are required.' }, 400);
      }
      const dup = await db
        .prepare(`SELECT id FROM cloud_users WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`)
        .bind(username, email)
        .first<{ id: string }>();
      if (dup) {
        return json({ error: 'Username or email already exists.' }, 409);
      }

      const now = new Date().toISOString();
      const id = generateId('usr');
      const status = body.status || 'approved';
      const role = body.role || 'user';
      const hash = await hashPassword(password);
      const startsAt = body.planStartsAt || now;
      const duration = body.planDuration || (role === 'admin' ? 'lifetime' : '1_year');
      const expiresAt =
        body.planExpiresAt !== undefined
          ? body.planExpiresAt
          : computePlanExpiryIso(duration, startsAt);
      await db
        .prepare(
          `INSERT INTO cloud_users (
            id, username, email, display_name, password_hash, role, status,
            package_id, plan_duration, plan_starts_at, plan_expires_at, allow_custom_storage,
            custom_permissions_json, notes, created_at, updated_at, approved_at, approved_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          username,
          email,
          (body.displayName || username).trim(),
          hash,
          role,
          status,
          body.packageId ?? (role === 'admin' ? 'pkg_full' : 'pkg_free'),
          duration,
          startsAt,
          expiresAt,
          body.allowCustomStorage ? 1 : 0,
          (body.notes || '').trim(),
          now,
          now,
          status === 'approved' ? now : null,
          status === 'approved' ? ctx.user.id : null
        )
        .run();

      const created = await loadUserAuthContext(db, id);
      return json({ ok: true, user: created?.user ?? null });
    }

    const userMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
    if (userMatch) {
      const targetId = decodeURIComponent(userMatch[1]);
      if (request.method === 'PATCH') {
        const body = (await request.json().catch(() => ({}))) as {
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
          customPermissions?: Record<string, unknown> | null;
          newPassword?: string;
        };
        const existing = await db
          .prepare(`SELECT * FROM cloud_users WHERE id = ? LIMIT 1`)
          .bind(targetId)
          .first<RawUserRow>();
        if (!existing) return json({ error: 'User not found.' }, 404);

        const now = new Date().toISOString();
        const nextStatus = body.status ?? existing.status;
        const nextRole = body.role ?? existing.role;
        const nextPackage = body.packageId !== undefined ? body.packageId : existing.package_id;
        const nextDuration =
          body.planDuration !== undefined
            ? body.planDuration
            : (existing.plan_duration as CloudUser['planDuration']) ?? null;
        const nextStartsAt =
          body.planStartsAt !== undefined
            ? body.planStartsAt
            : body.planDuration !== undefined
              ? now
              : existing.plan_starts_at ?? null;
        const nextExpiresAt =
          body.planExpiresAt !== undefined
            ? body.planExpiresAt
            : body.planDuration !== undefined
              ? computePlanExpiryIso(nextDuration, nextStartsAt || now)
              : existing.plan_expires_at ?? null;
        const nextAllowCustomStorage =
          body.allowCustomStorage !== undefined
            ? body.allowCustomStorage
              ? 1
              : 0
            : existing.allow_custom_storage ?? 0;
        const nextHash =
          body.newPassword && body.newPassword.length >= 6
            ? await hashPassword(body.newPassword)
            : existing.password_hash;

        await db
          .prepare(
            `UPDATE cloud_users SET
              status = ?, role = ?, package_id = ?, plan_duration = ?, plan_starts_at = ?,
              plan_expires_at = ?, allow_custom_storage = ?, display_name = ?, notes = ?,
              custom_permissions_json = ?, password_hash = ?,
              approved_at = CASE WHEN ? = 'approved' AND approved_at IS NULL THEN ? ELSE approved_at END,
              approved_by = CASE WHEN ? = 'approved' AND approved_by IS NULL THEN ? ELSE approved_by END,
              updated_at = ?
            WHERE id = ?`
          )
          .bind(
            nextStatus,
            nextRole,
            nextPackage,
            nextDuration,
            nextStartsAt,
            nextExpiresAt,
            nextAllowCustomStorage,
            body.displayName?.trim() || existing.display_name,
            body.notes !== undefined ? body.notes : existing.notes,
            body.customPermissionsJson !== undefined
              ? body.customPermissionsJson
              : body.customPermissions !== undefined
                ? body.customPermissions === null
                  ? null
                  : JSON.stringify(body.customPermissions)
                : existing.custom_permissions_json,
            nextHash,
            nextStatus,
            now,
            nextStatus,
            ctx.user.id,
            now,
            targetId
          )
          .run();

        const updated = await loadUserAuthContext(db, targetId);
        return json({ ok: true, user: updated?.user ?? null });
      }

      if (request.method === 'DELETE') {
        if (targetId === ctx.user.id) {
          return json({ error: 'You cannot delete your currently signed-in admin account.' }, 400);
        }
        await db.prepare(`DELETE FROM cloud_users WHERE id = ?`).bind(targetId).run();
        return json({ ok: true });
      }
    }

    if (request.method === 'GET' && path === '/api/admin/packages') {
      const { results } = await db
        .prepare(`SELECT * FROM cloud_access_packages ORDER BY is_system DESC, name ASC`)
        .all<RawPackageRow>();
      return json({ ok: true, packages: results.map(mapPackage) });
    }

    if (request.method === 'POST' && path === '/api/admin/packages') {
      const body = (await request.json().catch(() => ({}))) as Partial<AccessPackage>;
      if (!body.name?.trim()) {
        return json({ error: 'Package name is required.' }, 400);
      }
      const now = new Date().toISOString();
      const id = body.id?.trim() || generateId('pkg');
      const isFree = Boolean(body.isFreePlan || id === 'pkg_free');
      const caps = body.capabilities || {
        canCreateEdit: true,
        canDelete: false,
        canExport: false,
        canDownloadMedia: false,
        canViewDrmContent: true,
        canViewMasterData: true,
        canEditMasterData: false,
        canUseAi: !isFree,
        canUsePremiumTheme: !isFree,
        canUseCloudSync: !isFree,
        canUseCustomStorage: false,
      };
      const allowAi = caps.canUseAi ?? false;
      const allowPremiumTheme = caps.canUsePremiumTheme ?? !isFree;
      const allowCloudSync = caps.canUseCloudSync ?? !isFree;
      const allowCustomStorage = caps.canUseCustomStorage ?? false;
      await db
        .prepare(
          `INSERT INTO cloud_access_packages (
            id, name, description, modules_json, allowed_category_ids_json,
            can_create_edit, can_delete, can_export, can_download_media, can_view_drm_content,
            can_view_master_data, can_edit_master_data, can_use_ai, can_use_premium_theme,
            can_use_cloud_sync, can_use_custom_storage, is_free_plan, max_local_items,
            feature_highlights_json, is_system, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
        )
        .bind(
          id,
          body.name.trim(),
          (body.description || '').trim(),
          JSON.stringify(body.modules || {}),
          JSON.stringify(body.allowedCategoryIds ?? 'all'),
          caps.canCreateEdit ? 1 : 0,
          caps.canDelete ? 1 : 0,
          caps.canExport ? 1 : 0,
          caps.canDownloadMedia ? 1 : 0,
          caps.canViewDrmContent !== false ? 1 : 0,
          caps.canViewMasterData !== false ? 1 : 0,
          caps.canEditMasterData ? 1 : 0,
          allowAi ? 1 : 0,
          allowPremiumTheme ? 1 : 0,
          allowCloudSync ? 1 : 0,
          allowCustomStorage ? 1 : 0,
          isFree ? 1 : 0,
          body.maxLocalItems ?? null,
          JSON.stringify(Array.isArray(body.featureHighlights) ? body.featureHighlights : []),
          now,
          now
        )
        .run();
      const row = await db
        .prepare(`SELECT * FROM cloud_access_packages WHERE id = ?`)
        .bind(id)
        .first<RawPackageRow>();
      return json({ ok: true, package: row ? mapPackage(row) : null });
    }

    const pkgMatch = path.match(/^\/api\/admin\/packages\/([^/]+)$/);
    if (pkgMatch) {
      const pkgId = decodeURIComponent(pkgMatch[1]);
      if (request.method === 'PUT') {
        const existing = await db
          .prepare(`SELECT * FROM cloud_access_packages WHERE id = ? LIMIT 1`)
          .bind(pkgId)
          .first<RawPackageRow>();
        if (!existing) return json({ error: 'Access package not found.' }, 404);

        const body = (await request.json().catch(() => ({}))) as Partial<AccessPackage>;
        const now = new Date().toISOString();
        const existingPkg = mapPackage(existing);
        const caps = body.capabilities || existingPkg.capabilities;
        const nextIsFree =
          body.isFreePlan !== undefined ? Boolean(body.isFreePlan) : Boolean(existingPkg.isFreePlan);
        const nextAllowAi = caps.canUseAi ?? existingPkg.capabilities.canUseAi ?? false;
        const nextAllowPremiumTheme =
          caps.canUsePremiumTheme ?? existingPkg.capabilities.canUsePremiumTheme ?? !nextIsFree;
        const nextAllowCloudSync =
          caps.canUseCloudSync ?? existingPkg.capabilities.canUseCloudSync ?? !nextIsFree;
        const nextAllowCustomStorage =
          caps.canUseCustomStorage ?? existingPkg.capabilities.canUseCustomStorage ?? false;
        await db
          .prepare(
            `UPDATE cloud_access_packages SET
              name = ?, description = ?, modules_json = ?, allowed_category_ids_json = ?,
              can_create_edit = ?, can_delete = ?, can_export = ?,
              can_download_media = ?, can_view_drm_content = ?,
              can_view_master_data = ?, can_edit_master_data = ?,
              can_use_ai = ?, can_use_premium_theme = ?, can_use_cloud_sync = ?,
              can_use_custom_storage = ?, is_free_plan = ?, max_local_items = ?,
              feature_highlights_json = ?, updated_at = ?
            WHERE id = ?`
          )
          .bind(
            body.name?.trim() || existing.name,
            body.description !== undefined ? body.description.trim() : existing.description,
            body.modules ? JSON.stringify(body.modules) : existing.modules_json,
            body.allowedCategoryIds !== undefined
              ? JSON.stringify(body.allowedCategoryIds)
              : existing.allowed_category_ids_json,
            caps.canCreateEdit ? 1 : 0,
            caps.canDelete ? 1 : 0,
            caps.canExport ? 1 : 0,
            caps.canDownloadMedia ? 1 : 0,
            caps.canViewDrmContent !== false ? 1 : 0,
            caps.canViewMasterData ? 1 : 0,
            caps.canEditMasterData ? 1 : 0,
            nextAllowAi ? 1 : 0,
            nextAllowPremiumTheme ? 1 : 0,
            nextAllowCloudSync ? 1 : 0,
            nextAllowCustomStorage ? 1 : 0,
            nextIsFree ? 1 : 0,
            body.maxLocalItems !== undefined ? body.maxLocalItems : (existing.max_local_items ?? null),
            body.featureHighlights !== undefined
              ? JSON.stringify(body.featureHighlights)
              : (existing.feature_highlights_json ?? '[]'),
            now,
            pkgId
          )
          .run();

        const updated = await db
          .prepare(`SELECT * FROM cloud_access_packages WHERE id = ?`)
          .bind(pkgId)
          .first<RawPackageRow>();
        return json({ ok: true, package: updated ? mapPackage(updated) : null });
      }

      if (request.method === 'DELETE') {
        const existing = await db
          .prepare(`SELECT is_system FROM cloud_access_packages WHERE id = ? LIMIT 1`)
          .bind(pkgId)
          .first<{ is_system: number }>();
        if (!existing) return json({ error: 'Package not found.' }, 404);
        if (existing.is_system) {
          return json({ error: 'System default packages cannot be deleted (you may edit them).' }, 400);
        }
        await db
          .prepare(`UPDATE cloud_users SET package_id = 'pkg_free' WHERE package_id = ?`)
          .bind(pkgId)
          .run();
        await db.prepare(`DELETE FROM cloud_access_packages WHERE id = ?`).bind(pkgId).run();
        return json({ ok: true });
      }
    }

    if (request.method === 'PUT' && path === '/api/admin/settings') {
      const body = (await request.json().catch(() => ({}))) as Partial<CloudGlobalSettings>;
      const current = await getGlobalSettings(db);
      const now = new Date().toISOString();
      await db
        .prepare(
          `UPDATE cloud_global_settings SET
            app_name = ?, announcement_banner = ?, default_theme_mode = ?,
            default_accent_color = ?, default_gujarati_font = ?, default_font_scale = ?,
            allow_self_registration = ?, require_admin_approval = ?,
            default_package_id = ?, default_storage_mode = ?, maintenance_mode = ?,
            allow_admin_self_login = ?, default_keep_screen_awake = ?,
            default_background_audio = ?, allow_per_user_custom_storage = ?,
            drive_root_folder_name = ?, drive_auto_sync_enabled = ?,
            drive_sync_wifi_only = ?, drive_sync_on_mobile_data = ?, drive_sync_paused = ?,
            paid_plan_feature_highlights_json = ?, free_plan_max_local_items = ?,
            custom_theme_json = ?, developer_config_json = ?,
            updated_at = ?, updated_by = ?
          WHERE id = 'global'`
        )
        .bind(
          body.appName?.trim() || current.appName,
          body.announcementBanner !== undefined
            ? body.announcementBanner.trim()
            : current.announcementBanner,
          body.defaultThemeMode || current.defaultThemeMode,
          body.defaultAccentColor || current.defaultAccentColor,
          body.defaultGujaratiFont || current.defaultGujaratiFont,
          Number(body.defaultFontSizeScale ?? current.defaultFontSizeScale),
          (body.allowSelfRegistration ?? current.allowSelfRegistration) ? 1 : 0,
          (body.requireAdminApproval ?? current.requireAdminApproval) ? 1 : 0,
          body.defaultPackageId || current.defaultPackageId,
          body.defaultStorageMode || current.defaultStorageMode,
          (body.maintenanceMode ?? current.maintenanceMode) ? 1 : 0,
          (body.allowAdminSelfLogin ?? current.allowAdminSelfLogin ?? true) ? 1 : 0,
          (body.defaultKeepScreenAwake ?? current.defaultKeepScreenAwake ?? true) ? 1 : 0,
          (body.defaultBackgroundAudio ?? current.defaultBackgroundAudio ?? true) ? 1 : 0,
          (body.allowPerUserCustomStorage ?? current.allowPerUserCustomStorage ?? false) ? 1 : 0,
          (body.driveRootFolderName || current.driveRootFolderName || 'Sur Sangrah').trim() || 'Sur Sangrah',
          (body.driveAutoSyncEnabled ?? current.driveAutoSyncEnabled ?? true) ? 1 : 0,
          (body.driveSyncWifiOnly ?? current.driveSyncWifiOnly ?? false) ? 1 : 0,
          (body.driveSyncOnMobileData ?? current.driveSyncOnMobileData ?? true) ? 1 : 0,
          (body.driveSyncPaused ?? current.driveSyncPaused ?? false) ? 1 : 0,
          body.paidPlanFeatureHighlights !== undefined
            ? JSON.stringify(body.paidPlanFeatureHighlights)
            : JSON.stringify(current.paidPlanFeatureHighlights ?? []),
          Number(body.freePlanMaxLocalItems ?? current.freePlanMaxLocalItems ?? 25),
          body.customThemeJson !== undefined ? body.customThemeJson : current.customThemeJson || '{}',
          body.developerConfigJson !== undefined
            ? body.developerConfigJson
            : current.developerConfigJson || '{}',
          now,
          ctx.user.id
        )
        .run();

      return json({ ok: true, globalSettings: await getGlobalSettings(db) });
    }

    if (request.method === 'GET' && path === '/api/admin/master-stats') {
      const { results: recordCounts } = await db
        .prepare(
          `SELECT entity_type, SUM(CASE WHEN is_deleted = 0 THEN 1 ELSE 0 END) AS active_count,
                  SUM(CASE WHEN is_deleted = 1 THEN 1 ELSE 0 END) AS trashed_count
           FROM cloud_records
           GROUP BY entity_type
           ORDER BY entity_type ASC`
        )
        .all<{ entity_type: string; active_count: number; trashed_count: number }>();

      const { results: userCounts } = await db
        .prepare(`SELECT status, COUNT(*) AS count FROM cloud_users GROUP BY status`)
        .all<{ status: string; count: number }>();

      return json({ ok: true, recordCounts, userCounts });
    }

    if (request.method === 'GET' && path === '/api/admin/records') {
      const entityType = url.searchParams.get('entityType');
      const ownerUserId = url.searchParams.get('ownerUserId');
      const deletedOnly = url.searchParams.get('deletedOnly') === '1';

      const whereClauses: string[] = [];
      const bindings: unknown[] = [];
      if (entityType) {
        whereClauses.push(`entity_type = ?`);
        bindings.push(entityType);
      }
      if (ownerUserId) {
        whereClauses.push(`updated_by_user_id = ?`);
        bindings.push(ownerUserId);
      }
      if (deletedOnly) {
        whereClauses.push(`is_deleted = 1`);
      }
      const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';
      const stmt = db.prepare(`SELECT * FROM cloud_records ${whereSql} ORDER BY updated_at DESC LIMIT 200`);
      const { results } = bindings.length
        ? await stmt.bind(...bindings).all<RawCloudRecordRow>()
        : await stmt.all<RawCloudRecordRow>();

      return json({
        ok: true,
        records: results.map((r) => ({
          entityType: r.entity_type,
          entityId: r.record_id,
          categoryId: r.category_id,
          updatedByUserId: r.updated_by_user_id,
          isDeleted: Boolean(r.is_deleted),
          deletedAt: r.deleted_at,
          updatedAt: r.updated_at,
          payload: parseJsonSafe<Record<string, unknown>>(r.payload_json, {}),
        })),
      });
    }

    const recordRestoreMatch = path.match(/^\/api\/admin\/records\/([^/]+)\/([^/]+)\/restore$/);
    if (request.method === 'POST' && recordRestoreMatch) {
      const entityType = decodeURIComponent(recordRestoreMatch[1]);
      const recordId = decodeURIComponent(recordRestoreMatch[2]);
      const now = new Date().toISOString();
      await db
        .prepare(
          `UPDATE cloud_records SET is_deleted = 0, deleted_at = NULL, updated_at = ?, version = version + 1 WHERE entity_type = ? AND record_id = ?`
        )
        .bind(now, entityType, recordId)
        .run();
      return json({ ok: true });
    }

    const recordDelMatch = path.match(/^\/api\/admin\/records\/([^/]+)\/([^/]+)$/);
    if (request.method === 'DELETE' && recordDelMatch) {
      const entityType = decodeURIComponent(recordDelMatch[1]);
      const recordId = decodeURIComponent(recordDelMatch[2]);
      await db
        .prepare(`DELETE FROM cloud_records WHERE entity_type = ? AND record_id = ?`)
        .bind(entityType, recordId)
        .run();
      return json({ ok: true });
    }

    if (request.method === 'POST' && path === '/api/admin/reset-database') {
      const body = (await request.json().catch(() => ({}))) as {
        clearUsers?: boolean;
      };
      await db.prepare(`DELETE FROM cloud_records`).run();
      if (body.clearUsers) {
        await db.prepare(`DELETE FROM cloud_users WHERE id != ?`).bind(ctx.user.id).run();
      }
      const now = new Date().toISOString();
      await db
        .prepare(
          `UPDATE cloud_global_settings SET
            app_name = 'Sur Sangrah',
            announcement_banner = '',
            default_theme_mode = 'system',
            default_accent_color = 'saffron',
            default_gujarati_font = 'noto_sans',
            default_font_scale = 1.0,
            allow_self_registration = 1,
            require_admin_approval = 1,
            default_package_id = 'pkg_free',
            default_storage_mode = 'central_cloud_only',
            maintenance_mode = 0,
            updated_at = ?,
            updated_by = ?
          WHERE id = 'global'`
        )
        .bind(now, ctx.user.id)
        .run();

      return json({
        ok: true,
        globalSettings: await getGlobalSettings(db),
        clearedUsers: Boolean(body.clearUsers),
      });
    }
  }

  return json({ error: `Unknown API route: ${path}` }, 404);
}

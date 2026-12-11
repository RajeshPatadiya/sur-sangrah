import { DEFAULT_ACCESS_PACKAGES } from '../src/config/accessControl';
import { hashPassword } from './crypto';
import type { D1DatabaseLike, WorkerEnv } from './types';

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS cloud_access_packages (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    modules_json TEXT NOT NULL DEFAULT '{}',
    allowed_category_ids_json TEXT NOT NULL DEFAULT '"all"',
    can_create_edit INTEGER NOT NULL DEFAULT 1,
    can_delete INTEGER NOT NULL DEFAULT 0,
    can_export INTEGER NOT NULL DEFAULT 1,
    can_download_media INTEGER NOT NULL DEFAULT 0,
    can_view_drm_content INTEGER NOT NULL DEFAULT 1,
    can_view_master_data INTEGER NOT NULL DEFAULT 1,
    can_edit_master_data INTEGER NOT NULL DEFAULT 0,
    is_system INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS cloud_users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    status TEXT NOT NULL DEFAULT 'pending',
    package_id TEXT,
    custom_permissions_json TEXT,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    approved_at TEXT,
    approved_by TEXT,
    last_login_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS cloud_global_settings (
    id TEXT PRIMARY KEY,
    app_name TEXT NOT NULL DEFAULT 'Sur Sangrah',
    announcement_banner TEXT NOT NULL DEFAULT '',
    default_theme_mode TEXT NOT NULL DEFAULT 'system',
    default_accent_color TEXT NOT NULL DEFAULT 'saffron',
    default_gujarati_font TEXT NOT NULL DEFAULT 'noto_sans',
    default_font_scale REAL NOT NULL DEFAULT 1.0,
    allow_self_registration INTEGER NOT NULL DEFAULT 1,
    require_admin_approval INTEGER NOT NULL DEFAULT 1,
    default_package_id TEXT NOT NULL DEFAULT 'pkg_reader',
    default_storage_mode TEXT NOT NULL DEFAULT 'central_cloud_only',
    maintenance_mode INTEGER NOT NULL DEFAULT 0,
    allow_admin_self_login INTEGER NOT NULL DEFAULT 1,
    default_keep_screen_awake INTEGER NOT NULL DEFAULT 1,
    default_background_audio INTEGER NOT NULL DEFAULT 1,
    custom_theme_json TEXT NOT NULL DEFAULT '{}',
    developer_config_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    updated_by TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS cloud_records (
    entity_type TEXT NOT NULL,
    record_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    category_id TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    is_deleted INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT,
    updated_at TEXT NOT NULL,
    checksum TEXT,
    updated_by_user_id TEXT,
    PRIMARY KEY (entity_type, record_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cloud_records_entity_updated ON cloud_records(entity_type, updated_at)`,
  `CREATE INDEX IF NOT EXISTS idx_cloud_users_status ON cloud_users(status)`,
  `CREATE TABLE IF NOT EXISTS cloud_notion_connections (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    auth_type TEXT NOT NULL DEFAULT 'internal',
    workspace_id TEXT NOT NULL,
    workspace_name TEXT NOT NULL,
    workspace_icon TEXT,
    bot_id TEXT,
    owner_label TEXT NOT NULL DEFAULT '',
    scopes_json TEXT NOT NULL DEFAULT '[]',
    encrypted_token TEXT NOT NULL,
    encrypted_refresh_token TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    last_validated_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS cloud_notion_workspaces (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    name TEXT NOT NULL,
    icon TEXT,
    api_version TEXT NOT NULL DEFAULT '2025-09-03',
    page_count INTEGER NOT NULL DEFAULT 0,
    database_count INTEGER NOT NULL DEFAULT 0,
    last_discovered_at TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS cloud_notion_webhook_events (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    entity_id TEXT,
    api_version TEXT NOT NULL DEFAULT '2025-09-03',
    payload_json TEXT NOT NULL DEFAULT '{}',
    verified INTEGER NOT NULL DEFAULT 0,
    processed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS cloud_master_drive (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL DEFAULT '',
    display_name TEXT NOT NULL DEFAULT '',
    photo_url TEXT,
    root_folder_id TEXT,
    root_folder_name TEXT NOT NULL DEFAULT 'Sur Sangrah',
    quota_limit_bytes INTEGER,
    quota_used_bytes INTEGER,
    scopes_json TEXT NOT NULL DEFAULT '[]',
    folder_map_json TEXT NOT NULL DEFAULT '{}',
    encrypted_access_token TEXT,
    encrypted_refresh_token TEXT,
    token_expires_at TEXT,
    status TEXT NOT NULL DEFAULT 'disconnected',
    connected_at TEXT,
    last_synced_at TEXT,
    updated_at TEXT NOT NULL,
    updated_by TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS cloud_app_releases (
    id TEXT PRIMARY KEY,
    version TEXT NOT NULL,
    build_number INTEGER NOT NULL DEFAULT 1,
    tag_name TEXT NOT NULL DEFAULT '',
    commit_sha TEXT NOT NULL DEFAULT '',
    commit_message TEXT NOT NULL DEFAULT '',
    changelog TEXT NOT NULL DEFAULT '',
    android_url TEXT NOT NULL DEFAULT '',
    ios_url TEXT NOT NULL DEFAULT '',
    release_page_url TEXT NOT NULL DEFAULT '',
    is_latest INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    created_by TEXT
  )`,
];

let schemaBootstrapped = false;

export function resetWorkerSchemaFlag(): void {
  schemaBootstrapped = false;
}

export async function ensureCloudSchema(db: D1DatabaseLike): Promise<void> {
  if (schemaBootstrapped) return;

  for (const sql of SCHEMA_STATEMENTS) {
    await db.prepare(sql).run();
  }

  // Upgrade existing D1 deployments cleanly with DRM capability columns
  const pkgCols = (await db.prepare('PRAGMA table_info(cloud_access_packages)').all<{ name: string }>()).results;
  const colSet = new Set(pkgCols.map((c) => c.name));
  if (!colSet.has('can_download_media')) {
    await db
      .prepare('ALTER TABLE cloud_access_packages ADD COLUMN can_download_media INTEGER NOT NULL DEFAULT 0')
      .run();
  }
  if (!colSet.has('can_view_drm_content')) {
    await db
      .prepare('ALTER TABLE cloud_access_packages ADD COLUMN can_view_drm_content INTEGER NOT NULL DEFAULT 1')
      .run();
  }

  const gsCols = (await db.prepare('PRAGMA table_info(cloud_global_settings)').all<{ name: string }>()).results;
  const gsColSet = new Set(gsCols.map((c) => c.name));
  if (!gsColSet.has('allow_admin_self_login')) {
    await db
      .prepare('ALTER TABLE cloud_global_settings ADD COLUMN allow_admin_self_login INTEGER NOT NULL DEFAULT 1')
      .run();
  }
  if (!gsColSet.has('default_keep_screen_awake')) {
    await db
      .prepare('ALTER TABLE cloud_global_settings ADD COLUMN default_keep_screen_awake INTEGER NOT NULL DEFAULT 1')
      .run();
  }
  if (!gsColSet.has('default_background_audio')) {
    await db
      .prepare('ALTER TABLE cloud_global_settings ADD COLUMN default_background_audio INTEGER NOT NULL DEFAULT 1')
      .run();
  }
  if (!gsColSet.has('custom_theme_json')) {
    await db
      .prepare("ALTER TABLE cloud_global_settings ADD COLUMN custom_theme_json TEXT NOT NULL DEFAULT '{}'")
      .run();
  }
  if (!gsColSet.has('developer_config_json')) {
    await db
      .prepare("ALTER TABLE cloud_global_settings ADD COLUMN developer_config_json TEXT NOT NULL DEFAULT '{}'")
      .run();
  }
  if (!gsColSet.has('allow_per_user_custom_storage')) {
    await db
      .prepare('ALTER TABLE cloud_global_settings ADD COLUMN allow_per_user_custom_storage INTEGER NOT NULL DEFAULT 0')
      .run();
  }
  if (!gsColSet.has('paid_plan_feature_highlights_json')) {
    await db
      .prepare("ALTER TABLE cloud_global_settings ADD COLUMN paid_plan_feature_highlights_json TEXT NOT NULL DEFAULT '[]'")
      .run();
  }
  if (!gsColSet.has('free_plan_max_local_items')) {
    await db
      .prepare('ALTER TABLE cloud_global_settings ADD COLUMN free_plan_max_local_items INTEGER NOT NULL DEFAULT 25')
      .run();
  }
  if (!gsColSet.has('drive_root_folder_name')) {
    await db
      .prepare("ALTER TABLE cloud_global_settings ADD COLUMN drive_root_folder_name TEXT NOT NULL DEFAULT 'Sur Sangrah'")
      .run();
  }
  if (!gsColSet.has('drive_auto_sync_enabled')) {
    await db
      .prepare('ALTER TABLE cloud_global_settings ADD COLUMN drive_auto_sync_enabled INTEGER NOT NULL DEFAULT 1')
      .run();
  }
  if (!gsColSet.has('drive_sync_wifi_only')) {
    await db
      .prepare('ALTER TABLE cloud_global_settings ADD COLUMN drive_sync_wifi_only INTEGER NOT NULL DEFAULT 0')
      .run();
  }
  if (!gsColSet.has('drive_sync_on_mobile_data')) {
    await db
      .prepare('ALTER TABLE cloud_global_settings ADD COLUMN drive_sync_on_mobile_data INTEGER NOT NULL DEFAULT 1')
      .run();
  }
  if (!gsColSet.has('drive_sync_paused')) {
    await db
      .prepare('ALTER TABLE cloud_global_settings ADD COLUMN drive_sync_paused INTEGER NOT NULL DEFAULT 0')
      .run();
  }

  if (!colSet.has('can_use_ai')) {
    await db.prepare('ALTER TABLE cloud_access_packages ADD COLUMN can_use_ai INTEGER NOT NULL DEFAULT 0').run();
  }
  if (!colSet.has('can_use_premium_theme')) {
    await db.prepare('ALTER TABLE cloud_access_packages ADD COLUMN can_use_premium_theme INTEGER NOT NULL DEFAULT 0').run();
  }
  if (!colSet.has('can_use_cloud_sync')) {
    await db.prepare('ALTER TABLE cloud_access_packages ADD COLUMN can_use_cloud_sync INTEGER NOT NULL DEFAULT 0').run();
  }
  if (!colSet.has('can_use_custom_storage')) {
    await db.prepare('ALTER TABLE cloud_access_packages ADD COLUMN can_use_custom_storage INTEGER NOT NULL DEFAULT 0').run();
  }
  if (!colSet.has('is_free_plan')) {
    await db.prepare('ALTER TABLE cloud_access_packages ADD COLUMN is_free_plan INTEGER NOT NULL DEFAULT 0').run();
  }
  if (!colSet.has('max_local_items')) {
    await db.prepare('ALTER TABLE cloud_access_packages ADD COLUMN max_local_items INTEGER').run();
  }
  if (!colSet.has('feature_highlights_json')) {
    await db.prepare("ALTER TABLE cloud_access_packages ADD COLUMN feature_highlights_json TEXT NOT NULL DEFAULT '[]'").run();
  }

  const usrCols = await db.prepare('PRAGMA table_info(cloud_users)').all<{ name: string }>();
  const usrColSet = new Set(usrCols.results.map((c) => c.name));
  if (!usrColSet.has('plan_duration')) {
    await db.prepare('ALTER TABLE cloud_users ADD COLUMN plan_duration TEXT').run();
  }
  if (!usrColSet.has('plan_starts_at')) {
    await db.prepare('ALTER TABLE cloud_users ADD COLUMN plan_starts_at TEXT').run();
  }
  if (!usrColSet.has('plan_expires_at')) {
    await db.prepare('ALTER TABLE cloud_users ADD COLUMN plan_expires_at TEXT').run();
  }
  if (!usrColSet.has('allow_custom_storage')) {
    await db.prepare('ALTER TABLE cloud_users ADD COLUMN allow_custom_storage INTEGER NOT NULL DEFAULT 0').run();
  }

  const now = new Date().toISOString();
  for (const pkg of DEFAULT_ACCESS_PACKAGES) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO cloud_access_packages (
          id, name, description, modules_json, allowed_category_ids_json,
          can_create_edit, can_delete, can_export, can_download_media, can_view_drm_content,
          can_view_master_data, can_edit_master_data, can_use_ai, can_use_premium_theme,
          can_use_cloud_sync, can_use_custom_storage, is_free_plan, max_local_items,
          feature_highlights_json, is_system, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        pkg.id,
        pkg.name,
        pkg.description,
        JSON.stringify(pkg.modules),
        JSON.stringify(pkg.allowedCategoryIds),
        pkg.capabilities.canCreateEdit ? 1 : 0,
        pkg.capabilities.canDelete ? 1 : 0,
        pkg.capabilities.canExport ? 1 : 0,
        pkg.capabilities.canDownloadMedia ? 1 : 0,
        pkg.capabilities.canViewDrmContent ? 1 : 0,
        pkg.capabilities.canViewMasterData ? 1 : 0,
        pkg.capabilities.canEditMasterData ? 1 : 0,
        pkg.capabilities.canUseAi ? 1 : 0,
        pkg.capabilities.canUsePremiumTheme ? 1 : 0,
        pkg.capabilities.canUseCloudSync ? 1 : 0,
        pkg.capabilities.canUseCustomStorage ? 1 : 0,
        pkg.isFreePlan ? 1 : 0,
        pkg.maxLocalItems ?? null,
        JSON.stringify(pkg.featureHighlights ?? []),
        pkg.isSystem ? 1 : 0,
        now,
        now
      )
      .run();
    if (pkg.id !== 'pkg_free') {
      await db
        .prepare(
          `UPDATE cloud_access_packages SET
            can_use_ai = CASE WHEN can_use_ai = 0 AND ? = 1 THEN 1 ELSE can_use_ai END,
            can_use_premium_theme = CASE WHEN can_use_premium_theme = 0 AND ? = 1 THEN 1 ELSE can_use_premium_theme END,
            can_use_cloud_sync = CASE WHEN can_use_cloud_sync = 0 AND ? = 1 THEN 1 ELSE can_use_cloud_sync END,
            can_use_custom_storage = CASE WHEN can_use_custom_storage = 0 AND ? = 1 THEN 1 ELSE can_use_custom_storage END,
            feature_highlights_json = CASE WHEN feature_highlights_json = '[]' THEN ? ELSE feature_highlights_json END
          WHERE id = ?`
        )
        .bind(
          pkg.capabilities.canUseAi ? 1 : 0,
          pkg.capabilities.canUsePremiumTheme ? 1 : 0,
          pkg.capabilities.canUseCloudSync ? 1 : 0,
          pkg.capabilities.canUseCustomStorage ? 1 : 0,
          JSON.stringify(pkg.featureHighlights ?? []),
          pkg.id
        )
        .run();
    }
  }

  await db
    .prepare(
      `INSERT OR IGNORE INTO cloud_global_settings (
        id, app_name, announcement_banner, default_theme_mode, default_accent_color,
        default_gujarati_font, default_font_scale, allow_self_registration,
        require_admin_approval, default_package_id, default_storage_mode,
        maintenance_mode, allow_admin_self_login, updated_at, updated_by
      ) VALUES ('global', 'Sur Sangrah', '', 'system', 'saffron', 'noto_sans', 1.0, 1, 1, 'pkg_free', 'central_cloud_only', 0, 1, ?, 'system')`
    )
    .bind(now)
    .run();

  schemaBootstrapped = true;
}

export async function ensureBootstrapAdmin(db: D1DatabaseLike, env: WorkerEnv): Promise<boolean> {
  const email = (env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
  const username = (env.ADMIN_BOOTSTRAP_USERNAME || '').trim().toLowerCase();
  const password = (env.ADMIN_BOOTSTRAP_PASSWORD || '').trim();
  if (!email || !username || !password) {
    const anyAdmin = await db
      .prepare(`SELECT id FROM cloud_users WHERE role = 'admin' AND status = 'approved' LIMIT 1`)
      .first<{ id: string }>();
    return Boolean(anyAdmin);
  }

  const existing = await db
    .prepare(`SELECT id, role, status FROM cloud_users WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`)
    .bind(username, email)
    .first<{ id: string; role: string; status: string }>();

  const now = new Date().toISOString();
  if (!existing) {
    const hash = await hashPassword(password);
    await db
      .prepare(
        `INSERT INTO cloud_users (
          id, username, email, display_name, password_hash, role, status,
          package_id, custom_permissions_json, notes, created_at, updated_at, approved_at, approved_by
        ) VALUES ('admin_root', ?, ?, 'Admin', ?, 'admin', 'approved', 'pkg_full', NULL, 'Bootstrap Administrator', ?, ?, ?, 'system')`
      )
      .bind(username, email, hash, now, now, now)
      .run();
    return true;
  }

  if (existing.role !== 'admin' || existing.status !== 'approved') {
    await db
      .prepare(
        `UPDATE cloud_users SET role = 'admin', status = 'approved', package_id = 'pkg_full', updated_at = ? WHERE id = ?`
      )
      .bind(now, existing.id)
      .run();
  }
  return true;
}

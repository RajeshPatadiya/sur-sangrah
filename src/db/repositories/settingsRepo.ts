import {
  DEFAULT_ABOUT_DEVELOPER_CONFIG,
  DEFAULT_IOS_DISTRIBUTION_CONFIG,
  parseAboutAndIosFromDeveloperJson,
} from '@/config/aboutDeveloperConfig';
import { APP_CONFIG, DEFAULT_CLOUD_BASE_URL, DEFAULT_DRIVE_STRUCTURE } from '@/config/appConfig';
import { getDatabase } from '@/db/client';
import { SEED_IDS } from '@/db/seed';
import type { AdminDeveloperConfig, AppSettings, RemoteDatabaseConfig, UserProfile } from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { nowIso } from '@/utils/id';
import { enqueueSyncOperation } from './syncHelper';

export const DEFAULT_ADMIN_DEVELOPER_CONFIG: AdminDeveloperConfig = {
  enabledIntegrations: {
    googleDrive: true,
    notion: true,
    centralCloud: true,
    mongodb: true,
    mysql: true,
    postgres: true,
    openai: true,
    gemini: true,
  },
  dataSourceModes: {
    bhajans: 'SQLite + Central Cloud / Drive JSON',
    pdfs: 'Google Drive (Sur Sangrah/PDF Books)',
    music: 'Google Drive (Sur Sangrah/Music Library)',
    raags: 'SQLite Master Seed + Admin Cloud Sync',
    posters: 'Google Drive (Sur Sangrah/Posters/Poster Assets)',
    events: 'SQLite + Panchang + Cloud/Drive Sync',
  },
  featureFlags: {
    enableLiveMicTuner: true,
    enableAiPitchFinder: true,
    enableAiPosterGenerator: true,
    enablePosterStudio: true,
    enableBackgroundAudio: true,
    enableKeepScreenAwake: true,
  },
  aboutApp: DEFAULT_ABOUT_DEVELOPER_CONFIG,
  iosDistribution: DEFAULT_IOS_DISTRIBUTION_CONFIG,
};

export function parseAdminDeveloperConfig(raw?: string | null): AdminDeveloperConfig {
  const parsed = safeJsonParse<Partial<AdminDeveloperConfig>>(raw, {});
  const { aboutApp, iosDistribution } = parseAboutAndIosFromDeveloperJson(raw);
  return {
    enabledIntegrations: {
      ...DEFAULT_ADMIN_DEVELOPER_CONFIG.enabledIntegrations,
      ...(parsed?.enabledIntegrations || {}),
    },
    dataSourceModes: {
      ...DEFAULT_ADMIN_DEVELOPER_CONFIG.dataSourceModes,
      ...(parsed?.dataSourceModes || {}),
    },
    featureFlags: {
      ...DEFAULT_ADMIN_DEVELOPER_CONFIG.featureFlags,
      ...(parsed?.featureFlags || {}),
    },
    aboutApp,
    iosDistribution,
  };
}

export const DEFAULT_REMOTE_DB_CONFIG: RemoteDatabaseConfig = {
  centralCloudUrl: DEFAULT_CLOUD_BASE_URL,
  mongoMode: 'custom_rest',
  mongoEndpointUrl: '',
  mongoDataSource: 'Cluster0',
  mongoDatabaseName: 'sur_sangrah',
  mongoCollectionPrefix: 'ss_',
  mysqlEndpointUrl: '',
  mysqlDatabaseName: 'sur_sangrah',
  mysqlTablePrefix: 'ss_',
  postgresEndpointUrl: '',
  postgresSchema: 'public',
  postgresDialect: 'custom_rest',
  lastTestedAt: null,
  lastTestStatus: 'untested',
  lastTestMessage: null,
};

interface RawSettingsRow {
  id: string;
  app_name: string;
  theme_mode: AppSettings['themeMode'];
  accent_palette: AppSettings['accentPalette'];
  font_size_scale: number;
  gujarati_font: AppSettings['gujaratiFont'];
  layout_density: AppSettings['layoutDensity'];
  timezone: string;
  preferred_tradition: string;
  default_sa_note: string;
  default_scale: string;
  default_tanpura_pitch_hz: number;
  default_metronome_bpm: number;
  default_volume: number;
  tuner_reference_hz?: number;
  auto_sync_enabled: number;
  sync_wifi_only: number;
  sync_on_mobile_data: number;
  sync_paused: number;
  sync_modules_json: string;
  drive_root_folder_name: string;
  drive_folder_structure_json: string;
  shortcut_order_json: string;
  hidden_shortcuts_json?: string;
  bhajan_visible_fields_json: string;
  time_format?: '12h' | '24h';
  notifications_enabled: number;
  reminder_config_json: string;
  app_lock_enabled: number;
  biometric_enabled: number;
  log_retention_days: number;
  media_storage_backend?: AppSettings['mediaStorageBackend'];
  structured_database_backend?: AppSettings['structuredDatabaseBackend'];
  remote_db_config_json?: string;
  keep_screen_awake?: number;
  background_audio_enabled?: number;
  custom_theme_json?: string;
  developer_config_json?: string;
  updated_at: string;
}

function mapSettings(row: RawSettingsRow): AppSettings {
  return {
    id: row.id,
    appName: row.app_name || APP_CONFIG.defaultAppName,
    themeMode: row.theme_mode,
    accentPalette: row.accent_palette,
    fontSizeScale: row.font_size_scale,
    gujaratiFont: row.gujarati_font,
    layoutDensity: row.layout_density,
    timezone: row.timezone || APP_CONFIG.defaultTimezone,
    preferredTradition: row.preferred_tradition,
    defaultSaNote: row.default_sa_note,
    defaultScale: row.default_scale,
    defaultTanpuraPitchHz: row.default_tanpura_pitch_hz,
    defaultMetronomeBpm: row.default_metronome_bpm,
    defaultVolume: row.default_volume,
    tunerReferenceHz: typeof row.tuner_reference_hz === 'number' && row.tuner_reference_hz > 350 ? row.tuner_reference_hz : 440.0,
    autoSyncEnabled: Boolean(row.auto_sync_enabled),
    syncWifiOnly: Boolean(row.sync_wifi_only),
    syncOnMobileData: Boolean(row.sync_on_mobile_data),
    syncPaused: Boolean(row.sync_paused),
    syncModules: safeJsonParse<Record<string, boolean>>(row.sync_modules_json, {}),
    driveRootFolderName: row.drive_root_folder_name || DEFAULT_DRIVE_STRUCTURE.rootName,
    driveFolderStructureJson: row.drive_folder_structure_json,
    shortcutOrderJson: row.shortcut_order_json,
    hiddenShortcutsJson: row.hidden_shortcuts_json || '[]',
    bhajanVisibleFieldsJson: row.bhajan_visible_fields_json,
    timeFormat: row.time_format === '24h' ? '24h' : '12h',
    notificationsEnabled: Boolean(row.notifications_enabled),
    reminderConfigJson: row.reminder_config_json,
    appLockEnabled: Boolean(row.app_lock_enabled),
    biometricEnabled: Boolean(row.biometric_enabled),
    logRetentionDays: row.log_retention_days,
    mediaStorageBackend: row.media_storage_backend || 'google_drive',
    structuredDatabaseBackend: row.structured_database_backend || 'google_drive_json',
    remoteDbConfigJson:
      row.remote_db_config_json && row.remote_db_config_json !== '{}'
        ? row.remote_db_config_json
        : JSON.stringify(DEFAULT_REMOTE_DB_CONFIG),
    keepScreenAwake: row.keep_screen_awake !== 0,
    backgroundAudioEnabled: row.background_audio_enabled !== 0,
    customThemeJson: row.custom_theme_json || '{}',
    developerConfigJson:
      row.developer_config_json && row.developer_config_json !== '{}'
        ? row.developer_config_json
        : JSON.stringify(DEFAULT_ADMIN_DEVELOPER_CONFIG),
    updatedAt: row.updated_at,
  };
}

export const settingsRepo = {
  async getSettings(): Promise<AppSettings> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<RawSettingsRow>(
      'SELECT * FROM app_settings WHERE id = ?',
      [SEED_IDS.settings]
    );
    if (!row) {
      throw new Error('App settings have not been initialized');
    }
    return mapSettings(row);
  },

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    const db = await getDatabase();
    const current = await this.getSettings();
    const next: AppSettings = {
      ...current,
      ...patch,
      updatedAt: nowIso(),
    };

    await db.runAsync(
      `UPDATE app_settings SET
        app_name = ?, theme_mode = ?, accent_palette = ?, font_size_scale = ?,
        gujarati_font = ?, layout_density = ?, timezone = ?, preferred_tradition = ?,
        default_sa_note = ?, default_scale = ?, default_tanpura_pitch_hz = ?,
        default_metronome_bpm = ?, default_volume = ?, tuner_reference_hz = ?, auto_sync_enabled = ?,
        sync_wifi_only = ?, sync_on_mobile_data = ?, sync_paused = ?,
        sync_modules_json = ?, drive_root_folder_name = ?, drive_folder_structure_json = ?,
        shortcut_order_json = ?, hidden_shortcuts_json = ?, bhajan_visible_fields_json = ?, time_format = ?, notifications_enabled = ?,
        reminder_config_json = ?, app_lock_enabled = ?, biometric_enabled = ?,
        log_retention_days = ?, media_storage_backend = ?, structured_database_backend = ?,
        remote_db_config_json = ?, keep_screen_awake = ?, background_audio_enabled = ?,
        custom_theme_json = ?, developer_config_json = ?, updated_at = ?
      WHERE id = ?`,
      [
        next.appName,
        next.themeMode,
        next.accentPalette,
        next.fontSizeScale,
        next.gujaratiFont,
        next.layoutDensity,
        next.timezone,
        next.preferredTradition,
        next.defaultSaNote,
        next.defaultScale,
        next.defaultTanpuraPitchHz,
        next.defaultMetronomeBpm,
        next.defaultVolume,
        next.tunerReferenceHz ?? 440.0,
        next.autoSyncEnabled ? 1 : 0,
        next.syncWifiOnly ? 1 : 0,
        next.syncOnMobileData ? 1 : 0,
        next.syncPaused ? 1 : 0,
        JSON.stringify(next.syncModules),
        next.driveRootFolderName,
        next.driveFolderStructureJson,
        next.shortcutOrderJson,
        next.hiddenShortcutsJson || '[]',
        next.bhajanVisibleFieldsJson,
        next.timeFormat === '24h' ? '24h' : '12h',
        next.notificationsEnabled ? 1 : 0,
        next.reminderConfigJson,
        next.appLockEnabled ? 1 : 0,
        next.biometricEnabled ? 1 : 0,
        next.logRetentionDays,
        next.mediaStorageBackend,
        next.structuredDatabaseBackend,
        next.remoteDbConfigJson,
        next.keepScreenAwake !== false ? 1 : 0,
        next.backgroundAudioEnabled !== false ? 1 : 0,
        next.customThemeJson || '{}',
        next.developerConfigJson || JSON.stringify(DEFAULT_ADMIN_DEVELOPER_CONFIG),
        next.updatedAt,
        SEED_IDS.settings,
      ]
    );

    await enqueueSyncOperation({
      entityType: 'settings',
      entityId: SEED_IDS.settings,
      operationType: 'UPDATE',
      payload: next,
      targetFolderKey: 'database.settings',
    });

    return next;
  },

  async getProfile(): Promise<UserProfile> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{
      id: string;
      name: string;
      stage_name: string;
      email: string;
      phone: string;
      bio: string;
      avatar_uri: string | null;
      default_tradition: string;
      updated_at: string;
    }>('SELECT * FROM user_profiles WHERE id = ?', [SEED_IDS.profile]);
    if (!row) {
      return {
        id: SEED_IDS.profile,
        name: 'Artist Profile',
        stageName: 'Sur Sadhak',
        email: '',
        phone: '',
        bio: '',
        avatarUri: null,
        defaultTradition: 'Hindustani Classical',
        updatedAt: nowIso(),
      };
    }
    return {
      id: row.id,
      name: row.name,
      stageName: row.stage_name,
      email: row.email,
      phone: row.phone,
      bio: row.bio,
      avatarUri: row.avatar_uri,
      defaultTradition: row.default_tradition,
      updatedAt: row.updated_at,
    };
  },

  async updateProfile(patch: Partial<UserProfile>): Promise<UserProfile> {
    const db = await getDatabase();
    const current = await this.getProfile();
    const next: UserProfile = { ...current, ...patch, updatedAt: nowIso() };
    await db.runAsync(
      `UPDATE user_profiles SET name = ?, stage_name = ?, email = ?, phone = ?, bio = ?, avatar_uri = ?, default_tradition = ?, updated_at = ? WHERE id = ?`,
      [next.name, next.stageName, next.email, next.phone, next.bio, next.avatarUri, next.defaultTradition, next.updatedAt, SEED_IDS.profile]
    );
    return next;
  },
};

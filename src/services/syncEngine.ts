import * as BackgroundTask from 'expo-background-task';
import * as Network from 'expo-network';
import * as TaskManager from 'expo-task-manager';
import { mapEntityTypeToModuleKey } from '@/config/accessControl';
import { DEFAULT_DRIVE_STRUCTURE, type DriveFolderConfig } from '@/config/appConfig';
import { getDatabase } from '@/db/client';
import { activityRepo } from '@/db/repositories/activityRepo';
import { parseAdminDeveloperConfig, settingsRepo } from '@/db/repositories/settingsRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { enqueueSyncOperation } from '@/db/repositories/syncHelper';
import {
  canPerformCapability,
  hasModuleAccess,
  isCategoryAccessible,
  useAuthStore,
} from '@/stores/useAuthStore';
import type { RecordEntityType, SyncConflict, SyncOperation } from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { computeChecksum, generateUUID, nowIso } from '@/utils/id';
import { cloudApi } from './cloudApi';
import { googleDriveApi, type DriveClient } from './googleDriveApi';
import { getStoredTokens } from './googleDriveAuth';
import { createRemoteDatabaseAdapter } from './storageBackends/backendRegistry';
import type { RemoteDatabaseAdapter } from './storageBackends/types';

export const BACKGROUND_SYNC_TASK = 'SUR_SANGRAH_BACKGROUND_SYNC';

export interface SyncRunResult {
  executed: boolean;
  reason?: string;
  uploadedCount: number;
  downloadedCount: number;
  conflictCount: number;
  failedCount: number;
}

export interface SyncProgressState {
  isSyncing: boolean;
  currentItem: string | null;
  phase: string;
  processed: number;
  total: number;
  remaining: number;
  uploadedCount: number;
  downloadedCount: number;
  failedCount: number;
  lastError: string | null;
}

export interface SyncProgressListener {
  (state: SyncProgressState): void;
}

const ENTITY_TABLE_MAP: Partial<Record<RecordEntityType, string>> = {
  bhajan: 'bhajans',
  category: 'categories',
  subcategory: 'subcategories',
  pdf_book: 'pdf_books',
  pdf_bookmark: 'pdf_bookmarks',
  pdf_page_reference: 'pdf_page_references',
  performance_list: 'performance_lists',
  performance_list_item: 'performance_list_items',
  music_track: 'music_tracks',
  music_album: 'music_albums',
  playlist: 'playlists',
  playlist_item: 'playlist_items',
  raag: 'raags',
  thaat: 'thaats',
  prahar: 'prahars',
  raag_prahar_mapping: 'raag_prahar_mappings',
  favorite_group: 'favorite_groups',
  favorite: 'favorites',
  riyaz_routine: 'riyaz_routines',
  riyaz_session: 'riyaz_sessions',
  practice_recording: 'practice_recordings',
  tanpura_preset: 'tanpura_presets',
  metronome_preset: 'metronome_presets',
  poster: 'posters',
  poster_template: 'poster_templates',
  poster_asset: 'poster_assets',
  event_booking: 'event_bookings',
  taal_kit_item: 'taal_kit_items',
  saakhi_item: 'saakhi_items',
};

function canUserSyncEntity(
  entityType: RecordEntityType,
  mode: 'read' | 'write' | 'delete',
  categoryId?: string | null,
  isDrmProtected?: boolean
): boolean {
  const { user, effectivePermissions } = useAuthStore.getState();
  if (!user) return true;
  if (user.role === 'admin') return true;
  if (user.status !== 'approved') return false;

  const modKey = mapEntityTypeToModuleKey(entityType);
  if (modKey && !hasModuleAccess(user, effectivePermissions, modKey)) return false;

  if (mode === 'read') {
    if (!canPerformCapability(user, effectivePermissions, 'canViewMasterData')) return false;
    if (isDrmProtected && !canPerformCapability(user, effectivePermissions, 'canViewDrmContent')) {
      return false;
    }
  } else if (mode === 'delete') {
    if (!canPerformCapability(user, effectivePermissions, 'canDelete')) return false;
  } else {
    if (!canPerformCapability(user, effectivePermissions, 'canCreateEdit')) return false;
    if (
      (entityType === 'settings' || entityType === 'taal_kit_item') &&
      !canPerformCapability(user, effectivePermissions, 'canEditMasterData')
    ) {
      return false;
    }
  }

  return isCategoryAccessible(user, effectivePermissions, categoryId);
}

function getDriveFolderKeyForEntity(entityType: RecordEntityType, payloadJson?: string): string {
  const p = payloadJson ? safeJsonParse<Record<string, unknown>>(payloadJson, {}) : {};
  if (entityType === 'category' || entityType === 'subcategory') return 'database.categories';
  if (entityType === 'bhajan') return p.entryType === 'song' ? 'database.songs' : 'database.bhajans';
  if (entityType === 'raag' || entityType === 'thaat' || entityType === 'raag_prahar_mapping') {
    return 'database.raags';
  }
  if (entityType === 'prahar') return 'database.prahars';
  if (entityType === 'playlist' || entityType === 'playlist_item' || entityType === 'music_album') {
    return 'database.playlists';
  }
  if (entityType === 'performance_list' || entityType === 'performance_list_item') {
    return 'database.performanceLists';
  }
  if (entityType === 'favorite' || entityType === 'favorite_group') return 'database.favorites';
  if (entityType === 'event_booking') return 'database.events';
  if (entityType === 'taal_kit_item') {
    return p.mediaType === 'video' ? 'taalKit.video' : 'taalKit.audio';
  }
  if (entityType === 'pdf_book') {
    const cat = String(p.bookCategory || '');
    if (cat === 'Santvani Books') return 'pdfBooks.santvaniBooks';
    if (cat === 'Raag Books') return 'pdfBooks.raagBooks';
    if (cat === 'Other Books') return 'pdfBooks.otherBooks';
    return 'pdfBooks.bhajanBooks';
  }
  if (entityType === 'music_track') {
    const cat = String(p.category || '');
    if (cat === 'Instrumentals') return 'musicLibrary.instrumentals';
    if (cat === 'Tanpura') return 'musicLibrary.tanpura';
    if (cat === 'Albums') return 'musicLibrary.albums';
    return 'musicLibrary.audio';
  }
  if (entityType === 'poster') return 'posters.exportedPosters';
  if (entityType === 'poster_template') return 'posters.templates';
  if (entityType === 'poster_asset') return 'posters.assets';
  return 'database.settings';
}

function isModuleEnabledForEntity(modules: Record<string, boolean>, entityType: RecordEntityType): boolean {
  if (!modules || Object.keys(modules).length === 0) return true;
  if (entityType === 'bhajan') return modules.bhajans !== false;
  if (entityType === 'category' || entityType === 'subcategory') return modules.categories !== false;
  if (entityType.startsWith('pdf_')) return modules.pdf_books !== false;
  if (entityType.startsWith('performance_')) return modules.performance_lists !== false;
  if (entityType.startsWith('music_') || entityType.startsWith('playlist')) return modules.music_library !== false;
  if (entityType === 'raag' || entityType === 'thaat' || entityType === 'prahar' || entityType === 'raag_prahar_mapping') {
    return modules.raags !== false;
  }
  if (entityType.startsWith('favorite')) return modules.favorites !== false;
  if (entityType.startsWith('riyaz_') || entityType.includes('preset') || entityType === 'practice_recording') {
    return modules.riyaz !== false;
  }
  if (entityType.startsWith('poster')) return modules.posters !== false;
  if (entityType === 'event_booking') return modules.event_calendar !== false;
  return true;
}

class SyncEngine {
  private driveClient: DriveClient = googleDriveApi;
  private remoteAdapterOverride: RemoteDatabaseAdapter | null = null;
  private isSyncing = false;
  private listeners = new Set<SyncProgressListener>();
  private lastProgress: SyncProgressState = {
    isSyncing: false,
    currentItem: null,
    phase: 'Idle',
    processed: 0,
    total: 0,
    remaining: 0,
    uploadedCount: 0,
    downloadedCount: 0,
    failedCount: 0,
    lastError: null,
  };

  setDriveClient(client: DriveClient): void {
    this.driveClient = client;
  }

  setRemoteDatabaseAdapter(adapter: RemoteDatabaseAdapter | null): void {
    this.remoteAdapterOverride = adapter;
  }

  getProgress(): SyncProgressState {
    return this.lastProgress;
  }

  subscribe(listener: SyncProgressListener): () => void {
    this.listeners.add(listener);
    listener(this.lastProgress);
    return () => this.listeners.delete(listener);
  }

  private emit(state: SyncProgressState): void {
    this.lastProgress = state;
    this.listeners.forEach((fn) => fn(state));
  }

  async checkNetworkEligibility(): Promise<{ ok: boolean; reason?: string }> {
    const settings = await settingsRepo.getSettings();
    if (settings.syncPaused) {
      return { ok: false, reason: 'Synchronization is paused in Settings.' };
    }

    let net: Network.NetworkState;
    try {
      net = await Network.getNetworkStateAsync();
    } catch {
      return { ok: true }; // Allow injected tests or environments without ExpoNetwork
    }

    if (net.isConnected === false || net.isInternetReachable === false) {
      return { ok: false, reason: 'Device is offline. Pending changes remain safely queued.' };
    }

    if (settings.syncWifiOnly && net.type !== Network.NetworkStateType.WIFI) {
      return { ok: false, reason: 'Sync on Wi-Fi only is enabled.' };
    }

    if (!settings.syncOnMobileData && net.type === Network.NetworkStateType.CELLULAR) {
      return { ok: false, reason: 'Sync on mobile data is disabled.' };
    }

    return { ok: true };
  }

  async runSyncNow(options?: { bypassNetworkCheck?: boolean }): Promise<SyncRunResult> {
    if (this.isSyncing) {
      return {
        executed: false,
        reason: 'Synchronization already in progress.',
        uploadedCount: 0,
        downloadedCount: 0,
        conflictCount: 0,
        failedCount: 0,
      };
    }

    const { user: authUser, effectivePermissions: authPerms } = useAuthStore.getState();
    if (
      authUser &&
      authUser.role !== 'admin' &&
      authPerms.capabilities.canUseCloudSync === false
    ) {
      return {
        executed: false,
        reason: 'Free Local Mode active: Cloud Sync requires an active Paid Plan.',
        uploadedCount: 0,
        downloadedCount: 0,
        conflictCount: 0,
        failedCount: 0,
      };
    }

    const settings = await settingsRepo.getSettings();
    const devCfg = parseAdminDeveloperConfig(settings.developerConfigJson);
    const driveEnabledByDev = devCfg.enabledIntegrations.googleDrive !== false;
    const cloudEnabledByDev = devCfg.enabledIntegrations.centralCloud !== false;

    const useDriveMedia = settings.mediaStorageBackend === 'google_drive' && driveEnabledByDev;
    const dbBackend = settings.structuredDatabaseBackend || 'google_drive_json';
    const useDriveJson = dbBackend === 'google_drive_json' && driveEnabledByDev;
    const needsDrive = useDriveMedia || useDriveJson;

    if (dbBackend === 'central_cloud' && !cloudEnabledByDev) {
      return {
        executed: false,
        reason: 'Central Cloudflare D1 Sync is currently disabled in Admin Developer Controls.',
        uploadedCount: 0,
        downloadedCount: 0,
        conflictCount: 0,
        failedCount: 0,
      };
    }

    if (!useDriveMedia && dbBackend === 'local_sqlite_only') {
      return {
        executed: false,
        reason: 'Individual Local SQLite mode active. All data remains stored locally on device.',
        uploadedCount: 0,
        downloadedCount: 0,
        conflictCount: 0,
        failedCount: 0,
      };
    }

    const account = await syncRepo.getDriveAccount();
    const remoteAdapter =
      this.remoteAdapterOverride ?? (await createRemoteDatabaseAdapter(settings));

    if (needsDrive && !account && !remoteAdapter) {
      return {
        executed: false,
        reason: 'Google Drive account is not connected. Connect Drive or switch Storage Mode in Settings.',
        uploadedCount: 0,
        downloadedCount: 0,
        conflictCount: 0,
        failedCount: 0,
      };
    }

    const activeDriveSync = Boolean(needsDrive && account);
    const hasLocalGoogleToken = Boolean(await getStoredTokens().catch(() => null));
    const canWriteDrive = !authUser || authUser.role === 'admin' || hasLocalGoogleToken;

    if (!options?.bypassNetworkCheck) {
      const eligibility = await this.checkNetworkEligibility();
      if (!eligibility.ok) {
        return {
          executed: false,
          reason: eligibility.reason,
          uploadedCount: 0,
          downloadedCount: 0,
          conflictCount: 0,
          failedCount: 0,
        };
      }
    }

    this.isSyncing = true;
    let uploadedCount = 0;
    let downloadedCount = 0;
    let conflictCount = 0;
    let failedCount = 0;

    try {
      let folderMap: Record<string, string> = {};
      if (activeDriveSync) {
        this.emit({
          isSyncing: true,
          currentItem: 'Preparing Google Drive structured folders...',
          phase: 'Drive Folders',
          processed: 0,
          total: 1,
          remaining: 1,
          uploadedCount: 0,
          downloadedCount: 0,
          failedCount: 0,
          lastError: null,
        });
        const folderConfig = safeJsonParse<DriveFolderConfig>(
          settings.driveFolderStructureJson,
          DEFAULT_DRIVE_STRUCTURE
        );
        folderConfig.rootName = settings.driveRootFolderName || folderConfig.rootName;
        folderMap = await this.driveClient.ensureFolderStructure(folderConfig);
        if (canWriteDrive) {
          await this.enqueueMissingLocalMediaOps();
        }
      }

      const pendingOps = await syncRepo.listPendingOperations();
      const folderPrepSteps = activeDriveSync ? 1 : 0;
      const driveScanSteps = activeDriveSync ? 22 : 0;
      const remoteDbSteps = remoteAdapter ? 1 : 0;
      const total = Math.max(1, folderPrepSteps + pendingOps.length + driveScanSteps + remoteDbSteps);
      let completedSteps = folderPrepSteps;

      this.emit({
        isSyncing: true,
        currentItem:
          pendingOps.length > 0
            ? `Syncing ${pendingOps.length} queued items...`
            : 'Checking Google Drive & Central Cloud updates...',
        phase: pendingOps.length > 0 ? 'Uploading' : activeDriveSync ? 'Scanning Drive' : 'Central Cloud Sync',
        processed: completedSteps,
        total,
        remaining: Math.max(0, total - completedSteps),
        uploadedCount: 0,
        downloadedCount: 0,
        failedCount: 0,
        lastError: null,
      });

      for (let i = 0; i < pendingOps.length; i++) {
        const op = pendingOps[i];
        if (!isModuleEnabledForEntity(settings.syncModules, op.entityType)) {
          await syncRepo.updateOperationProgress(op.id, { status: 'completed' });
          completedSteps += 1;
          continue;
        }
        const payloadObj = safeJsonParse<Record<string, unknown>>(op.payloadJson, {});
        const catId = typeof payloadObj.categoryId === 'string' ? payloadObj.categoryId : null;
        const accessMode = op.operationType === 'DELETE' ? 'delete' : 'write';
        if (!canUserSyncEntity(op.entityType, accessMode, catId, Boolean(payloadObj.isDrmProtected))) {
          await syncRepo.updateOperationProgress(op.id, { status: 'completed' });
          completedSteps += 1;
          continue;
        }

        this.emit({
          isSyncing: true,
          currentItem: `${op.operationType} ${op.entityType} (${i + 1}/${pendingOps.length})`,
          phase: 'Uploading',
          processed: completedSteps,
          total,
          remaining: Math.max(0, total - completedSteps),
          uploadedCount,
          downloadedCount,
          failedCount,
          lastError: null,
        });

        try {
          const outcome = await this.processOperation(op, folderMap, {
            useDriveMedia: activeDriveSync && useDriveMedia && canWriteDrive,
            useDriveBackupJson: activeDriveSync && canWriteDrive,
            dbBackend,
            remoteAdapter,
          });
          if (outcome === 'conflict') {
            conflictCount += 1;
          } else {
            uploadedCount += 1;
          }
        } catch (err) {
          failedCount += 1;
          const message = err instanceof Error ? err.message : 'Sync operation failed';
          await syncRepo.updateOperationProgress(op.id, {
            status: 'failed',
            lastError: message,
            incrementRetry: true,
          });
        }
        completedSteps += 1;
      }

      if (activeDriveSync) {
        this.emit({
          isSyncing: true,
          currentItem: 'Scanning Google Drive folders & discovering uploads...',
          phase: 'Scanning Drive',
          processed: completedSteps,
          total,
          remaining: Math.max(0, total - completedSteps),
          uploadedCount,
          downloadedCount,
          failedCount,
          lastError: null,
        });
        const pulled = await this.pullRemoteMetadata(folderMap, (label) => {
          completedSteps = Math.min(total - remoteDbSteps, completedSteps + 1);
          this.emit({
            isSyncing: true,
            currentItem: label,
            phase: 'Scanning Drive',
            processed: completedSteps,
            total,
            remaining: Math.max(0, total - completedSteps),
            uploadedCount,
            downloadedCount,
            failedCount,
            lastError: null,
          });
        });
        downloadedCount += pulled.downloaded;
        conflictCount += pulled.conflicts;
        completedSteps = Math.max(completedSteps, total - remoteDbSteps);

        // Also persist App Settings & full Backup JSON into Google Drive when Admin / Drive writer is active
        if (canWriteDrive) {
          await this.syncSettingsAndBackupToDrive(folderMap, settings).catch(() => undefined);
        }
      }

      if (remoteAdapter) {
        this.emit({
          isSyncing: true,
          currentItem: `Syncing with ${remoteAdapter.displayName}...`,
          phase: 'Central Cloud Sync',
          processed: completedSteps,
          total,
          remaining: Math.max(0, total - completedSteps),
          uploadedCount,
          downloadedCount,
          failedCount,
          lastError: null,
        });
        const pulledDb = await this.pullFromRemoteDatabase(remoteAdapter);
        downloadedCount += pulledDb.downloaded;
        conflictCount += pulledDb.conflicts;
      }

      if (activeDriveSync && account) {
        const syncedTs = nowIso();
        await this.driveClient.refreshQuota().catch(() => undefined);
        await syncRepo.upsertDriveAccount({ ...account, lastSyncedAt: syncedTs });
        if (authUser?.role === 'admin') {
          await cloudApi.adminUpdateMasterDriveConfig({ lastSyncedAt: syncedTs }).catch(() => undefined);
        }
      }
      await activityRepo.log({
        eventType: 'sync',
        recordTitle: remoteAdapter
          ? `Sync (${activeDriveSync ? 'Google Drive + ' : ''}${remoteAdapter.displayName})`
          : 'Google Drive Sync',
        metadata: { uploadedCount, downloadedCount, conflictCount, failedCount, dbBackend },
      });

      this.emit({
        isSyncing: false,
        currentItem: null,
        phase: 'Completed',
        processed: total,
        total,
        remaining: 0,
        uploadedCount,
        downloadedCount,
        failedCount,
        lastError: null,
      });

      return {
        executed: true,
        reason:
          needsDrive && !account && remoteAdapter
            ? 'Synced Central Cloud Database. Connect Google Drive to sync PDF/Audio/Backup files to Drive.'
            : undefined,
        uploadedCount,
        downloadedCount,
        conflictCount,
        failedCount,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      this.emit({
        isSyncing: false,
        currentItem: null,
        phase: 'Error',
        processed: 0,
        total: 0,
        remaining: 0,
        uploadedCount,
        downloadedCount,
        failedCount,
        lastError: msg,
      });
      return {
        executed: false,
        reason: msg,
        uploadedCount,
        downloadedCount,
        conflictCount,
        failedCount,
      };
    } finally {
      this.isSyncing = false;
    }
  }

  private async enqueueMissingLocalMediaOps(): Promise<void> {
    const db = await getDatabase();
    const pendingOps = await syncRepo.listPendingOperations();
    const queuedKeys = new Set(pendingOps.map((op) => `${op.entityType}:${op.entityId}`));

    const mediaTables: {
      table: string;
      entityType: RecordEntityType;
      fileCol: string;
    }[] = [
      { table: 'pdf_books', entityType: 'pdf_book', fileCol: 'local_path' },
      { table: 'music_tracks', entityType: 'music_track', fileCol: 'local_path' },
      { table: 'taal_kit_items', entityType: 'taal_kit_item', fileCol: 'local_path' },
      { table: 'posters', entityType: 'poster', fileCol: 'exported_image_path' },
    ];

    for (const spec of mediaTables) {
      const rows = await db
        .getAllAsync<Record<string, unknown>>(
          `SELECT * FROM ${spec.table} WHERE deleted_at IS NULL AND cloud_file_id IS NULL AND ${spec.fileCol} IS NOT NULL`
        )
        .catch(() => []);
      for (const row of rows) {
        const id = String(row.id || '');
        const localPath = String(row[spec.fileCol] || '');
        if (!id || !localPath || queuedKeys.has(`${spec.entityType}:${id}`)) continue;
        const folderKey = getDriveFolderKeyForEntity(spec.entityType, JSON.stringify(row));
        await enqueueSyncOperation({
          entityType: spec.entityType,
          entityId: id,
          operationType: 'UPLOAD_MEDIA',
          payload: row,
          localFilePath: localPath,
          targetFolderKey: folderKey,
          totalBytes: Number(row.file_size_bytes || 0),
        });
      }
    }
  }

  private async syncSettingsAndBackupToDrive(
    folderMap: Record<string, string>,
    settings: Awaited<ReturnType<typeof settingsRepo.getSettings>>
  ): Promise<void> {
    const settingsFolderId = folderMap['database.settings'] || folderMap.root;
    if (settingsFolderId) {
      const existingSettings = await this.driveClient.listFilesInFolder(settingsFolderId).catch(() => []);
      const existingFile = existingSettings.find((f) => f.name === 'app_settings_global.json');
      await this.driveClient.uploadJsonRecord({
        folderId: settingsFolderId,
        fileName: 'app_settings_global.json',
        data: {
          settings,
          globalConfig: useAuthStore.getState().globalSettings,
          syncedAt: nowIso(),
        },
        existingFileId: existingFile?.id ?? null,
        appProperties: { entityType: 'settings', entityId: settings.id },
      });
    }

    const backupsFolderId = folderMap.backups || folderMap.root;
    if (backupsFolderId) {
      const db = await getDatabase();
      const [categories, bhajans, raags, pdfBooks, musicTracks, taalKitItems, performanceLists, eventBookings] =
        await Promise.all([
          db.getAllAsync('SELECT * FROM categories WHERE deleted_at IS NULL').catch(() => []),
          db.getAllAsync('SELECT * FROM bhajans WHERE deleted_at IS NULL').catch(() => []),
          db.getAllAsync('SELECT * FROM raags WHERE deleted_at IS NULL').catch(() => []),
          db.getAllAsync('SELECT * FROM pdf_books WHERE deleted_at IS NULL').catch(() => []),
          db.getAllAsync('SELECT * FROM music_tracks WHERE deleted_at IS NULL').catch(() => []),
          db.getAllAsync('SELECT * FROM taal_kit_items WHERE deleted_at IS NULL').catch(() => []),
          db.getAllAsync('SELECT * FROM performance_lists WHERE deleted_at IS NULL').catch(() => []),
          db.getAllAsync('SELECT * FROM event_bookings WHERE deleted_at IS NULL').catch(() => []),
        ]);

      const existingBackups = await this.driveClient.listFilesInFolder(backupsFolderId).catch(() => []);
      const existingBackupFile = existingBackups.find((f) => f.name === 'sur_sangrah_auto_backup.json');
      await this.driveClient.uploadJsonRecord({
        folderId: backupsFolderId,
        fileName: 'sur_sangrah_auto_backup.json',
        data: {
          app: 'Sur Sangrah',
          version: 2,
          exportedAt: nowIso(),
          settings,
          counts: {
            categories: categories.length,
            bhajans: bhajans.length,
            raags: raags.length,
            pdfBooks: pdfBooks.length,
            musicTracks: musicTracks.length,
            taalKitItems: taalKitItems.length,
            performanceLists: performanceLists.length,
            eventBookings: eventBookings.length,
          },
          data: {
            categories,
            bhajans,
            raags,
            pdfBooks,
            musicTracks,
            taalKitItems,
            performanceLists,
            eventBookings,
          },
        },
        existingFileId: existingBackupFile?.id ?? null,
        appProperties: { entityType: 'settings', entityId: 'auto_backup' },
      });
    }
  }

  private async processOperation(
    op: SyncOperation,
    folderMap: Record<string, string>,
    routing: {
      useDriveMedia: boolean;
      useDriveBackupJson: boolean;
      dbBackend: string;
      remoteAdapter: RemoteDatabaseAdapter | null;
    }
  ): Promise<'synced' | 'conflict'> {
    const db = await getDatabase();
    const tableName = ENTITY_TABLE_MAP[op.entityType];
    const resolvedFolderKey = op.targetFolderKey || getDriveFolderKeyForEntity(op.entityType, op.payloadJson);
    const folderId = folderMap[resolvedFolderKey] || folderMap.root;

    await syncRepo.updateOperationProgress(op.id, { status: 'in_progress' });

    const localRow = tableName
      ? await db.getFirstAsync<{
          id: string;
          version?: number;
          updated_at?: string;
          cloud_file_id?: string | null;
          cloud_revision?: string | null;
          checksum?: string | null;
          deleted_at?: string | null;
        }>(`SELECT * FROM ${tableName} WHERE id = ?`, [op.entityId])
      : null;

    const existingCloudFileId = localRow?.cloud_file_id ?? null;

    // Push structured DB operations to Central Cloud / MongoDB / MySQL / PostgreSQL when configured
    if (routing.remoteAdapter && op.operationType !== 'UPLOAD_MEDIA') {
      const payloadObj = safeJsonParse<Record<string, unknown>>(op.payloadJson, {});
      const remoteExisting = await routing.remoteAdapter.getRecord(op.entityType, op.entityId).catch(() => null);
      if (
        remoteExisting &&
        remoteExisting.remoteRevision &&
        localRow?.cloud_revision &&
        remoteExisting.remoteRevision !== localRow.cloud_revision &&
        routing.dbBackend !== 'central_cloud'
      ) {
        await syncRepo.createConflict({
          entityType: op.entityType,
          entityId: op.entityId,
          title: String(remoteExisting.payload.title || remoteExisting.payload.name || op.entityId),
          localJson: op.payloadJson,
          cloudJson: JSON.stringify(remoteExisting.payload),
          localUpdatedAt: localRow.updated_at || op.updatedAt,
          cloudUpdatedAt: remoteExisting.updatedAt || nowIso(),
          cloudRevision: remoteExisting.remoteRevision,
        });
        if (tableName) {
          await db.runAsync(`UPDATE ${tableName} SET sync_status = 'conflict' WHERE id = ?`, [op.entityId]);
        }
        await syncRepo.updateOperationProgress(op.id, { status: 'completed' });
        return 'conflict';
      }

      if (op.operationType === 'DELETE') {
        await routing.remoteAdapter.deleteRecord(op.entityType, op.entityId, String(payloadObj.deletedAt || nowIso()));
        // Also write tombstone JSON to Drive when Google Drive hybrid mode is active
        if (routing.useDriveBackupJson && folderId) {
          await this.driveClient
            .uploadJsonRecord({
              folderId,
              fileName: `${op.entityType}_${op.entityId}.tombstone.json`,
              data: { ...payloadObj, tombstone: true, entityType: op.entityType, entityId: op.entityId },
              appProperties: { entityType: op.entityType, entityId: op.entityId, tombstone: 'true' },
            })
            .catch(() => undefined);
        }
        if (tableName) {
          await db.runAsync(`UPDATE ${tableName} SET sync_status = 'synced' WHERE id = ?`, [op.entityId]);
        }
        await syncRepo.updateOperationProgress(op.id, { status: 'completed' });
        return 'synced';
      }

      const upserted = await routing.remoteAdapter.upsertRecord({
        entityType: op.entityType,
        entityId: op.entityId,
        version: Number(payloadObj.version ?? localRow?.version ?? 1),
        updatedAt: String(payloadObj.updatedAt || localRow?.updated_at || nowIso()),
        deletedAt: null,
        checksum: localRow?.checksum ?? null,
        payload: payloadObj,
      });

      // Mirror structured record JSON into Google Drive structured Database/ folder when Drive+Cloud hybrid active
      if (routing.useDriveBackupJson && folderId) {
        await this.driveClient
          .uploadJsonRecord({
            folderId,
            fileName: `${op.entityType}_${op.entityId}.json`,
            data: payloadObj,
            existingFileId:
              existingCloudFileId && !existingCloudFileId.includes(':') ? existingCloudFileId : null,
            appProperties: {
              entityType: op.entityType,
              entityId: op.entityId,
              version: String(payloadObj.version ?? 1),
            },
          })
          .catch(() => undefined);
      }

      if (tableName) {
        await db.runAsync(
          `UPDATE ${tableName} SET cloud_file_id = COALESCE(cloud_file_id, ?), cloud_revision = ?, sync_status = 'synced' WHERE id = ?`,
          [upserted.remoteId, upserted.remoteRevision, op.entityId]
        );
      }
      await syncRepo.updateOperationProgress(op.id, { status: 'completed' });
      return 'synced';
    }

    // Conflict check before overwriting an existing cloud file on Google Drive
    if (existingCloudFileId && op.operationType !== 'UPLOAD_MEDIA' && routing.dbBackend === 'google_drive_json') {
      try {
        const remoteMeta = await this.driveClient.getFileMetadata(existingCloudFileId);
        if (
          remoteMeta.headRevisionId &&
          localRow?.cloud_revision &&
          remoteMeta.headRevisionId !== localRow.cloud_revision
        ) {
          const remoteJson = await this.driveClient.downloadJsonFile<Record<string, unknown>>(existingCloudFileId);
          await syncRepo.createConflict({
            entityType: op.entityType,
            entityId: op.entityId,
            title: String(remoteJson.title || remoteJson.name || op.entityId),
            localJson: op.payloadJson,
            cloudJson: JSON.stringify(remoteJson),
            localUpdatedAt: localRow.updated_at || op.updatedAt,
            cloudUpdatedAt: remoteMeta.modifiedTime || nowIso(),
            cloudRevision: remoteMeta.headRevisionId,
          });
          if (tableName) {
            await db.runAsync(`UPDATE ${tableName} SET sync_status = 'conflict' WHERE id = ?`, [op.entityId]);
          }
          await syncRepo.updateOperationProgress(op.id, { status: 'completed' });
          return 'conflict';
        }
      } catch {
        // File might not exist remotely yet; proceed with upload
      }
    }

    if (op.operationType === 'DELETE') {
      // Upload tombstone JSON rather than erasing Drive binaries; permanent deletion happens only from Master Trash Bin
      const isMediaEntity =
        op.entityType === 'pdf_book' ||
        op.entityType === 'music_track' ||
        op.entityType === 'poster' ||
        op.entityType === 'taal_kit_item';
      await this.driveClient.uploadJsonRecord({
        folderId,
        fileName: `${op.entityType}_${op.entityId}.tombstone.json`,
        data: {
          ...safeJsonParse<Record<string, unknown>>(op.payloadJson, {}),
          tombstone: true,
          entityType: op.entityType,
          entityId: op.entityId,
        },
        existingFileId: isMediaEntity ? null : existingCloudFileId,
        appProperties: { entityType: op.entityType, entityId: op.entityId, tombstone: 'true' },
      });
      if (tableName) {
        await db.runAsync(`UPDATE ${tableName} SET sync_status = 'synced' WHERE id = ?`, [op.entityId]);
      }
      await syncRepo.updateOperationProgress(op.id, { status: 'completed' });
      return 'synced';
    }

    if (op.operationType === 'UPLOAD_MEDIA' && op.localFilePath) {
      const payload = safeJsonParse<{
        title?: string;
        fileName?: string;
        mimeType?: string;
        mediaType?: string;
      }>(op.payloadJson, {});
      let uploadedMetaId = existingCloudFileId || op.entityId;
      let uploadedRev: string | null = null;

      if (!routing.useDriveMedia && routing.remoteAdapter) {
        // End users without personal Drive storage keep personal local media without mutating Admin Master Drive
        await syncRepo.updateOperationProgress(op.id, { status: 'completed' });
        return 'synced';
      }

      if (routing.useDriveMedia && folderId) {
        const fileName = payload.fileName || `${op.entityType}_${op.entityId}`;
        const mimeType =
          payload.mimeType ||
          (op.entityType === 'pdf_book'
            ? 'application/pdf'
            : op.entityType === 'poster' || op.entityType === 'poster_asset'
              ? 'image/png'
              : payload.mediaType === 'video'
                ? 'video/mp4'
                : 'audio/mpeg');

        const uploadedMeta = await this.driveClient.uploadBinaryResumable({
          folderId,
          fileName,
          mimeType,
          localFilePath: op.localFilePath,
          existingFileId:
            existingCloudFileId && !existingCloudFileId.includes(':') ? existingCloudFileId : null,
          sessionUri: op.uploadSessionUri,
          onSessionUri: async (uri) => {
            await syncRepo.updateOperationProgress(op.id, { uploadSessionUri: uri });
          },
          onProgress: async (bytesUploaded) => {
            await syncRepo.updateOperationProgress(op.id, { bytesUploaded });
          },
        });
        uploadedMetaId = uploadedMeta.id;
        uploadedRev = uploadedMeta.headRevisionId ?? null;

        if (routing.useDriveBackupJson) {
          const metaFolderId =
            op.entityType === 'pdf_book'
              ? folderMap['database.settings'] || folderId
              : op.entityType === 'music_track'
                ? folderMap['database.playlists'] || folderId
                : op.entityType === 'taal_kit_item'
                  ? folderMap['database.taalKit'] || folderId
                  : folderId;

          await this.driveClient
            .uploadJsonRecord({
              folderId: metaFolderId,
              fileName: `${op.entityType}_${op.entityId}.meta.json`,
              data: {
                ...safeJsonParse<Record<string, unknown>>(op.payloadJson, {}),
                cloudFileId: uploadedMeta.id,
                cloudRevision: uploadedRev,
              },
              appProperties: { entityType: op.entityType, entityId: op.entityId, kind: 'metadata' },
            })
            .catch(() => undefined);
        }
      }

      if (routing.remoteAdapter) {
        const payloadObj = safeJsonParse<Record<string, unknown>>(op.payloadJson, {});
        const dbRes = await routing.remoteAdapter.upsertRecord({
          entityType: op.entityType,
          entityId: op.entityId,
          version: Number(payloadObj.version ?? 1),
          updatedAt: String(payloadObj.updatedAt || nowIso()),
          deletedAt: null,
          checksum: localRow?.checksum ?? null,
          payload: { ...payloadObj, cloudFileId: uploadedMetaId },
        });
        uploadedRev = uploadedRev ?? dbRes.remoteRevision;
      }

      if (tableName) {
        await db.runAsync(
          `UPDATE ${tableName} SET cloud_file_id = ?, cloud_revision = ?, sync_status = 'synced' WHERE id = ?`,
          [uploadedMetaId, uploadedRev, op.entityId]
        );
      }
      await syncRepo.updateOperationProgress(op.id, {
        status: 'completed',
        bytesUploaded: op.totalBytes,
      });
      return 'synced';
    }

    if (routing.dbBackend === 'local_sqlite_only') {
      await syncRepo.updateOperationProgress(op.id, { status: 'completed' });
      return 'synced';
    }

    // Standard JSON record CREATE / UPDATE / RESTORE
    const payloadObj = safeJsonParse<Record<string, unknown>>(op.payloadJson, {});
    const meta = await this.driveClient.uploadJsonRecord({
      folderId,
      fileName: `${op.entityType}_${op.entityId}.json`,
      data: payloadObj,
      existingFileId: existingCloudFileId,
      appProperties: {
        entityType: op.entityType,
        entityId: op.entityId,
        version: String(payloadObj.version ?? 1),
      },
    });

    if (tableName) {
      await db.runAsync(
        `UPDATE ${tableName} SET cloud_file_id = ?, cloud_revision = ?, sync_status = 'synced' WHERE id = ?`,
        [meta.id, meta.headRevisionId ?? null, op.entityId]
      );
    }
    await syncRepo.updateOperationProgress(op.id, { status: 'completed' });
    return 'synced';
  }

  private async applyPulledEntityRecord(
    entityType: RecordEntityType,
    entityId: string,
    p: Record<string, unknown>,
    cloudFileId: string | null,
    cloudRevision: string | null,
    updatedAt: string
  ): Promise<'downloaded' | 'conflict' | 'skipped'> {
    const db = await getDatabase();
    const catId = typeof p.categoryId === 'string' ? p.categoryId : null;
    const isDrm = Boolean(p.isDrmProtected);
    if (!canUserSyncEntity(entityType, 'read', catId, isDrm)) {
      return 'skipped';
    }

    if (entityType === 'bhajan') {
      return this.applyPulledBhajan(entityId, p, cloudFileId, cloudRevision, updatedAt);
    }

    if (entityType === 'category') {
      const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM categories WHERE id = ?', [entityId]);
      if (exists) return 'skipped';
      await db.runAsync(
        `INSERT OR IGNORE INTO categories (id, name, gujarati_name, slug, kind, color, icon, sort_order, is_default, created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?)`,
        [
          entityId,
          String(p.name || 'Category'),
          String(p.gujaratiName || ''),
          String(p.slug || entityId),
          String(p.kind || 'bhajan'),
          String(p.color || '#D97706'),
          String(p.icon || 'musical-notes'),
          Number(p.sortOrder || 0),
          p.isDefault ? 1 : 0,
          String(p.createdAt || nowIso()),
          String(p.updatedAt || updatedAt),
          Number(p.version || 1),
          cloudFileId,
          cloudRevision,
        ]
      );
      return 'downloaded';
    }

    if (entityType === 'raag') {
      const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM raags WHERE id = ?', [entityId]);
      if (exists) return 'skipped';
      await db.runAsync(
        `INSERT OR IGNORE INTO raags (id, name, gujarati_name, thaat_id, thaat_name, jaati, vadi, samvadi, aaroh, avaroh, pakad, prahar_id, prahar_name, description, is_favorite, created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?)`,
        [
          entityId,
          String(p.name || 'Raag'),
          String(p.gujaratiName || ''),
          (p.thaatId as string | null) ?? null,
          String(p.thaatName || ''),
          String(p.jaati || ''),
          String(p.vadi || ''),
          String(p.samvadi || ''),
          String(p.aaroh || ''),
          String(p.avaroh || ''),
          String(p.pakad || ''),
          (p.praharId as string | null) ?? null,
          String(p.praharName || ''),
          String(p.description || ''),
          p.isFavorite ? 1 : 0,
          String(p.createdAt || nowIso()),
          String(p.updatedAt || updatedAt),
          Number(p.version || 1),
          cloudFileId,
          cloudRevision,
        ]
      );
      return 'downloaded';
    }

    if (entityType === 'event_booking') {
      const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM event_bookings WHERE id = ?', [entityId]);
      if (exists) return 'skipped';
      await db.runAsync(
        `INSERT OR IGNORE INTO event_bookings (id, title, category, event_date, event_time, end_time, venue, address, organizer_name, organizer_phone, scale_sur, linked_performance_list_id, honorarium_amount, advance_amount, status, reminder_enabled, reminder_minutes_before, notes, created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?)`,
        [
          entityId,
          String(p.title || 'Program'),
          String(p.category || 'Bhajan Sandhya'),
          String(p.eventDate || nowIso().slice(0, 10)),
          String(p.eventTime || '20:00'),
          String(p.endTime || ''),
          String(p.venue || ''),
          String(p.address || ''),
          String(p.organizerName || ''),
          String(p.organizerPhone || ''),
          String(p.scaleSur || ''),
          (p.linkedPerformanceListId as string | null) ?? null,
          String(p.honorariumAmount || ''),
          String(p.advanceAmount || ''),
          String(p.status || 'booked'),
          p.reminderEnabled !== false ? 1 : 0,
          Number(p.reminderMinutesBefore ?? 60),
          String(p.notes || ''),
          String(p.createdAt || nowIso()),
          String(p.updatedAt || updatedAt),
          Number(p.version || 1),
          cloudFileId,
          cloudRevision,
        ]
      );
      return 'downloaded';
    }

    if (entityType === 'performance_list') {
      const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM performance_lists WHERE id = ?', [entityId]);
      if (exists) return 'skipped';
      await db.runAsync(
        `INSERT OR IGNORE INTO performance_lists (id, title, category_name, subcategory_name, description, cover_color, cover_icon, event_date, venue, estimated_minutes, sort_order, is_archived, is_favorite, created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?)`,
        [
          entityId,
          String(p.title || 'Performance List'),
          String(p.categoryName || ''),
          String(p.subcategoryName || ''),
          String(p.description || ''),
          String(p.coverColor || '#EA580C'),
          String(p.coverIcon || 'mic'),
          (p.eventDate as string | null) ?? null,
          String(p.venue || ''),
          Number(p.estimatedMinutes || 0),
          Number(p.sortOrder || 0),
          p.isArchived ? 1 : 0,
          p.isFavorite ? 1 : 0,
          String(p.createdAt || nowIso()),
          String(p.updatedAt || updatedAt),
          Number(p.version || 1),
          cloudFileId,
          cloudRevision,
        ]
      );
      return 'downloaded';
    }

    if (entityType === 'pdf_book') {
      const exists = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM pdf_books WHERE id = ? OR (cloud_file_id IS NOT NULL AND cloud_file_id = ?)',
        [entityId, cloudFileId]
      );
      if (exists) return 'skipped';
      await db.runAsync(
        `INSERT OR IGNORE INTO pdf_books (
          id, title, category_id, book_category, description, author, tags_json,
          file_name, file_size_bytes, page_count, last_opened_page, local_path,
          is_downloaded, is_drm_protected, is_favorite, created_at, updated_at,
          version, sync_status, cloud_file_id, cloud_revision
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, 0, ?, 0, ?, ?, ?, 'synced', ?, ?)`,
        [
          entityId,
          String(p.title || p.fileName || 'PDF Book'),
          catId,
          String(p.bookCategory || 'Bhajan Books'),
          String(p.description || ''),
          String(p.author || ''),
          JSON.stringify(p.tags || []),
          String(p.fileName || `${entityId}.pdf`),
          Number(p.fileSizeBytes || 0),
          Number(p.pageCount || 0),
          isDrm ? 1 : 0,
          String(p.createdAt || nowIso()),
          String(p.updatedAt || updatedAt),
          Number(p.version || 1),
          (p.cloudFileId as string | null) ?? cloudFileId,
          cloudRevision,
        ]
      );
      return 'downloaded';
    }

    if (entityType === 'music_track') {
      const exists = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM music_tracks WHERE id = ? OR (cloud_file_id IS NOT NULL AND cloud_file_id = ?)',
        [entityId, cloudFileId]
      );
      if (exists) return 'skipped';
      await db.runAsync(
        `INSERT OR IGNORE INTO music_tracks (
          id, title, album_name, category, singer, instrument, raag_name, scale_sur, taal,
          tempo_bpm, duration_seconds, mime_type, file_size_bytes, local_path,
          is_downloaded, is_drm_protected, is_favorite, tags_json, notes,
          created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, 0, ?, ?, ?, ?, ?, 'synced', ?, ?)`,
        [
          entityId,
          String(p.title || 'Audio Track'),
          String(p.albumName || ''),
          String(p.category || 'Audio'),
          String(p.singer || ''),
          String(p.instrument || ''),
          String(p.raagName || ''),
          String(p.scaleSur || ''),
          String(p.taal || ''),
          (p.tempoBpm as number | null) ?? null,
          Number(p.durationSeconds || 0),
          String(p.mimeType || 'audio/mpeg'),
          Number(p.fileSizeBytes || 0),
          isDrm ? 1 : 0,
          JSON.stringify(p.tags || []),
          String(p.notes || ''),
          String(p.createdAt || nowIso()),
          String(p.updatedAt || updatedAt),
          Number(p.version || 1),
          (p.cloudFileId as string | null) ?? cloudFileId,
          cloudRevision,
        ]
      );
      return 'downloaded';
    }

    if (entityType === 'taal_kit_item') {
      const exists = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM taal_kit_items WHERE id = ? OR (cloud_file_id IS NOT NULL AND cloud_file_id = ?)',
        [entityId, cloudFileId]
      );
      if (exists) return 'skipped';
      await db.runAsync(
        `INSERT OR IGNORE INTO taal_kit_items (
          id, title, taal_name, matra_count, scale_sur, tempo_bpm, media_type, mime_type,
          file_name, file_size_bytes, description, category_id, local_path,
          is_downloaded, is_drm_protected, is_favorite, tags_json, notes,
          created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, 0, ?, ?, ?, ?, ?, 'synced', ?, ?)`,
        [
          entityId,
          String(p.title || 'Taal Kit'),
          String(p.taalName || 'Keherva'),
          Number(p.matraCount || 8),
          String(p.scaleSur || ''),
          (p.tempoBpm as number | null) ?? null,
          String(p.mediaType || 'audio'),
          String(p.mimeType || (p.mediaType === 'video' ? 'video/mp4' : 'audio/mpeg')),
          String(p.fileName || `${entityId}`),
          Number(p.fileSizeBytes || 0),
          String(p.description || ''),
          catId,
          p.isDrmProtected !== false ? 1 : 0,
          JSON.stringify(p.tags || []),
          String(p.notes || ''),
          String(p.createdAt || nowIso()),
          String(p.updatedAt || updatedAt),
          Number(p.version || 1),
          (p.cloudFileId as string | null) ?? cloudFileId,
          cloudRevision,
        ]
      );
      return 'downloaded';
    }

    if (entityType === 'saakhi_item') {
      const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM saakhi_items WHERE id = ?', [entityId]);
      if (exists) return 'skipped';
      await db.runAsync(
        `INSERT OR IGNORE INTO saakhi_items (
          id, verse_type, title, content_gujarati, content_hindi, content_other,
          meaning_notes, poet_writer, raag_name, category_label, linked_bhajan_id,
          tags_json, is_favorite, created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?)`,
        [
          entityId,
          String(p.verseType || 'saakhi'),
          String(p.title || 'Saakhi'),
          String(p.contentGujarati || ''),
          String(p.contentHindi || ''),
          String(p.contentOther || ''),
          String(p.meaningNotes || ''),
          String(p.poetWriter || ''),
          String(p.raagName || ''),
          String(p.categoryLabel || 'Santvani Saakhi'),
          (p.linkedBhajanId as string | null) ?? null,
          JSON.stringify(p.tags || []),
          p.isFavorite ? 1 : 0,
          String(p.createdAt || nowIso()),
          String(p.updatedAt || updatedAt),
          Number(p.version || 1),
          cloudFileId,
          cloudRevision,
        ]
      );
      return 'downloaded';
    }

    if (entityType === 'poster_asset') {
      const resolvedCloudId =
        typeof p.cloudFileId === 'string' && p.cloudFileId ? p.cloudFileId : cloudFileId;
      const exists = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM poster_assets WHERE id = ? OR (cloud_file_id IS NOT NULL AND cloud_file_id = ?)',
        [entityId, resolvedCloudId || '']
      );
      if (exists) {
        await db.runAsync(
          `UPDATE poster_assets SET
             name = COALESCE(NULLIF(?, ''), name),
             asset_category = COALESCE(NULLIF(?, ''), asset_category),
             svg_markup = COALESCE(?, svg_markup),
             cloud_file_id = COALESCE(cloud_file_id, ?),
             sync_status = 'synced',
             updated_at = ?
           WHERE id = ?`,
          [
            String(p.name || ''),
            String(p.assetCategory || ''),
            typeof p.svgMarkup === 'string' ? p.svgMarkup : null,
            resolvedCloudId,
            String(p.updatedAt || updatedAt),
            exists.id,
          ]
        );
        return 'skipped';
      }
      const tags = Array.isArray(p.tags) ? p.tags : [String(p.assetCategory || 'clipart')];
      const svgMarkup = typeof p.svgMarkup === 'string' ? p.svgMarkup : null;
      await db.runAsync(
        `INSERT OR IGNORE INTO poster_assets (
          id, name, asset_category, mime_type, file_name, file_size_bytes,
          local_path, svg_markup, is_downloaded, tags_json,
          created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision
        ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 'synced', ?, ?)`,
        [
          entityId,
          String(p.name || p.title || 'Poster Asset'),
          String(p.assetCategory || 'clipart'),
          String(p.mimeType || 'image/png'),
          String(p.fileName || `${entityId}.png`),
          Number(p.fileSizeBytes || 0),
          svgMarkup,
          svgMarkup ? 1 : 0,
          JSON.stringify(tags),
          String(p.createdAt || nowIso()),
          String(p.updatedAt || updatedAt),
          Number(p.version || 1),
          resolvedCloudId,
          cloudRevision,
        ]
      );
      return 'downloaded';
    }

    return 'skipped';
  }

  private async pullRemoteMetadata(
    folderMap: Record<string, string>,
    onStep?: (label: string) => void
  ): Promise<{ downloaded: number; conflicts: number }> {
    const db = await getDatabase();
    let downloaded = 0;
    let conflicts = 0;

    const jsonTargets: { folderKey: string; entityType: RecordEntityType }[] = [
      { folderKey: 'database.categories', entityType: 'category' },
      { folderKey: 'database.raags', entityType: 'raag' },
      { folderKey: 'database.bhajans', entityType: 'bhajan' },
      { folderKey: 'database.songs', entityType: 'bhajan' },
      { folderKey: 'database.performanceLists', entityType: 'performance_list' },
      { folderKey: 'database.events', entityType: 'event_booking' },
      { folderKey: 'database.taalKit', entityType: 'taal_kit_item' },
      { folderKey: 'posters.assets', entityType: 'poster_asset' },
    ];

    for (const target of jsonTargets) {
      onStep?.(`Scanning ${target.folderKey}...`);
      if (!canUserSyncEntity(target.entityType, 'read')) continue;
      const folderId = folderMap[target.folderKey];
      if (!folderId) continue;

      let files: Awaited<ReturnType<DriveClient['listFilesInFolder']>> = [];
      try {
        files = await this.driveClient.listFilesInFolder(folderId);
      } catch {
        continue;
      }

      for (const f of files) {
        if (!f.name.endsWith('.json')) continue;
        const entityId = f.appProperties?.entityId || f.id;

        if (f.name.endsWith('.tombstone.json') || f.appProperties?.tombstone === 'true') {
          const table = ENTITY_TABLE_MAP[target.entityType];
          if (table) {
            await db.runAsync(
              `UPDATE ${table} SET deleted_at = COALESCE(deleted_at, ?), sync_status = 'synced' WHERE id = ?`,
              [f.modifiedTime || nowIso(), entityId]
            );
          }
          continue;
        }

        try {
          const remote = await this.driveClient.downloadJsonFile<Record<string, unknown>>(f.id);
          const effectiveType: RecordEntityType =
            f.appProperties?.entityType === 'saakhi_item' || Boolean(remote.verseType && remote.contentGujarati !== undefined)
              ? 'saakhi_item'
              : target.entityType;
          const outcome = await this.applyPulledEntityRecord(
            effectiveType,
            String(remote.id || entityId),
            remote,
            f.id,
            f.headRevisionId ?? null,
            f.modifiedTime || nowIso()
          );
          if (outcome === 'downloaded') downloaded += 1;
          else if (outcome === 'conflict') conflicts += 1;
        } catch {
          // Skip malformed or transient JSON file
        }
      }
    }

    // Discover media binaries uploaded directly into Google Drive's structured folders & parent/root folders
    const mediaFolderTargets: {
      folderKey: string;
      entityType: 'pdf_book' | 'music_track' | 'taal_kit_item' | 'poster_asset' | 'auto';
      subLabel: string;
    }[] = [
      { folderKey: 'pdfBooks.bhajanBooks', entityType: 'pdf_book', subLabel: 'Bhajan Books' },
      { folderKey: 'pdfBooks.santvaniBooks', entityType: 'pdf_book', subLabel: 'Santvani Books' },
      { folderKey: 'pdfBooks.raagBooks', entityType: 'pdf_book', subLabel: 'Raag Books' },
      { folderKey: 'pdfBooks.otherBooks', entityType: 'pdf_book', subLabel: 'Other Books' },
      { folderKey: 'pdfBooks', entityType: 'pdf_book', subLabel: 'Other Books' },
      { folderKey: 'musicLibrary.audio', entityType: 'music_track', subLabel: 'Audio' },
      { folderKey: 'musicLibrary.albums', entityType: 'music_track', subLabel: 'Albums' },
      { folderKey: 'musicLibrary.instrumentals', entityType: 'music_track', subLabel: 'Instrumentals' },
      { folderKey: 'musicLibrary.tanpura', entityType: 'music_track', subLabel: 'Tanpura' },
      { folderKey: 'musicLibrary.otherMusic', entityType: 'music_track', subLabel: 'Other Music' },
      { folderKey: 'musicLibrary', entityType: 'music_track', subLabel: 'Audio' },
      { folderKey: 'taalKit.audio', entityType: 'taal_kit_item', subLabel: 'audio' },
      { folderKey: 'taalKit.video', entityType: 'taal_kit_item', subLabel: 'video' },
      { folderKey: 'taalKit', entityType: 'taal_kit_item', subLabel: 'audio' },
      { folderKey: 'posters.assets', entityType: 'poster_asset', subLabel: 'clipart' },
      { folderKey: 'root', entityType: 'auto', subLabel: 'Drive Root' },
    ];

    for (const target of mediaFolderTargets) {
      onStep?.(`Scanning Drive: ${target.subLabel}...`);
      const folderId = folderMap[target.folderKey];
      if (!folderId) continue;

      let files: Awaited<ReturnType<DriveClient['listFilesInFolder']>> = [];
      try {
        files = await this.driveClient.listFilesInFolder(folderId);
      } catch {
        continue;
      }

      for (const f of files) {
        if (f.mimeType === 'application/vnd.google-apps.folder' || f.name.endsWith('.json')) continue;
        const lowerName = f.name.toLowerCase();
        const lowerMime = (f.mimeType || '').toLowerCase();

        let resolvedType: 'pdf_book' | 'music_track' | 'taal_kit_item' | 'poster_asset';
        let resolvedSubLabel = target.subLabel;

        if (target.entityType === 'auto') {
          if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
            resolvedType = 'pdf_book';
            resolvedSubLabel = 'Other Books';
          } else if (
            lowerMime.startsWith('audio/') ||
            /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(lowerName)
          ) {
            resolvedType = 'music_track';
            resolvedSubLabel = 'Audio';
          } else if (
            lowerMime.startsWith('video/') ||
            /\.(mp4|mov|webm|mkv)$/i.test(lowerName)
          ) {
            resolvedType = 'taal_kit_item';
            resolvedSubLabel = 'video';
          } else {
            continue;
          }
        } else if (target.entityType === 'taal_kit_item' && target.folderKey === 'taalKit') {
          resolvedType = 'taal_kit_item';
          resolvedSubLabel = lowerMime.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/i.test(lowerName) ? 'video' : 'audio';
        } else {
          resolvedType = target.entityType;
        }

        if (!canUserSyncEntity(resolvedType, 'read')) continue;
        const isDrm = f.appProperties?.isDrmProtected === 'true' || resolvedType === 'taal_kit_item';
        const catId = f.appProperties?.categoryId || null;
        if (!canUserSyncEntity(resolvedType, 'read', catId, isDrm)) continue;

        const entityId = f.appProperties?.entityId || `drv_${f.id}`;
        const cleanTitle = f.name.replace(/\.[^/.]+$/, '');
        const payload: Record<string, unknown> =
          resolvedType === 'pdf_book'
            ? {
                title: cleanTitle,
                fileName: f.name,
                bookCategory: resolvedSubLabel,
                fileSizeBytes: Number(f.size || 0),
                isDrmProtected: f.appProperties?.isDrmProtected === 'true',
                categoryId: catId,
              }
            : resolvedType === 'music_track'
              ? {
                  title: cleanTitle,
                  category: resolvedSubLabel,
                  mimeType: f.mimeType || 'audio/mpeg',
                  fileSizeBytes: Number(f.size || 0),
                  isDrmProtected: f.appProperties?.isDrmProtected === 'true',
                  categoryId: catId,
                }
              : resolvedType === 'poster_asset'
                ? {
                    name: cleanTitle,
                    assetCategory:
                      (f.appProperties?.assetCategory as string) ||
                      (/frame|border/i.test(lowerName)
                        ? 'frame'
                        : /calli|font|title|guj/i.test(lowerName)
                          ? 'calligraphy'
                          : /bg|back|mandala/i.test(lowerName)
                            ? 'background'
                            : /yt|insta|fb|social|whatsapp|live/i.test(lowerName)
                              ? 'social'
                              : 'clipart'),
                    mimeType: f.mimeType || (lowerName.endsWith('.svg') ? 'image/svg+xml' : 'image/png'),
                    fileName: f.name,
                    fileSizeBytes: Number(f.size || 0),
                    tags: ['drive', resolvedSubLabel],
                  }
                : {
                    title: cleanTitle,
                    taalName: f.appProperties?.taalName || 'Keherva',
                    mediaType: resolvedSubLabel === 'video' ? 'video' : 'audio',
                    mimeType: f.mimeType || (resolvedSubLabel === 'video' ? 'video/mp4' : 'audio/mpeg'),
                    fileName: f.name,
                    fileSizeBytes: Number(f.size || 0),
                    isDrmProtected: true,
                    categoryId: catId,
                  };

        const outcome = await this.applyPulledEntityRecord(
          resolvedType,
          entityId,
          payload,
          f.id,
          f.headRevisionId ?? null,
          f.modifiedTime || nowIso()
        );
        if (outcome === 'downloaded') downloaded += 1;
      }
    }

    return { downloaded, conflicts };
  }

  private async applyPulledBhajan(
    entityId: string,
    remote: Record<string, unknown>,
    cloudFileId: string | null,
    cloudRevision: string | null,
    cloudUpdatedAt: string
  ): Promise<'downloaded' | 'conflict' | 'skipped'> {
    const db = await getDatabase();
    const local = await db.getFirstAsync<{
      id: string;
      updated_at: string;
      version: number;
      sync_status: string;
      cloud_revision: string | null;
      deleted_at: string | null;
    }>('SELECT id, updated_at, version, sync_status, cloud_revision, deleted_at FROM bhajans WHERE id = ?', [entityId]);

    if (local?.deleted_at) {
      return 'skipped';
    }

    if (!local) {
      const checksum = await computeChecksum(JSON.stringify(remote));
      await db.runAsync(
        `INSERT OR IGNORE INTO bhajans (
          id, entry_type, title, alternate_title, saakhi_doha, linked_saakhi_id,
          gujarati_lyrics, hindi_lyrics, other_lyrics,
          category_id, poet_writer, raag_name, thaat, prahar, scale_sur, taal, laya,
          music_track_id, linked_pdf_book_id, linked_pdf_page, notes, tags_json, is_favorite,
          created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision, checksum
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?, ?)`,
        [
          String(remote.id || entityId),
          String(remote.entryType || 'bhajan'),
          String(remote.title || 'Untitled'),
          String(remote.alternateTitle || ''),
          String(remote.saakhiDoha || ''),
          (remote.linkedSaakhiId as string | null) ?? null,
          String(remote.gujaratiLyrics || ''),
          String(remote.hindiLyrics || ''),
          String(remote.otherLyrics || ''),
          (remote.categoryId as string | null) ?? null,
          String(remote.poetWriter || ''),
          String(remote.raagName || ''),
          String(remote.thaat || ''),
          String(remote.prahar || ''),
          String(remote.scaleSur || ''),
          String(remote.taal || ''),
          String(remote.laya || ''),
          (remote.musicTrackId as string | null) ?? null,
          (remote.linkedPdfBookId as string | null) ?? null,
          (remote.linkedPdfPage as number | null) ?? null,
          String(remote.notes || ''),
          JSON.stringify(remote.tags || []),
          remote.isFavorite ? 1 : 0,
          String(remote.createdAt || nowIso()),
          String(remote.updatedAt || cloudUpdatedAt),
          Number(remote.version || 1),
          cloudFileId,
          cloudRevision,
          checksum,
        ]
      );
      return 'downloaded';
    }

    if (
      local.sync_status === 'pending' &&
      cloudRevision &&
      local.cloud_revision &&
      cloudRevision !== local.cloud_revision
    ) {
      await syncRepo.createConflict({
        entityType: 'bhajan',
        entityId,
        title: String(remote.title || entityId),
        localJson: JSON.stringify(local),
        cloudJson: JSON.stringify(remote),
        localUpdatedAt: local.updated_at,
        cloudUpdatedAt,
        cloudRevision,
      });
      return 'conflict';
    }

    return 'skipped';
  }

  private async pullFromRemoteDatabase(
    adapter: RemoteDatabaseAdapter
  ): Promise<{ downloaded: number; conflicts: number }> {
    const db = await getDatabase();
    let downloaded = 0;
    let conflicts = 0;

    const entityTypes: RecordEntityType[] = [
      'category',
      'raag',
      'bhajan',
      'saakhi_item',
      'pdf_book',
      'music_track',
      'taal_kit_item',
      'performance_list',
      'performance_list_item',
      'event_booking',
      'poster_asset',
    ];
    const readableTypes = entityTypes.filter((entityType) => canUserSyncEntity(entityType, 'read'));
    const fetched = await Promise.all(
      readableTypes.map(async (entityType) => {
        try {
          const envelopes = await adapter.listRecords(entityType);
          return { entityType, envelopes };
        } catch {
          return { entityType, envelopes: [] as Awaited<ReturnType<RemoteDatabaseAdapter['listRecords']>> };
        }
      })
    );

    for (const { entityType, envelopes } of fetched) {
      for (const env of envelopes) {
        const table = ENTITY_TABLE_MAP[entityType];
        if (env.deletedAt && table) {
          await db.runAsync(
            `UPDATE ${table} SET deleted_at = COALESCE(deleted_at, ?), sync_status = 'synced' WHERE id = ?`,
            [env.deletedAt, env.entityId]
          );
          continue;
        }

        const outcome = await this.applyPulledEntityRecord(
          entityType,
          env.entityId,
          env.payload,
          env.remoteId ?? env.entityId,
          env.remoteRevision ?? null,
          env.updatedAt
        );
        if (outcome === 'downloaded') downloaded += 1;
        else if (outcome === 'conflict') conflicts += 1;
      }
    }

    return { downloaded, conflicts };
  }

  async resolveConflict(
    conflict: SyncConflict,
    choice: 'keep_local' | 'keep_cloud' | 'save_both' | 'restore_revision',
    revisionPayload?: Record<string, unknown>
  ): Promise<void> {
    const db = await getDatabase();
    const table = ENTITY_TABLE_MAP[conflict.entityType];

    if (choice === 'keep_local') {
      if (table) {
        await db.runAsync(
          `UPDATE ${table} SET sync_status = 'pending', version = version + 1, updated_at = ? WHERE id = ?`,
          [nowIso(), conflict.entityId]
        );
      }
      await db.runAsync(
        `INSERT INTO sync_operations (id, entity_type, entity_id, operation_type, payload_json, status, retry_count, created_at, updated_at)
         VALUES (?, ?, ?, 'UPDATE', ?, 'queued', 0, ?, ?)`,
        [generateUUID(), conflict.entityType, conflict.entityId, conflict.localJson, nowIso(), nowIso()]
      );
    } else if (choice === 'keep_cloud' || choice === 'restore_revision') {
      const data = revisionPayload ?? safeJsonParse<Record<string, unknown>>(conflict.cloudJson, {});
      if (conflict.entityType === 'bhajan') {
        await db.runAsync(
          `UPDATE bhajans SET title = ?, gujarati_lyrics = ?, hindi_lyrics = ?, notes = ?, version = ?, sync_status = 'synced', cloud_revision = ?, updated_at = ? WHERE id = ?`,
          [
            String(data.title || 'Untitled'),
            String(data.gujaratiLyrics || ''),
            String(data.hindiLyrics || ''),
            String(data.notes || ''),
            Number(data.version || 1) + 1,
            conflict.cloudRevision,
            nowIso(),
            conflict.entityId,
          ]
        );
      } else if (table) {
        await db.runAsync(
          `UPDATE ${table} SET sync_status = 'synced', cloud_revision = ?, updated_at = ? WHERE id = ?`,
          [conflict.cloudRevision, nowIso(), conflict.entityId]
        );
      }
    } else if (choice === 'save_both') {
      // Keep local under original ID, duplicate cloud copy with a new UUID
      const cloudData = safeJsonParse<Record<string, unknown>>(conflict.cloudJson, {});
      if (conflict.entityType === 'bhajan') {
        const newId = generateUUID();
        const ts = nowIso();
        await db.runAsync(
          `INSERT INTO bhajans (id, entry_type, title, gujarati_lyrics, hindi_lyrics, poet_writer, raag_name, notes, created_at, updated_at, version, sync_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending')`,
          [
            newId,
            String(cloudData.entryType || 'bhajan'),
            `${String(cloudData.title || 'Record')} (Cloud Copy)`,
            String(cloudData.gujaratiLyrics || ''),
            String(cloudData.hindiLyrics || ''),
            String(cloudData.poetWriter || ''),
            String(cloudData.raagName || ''),
            String(cloudData.notes || ''),
            ts,
            ts,
          ]
        );
      }
      if (table) {
        await db.runAsync(`UPDATE ${table} SET sync_status = 'pending' WHERE id = ?`, [conflict.entityId]);
      }
    }

    await syncRepo.resolveConflict(conflict.id, choice);
  }
}

export const syncEngine = new SyncEngine();

export function registerBackgroundSyncTask(): void {
  try {
    if (!TaskManager.isTaskDefined(BACKGROUND_SYNC_TASK)) {
      TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
        try {
          const result = await syncEngine.runSyncNow();
          return result.executed
            ? BackgroundTask.BackgroundTaskResult.Success
            : BackgroundTask.BackgroundTaskResult.Failed;
        } catch {
          return BackgroundTask.BackgroundTaskResult.Failed;
        }
      });
    }
  } catch {
    // TaskManager unavailable in test / web contexts
  }
}

export async function enableBackgroundSyncSchedule(): Promise<void> {
  try {
    registerBackgroundSyncTask();
    await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, {
      minimumInterval: 30,
    });
  } catch {
    // OS / simulator may restrict background tasks; pending queue remains for foreground sync
  }
}

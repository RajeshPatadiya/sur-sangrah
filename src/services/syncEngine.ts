import * as BackgroundTask from 'expo-background-task';
import * as Network from 'expo-network';
import * as TaskManager from 'expo-task-manager';
import { DEFAULT_DRIVE_STRUCTURE, type DriveFolderConfig } from '@/config/appConfig';
import { getDatabase } from '@/db/client';
import { activityRepo } from '@/db/repositories/activityRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import type { RecordEntityType, SyncConflict, SyncOperation } from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { computeChecksum, generateUUID, nowIso } from '@/utils/id';
import { googleDriveApi, type DriveClient } from './googleDriveApi';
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

export interface SyncProgressListener {
  (state: {
    isSyncing: boolean;
    currentItem: string | null;
    processed: number;
    total: number;
    lastError: string | null;
  }): void;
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
  event_booking: 'event_bookings',
};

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

  setDriveClient(client: DriveClient): void {
    this.driveClient = client;
  }

  setRemoteDatabaseAdapter(adapter: RemoteDatabaseAdapter | null): void {
    this.remoteAdapterOverride = adapter;
  }

  subscribe(listener: SyncProgressListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(state: Parameters<SyncProgressListener>[0]): void {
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

    const settings = await settingsRepo.getSettings();
    const useDriveMedia = settings.mediaStorageBackend === 'google_drive';
    const dbBackend = settings.structuredDatabaseBackend || 'google_drive_json';
    const useDriveJson = dbBackend === 'google_drive_json';
    const needsDrive = useDriveMedia || useDriveJson;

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
    if (needsDrive && !account) {
      return {
        executed: false,
        reason: 'Google Drive account is not connected. Connect Drive or switch Storage Mode in Settings.',
        uploadedCount: 0,
        downloadedCount: 0,
        conflictCount: 0,
        failedCount: 0,
      };
    }

    const remoteAdapter =
      this.remoteAdapterOverride ?? (await createRemoteDatabaseAdapter(settings));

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
      if (needsDrive && account) {
        const folderConfig = safeJsonParse<DriveFolderConfig>(
          settings.driveFolderStructureJson,
          DEFAULT_DRIVE_STRUCTURE
        );
        folderConfig.rootName = settings.driveRootFolderName || folderConfig.rootName;
        folderMap = await this.driveClient.ensureFolderStructure(folderConfig);
      }

      const pendingOps = await syncRepo.listPendingOperations();
      const total = pendingOps.length;

      this.emit({
        isSyncing: true,
        currentItem: 'Preparing synchronization...',
        processed: 0,
        total,
        lastError: null,
      });

      for (let i = 0; i < pendingOps.length; i++) {
        const op = pendingOps[i];
        if (!isModuleEnabledForEntity(settings.syncModules, op.entityType)) {
          continue;
        }

        this.emit({
          isSyncing: true,
          currentItem: `${op.operationType} ${op.entityType}`,
          processed: i,
          total,
          lastError: null,
        });

        try {
          const outcome = await this.processOperation(op, folderMap, {
            useDriveMedia,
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
      }

      if (useDriveJson) {
        const pulled = await this.pullRemoteMetadata(folderMap);
        downloadedCount += pulled.downloaded;
        conflictCount += pulled.conflicts;
      }

      if (remoteAdapter) {
        const pulledDb = await this.pullFromRemoteDatabase(remoteAdapter);
        downloadedCount += pulledDb.downloaded;
        conflictCount += pulledDb.conflicts;
      }

      if (needsDrive && account) {
        await this.driveClient.refreshQuota().catch(() => undefined);
        await syncRepo.upsertDriveAccount({ ...account, lastSyncedAt: nowIso() });
      }
      await activityRepo.log({
        eventType: 'sync',
        recordTitle: remoteAdapter
          ? `Sync (${useDriveMedia ? 'Google Drive + ' : ''}${remoteAdapter.displayName})`
          : 'Google Drive Sync',
        metadata: { uploadedCount, downloadedCount, conflictCount, failedCount, dbBackend },
      });

      this.emit({
        isSyncing: false,
        currentItem: null,
        processed: total,
        total,
        lastError: null,
      });

      return {
        executed: true,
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
        processed: 0,
        total: 0,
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

  private async processOperation(
    op: SyncOperation,
    folderMap: Record<string, string>,
    routing: {
      useDriveMedia: boolean;
      dbBackend: string;
      remoteAdapter: RemoteDatabaseAdapter | null;
    }
  ): Promise<'synced' | 'conflict'> {
    const db = await getDatabase();
    const tableName = ENTITY_TABLE_MAP[op.entityType];
    const folderId = folderMap[op.targetFolderKey || 'database.bhajans'] || folderMap.root;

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

    // Route structured DB operations to MongoDB / MySQL / PostgreSQL when configured
    if (routing.remoteAdapter && op.operationType !== 'UPLOAD_MEDIA') {
      const payloadObj = safeJsonParse<Record<string, unknown>>(op.payloadJson, {});
      const remoteExisting = await routing.remoteAdapter.getRecord(op.entityType, op.entityId).catch(() => null);
      if (
        remoteExisting &&
        remoteExisting.remoteRevision &&
        localRow?.cloud_revision &&
        remoteExisting.remoteRevision !== localRow.cloud_revision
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
        op.entityType === 'pdf_book' || op.entityType === 'music_track' || op.entityType === 'poster';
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
      const payload = safeJsonParse<{ title?: string; fileName?: string; mimeType?: string }>(op.payloadJson, {});
      let uploadedMetaId = existingCloudFileId || op.entityId;
      let uploadedRev: string | null = null;

      if (routing.useDriveMedia && folderId) {
        const fileName = payload.fileName || `${op.entityType}_${op.entityId}`;
        const mimeType =
          payload.mimeType ||
          (op.entityType === 'pdf_book'
            ? 'application/pdf'
            : op.entityType === 'poster'
              ? 'image/png'
              : 'audio/mpeg');

        const uploadedMeta = await this.driveClient.uploadBinaryResumable({
          folderId,
          fileName,
          mimeType,
          localFilePath: op.localFilePath,
          existingFileId: existingCloudFileId,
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

        if (routing.dbBackend === 'google_drive_json') {
          const metaFolderId =
            op.entityType === 'pdf_book'
              ? folderMap['database.settings'] || folderId
              : op.entityType === 'music_track'
                ? folderMap['database.playlists'] || folderId
                : folderId;

          await this.driveClient.uploadJsonRecord({
            folderId: metaFolderId,
            fileName: `${op.entityType}_${op.entityId}.meta.json`,
            data: {
              ...safeJsonParse<Record<string, unknown>>(op.payloadJson, {}),
              cloudFileId: uploadedMeta.id,
              cloudRevision: uploadedRev,
            },
            appProperties: { entityType: op.entityType, entityId: op.entityId, kind: 'metadata' },
          });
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

  private async pullRemoteMetadata(folderMap: Record<string, string>): Promise<{ downloaded: number; conflicts: number }> {
    const db = await getDatabase();
    let downloaded = 0;
    let conflicts = 0;

    const syncTargets: { folderKey: string; entityType: RecordEntityType }[] = [
      { folderKey: 'database.bhajans', entityType: 'bhajan' },
      { folderKey: 'database.songs', entityType: 'bhajan' },
      { folderKey: 'database.performanceLists', entityType: 'performance_list' },
    ];

    for (const target of syncTargets) {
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
        const entityId = f.appProperties?.entityId;
        if (!entityId) continue;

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

        if (target.entityType === 'bhajan' && f.name.startsWith('bhajan_')) {
          const remote = await this.driveClient.downloadJsonFile<Record<string, unknown>>(f.id);
          const outcome = await this.applyPulledBhajan(
            entityId,
            remote,
            f.id,
            f.headRevisionId ?? null,
            f.modifiedTime || nowIso()
          );
          if (outcome === 'downloaded') downloaded += 1;
          else if (outcome === 'conflict') conflicts += 1;
        }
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
          id, entry_type, title, alternate_title, gujarati_lyrics, hindi_lyrics, other_lyrics,
          category_id, poet_writer, raag_name, thaat, prahar, scale_sur, taal, laya,
          music_track_id, linked_pdf_book_id, linked_pdf_page, notes, tags_json, is_favorite,
          created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision, checksum
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?, ?)`,
        [
          String(remote.id || entityId),
          String(remote.entryType || 'bhajan'),
          String(remote.title || 'Untitled'),
          String(remote.alternateTitle || ''),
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
      'performance_list',
      'performance_list_item',
      'event_booking',
    ];
    for (const entityType of entityTypes) {
      let envelopes: Awaited<ReturnType<RemoteDatabaseAdapter['listRecords']>> = [];
      try {
        envelopes = await adapter.listRecords(entityType);
      } catch {
        continue;
      }

      for (const env of envelopes) {
        const table = ENTITY_TABLE_MAP[entityType];
        if (env.deletedAt && table) {
          await db.runAsync(
            `UPDATE ${table} SET deleted_at = COALESCE(deleted_at, ?), sync_status = 'synced' WHERE id = ?`,
            [env.deletedAt, env.entityId]
          );
          continue;
        }

        if (entityType === 'category') {
          const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM categories WHERE id = ?', [env.entityId]);
          if (!exists) {
            const p = env.payload;
            await db.runAsync(
              `INSERT OR IGNORE INTO categories (id, name, gujarati_name, slug, kind, color, icon, sort_order, is_default, created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?)`,
              [
                env.entityId,
                String(p.name || 'Category'),
                String(p.gujaratiName || ''),
                String(p.slug || env.entityId),
                String(p.kind || 'bhajan'),
                String(p.color || '#D97706'),
                String(p.icon || 'musical-notes'),
                Number(p.sortOrder || 0),
                p.isDefault ? 1 : 0,
                String(p.createdAt || nowIso()),
                String(p.updatedAt || env.updatedAt),
                Number(p.version || 1),
                env.remoteId ?? env.entityId,
                env.remoteRevision ?? null,
              ]
            );
            downloaded += 1;
          }
        } else if (entityType === 'raag') {
          const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM raags WHERE id = ?', [env.entityId]);
          if (!exists) {
            const p = env.payload;
            await db.runAsync(
              `INSERT OR IGNORE INTO raags (id, name, gujarati_name, thaat_id, thaat_name, jaati, vadi, samvadi, aaroh, avaroh, pakad, prahar_id, prahar_name, description, is_favorite, created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?)`,
              [
                env.entityId,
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
                String(p.updatedAt || env.updatedAt),
                Number(p.version || 1),
                env.remoteId ?? env.entityId,
                env.remoteRevision ?? null,
              ]
            );
            downloaded += 1;
          }
        } else if (entityType === 'bhajan') {
          const outcome = await this.applyPulledBhajan(
            env.entityId,
            env.payload,
            env.remoteId ?? env.entityId,
            env.remoteRevision ?? null,
            env.updatedAt
          );
          if (outcome === 'downloaded') downloaded += 1;
          else if (outcome === 'conflict') conflicts += 1;
        } else if (entityType === 'event_booking') {
          const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM event_bookings WHERE id = ?', [env.entityId]);
          if (!exists) {
            const p = env.payload;
            await db.runAsync(
              `INSERT OR IGNORE INTO event_bookings (id, title, category, event_date, event_time, end_time, venue, address, organizer_name, organizer_phone, scale_sur, linked_performance_list_id, honorarium_amount, advance_amount, status, reminder_enabled, reminder_minutes_before, notes, created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?)`,
              [
                env.entityId,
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
                String(p.updatedAt || env.updatedAt),
                Number(p.version || 1),
                env.remoteId ?? env.entityId,
                env.remoteRevision ?? null,
              ]
            );
            downloaded += 1;
          }
        } else if (entityType === 'performance_list') {
          const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM performance_lists WHERE id = ?', [env.entityId]);
          if (!exists) {
            const p = env.payload;
            await db.runAsync(
              `INSERT OR IGNORE INTO performance_lists (id, title, category_name, subcategory_name, description, cover_color, cover_icon, event_date, venue, estimated_minutes, sort_order, is_archived, is_favorite, created_at, updated_at, version, sync_status, cloud_file_id, cloud_revision)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?)`,
              [
                env.entityId,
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
                String(p.updatedAt || env.updatedAt),
                Number(p.version || 1),
                env.remoteId ?? env.entityId,
                env.remoteRevision ?? null,
              ]
            );
            downloaded += 1;
          }
        }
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

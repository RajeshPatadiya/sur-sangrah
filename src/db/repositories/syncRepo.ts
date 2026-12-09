import { getDatabase } from '@/db/client';
import type { DriveAccount, DriveFolder, SyncConflict, SyncOperation } from '@/types/models';
import { generateUUID, nowIso } from '@/utils/id';

export interface SyncDashboardSummary {
  lastSuccessfulSync: string | null;
  pendingUploads: number;
  pendingDownloads: number;
  failedOperations: number;
  conflictCount: number;
  totalSynchronizedRecords: number;
  quotaUsedBytes: number | null;
  quotaLimitBytes: number | null;
}

export const syncRepo = {
  async getDriveAccount(): Promise<DriveAccount | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{
      id: string;
      email: string;
      display_name: string;
      photo_url: string | null;
      connected_at: string;
      root_folder_id: string | null;
      quota_limit_bytes: number | null;
      quota_used_bytes: number | null;
      last_synced_at: string | null;
    }>('SELECT * FROM drive_accounts LIMIT 1');

    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      photoUrl: row.photo_url,
      connectedAt: row.connected_at,
      rootFolderId: row.root_folder_id,
      quotaLimitBytes: row.quota_limit_bytes,
      quotaUsedBytes: row.quota_used_bytes,
      lastSyncedAt: row.last_synced_at,
    };
  },

  async upsertDriveAccount(account: DriveAccount): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM drive_accounts');
    await db.runAsync(
      `INSERT INTO drive_accounts (id, email, display_name, photo_url, connected_at, root_folder_id, quota_limit_bytes, quota_used_bytes, last_synced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        account.id,
        account.email,
        account.displayName,
        account.photoUrl,
        account.connectedAt,
        account.rootFolderId,
        account.quotaLimitBytes,
        account.quotaUsedBytes,
        account.lastSyncedAt,
      ]
    );
  },

  async disconnectDriveAccount(): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM drive_accounts');
    await db.runAsync('DELETE FROM drive_folders');
  },

  async saveDriveFolder(folder: Omit<DriveFolder, 'id'>): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO drive_folders (id, logical_key, folder_name, parent_logical_key, cloud_folder_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(logical_key) DO UPDATE SET
         folder_name = excluded.folder_name,
         cloud_folder_id = excluded.cloud_folder_id,
         updated_at = excluded.updated_at`,
      [generateUUID(), folder.logicalKey, folder.folderName, folder.parentLogicalKey, folder.cloudFolderId, folder.updatedAt]
    );
  },

  async getDriveFolderByKey(logicalKey: string): Promise<DriveFolder | null> {
    const db = await getDatabase();
    const r = await db.getFirstAsync<{
      id: string;
      logical_key: string;
      folder_name: string;
      parent_logical_key: string | null;
      cloud_folder_id: string;
      updated_at: string;
    }>('SELECT * FROM drive_folders WHERE logical_key = ?', [logicalKey]);
    if (!r) return null;
    return {
      id: r.id,
      logicalKey: r.logical_key,
      folderName: r.folder_name,
      parentLogicalKey: r.parent_logical_key,
      cloudFolderId: r.cloud_folder_id,
      updatedAt: r.updated_at,
    };
  },

  async listDriveFolders(): Promise<DriveFolder[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      logical_key: string;
      folder_name: string;
      parent_logical_key: string | null;
      cloud_folder_id: string;
      updated_at: string;
    }>('SELECT * FROM drive_folders ORDER BY logical_key ASC');
    return rows.map((r) => ({
      id: r.id,
      logicalKey: r.logical_key,
      folderName: r.folder_name,
      parentLogicalKey: r.parent_logical_key,
      cloudFolderId: r.cloud_folder_id,
      updatedAt: r.updated_at,
    }));
  },

  async listPendingOperations(): Promise<SyncOperation[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      entity_type: SyncOperation['entityType'];
      entity_id: string;
      operation_type: SyncOperation['operationType'];
      payload_json: string;
      local_file_path: string | null;
      target_folder_key: string | null;
      upload_session_uri: string | null;
      bytes_uploaded: number;
      total_bytes: number;
      status: SyncOperation['status'];
      retry_count: number;
      last_error: string | null;
      created_at: string;
      updated_at: string;
    }>(`SELECT * FROM sync_operations WHERE status IN ('queued', 'in_progress', 'failed') ORDER BY created_at ASC`);

    return rows.map((r) => ({
      id: r.id,
      entityType: r.entity_type,
      entityId: r.entity_id,
      operationType: r.operation_type,
      payloadJson: r.payload_json,
      localFilePath: r.local_file_path,
      targetFolderKey: r.target_folder_key,
      uploadSessionUri: r.upload_session_uri,
      bytesUploaded: r.bytes_uploaded,
      totalBytes: r.total_bytes,
      status: r.status,
      retryCount: r.retry_count,
      lastError: r.last_error,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  },

  async updateOperationProgress(
    opId: string,
    patch: {
      status?: SyncOperation['status'];
      uploadSessionUri?: string | null;
      bytesUploaded?: number;
      lastError?: string | null;
      incrementRetry?: boolean;
    }
  ): Promise<void> {
    const db = await getDatabase();
    const current = await db.getFirstAsync<{ retry_count: number; status: string; upload_session_uri: string | null; bytes_uploaded: number }>(
      'SELECT retry_count, status, upload_session_uri, bytes_uploaded FROM sync_operations WHERE id = ?',
      [opId]
    );
    if (!current) return;
    await db.runAsync(
      `UPDATE sync_operations SET
        status = ?, upload_session_uri = ?, bytes_uploaded = ?, last_error = ?,
        retry_count = ?, updated_at = ?
      WHERE id = ?`,
      [
        patch.status ?? current.status,
        patch.uploadSessionUri !== undefined ? patch.uploadSessionUri : current.upload_session_uri,
        patch.bytesUploaded ?? current.bytes_uploaded,
        patch.lastError !== undefined ? patch.lastError : null,
        patch.incrementRetry ? current.retry_count + 1 : current.retry_count,
        nowIso(),
        opId,
      ]
    );
  },

  async retryFailedOperations(): Promise<number> {
    const db = await getDatabase();
    const res = await db.runAsync(
      `UPDATE sync_operations SET status = 'queued', retry_count = 0, last_error = NULL, updated_at = ? WHERE status = 'failed'`,
      [nowIso()]
    );
    return res.changes ?? 0;
  },

  async clearFailedOperations(): Promise<number> {
    const db = await getDatabase();
    const res = await db.runAsync(`DELETE FROM sync_operations WHERE status = 'failed'`);
    return res.changes ?? 0;
  },

  async listConflicts(): Promise<SyncConflict[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      entity_type: SyncConflict['entityType'];
      entity_id: string;
      title: string;
      local_json: string;
      cloud_json: string;
      local_updated_at: string;
      cloud_updated_at: string;
      cloud_revision: string | null;
      resolved_at: string | null;
      resolution: SyncConflict['resolution'];
    }>('SELECT * FROM sync_conflicts WHERE resolved_at IS NULL ORDER BY local_updated_at DESC');

    return rows.map((r) => ({
      id: r.id,
      entityType: r.entity_type,
      entityId: r.entity_id,
      title: r.title,
      localJson: r.local_json,
      cloudJson: r.cloud_json,
      localUpdatedAt: r.local_updated_at,
      cloudUpdatedAt: r.cloud_updated_at,
      cloudRevision: r.cloud_revision,
      resolvedAt: r.resolved_at,
      resolution: r.resolution,
    }));
  },

  async createConflict(conflict: Omit<SyncConflict, 'id' | 'resolvedAt' | 'resolution'>): Promise<SyncConflict> {
    const db = await getDatabase();
    const id = generateUUID();
    const item: SyncConflict = { ...conflict, id, resolvedAt: null, resolution: null };
    await db.runAsync(
      `INSERT INTO sync_conflicts (id, entity_type, entity_id, title, local_json, cloud_json, local_updated_at, cloud_updated_at, cloud_revision)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        item.entityType,
        item.entityId,
        item.title,
        item.localJson,
        item.cloudJson,
        item.localUpdatedAt,
        item.cloudUpdatedAt,
        item.cloudRevision,
      ]
    );
    return item;
  },

  async resolveConflict(conflictId: string, resolution: NonNullable<SyncConflict['resolution']>): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      'UPDATE sync_conflicts SET resolved_at = ?, resolution = ? WHERE id = ?',
      [nowIso(), resolution, conflictId]
    );
  },

  async getDashboardSummary(): Promise<SyncDashboardSummary> {
    const db = await getDatabase();
    const account = await this.getDriveAccount();
    const pendingRow = await db.getFirstAsync<{ c: number }>(
      `SELECT COUNT(*) AS c FROM sync_operations WHERE status IN ('queued', 'in_progress')`
    );
    const failedRow = await db.getFirstAsync<{ c: number }>(
      `SELECT COUNT(*) AS c FROM sync_operations WHERE status = 'failed'`
    );
    const conflictRow = await db.getFirstAsync<{ c: number }>(
      'SELECT COUNT(*) AS c FROM sync_conflicts WHERE resolved_at IS NULL'
    );
    const pendingDownloadsPdf = await db.getFirstAsync<{ c: number }>(
      'SELECT COUNT(*) AS c FROM pdf_books WHERE deleted_at IS NULL AND cloud_file_id IS NOT NULL AND is_downloaded = 0'
    );
    const pendingDownloadsMusic = await db.getFirstAsync<{ c: number }>(
      'SELECT COUNT(*) AS c FROM music_tracks WHERE deleted_at IS NULL AND cloud_file_id IS NOT NULL AND is_downloaded = 0'
    );

    const syncedTables = ['bhajans', 'pdf_books', 'performance_lists', 'music_tracks', 'raags', 'posters'];
    let totalSynchronizedRecords = 0;
    for (const t of syncedTables) {
      const r = await db.getFirstAsync<{ c: number }>(
        `SELECT COUNT(*) AS c FROM ${t} WHERE deleted_at IS NULL AND sync_status = 'synced'`
      );
      totalSynchronizedRecords += r?.c ?? 0;
    }

    return {
      lastSuccessfulSync: account?.lastSyncedAt ?? null,
      pendingUploads: pendingRow?.c ?? 0,
      pendingDownloads: (pendingDownloadsPdf?.c ?? 0) + (pendingDownloadsMusic?.c ?? 0),
      failedOperations: failedRow?.c ?? 0,
      conflictCount: conflictRow?.c ?? 0,
      totalSynchronizedRecords,
      quotaUsedBytes: account?.quotaUsedBytes ?? null,
      quotaLimitBytes: account?.quotaLimitBytes ?? null,
    };
  },
};

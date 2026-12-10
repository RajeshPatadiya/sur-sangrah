import { getDatabase } from '@/db/client';
import { enqueueSyncOperation } from '@/db/repositories/syncHelper';
import type { PosterAsset, PosterAssetCategory, SyncStatus } from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { generateUUID, nowIso } from '@/utils/id';

interface PosterAssetRow {
  id: string;
  name: string;
  asset_category: PosterAssetCategory;
  mime_type: string;
  file_name: string;
  file_size_bytes: number;
  local_path: string | null;
  svg_markup: string | null;
  is_downloaded: number;
  tags_json: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
  sync_status: SyncStatus;
  cloud_file_id: string | null;
  cloud_revision: string | null;
  checksum: string | null;
}

function mapRow(r: PosterAssetRow): PosterAsset {
  return {
    id: r.id,
    name: r.name,
    assetCategory: r.asset_category,
    mimeType: r.mime_type,
    fileName: r.file_name,
    fileSizeBytes: r.file_size_bytes,
    localPath: r.local_path,
    svgMarkup: r.svg_markup,
    isDownloaded: r.is_downloaded === 1,
    tags: safeJsonParse<string[]>(r.tags_json, []),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
    version: r.version,
    syncStatus: r.sync_status,
    cloudFileId: r.cloud_file_id,
    cloudRevision: r.cloud_revision,
    checksum: r.checksum,
  };
}

export const posterAssetRepo = {
  async listAssets(category?: PosterAssetCategory): Promise<PosterAsset[]> {
    const db = await getDatabase();
    const rows = category
      ? await db.getAllAsync<PosterAssetRow>(
          'SELECT * FROM poster_assets WHERE deleted_at IS NULL AND asset_category = ? ORDER BY updated_at DESC, name ASC',
          [category]
        )
      : await db.getAllAsync<PosterAssetRow>(
          'SELECT * FROM poster_assets WHERE deleted_at IS NULL ORDER BY updated_at DESC, name ASC'
        );
    return rows.map(mapRow);
  },

  async getAsset(id: string): Promise<PosterAsset | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<PosterAssetRow>(
      'SELECT * FROM poster_assets WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    return row ? mapRow(row) : null;
  },

  async createAsset(input: {
    name: string;
    assetCategory: PosterAssetCategory;
    mimeType: string;
    fileName: string;
    fileSizeBytes?: number;
    localPath?: string | null;
    svgMarkup?: string | null;
    tags?: string[];
  }): Promise<PosterAsset> {
    const db = await getDatabase();
    const id = generateUUID();
    const now = nowIso();
    const tags = input.tags ?? [input.assetCategory];
    await db.runAsync(
      `INSERT INTO poster_assets (
        id, name, asset_category, mime_type, file_name, file_size_bytes,
        local_path, svg_markup, is_downloaded, tags_json,
        created_at, updated_at, deleted_at, version, sync_status,
        cloud_file_id, cloud_revision, checksum
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, 'pending', NULL, NULL, NULL)`,
      [
        id,
        input.name.trim(),
        input.assetCategory,
        input.mimeType || 'image/png',
        input.fileName,
        input.fileSizeBytes ?? 0,
        input.localPath ?? null,
        input.svgMarkup ?? null,
        input.localPath || input.svgMarkup ? 1 : 0,
        JSON.stringify(tags),
        now,
        now,
      ]
    );

    const created = (await this.getAsset(id))!;
    await enqueueSyncOperation({
      entityType: 'poster_asset',
      entityId: id,
      operationType: created.localPath ? 'UPLOAD_MEDIA' : 'CREATE',
      payload: created,
      localFilePath: created.localPath,
      targetFolderKey: 'posters.assets',
      totalBytes: created.fileSizeBytes,
    });
    return created;
  },

  async markDownloaded(id: string, localPath: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `UPDATE poster_assets SET local_path = ?, is_downloaded = 1, updated_at = ? WHERE id = ?`,
      [localPath, nowIso(), id]
    );
  },

  async softDelete(id: string): Promise<void> {
    const db = await getDatabase();
    const now = nowIso();
    await db.runAsync(
      `UPDATE poster_assets SET deleted_at = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
      [now, now, id]
    );
    await enqueueSyncOperation({
      entityType: 'poster_asset',
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: now },
      targetFolderKey: 'posters.assets',
    });
  },
};

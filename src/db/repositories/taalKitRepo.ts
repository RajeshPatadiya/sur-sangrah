import { getDatabase } from '@/db/client';
import type { TaalKitItem, TaalKitMediaType } from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { generateUUID, nowIso } from '@/utils/id';
import { enqueueSyncOperation } from './syncHelper';

interface RawTaalRow {
  id: string;
  title: string;
  taal_name: string;
  matra_count: number;
  scale_sur: string;
  tempo_bpm: number | null;
  media_type: TaalKitMediaType;
  mime_type: string;
  file_name: string;
  file_size_bytes: number;
  description: string;
  category_id: string | null;
  local_path: string | null;
  is_downloaded: number;
  is_drm_protected: number;
  is_favorite: number;
  tags_json: string;
  notes: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
  sync_status: TaalKitItem['syncStatus'];
  cloud_file_id: string | null;
  cloud_revision: string | null;
  checksum: string | null;
}

function mapTaal(r: RawTaalRow): TaalKitItem {
  return {
    id: r.id,
    title: r.title,
    taalName: r.taal_name,
    matraCount: r.matra_count,
    scaleSur: r.scale_sur,
    tempoBpm: r.tempo_bpm,
    mediaType: r.media_type,
    mimeType: r.mime_type,
    fileName: r.file_name,
    fileSizeBytes: r.file_size_bytes,
    description: r.description,
    categoryId: r.category_id,
    localPath: r.local_path,
    isDownloaded: Boolean(r.is_downloaded),
    isDrmProtected: Boolean(r.is_drm_protected),
    isFavorite: Boolean(r.is_favorite),
    tags: safeJsonParse<string[]>(r.tags_json, []),
    notes: r.notes,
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

export const taalKitRepo = {
  async list(options?: {
    search?: string;
    taalName?: string;
    mediaType?: 'all' | TaalKitMediaType;
  }): Promise<TaalKitItem[]> {
    const db = await getDatabase();
    const clauses = ['deleted_at IS NULL'];
    const params: (string | number | null)[] = [];

    if (options?.taalName && options.taalName !== 'All') {
      clauses.push('taal_name = ?');
      params.push(options.taalName);
    }
    if (options?.mediaType && options.mediaType !== 'all') {
      clauses.push('media_type = ?');
      params.push(options.mediaType);
    }
    if (options?.search && options.search.trim()) {
      const q = `%${options.search.trim()}%`;
      clauses.push('(title LIKE ? OR taal_name LIKE ? OR scale_sur LIKE ? OR description LIKE ?)');
      params.push(q, q, q, q);
    }

    const rows = await db.getAllAsync<RawTaalRow>(
      `SELECT * FROM taal_kit_items WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC`,
      params
    );
    return rows.map(mapTaal);
  },

  async getById(id: string): Promise<TaalKitItem | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<RawTaalRow>(
      'SELECT * FROM taal_kit_items WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    return row ? mapTaal(row) : null;
  },

  async create(input: Partial<TaalKitItem> & { title: string }): Promise<TaalKitItem> {
    const db = await getDatabase();
    const id = input.id || generateUUID();
    const ts = nowIso();
    const mediaType: TaalKitMediaType = input.mediaType || 'audio';
    const item: TaalKitItem = {
      id,
      title: input.title.trim(),
      taalName: input.taalName || 'Keherva',
      matraCount: input.matraCount ?? 8,
      scaleSur: input.scaleSur || 'C# (1 Kali)',
      tempoBpm: input.tempoBpm ?? 90,
      mediaType,
      mimeType: input.mimeType || (mediaType === 'video' ? 'video/mp4' : 'audio/mpeg'),
      fileName: input.fileName || `${id}.${mediaType === 'video' ? 'mp4' : 'mp3'}`,
      fileSizeBytes: input.fileSizeBytes ?? 0,
      description: input.description ?? '',
      categoryId: input.categoryId ?? null,
      localPath: input.localPath ?? null,
      isDownloaded: Boolean(input.localPath),
      isDrmProtected: input.isDrmProtected !== false,
      isFavorite: input.isFavorite ?? false,
      tags: input.tags ?? [],
      notes: input.notes ?? '',
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: input.cloudFileId && !input.localPath ? 'synced' : 'pending',
      cloudFileId: input.cloudFileId ?? null,
      cloudRevision: null,
      checksum: null,
    };

    const folderKey = mediaType === 'video' ? 'taalKit.video' : 'taalKit.audio';
    const checksum = await enqueueSyncOperation({
      entityType: 'taal_kit_item',
      entityId: id,
      operationType: item.localPath && !item.cloudFileId ? 'UPLOAD_MEDIA' : 'CREATE',
      payload: item,
      localFilePath: item.localPath,
      targetFolderKey: folderKey,
      totalBytes: item.fileSizeBytes,
    });
    item.checksum = checksum;

    await db.runAsync(
      `INSERT INTO taal_kit_items (
        id, title, taal_name, matra_count, scale_sur, tempo_bpm, media_type, mime_type,
        file_name, file_size_bytes, description, category_id, local_path, is_downloaded,
        is_drm_protected, is_favorite, tags_json, notes, created_at, updated_at, version,
        sync_status, cloud_file_id, checksum
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      [
        item.id,
        item.title,
        item.taalName,
        item.matraCount,
        item.scaleSur,
        item.tempoBpm,
        item.mediaType,
        item.mimeType,
        item.fileName,
        item.fileSizeBytes,
        item.description,
        item.categoryId,
        item.localPath,
        item.isDownloaded ? 1 : 0,
        item.isDrmProtected ? 1 : 0,
        item.isFavorite ? 1 : 0,
        JSON.stringify(item.tags),
        item.notes,
        item.createdAt,
        item.updatedAt,
        item.syncStatus,
        item.cloudFileId,
        checksum,
      ]
    );

    return item;
  },

  async update(id: string, patch: Partial<TaalKitItem>): Promise<TaalKitItem | null> {
    const existing = await this.getById(id);
    if (!existing) return null;
    const db = await getDatabase();
    const next: TaalKitItem = {
      ...existing,
      ...patch,
      updatedAt: nowIso(),
      version: existing.version + 1,
      syncStatus: 'pending',
    };

    const folderKey = next.mediaType === 'video' ? 'taalKit.video' : 'taalKit.audio';
    const checksum = await enqueueSyncOperation({
      entityType: 'taal_kit_item',
      entityId: id,
      operationType: 'UPDATE',
      payload: next,
      localFilePath: next.localPath,
      targetFolderKey: folderKey,
    });
    next.checksum = checksum;

    await db.runAsync(
      `UPDATE taal_kit_items SET
        title = ?, taal_name = ?, matra_count = ?, scale_sur = ?, tempo_bpm = ?,
        media_type = ?, mime_type = ?, file_name = ?, file_size_bytes = ?,
        description = ?, category_id = ?, local_path = ?, is_downloaded = ?,
        is_drm_protected = ?, is_favorite = ?, tags_json = ?, notes = ?,
        updated_at = ?, version = ?, sync_status = 'pending', checksum = ?
      WHERE id = ?`,
      [
        next.title,
        next.taalName,
        next.matraCount,
        next.scaleSur,
        next.tempoBpm,
        next.mediaType,
        next.mimeType,
        next.fileName,
        next.fileSizeBytes,
        next.description,
        next.categoryId,
        next.localPath,
        next.isDownloaded ? 1 : 0,
        next.isDrmProtected ? 1 : 0,
        next.isFavorite ? 1 : 0,
        JSON.stringify(next.tags),
        next.notes,
        next.updatedAt,
        next.version,
        checksum,
        id,
      ]
    );

    return next;
  },

  async softDelete(id: string): Promise<void> {
    const existing = await this.getById(id);
    if (!existing) return;
    const db = await getDatabase();
    const deletedAt = nowIso();
    await db.runAsync(
      `UPDATE taal_kit_items SET deleted_at = ?, updated_at = ?, version = version + 1, sync_status = 'pending' WHERE id = ?`,
      [deletedAt, deletedAt, id]
    );
    await enqueueSyncOperation({
      entityType: 'taal_kit_item',
      entityId: id,
      operationType: 'DELETE',
      payload: { ...existing, deletedAt },
      targetFolderKey: existing.mediaType === 'video' ? 'taalKit.video' : 'taalKit.audio',
    });
  },
};

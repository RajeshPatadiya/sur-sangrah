import { getDatabase } from '@/db/client';
import type { SaakhiItem, SaakhiVerseType } from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { generateUUID, nowIso } from '@/utils/id';
import { canUserDeleteRecord } from '@/services/planEntitlements';
import { getActiveEffectivePermissions, getActiveUser, getActiveUserId } from '@/utils/activeUserContext';
import { enqueueSyncOperation } from './syncHelper';

interface RawSaakhiRow {
  id: string;
  verse_type: SaakhiVerseType;
  title: string;
  content_gujarati: string;
  content_hindi: string;
  content_other: string;
  meaning_notes: string;
  poet_writer: string;
  raag_name: string;
  category_label: string;
  linked_bhajan_id: string | null;
  tags_json: string;
  is_favorite: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
  sync_status: SaakhiItem['syncStatus'];
  cloud_file_id: string | null;
  cloud_revision: string | null;
  checksum: string | null;
  owner_user_id?: string | null;
}

function mapSaakhi(row: RawSaakhiRow): SaakhiItem {
  return {
    id: row.id,
    verseType: row.verse_type || 'saakhi',
    title: row.title,
    contentGujarati: row.content_gujarati || '',
    contentHindi: row.content_hindi || '',
    contentOther: row.content_other || '',
    meaningNotes: row.meaning_notes || '',
    poetWriter: row.poet_writer || '',
    raagName: row.raag_name || '',
    categoryLabel: row.category_label || 'Santvani Saakhi',
    linkedBhajanId: row.linked_bhajan_id ?? null,
    tags: safeJsonParse<string[]>(row.tags_json, []),
    isFavorite: Boolean(row.is_favorite),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    version: row.version,
    syncStatus: row.sync_status,
    cloudFileId: row.cloud_file_id,
    cloudRevision: row.cloud_revision,
    checksum: row.checksum,
    ownerUserId: row.owner_user_id ?? null,
  };
}

export type SaakhiCreateInput = Partial<
  Omit<SaakhiItem, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'version' | 'syncStatus'>
> & {
  title: string;
};

export const saakhiRepo = {
  async list(options?: {
    verseType?: SaakhiVerseType;
    search?: string;
    favoritesOnly?: boolean;
  }): Promise<SaakhiItem[]> {
    const db = await getDatabase();
    const where: string[] = ['deleted_at IS NULL'];
    const params: unknown[] = [];

    if (options?.verseType) {
      where.push('verse_type = ?');
      params.push(options.verseType);
    }
    if (options?.favoritesOnly) {
      where.push('is_favorite = 1');
    }
    if (options?.search && options.search.trim()) {
      const q = `%${options.search.trim().toLowerCase()}%`;
      where.push(
        '(LOWER(title) LIKE ? OR LOWER(content_gujarati) LIKE ? OR LOWER(content_hindi) LIKE ? OR LOWER(poet_writer) LIKE ? OR LOWER(category_label) LIKE ?)'
      );
      params.push(q, q, q, q, q);
    }

    const rows = await db.getAllAsync<RawSaakhiRow>(
      `SELECT * FROM saakhi_items WHERE ${where.join(' AND ')} ORDER BY is_favorite DESC, updated_at DESC`,
      params as never[]
    );
    return rows.map(mapSaakhi);
  },

  async getById(id: string): Promise<SaakhiItem | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<RawSaakhiRow>(
      'SELECT * FROM saakhi_items WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    return row ? mapSaakhi(row) : null;
  },

  async create(input: SaakhiCreateInput): Promise<SaakhiItem> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const entity: SaakhiItem = {
      id,
      verseType: input.verseType ?? 'saakhi',
      title: input.title.trim(),
      contentGujarati: input.contentGujarati ?? '',
      contentHindi: input.contentHindi ?? '',
      contentOther: input.contentOther ?? '',
      meaningNotes: input.meaningNotes ?? '',
      poetWriter: input.poetWriter ?? '',
      raagName: input.raagName ?? '',
      categoryLabel: input.categoryLabel ?? 'Santvani Saakhi',
      linkedBhajanId: input.linkedBhajanId ?? null,
      tags: input.tags ?? [],
      isFavorite: input.isFavorite ?? false,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'pending',
      cloudFileId: null,
      cloudRevision: null,
      checksum: null,
      ownerUserId: input.ownerUserId ?? getActiveUserId(),
    };

    const checksum = await enqueueSyncOperation({
      entityType: 'saakhi_item',
      entityId: id,
      operationType: 'CREATE',
      payload: entity,
      targetFolderKey: 'database.bhajans',
    });
    entity.checksum = checksum;

    await db.runAsync(
      `INSERT INTO saakhi_items (
        id, verse_type, title, content_gujarati, content_hindi, content_other,
        meaning_notes, poet_writer, raag_name, category_label, linked_bhajan_id,
        tags_json, is_favorite, created_at, updated_at, version, sync_status, checksum, owner_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?, ?)`,
      [
        entity.id,
        entity.verseType,
        entity.title,
        entity.contentGujarati,
        entity.contentHindi,
        entity.contentOther,
        entity.meaningNotes,
        entity.poetWriter,
        entity.raagName,
        entity.categoryLabel,
        entity.linkedBhajanId,
        JSON.stringify(entity.tags),
        entity.isFavorite ? 1 : 0,
        ts,
        ts,
        checksum,
        entity.ownerUserId ?? null,
      ]
    );

    return entity;
  },

  async update(id: string, patch: Partial<SaakhiCreateInput>): Promise<SaakhiItem | null> {
    const db = await getDatabase();
    const existing = await this.getById(id);
    if (!existing) return null;

    const ts = nowIso();
    const updated: SaakhiItem = {
      ...existing,
      ...patch,
      title: (patch.title ?? existing.title).trim(),
      tags: patch.tags ?? existing.tags,
      updatedAt: ts,
      version: existing.version + 1,
      syncStatus: 'pending',
    };

    const checksum = await enqueueSyncOperation({
      entityType: 'saakhi_item',
      entityId: id,
      operationType: 'UPDATE',
      payload: updated,
      targetFolderKey: 'database.bhajans',
    });
    updated.checksum = checksum;

    await db.runAsync(
      `UPDATE saakhi_items SET
        verse_type = ?, title = ?, content_gujarati = ?, content_hindi = ?, content_other = ?,
        meaning_notes = ?, poet_writer = ?, raag_name = ?, category_label = ?, linked_bhajan_id = ?,
        tags_json = ?, is_favorite = ?, updated_at = ?, version = ?, sync_status = 'pending', checksum = ?
      WHERE id = ?`,
      [
        updated.verseType,
        updated.title,
        updated.contentGujarati,
        updated.contentHindi,
        updated.contentOther,
        updated.meaningNotes,
        updated.poetWriter,
        updated.raagName,
        updated.categoryLabel,
        updated.linkedBhajanId,
        JSON.stringify(updated.tags),
        updated.isFavorite ? 1 : 0,
        ts,
        updated.version,
        checksum,
        id,
      ]
    );

    return updated;
  },

  async toggleFavorite(id: string): Promise<SaakhiItem | null> {
    const existing = await this.getById(id);
    if (!existing) return null;
    return this.update(id, { isFavorite: !existing.isFavorite });
  },

  async softDelete(id: string): Promise<void> {
    const db = await getDatabase();
    const existing = await this.getById(id);
    if (
      existing &&
      !canUserDeleteRecord(getActiveUser(), existing.ownerUserId, getActiveEffectivePermissions())
    ) {
      throw new Error('You can only delete content that you uploaded or created.');
    }
    const ts = nowIso();
    await db.runAsync(
      `UPDATE saakhi_items SET deleted_at = ?, updated_at = ?, version = version + 1, sync_status = 'pending' WHERE id = ?`,
      [ts, ts, id]
    );
    await enqueueSyncOperation({
      entityType: 'saakhi_item',
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: ts },
      targetFolderKey: 'database.bhajans',
    });
  },
};

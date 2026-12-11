import { getDatabase } from '@/db/client';
import type { Bhajan } from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { generateUUID, nowIso } from '@/utils/id';
import { canUserDeleteRecord } from '@/services/planEntitlements';
import { getActiveEffectivePermissions, getActiveUser, getActiveUserId } from '@/utils/activeUserContext';
import { enqueueSyncOperation } from './syncHelper';

interface RawBhajanRow {
  id: string;
  entry_type: Bhajan['entryType'];
  title: string;
  alternate_title: string;
  saakhi_doha?: string;
  linked_saakhi_id?: string | null;
  gujarati_lyrics: string;
  hindi_lyrics: string;
  other_lyrics: string;
  category_id: string | null;
  subcategory_id: string | null;
  description: string;
  poet_writer: string;
  singer: string;
  traditional_source: string;
  raag_id: string | null;
  raag_name: string;
  thaat: string;
  vadi: string;
  samvadi: string;
  aaroh: string;
  avaroh: string;
  pakad: string;
  jaati: string;
  prahar: string;
  recommended_singing_time: string;
  scale_sur: string;
  taal: string;
  laya: string;
  music_track_id: string | null;
  linked_pdf_book_id: string | null;
  linked_pdf_page: number | null;
  notes: string;
  tags_json: string;
  is_favorite: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
  sync_status: Bhajan['syncStatus'];
  cloud_file_id: string | null;
  cloud_revision: string | null;
  checksum: string | null;
  owner_user_id?: string | null;
}

function mapBhajan(row: RawBhajanRow): Bhajan {
  return {
    id: row.id,
    entryType: row.entry_type,
    title: row.title,
    alternateTitle: row.alternate_title,
    saakhiDoha: row.saakhi_doha ?? '',
    linkedSaakhiId: row.linked_saakhi_id ?? null,
    gujaratiLyrics: row.gujarati_lyrics,
    hindiLyrics: row.hindi_lyrics,
    otherLyrics: row.other_lyrics,
    categoryId: row.category_id,
    subcategoryId: row.subcategory_id,
    description: row.description,
    poetWriter: row.poet_writer,
    singer: row.singer,
    traditionalSource: row.traditional_source,
    raagId: row.raag_id,
    raagName: row.raag_name,
    thaat: row.thaat,
    vadi: row.vadi,
    samvadi: row.samvadi,
    aaroh: row.aaroh,
    avaroh: row.avaroh,
    pakad: row.pakad,
    jaati: row.jaati,
    prahar: row.prahar,
    recommendedSingingTime: row.recommended_singing_time,
    scaleSur: row.scale_sur,
    taal: row.taal,
    laya: row.laya,
    musicTrackId: row.music_track_id,
    linkedPdfBookId: row.linked_pdf_book_id,
    linkedPdfPage: row.linked_pdf_page,
    notes: row.notes,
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

export type BhajanCreateInput = Partial<Omit<Bhajan, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'version' | 'syncStatus'>> & {
  title: string;
};

export const bhajanRepo = {
  async list(options?: {
    categoryId?: string | null;
    entryType?: Bhajan['entryType'];
    favoritesOnly?: boolean;
    raagId?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<Bhajan[]> {
    const db = await getDatabase();
    const clauses = ['deleted_at IS NULL'];
    const params: (string | number | null)[] = [];

    if (options?.categoryId) {
      clauses.push('category_id = ?');
      params.push(options.categoryId);
    }
    if (options?.entryType) {
      clauses.push('entry_type = ?');
      params.push(options.entryType);
    }
    if (options?.favoritesOnly) {
      clauses.push('is_favorite = 1');
    }
    if (options?.raagId) {
      clauses.push('raag_id = ?');
      params.push(options.raagId);
    }
    if (options?.search && options.search.trim().length > 0) {
      const q = `%${options.search.trim()}%`;
      clauses.push(
        `(title LIKE ? OR alternate_title LIKE ? OR gujarati_lyrics LIKE ? OR hindi_lyrics LIKE ? OR other_lyrics LIKE ? OR poet_writer LIKE ? OR raag_name LIKE ? OR tags_json LIKE ? OR notes LIKE ?)`
      );
      params.push(q, q, q, q, q, q, q, q, q);
    }

    const limit = options?.limit ?? 200;
    const offset = options?.offset ?? 0;
    params.push(limit, offset);

    const rows = await db.getAllAsync<RawBhajanRow>(
      `SELECT * FROM bhajans WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
      params
    );
    return rows.map(mapBhajan);
  },

  async getById(id: string): Promise<Bhajan | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<RawBhajanRow>(
      'SELECT * FROM bhajans WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    return row ? mapBhajan(row) : null;
  },

  async create(input: BhajanCreateInput): Promise<Bhajan> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const entity: Bhajan = {
      id,
      entryType: input.entryType ?? 'bhajan',
      title: input.title.trim(),
      alternateTitle: input.alternateTitle ?? '',
      saakhiDoha: input.saakhiDoha ?? '',
      linkedSaakhiId: input.linkedSaakhiId ?? null,
      gujaratiLyrics: input.gujaratiLyrics ?? '',
      hindiLyrics: input.hindiLyrics ?? '',
      otherLyrics: input.otherLyrics ?? '',
      categoryId: input.categoryId ?? null,
      subcategoryId: input.subcategoryId ?? null,
      description: input.description ?? '',
      poetWriter: input.poetWriter ?? '',
      singer: input.singer ?? '',
      traditionalSource: input.traditionalSource ?? '',
      raagId: input.raagId ?? null,
      raagName: input.raagName ?? '',
      thaat: input.thaat ?? '',
      vadi: input.vadi ?? '',
      samvadi: input.samvadi ?? '',
      aaroh: input.aaroh ?? '',
      avaroh: input.avaroh ?? '',
      pakad: input.pakad ?? '',
      jaati: input.jaati ?? '',
      prahar: input.prahar ?? '',
      recommendedSingingTime: input.recommendedSingingTime ?? '',
      scaleSur: input.scaleSur ?? '',
      taal: input.taal ?? '',
      laya: input.laya ?? '',
      musicTrackId: input.musicTrackId ?? null,
      linkedPdfBookId: input.linkedPdfBookId ?? null,
      linkedPdfPage: input.linkedPdfPage ?? null,
      notes: input.notes ?? '',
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
      ownerUserId: input.ownerUserId !== undefined ? input.ownerUserId : getActiveUserId(),
    };

    const folderKey = entity.entryType === 'song' ? 'database.songs' : 'database.bhajans';
    const checksum = await enqueueSyncOperation({
      entityType: 'bhajan',
      entityId: id,
      operationType: 'CREATE',
      payload: entity,
      targetFolderKey: folderKey,
    });
    entity.checksum = checksum;

    await db.runAsync(
      `INSERT INTO bhajans (
        id, entry_type, title, alternate_title, saakhi_doha, linked_saakhi_id,
        gujarati_lyrics, hindi_lyrics, other_lyrics,
        category_id, subcategory_id, description, poet_writer, singer, traditional_source,
        raag_id, raag_name, thaat, vadi, samvadi, aaroh, avaroh, pakad, jaati,
        prahar, recommended_singing_time, scale_sur, taal, laya,
        music_track_id, linked_pdf_book_id, linked_pdf_page, notes, tags_json, is_favorite,
        created_at, updated_at, version, sync_status, checksum, owner_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?, ?)`,
      [
        entity.id,
        entity.entryType,
        entity.title,
        entity.alternateTitle,
        entity.saakhiDoha ?? '',
        entity.linkedSaakhiId ?? null,
        entity.gujaratiLyrics,
        entity.hindiLyrics,
        entity.otherLyrics,
        entity.categoryId,
        entity.subcategoryId,
        entity.description,
        entity.poetWriter,
        entity.singer,
        entity.traditionalSource,
        entity.raagId,
        entity.raagName,
        entity.thaat,
        entity.vadi,
        entity.samvadi,
        entity.aaroh,
        entity.avaroh,
        entity.pakad,
        entity.jaati,
        entity.prahar,
        entity.recommendedSingingTime,
        entity.scaleSur,
        entity.taal,
        entity.laya,
        entity.musicTrackId,
        entity.linkedPdfBookId,
        entity.linkedPdfPage,
        entity.notes,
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

  async update(id: string, patch: Partial<BhajanCreateInput>): Promise<Bhajan | null> {
    const db = await getDatabase();
    const existing = await this.getById(id);
    if (!existing) return null;

    const ts = nowIso();
    const updated: Bhajan = {
      ...existing,
      ...patch,
      title: (patch.title ?? existing.title).trim(),
      tags: patch.tags ?? existing.tags,
      updatedAt: ts,
      version: existing.version + 1,
      syncStatus: 'pending',
    };

    const folderKey = updated.entryType === 'song' ? 'database.songs' : 'database.bhajans';
    const checksum = await enqueueSyncOperation({
      entityType: 'bhajan',
      entityId: id,
      operationType: 'UPDATE',
      payload: updated,
      targetFolderKey: folderKey,
    });
    updated.checksum = checksum;

    await db.runAsync(
      `UPDATE bhajans SET
        entry_type = ?, title = ?, alternate_title = ?, saakhi_doha = ?, linked_saakhi_id = ?,
        gujarati_lyrics = ?, hindi_lyrics = ?, other_lyrics = ?, category_id = ?, subcategory_id = ?,
        description = ?, poet_writer = ?, singer = ?, traditional_source = ?,
        raag_id = ?, raag_name = ?, thaat = ?, vadi = ?, samvadi = ?,
        aaroh = ?, avaroh = ?, pakad = ?, jaati = ?, prahar = ?,
        recommended_singing_time = ?, scale_sur = ?, taal = ?, laya = ?,
        music_track_id = ?, linked_pdf_book_id = ?, linked_pdf_page = ?,
        notes = ?, tags_json = ?, is_favorite = ?, updated_at = ?,
        version = ?, sync_status = 'pending', checksum = ?
      WHERE id = ?`,
      [
        updated.entryType,
        updated.title,
        updated.alternateTitle,
        updated.saakhiDoha ?? '',
        updated.linkedSaakhiId ?? null,
        updated.gujaratiLyrics,
        updated.hindiLyrics,
        updated.otherLyrics,
        updated.categoryId,
        updated.subcategoryId,
        updated.description,
        updated.poetWriter,
        updated.singer,
        updated.traditionalSource,
        updated.raagId,
        updated.raagName,
        updated.thaat,
        updated.vadi,
        updated.samvadi,
        updated.aaroh,
        updated.avaroh,
        updated.pakad,
        updated.jaati,
        updated.prahar,
        updated.recommendedSingingTime,
        updated.scaleSur,
        updated.taal,
        updated.laya,
        updated.musicTrackId,
        updated.linkedPdfBookId,
        updated.linkedPdfPage,
        updated.notes,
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

  async linkMusicTrack(bhajanId: string, musicTrackId: string | null): Promise<Bhajan | null> {
    return this.update(bhajanId, { musicTrackId });
  },

  async toggleFavorite(bhajanId: string): Promise<Bhajan | null> {
    const existing = await this.getById(bhajanId);
    if (!existing) return null;
    return this.update(bhajanId, { isFavorite: !existing.isFavorite });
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
      `UPDATE bhajans SET deleted_at = ?, updated_at = ?, version = version + 1, sync_status = 'pending' WHERE id = ?`,
      [ts, ts, id]
    );
    await enqueueSyncOperation({
      entityType: 'bhajan',
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: ts },
      targetFolderKey: 'database.bhajans',
    });
  },
};

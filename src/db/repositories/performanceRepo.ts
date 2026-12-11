import { getDatabase } from '@/db/client';
import type { PerformanceItemKind, PerformanceList, PerformanceListItem } from '@/types/models';
import { generateUUID, nowIso } from '@/utils/id';
import { getActiveUserId } from '@/utils/activeUserContext';
import { enqueueSyncOperation } from './syncHelper';
import { pdfRepo } from './pdfRepo';

interface RawPerfListRow {
  id: string;
  title: string;
  category_id: string | null;
  category_name: string;
  subcategory_name: string;
  description: string;
  cover_color: string;
  cover_icon: string;
  event_date: string | null;
  venue: string;
  estimated_minutes: number;
  sort_order: number;
  is_archived: number;
  is_favorite: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
  sync_status: PerformanceList['syncStatus'];
  cloud_file_id: string | null;
  cloud_revision: string | null;
  checksum: string | null;
  owner_user_id?: string | null;
}

interface RawPerfItemRow {
  id: string;
  performance_list_id: string;
  item_kind: PerformanceItemKind;
  sequence_number: number;
  title: string;
  category_name: string;
  source_label: string;
  bhajan_id: string | null;
  pdf_book_id: string | null;
  pdf_page_number: number | null;
  pdf_page_ref_id: string | null;
  music_track_id: string | null;
  raag_name: string;
  prahar: string;
  scale_sur: string;
  estimated_minutes: number;
  notes: string;
  is_favorite: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
  sync_status: PerformanceListItem['syncStatus'];
  cloud_file_id: string | null;
  cloud_revision: string | null;
  checksum: string | null;
  owner_user_id?: string | null;
}

function mapList(r: RawPerfListRow): PerformanceList {
  return {
    id: r.id,
    title: r.title,
    categoryId: r.category_id,
    categoryName: r.category_name,
    subcategoryName: r.subcategory_name,
    description: r.description,
    coverColor: r.cover_color,
    coverIcon: r.cover_icon,
    eventDate: r.event_date,
    venue: r.venue,
    estimatedMinutes: r.estimated_minutes,
    sortOrder: r.sort_order,
    isArchived: Boolean(r.is_archived),
    isFavorite: Boolean(r.is_favorite),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
    version: r.version,
    syncStatus: r.sync_status,
    cloudFileId: r.cloud_file_id,
    cloudRevision: r.cloud_revision,
    checksum: r.checksum,
    ownerUserId: r.owner_user_id ?? null,
  };
}

function mapItem(r: RawPerfItemRow): PerformanceListItem {
  return {
    id: r.id,
    performanceListId: r.performance_list_id,
    itemKind: r.item_kind,
    sequenceNumber: r.sequence_number,
    title: r.title,
    categoryName: r.category_name,
    sourceLabel: r.source_label,
    bhajanId: r.bhajan_id,
    pdfBookId: r.pdf_book_id,
    pdfPageNumber: r.pdf_page_number,
    pdfPageRefId: r.pdf_page_ref_id,
    musicTrackId: r.music_track_id,
    raagName: r.raag_name,
    prahar: r.prahar,
    scaleSur: r.scale_sur,
    estimatedMinutes: r.estimated_minutes,
    notes: r.notes,
    isFavorite: Boolean(r.is_favorite),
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

export const performanceRepo = {
  async listLists(options?: { includeArchived?: boolean; search?: string }): Promise<PerformanceList[]> {
    const db = await getDatabase();
    const clauses = ['deleted_at IS NULL'];
    const params: (string | number | null)[] = [];
    if (!options?.includeArchived) {
      clauses.push('is_archived = 0');
    }
    if (options?.search && options.search.trim()) {
      const q = `%${options.search.trim()}%`;
      clauses.push('(title LIKE ? OR category_name LIKE ? OR venue LIKE ? OR description LIKE ?)');
      params.push(q, q, q, q);
    }
    const rows = await db.getAllAsync<RawPerfListRow>(
      `SELECT * FROM performance_lists WHERE ${clauses.join(' AND ')} ORDER BY sort_order ASC, updated_at DESC`,
      params
    );
    return rows.map(mapList);
  },

  async getListById(id: string): Promise<PerformanceList | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<RawPerfListRow>(
      'SELECT * FROM performance_lists WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    return row ? mapList(row) : null;
  },

  async createList(input: {
    title: string;
    categoryName?: string;
    subcategoryName?: string;
    description?: string;
    coverColor?: string;
    coverIcon?: string;
    eventDate?: string | null;
    venue?: string;
    ownerUserId?: string | null;
  }): Promise<PerformanceList> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const list: PerformanceList = {
      id,
      title: input.title.trim(),
      categoryId: null,
      categoryName: input.categoryName ?? 'આજનો કાર્યક્રમ',
      subcategoryName: input.subcategoryName ?? '',
      description: input.description ?? '',
      coverColor: input.coverColor ?? '#EA580C',
      coverIcon: input.coverIcon ?? 'mic',
      eventDate: input.eventDate ?? null,
      venue: input.venue ?? '',
      estimatedMinutes: 0,
      sortOrder: 0,
      isArchived: false,
      isFavorite: false,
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

    const checksum = await enqueueSyncOperation({
      entityType: 'performance_list',
      entityId: id,
      operationType: 'CREATE',
      payload: list,
      targetFolderKey: 'database.performanceLists',
    });
    list.checksum = checksum;

    await db.runAsync(
      `INSERT INTO performance_lists (
        id, title, category_id, category_name, subcategory_name, description,
        cover_color, cover_icon, event_date, venue, estimated_minutes, sort_order,
        is_archived, is_favorite, created_at, updated_at, version, sync_status, checksum, owner_user_id
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, 1, 'pending', ?, ?)`,
      [
        list.id,
        list.title,
        list.categoryName,
        list.subcategoryName,
        list.description,
        list.coverColor,
        list.coverIcon,
        list.eventDate,
        list.venue,
        ts,
        ts,
        checksum,
        list.ownerUserId ?? null,
      ]
    );
    return list;
  },

  async updateList(id: string, patch: Partial<PerformanceList>): Promise<PerformanceList | null> {
    const db = await getDatabase();
    const existing = await this.getListById(id);
    if (!existing) return null;
    const ts = nowIso();
    const next: PerformanceList = {
      ...existing,
      ...patch,
      updatedAt: ts,
      version: existing.version + 1,
      syncStatus: 'pending',
    };
    const checksum = await enqueueSyncOperation({
      entityType: 'performance_list',
      entityId: id,
      operationType: 'UPDATE',
      payload: next,
      targetFolderKey: 'database.performanceLists',
    });
    next.checksum = checksum;
    await db.runAsync(
      `UPDATE performance_lists SET
        title = ?, category_name = ?, subcategory_name = ?, description = ?,
        cover_color = ?, cover_icon = ?, event_date = ?, venue = ?,
        estimated_minutes = ?, sort_order = ?, is_archived = ?, is_favorite = ?,
        updated_at = ?, version = ?, sync_status = 'pending', checksum = ?
      WHERE id = ?`,
      [
        next.title,
        next.categoryName,
        next.subcategoryName,
        next.description,
        next.coverColor,
        next.coverIcon,
        next.eventDate,
        next.venue,
        next.estimatedMinutes,
        next.sortOrder,
        next.isArchived ? 1 : 0,
        next.isFavorite ? 1 : 0,
        ts,
        next.version,
        checksum,
        id,
      ]
    );
    return next;
  },

  async duplicateList(sourceListId: string, newTitle?: string): Promise<PerformanceList | null> {
    const source = await this.getListById(sourceListId);
    if (!source) return null;
    const copy = await this.createList({
      title: newTitle ?? `${source.title} (Copy)`,
      categoryName: source.categoryName,
      subcategoryName: source.subcategoryName,
      description: source.description,
      coverColor: source.coverColor,
      coverIcon: source.coverIcon,
      eventDate: source.eventDate,
      venue: source.venue,
    });
    const items = await this.listItems(sourceListId);
    for (const item of items) {
      await this.addItem({
        performanceListId: copy.id,
        itemKind: item.itemKind,
        title: item.title,
        categoryName: item.categoryName,
        sourceLabel: item.sourceLabel,
        bhajanId: item.bhajanId,
        pdfBookId: item.pdfBookId,
        pdfPageNumber: item.pdfPageNumber,
        pdfPageRefId: item.pdfPageRefId,
        musicTrackId: item.musicTrackId,
        raagName: item.raagName,
        prahar: item.prahar,
        scaleSur: item.scaleSur,
        estimatedMinutes: item.estimatedMinutes,
        notes: item.notes,
      });
    }
    return copy;
  },

  async softDeleteList(id: string): Promise<void> {
    const db = await getDatabase();
    const ts = nowIso();
    await db.runAsync(
      `UPDATE performance_lists SET deleted_at = ?, updated_at = ?, version = version + 1, sync_status = 'pending' WHERE id = ?`,
      [ts, ts, id]
    );
    await enqueueSyncOperation({
      entityType: 'performance_list',
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: ts },
      targetFolderKey: 'database.performanceLists',
    });
  },

  async listItems(performanceListId: string): Promise<PerformanceListItem[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<RawPerfItemRow>(
      `SELECT * FROM performance_list_items
       WHERE performance_list_id = ? AND deleted_at IS NULL
       ORDER BY sequence_number ASC`,
      [performanceListId]
    );
    return rows.map(mapItem);
  },

  async addItem(input: {
    performanceListId: string;
    itemKind: PerformanceItemKind;
    title: string;
    categoryName?: string;
    sourceLabel?: string;
    bhajanId?: string | null;
    pdfBookId?: string | null;
    pdfPageNumber?: number | null;
    pdfPageRefId?: string | null;
    musicTrackId?: string | null;
    raagName?: string;
    prahar?: string;
    scaleSur?: string;
    estimatedMinutes?: number;
    notes?: string;
    ownerUserId?: string | null;
  }): Promise<PerformanceListItem> {
    const db = await getDatabase();
    const maxRow = await db.getFirstAsync<{ max_seq: number | null }>(
      'SELECT MAX(sequence_number) AS max_seq FROM performance_list_items WHERE performance_list_id = ? AND deleted_at IS NULL',
      [input.performanceListId]
    );
    const nextSeq = (maxRow?.max_seq ?? 0) + 1;
    const id = generateUUID();
    const ts = nowIso();
    const item: PerformanceListItem = {
      id,
      performanceListId: input.performanceListId,
      itemKind: input.itemKind,
      sequenceNumber: nextSeq,
      title: input.title.trim(),
      categoryName: input.categoryName ?? '',
      sourceLabel: input.sourceLabel ?? '',
      bhajanId: input.bhajanId ?? null,
      pdfBookId: input.pdfBookId ?? null,
      pdfPageNumber: input.pdfPageNumber ?? null,
      pdfPageRefId: input.pdfPageRefId ?? null,
      musicTrackId: input.musicTrackId ?? null,
      raagName: input.raagName ?? '',
      prahar: input.prahar ?? '',
      scaleSur: input.scaleSur ?? '',
      estimatedMinutes: input.estimatedMinutes ?? 5,
      notes: input.notes ?? '',
      isFavorite: false,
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

    const checksum = await enqueueSyncOperation({
      entityType: 'performance_list_item',
      entityId: id,
      operationType: 'CREATE',
      payload: item,
      targetFolderKey: 'database.performanceLists',
    });
    item.checksum = checksum;

    await db.runAsync(
      `INSERT INTO performance_list_items (
        id, performance_list_id, item_kind, sequence_number, title,
        category_name, source_label, bhajan_id, pdf_book_id, pdf_page_number,
        pdf_page_ref_id, music_track_id, raag_name, prahar, scale_sur,
        estimated_minutes, notes, is_favorite, created_at, updated_at,
        version, sync_status, checksum
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 1, 'pending', ?)`,
      [
        item.id,
        item.performanceListId,
        item.itemKind,
        item.sequenceNumber,
        item.title,
        item.categoryName,
        item.sourceLabel,
        item.bhajanId,
        item.pdfBookId,
        item.pdfPageNumber,
        item.pdfPageRefId,
        item.musicTrackId,
        item.raagName,
        item.prahar,
        item.scaleSur,
        item.estimatedMinutes,
        item.notes,
        ts,
        ts,
        checksum,
      ]
    );
    await this.recalculateDuration(input.performanceListId);
    return item;
  },

  /**
   * Core PDF-to-Performance-List workflow: stores an exact page reference
   * without duplicating the PDF file.
   */
  async addPdfPageToPerformanceList(input: {
    performanceListId: string;
    pdfBookId: string;
    cloudFileId: string | null;
    pdfTitle: string;
    pageNumber: number;
    customTitle: string;
    categoryName: string;
    notes?: string;
  }): Promise<PerformanceListItem> {
    const ref = await pdfRepo.createPageReference({
      pdfBookId: input.pdfBookId,
      cloudFileIdSnapshot: input.cloudFileId,
      pdfTitleSnapshot: input.pdfTitle,
      pageNumber: input.pageNumber,
      customTitle: input.customTitle,
      categoryName: input.categoryName,
      notes: input.notes,
    });

    return this.addItem({
      performanceListId: input.performanceListId,
      itemKind: 'pdf_page',
      title: input.customTitle,
      categoryName: input.categoryName,
      sourceLabel: `${input.pdfTitle} • Page ${input.pageNumber}`,
      pdfBookId: input.pdfBookId,
      pdfPageNumber: input.pageNumber,
      pdfPageRefId: ref.id,
      notes: input.notes ?? '',
    });
  },

  async updateItem(id: string, patch: Partial<PerformanceListItem>): Promise<void> {
    const db = await getDatabase();
    const existing = await db.getFirstAsync<RawPerfItemRow>(
      'SELECT * FROM performance_list_items WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (!existing) return;
    const mapped = mapItem(existing);
    const next: PerformanceListItem = {
      ...mapped,
      ...patch,
      updatedAt: nowIso(),
      version: mapped.version + 1,
      syncStatus: 'pending',
    };
    const checksum = await enqueueSyncOperation({
      entityType: 'performance_list_item',
      entityId: id,
      operationType: 'UPDATE',
      payload: next,
      targetFolderKey: 'database.performanceLists',
    });
    await db.runAsync(
      `UPDATE performance_list_items SET
        title = ?, category_name = ?, music_track_id = ?, notes = ?,
        is_favorite = ?, sequence_number = ?, estimated_minutes = ?,
        updated_at = ?, version = ?, sync_status = 'pending', checksum = ?
      WHERE id = ?`,
      [
        next.title,
        next.categoryName,
        next.musicTrackId,
        next.notes,
        next.isFavorite ? 1 : 0,
        next.sequenceNumber,
        next.estimatedMinutes,
        next.updatedAt,
        next.version,
        checksum,
        id,
      ]
    );
    await this.recalculateDuration(mapped.performanceListId);
  },

  async reorderItems(performanceListId: string, orderedItemIds: string[]): Promise<void> {
    const db = await getDatabase();
    const ts = nowIso();
    await db.withTransactionAsync(async () => {
      for (let i = 0; i < orderedItemIds.length; i++) {
        await db.runAsync(
          `UPDATE performance_list_items SET sequence_number = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND performance_list_id = ?`,
          [i + 1, ts, orderedItemIds[i], performanceListId]
        );
      }
    });
    await enqueueSyncOperation({
      entityType: 'performance_list',
      entityId: performanceListId,
      operationType: 'UPDATE',
      payload: { performanceListId, orderedItemIds, updatedAt: ts },
      targetFolderKey: 'database.performanceLists',
    });
  },

  async removeItem(id: string): Promise<void> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ performance_list_id: string }>(
      'SELECT performance_list_id FROM performance_list_items WHERE id = ?',
      [id]
    );
    const ts = nowIso();
    await db.runAsync(
      `UPDATE performance_list_items SET deleted_at = ?, updated_at = ?, version = version + 1, sync_status = 'pending' WHERE id = ?`,
      [ts, ts, id]
    );
    await enqueueSyncOperation({
      entityType: 'performance_list_item',
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: ts },
      targetFolderKey: 'database.performanceLists',
    });
    if (row) {
      await this.recalculateDuration(row.performance_list_id);
    }
  },

  async recalculateDuration(performanceListId: string): Promise<void> {
    const db = await getDatabase();
    const sumRow = await db.getFirstAsync<{ total: number | null }>(
      'SELECT SUM(estimated_minutes) AS total FROM performance_list_items WHERE performance_list_id = ? AND deleted_at IS NULL',
      [performanceListId]
    );
    await db.runAsync(
      'UPDATE performance_lists SET estimated_minutes = ?, updated_at = ? WHERE id = ?',
      [sumRow?.total ?? 0, nowIso(), performanceListId]
    );
  },
};

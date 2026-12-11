import { getDatabase } from '@/db/client';
import type { PDFBook, PDFBookmark, PDFPageReference } from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { generateUUID, nowIso } from '@/utils/id';
import { getActiveUserId } from '@/utils/activeUserContext';
import { enqueueSyncOperation } from './syncHelper';

interface RawPdfRow {
  id: string;
  title: string;
  category_id: string | null;
  book_category: string;
  description: string;
  author: string;
  tags_json: string;
  file_name: string;
  file_size_bytes: number;
  page_count: number;
  last_opened_page: number;
  local_path: string | null;
  is_downloaded: number;
  is_drm_protected?: number;
  is_favorite: number;
  last_opened_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
  sync_status: PDFBook['syncStatus'];
  cloud_file_id: string | null;
  cloud_revision: string | null;
  checksum: string | null;
  owner_user_id?: string | null;
}

function mapPdf(row: RawPdfRow): PDFBook {
  return {
    id: row.id,
    title: row.title,
    categoryId: row.category_id,
    bookCategory: row.book_category,
    description: row.description,
    author: row.author,
    tags: safeJsonParse<string[]>(row.tags_json, []),
    fileName: row.file_name,
    fileSizeBytes: row.file_size_bytes,
    pageCount: row.page_count,
    lastOpenedPage: row.last_opened_page,
    localPath: row.local_path,
    isDownloaded: Boolean(row.is_downloaded),
    isDrmProtected: Boolean(row.is_drm_protected),
    isFavorite: Boolean(row.is_favorite),
    lastOpenedAt: row.last_opened_at,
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

export const pdfRepo = {
  async listBooks(search?: string, bookCategory?: string): Promise<PDFBook[]> {
    const db = await getDatabase();
    const clauses = ['deleted_at IS NULL'];
    const params: (string | number | null)[] = [];

    if (bookCategory && bookCategory !== 'All') {
      clauses.push('book_category = ?');
      params.push(bookCategory);
    }
    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      clauses.push('(title LIKE ? OR author LIKE ? OR description LIKE ? OR tags_json LIKE ?)');
      params.push(q, q, q, q);
    }

    const rows = await db.getAllAsync<RawPdfRow>(
      `SELECT * FROM pdf_books WHERE ${clauses.join(' AND ')} ORDER BY COALESCE(last_opened_at, updated_at) DESC`,
      params
    );
    return rows.map(mapPdf);
  },

  async getById(id: string): Promise<PDFBook | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<RawPdfRow>(
      'SELECT * FROM pdf_books WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    return row ? mapPdf(row) : null;
  },

  async createBook(input: {
    title: string;
    fileName: string;
    bookCategory?: string;
    description?: string;
    author?: string;
    tags?: string[];
    fileSizeBytes?: number;
    pageCount?: number;
    localPath?: string | null;
    cloudFileId?: string | null;
    isDrmProtected?: boolean;
    ownerUserId?: string | null;
  }): Promise<PDFBook> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const book: PDFBook = {
      id,
      title: input.title.trim(),
      categoryId: null,
      bookCategory: input.bookCategory ?? 'Bhajan Books',
      description: input.description ?? '',
      author: input.author ?? '',
      tags: input.tags ?? [],
      fileName: input.fileName,
      fileSizeBytes: input.fileSizeBytes ?? 0,
      pageCount: input.pageCount ?? 0,
      lastOpenedPage: 1,
      localPath: input.localPath ?? null,
      isDownloaded: Boolean(input.localPath),
      isDrmProtected: input.isDrmProtected ?? false,
      isFavorite: false,
      lastOpenedAt: null,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: input.cloudFileId && !input.localPath ? 'synced' : 'pending',
      cloudFileId: input.cloudFileId ?? null,
      cloudRevision: null,
      checksum: null,
      ownerUserId: input.ownerUserId !== undefined ? input.ownerUserId : getActiveUserId(),
    };

    const folderKey =
      book.bookCategory === 'Santvani Books'
        ? 'pdfBooks.santvaniBooks'
        : book.bookCategory === 'Raag Books'
          ? 'pdfBooks.raagBooks'
          : book.bookCategory === 'Other Books'
            ? 'pdfBooks.otherBooks'
            : 'pdfBooks.bhajanBooks';

    const checksum = await enqueueSyncOperation({
      entityType: 'pdf_book',
      entityId: id,
      operationType: book.localPath && !book.cloudFileId ? 'UPLOAD_MEDIA' : 'CREATE',
      payload: book,
      localFilePath: book.localPath,
      targetFolderKey: folderKey,
      totalBytes: book.fileSizeBytes,
    });
    book.checksum = checksum;

    await db.runAsync(
      `INSERT INTO pdf_books (
        id, title, category_id, book_category, description, author, tags_json,
        file_name, file_size_bytes, page_count, last_opened_page, local_path,
        is_downloaded, is_drm_protected, is_favorite, last_opened_at, created_at, updated_at,
        version, sync_status, cloud_file_id, checksum, owner_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [
        book.id,
        book.title,
        book.categoryId,
        book.bookCategory,
        book.description,
        book.author,
        JSON.stringify(book.tags),
        book.fileName,
        book.fileSizeBytes,
        book.pageCount,
        book.lastOpenedPage,
        book.localPath,
        book.isDownloaded ? 1 : 0,
        book.isDrmProtected ? 1 : 0,
        book.isFavorite ? 1 : 0,
        book.lastOpenedAt,
        ts,
        ts,
        book.syncStatus,
        book.cloudFileId,
        checksum,
        book.ownerUserId ?? null,
      ]
    );
    return book;
  },

  async updateBook(id: string, patch: Partial<PDFBook>): Promise<PDFBook | null> {
    const db = await getDatabase();
    const existing = await this.getById(id);
    if (!existing) return null;

    const ts = nowIso();
    const updated: PDFBook = {
      ...existing,
      ...patch,
      updatedAt: ts,
      version: existing.version + 1,
      syncStatus: 'pending',
    };

    const checksum = await enqueueSyncOperation({
      entityType: 'pdf_book',
      entityId: id,
      operationType: 'UPDATE',
      payload: updated,
      targetFolderKey: 'pdfBooks.bhajanBooks',
    });
    updated.checksum = checksum;

    await db.runAsync(
      `UPDATE pdf_books SET
        title = ?, book_category = ?, description = ?, author = ?, tags_json = ?,
        page_count = ?, last_opened_page = ?, local_path = ?, is_downloaded = ?,
        is_favorite = ?, last_opened_at = ?, updated_at = ?, version = ?,
        sync_status = 'pending', cloud_file_id = ?, checksum = ?
      WHERE id = ?`,
      [
        updated.title,
        updated.bookCategory,
        updated.description,
        updated.author,
        JSON.stringify(updated.tags),
        updated.pageCount,
        updated.lastOpenedPage,
        updated.localPath,
        updated.isDownloaded ? 1 : 0,
        updated.isFavorite ? 1 : 0,
        updated.lastOpenedAt,
        ts,
        updated.version,
        updated.cloudFileId,
        checksum,
        id,
      ]
    );

    return updated;
  },

  async updateReadingProgress(id: string, pageNumber: number, totalPages?: number): Promise<void> {
    const db = await getDatabase();
    const ts = nowIso();
    if (totalPages && totalPages > 0) {
      await db.runAsync(
        `UPDATE pdf_books SET last_opened_page = ?, page_count = ?, last_opened_at = ?, updated_at = ? WHERE id = ?`,
        [pageNumber, totalPages, ts, ts, id]
      );
    } else {
      await db.runAsync(
        `UPDATE pdf_books SET last_opened_page = ?, last_opened_at = ?, updated_at = ? WHERE id = ?`,
        [pageNumber, ts, ts, id]
      );
    }
  },

  async removeLocalCache(id: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `UPDATE pdf_books SET local_path = NULL, is_downloaded = 0, updated_at = ? WHERE id = ?`,
      [nowIso(), id]
    );
  },

  async softDeleteBook(id: string): Promise<void> {
    const db = await getDatabase();
    const ts = nowIso();
    await db.runAsync(
      `UPDATE pdf_books SET deleted_at = ?, updated_at = ?, version = version + 1, sync_status = 'pending' WHERE id = ?`,
      [ts, ts, id]
    );
    await enqueueSyncOperation({
      entityType: 'pdf_book',
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: ts },
      targetFolderKey: 'pdfBooks.bhajanBooks',
    });
  },

  async listBookmarks(pdfBookId: string): Promise<PDFBookmark[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      pdf_book_id: string;
      page_number: number;
      title: string;
      note: string;
      is_favorite: number;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      version: number;
      sync_status: PDFBookmark['syncStatus'];
      cloud_file_id: string | null;
      cloud_revision: string | null;
      checksum: string | null;
    }>('SELECT * FROM pdf_bookmarks WHERE pdf_book_id = ? AND deleted_at IS NULL ORDER BY page_number ASC', [pdfBookId]);

    return rows.map((r) => ({
      id: r.id,
      pdfBookId: r.pdf_book_id,
      pageNumber: r.page_number,
      title: r.title,
      note: r.note,
      isFavorite: Boolean(r.is_favorite),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      deletedAt: r.deleted_at,
      version: r.version,
      syncStatus: r.sync_status,
      cloudFileId: r.cloud_file_id,
      cloudRevision: r.cloud_revision,
      checksum: r.checksum,
    }));
  },

  async upsertBookmark(input: {
    pdfBookId: string;
    pageNumber: number;
    title: string;
    note?: string;
    isFavorite?: boolean;
  }): Promise<PDFBookmark> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const bm: PDFBookmark = {
      id,
      pdfBookId: input.pdfBookId,
      pageNumber: input.pageNumber,
      title: input.title.trim() || `Page ${input.pageNumber}`,
      note: input.note ?? '',
      isFavorite: input.isFavorite ?? false,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'pending',
      cloudFileId: null,
      cloudRevision: null,
      checksum: null,
    };
    const checksum = await enqueueSyncOperation({
      entityType: 'pdf_bookmark',
      entityId: id,
      operationType: 'CREATE',
      payload: bm,
      targetFolderKey: 'database.favorites',
    });
    bm.checksum = checksum;
    await db.runAsync(
      `INSERT INTO pdf_bookmarks (id, pdf_book_id, page_number, title, note, is_favorite, created_at, updated_at, version, sync_status, checksum)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)`,
      [bm.id, bm.pdfBookId, bm.pageNumber, bm.title, bm.note, bm.isFavorite ? 1 : 0, ts, ts, checksum]
    );
    return bm;
  },

  async createPageReference(input: {
    pdfBookId: string;
    cloudFileIdSnapshot: string | null;
    pdfTitleSnapshot: string;
    pageNumber: number;
    customTitle: string;
    categoryName: string;
    notes?: string;
  }): Promise<PDFPageReference> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const ref: PDFPageReference = {
      id,
      pdfBookId: input.pdfBookId,
      cloudFileIdSnapshot: input.cloudFileIdSnapshot,
      pdfTitleSnapshot: input.pdfTitleSnapshot,
      pageNumber: input.pageNumber,
      customTitle: input.customTitle.trim(),
      categoryName: input.categoryName,
      notes: input.notes ?? '',
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'pending',
      cloudFileId: null,
      cloudRevision: null,
      checksum: null,
    };
    const checksum = await enqueueSyncOperation({
      entityType: 'pdf_page_reference',
      entityId: id,
      operationType: 'CREATE',
      payload: ref,
      targetFolderKey: 'database.performanceLists',
    });
    ref.checksum = checksum;
    await db.runAsync(
      `INSERT INTO pdf_page_references (
        id, pdf_book_id, cloud_file_id_snapshot, pdf_title_snapshot,
        page_number, custom_title, category_name, notes,
        created_at, updated_at, version, sync_status, checksum
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)`,
      [
        ref.id,
        ref.pdfBookId,
        ref.cloudFileIdSnapshot,
        ref.pdfTitleSnapshot,
        ref.pageNumber,
        ref.customTitle,
        ref.categoryName,
        ref.notes,
        ts,
        ts,
        checksum,
      ]
    );
    return ref;
  },
};

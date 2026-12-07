import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import JSZip from 'jszip';
import { readFileBytesCrossPlatform, saveDocumentFile } from '@/utils/platformFile';
import { getDatabase } from '@/db/client';
import { activityRepo } from '@/db/repositories/activityRepo';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { favoriteRepo } from '@/db/repositories/favoriteRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { posterRepo } from '@/db/repositories/posterRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import { riyazRepo } from '@/db/repositories/riyazRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import type { BackupRecord } from '@/types/models';
import { nowIso } from '@/utils/id';

export type ExportModuleKey =
  | 'categories'
  | 'bhajans'
  | 'pdfBooks'
  | 'pdfPageReferences'
  | 'performanceLists'
  | 'performanceListItems'
  | 'musicTracks'
  | 'playlists'
  | 'raags'
  | 'prahars'
  | 'favorites'
  | 'riyazRoutines'
  | 'riyazSessions'
  | 'posters'
  | 'activityLogs'
  | 'settings';

export interface SurSangrahBackupPayload {
  schemaVersion: number;
  app: string;
  exportedAt: string;
  modules: Partial<Record<Exclude<ExportModuleKey, 'settings'>, unknown[]>> & {
    settings?: unknown;
  };
}

export interface RestorePreview {
  valid: boolean;
  errors: string[];
  exportedAt: string;
  willAddCount: number;
  willUpdateCount: number;
  duplicatesSkipped: number;
  moduleBreakdown: Record<string, { incoming: number; existing: number; newRecords: number }>;
}

const ALL_MODULES: ExportModuleKey[] = [
  'categories',
  'bhajans',
  'pdfBooks',
  'pdfPageReferences',
  'performanceLists',
  'performanceListItems',
  'musicTracks',
  'playlists',
  'raags',
  'prahars',
  'favorites',
  'riyazRoutines',
  'riyazSessions',
  'posters',
  'activityLogs',
  'settings',
];

export const backupService = {
  async buildBackupPayload(selectedModules: ExportModuleKey[] = ALL_MODULES): Promise<SurSangrahBackupPayload> {
    const db = await getDatabase();
    const set = new Set(selectedModules);
    const modules: SurSangrahBackupPayload['modules'] = {};

    if (set.has('categories')) modules.categories = await categoryRepo.listCategories();
    if (set.has('bhajans')) modules.bhajans = await bhajanRepo.list({ limit: 5000 });
    if (set.has('pdfBooks')) modules.pdfBooks = await pdfRepo.listBooks();
    if (set.has('pdfPageReferences')) {
      modules.pdfPageReferences = await db.getAllAsync('SELECT * FROM pdf_page_references WHERE deleted_at IS NULL');
    }
    if (set.has('performanceLists')) {
      modules.performanceLists = await performanceRepo.listLists({ includeArchived: true });
    }
    if (set.has('performanceListItems')) {
      modules.performanceListItems = await db.getAllAsync('SELECT * FROM performance_list_items WHERE deleted_at IS NULL');
    }
    if (set.has('musicTracks')) modules.musicTracks = await musicRepo.listTracks();
    if (set.has('playlists')) modules.playlists = await musicRepo.listPlaylists();
    if (set.has('raags')) modules.raags = await raagRepo.listRaags();
    if (set.has('prahars')) modules.prahars = await raagRepo.listPrahars();
    if (set.has('favorites')) modules.favorites = await favoriteRepo.listFavorites();
    if (set.has('riyazRoutines')) modules.riyazRoutines = await riyazRepo.listRoutines();
    if (set.has('riyazSessions')) modules.riyazSessions = await riyazRepo.listSessions(1000);
    if (set.has('posters')) modules.posters = await posterRepo.listPosters();
    if (set.has('activityLogs')) modules.activityLogs = await activityRepo.listRecent(1000);
    if (set.has('settings')) modules.settings = await settingsRepo.getSettings();

    return {
      schemaVersion: 1,
      app: 'Sur Sangrah',
      exportedAt: nowIso(),
      modules,
    };
  },

  validateBackupPayload(raw: unknown): { valid: boolean; errors: string[]; payload?: SurSangrahBackupPayload } {
    const errors: string[] = [];
    if (!raw || typeof raw !== 'object') {
      return { valid: false, errors: ['Backup data must be a JSON object.'] };
    }
    const obj = raw as Partial<SurSangrahBackupPayload>;
    if (typeof obj.schemaVersion !== 'number') {
      errors.push('Missing numeric schemaVersion.');
    }
    if (!obj.modules || typeof obj.modules !== 'object') {
      errors.push('Missing modules object.');
    }
    if (errors.length > 0) {
      return { valid: false, errors };
    }
    return { valid: true, errors: [], payload: obj as SurSangrahBackupPayload };
  },

  async previewRestore(raw: unknown): Promise<RestorePreview> {
    const check = this.validateBackupPayload(raw);
    if (!check.valid || !check.payload) {
      return {
        valid: false,
        errors: check.errors,
        exportedAt: '',
        willAddCount: 0,
        willUpdateCount: 0,
        duplicatesSkipped: 0,
        moduleBreakdown: {},
      };
    }

    const db = await getDatabase();
    const payload = check.payload;
    const moduleTable: [ExportModuleKey, string][] = [
      ['categories', 'categories'],
      ['bhajans', 'bhajans'],
      ['pdfBooks', 'pdf_books'],
      ['performanceLists', 'performance_lists'],
      ['performanceListItems', 'performance_list_items'],
      ['musicTracks', 'music_tracks'],
      ['raags', 'raags'],
      ['prahars', 'prahars'],
      ['favorites', 'favorites'],
    ];

    let willAddCount = 0;
    let willUpdateCount = 0;
    let duplicatesSkipped = 0;
    const moduleBreakdown: RestorePreview['moduleBreakdown'] = {};

    for (const [key, table] of moduleTable) {
      const items = (payload.modules[key] as { id?: string; updatedAt?: string; updated_at?: string }[] | undefined) ?? [];
      if (items.length === 0) continue;
      const existingRows = await db.getAllAsync<{ id: string; updated_at: string }>(`SELECT id, updated_at FROM ${table}`);
      const existingMap = new Map(existingRows.map((r) => [r.id, r.updated_at]));

      let newRecords = 0;
      for (const item of items) {
        if (!item.id) continue;
        const existingTs = existingMap.get(item.id);
        if (!existingTs) {
          newRecords += 1;
          willAddCount += 1;
        } else {
          const incomingTs = item.updatedAt || item.updated_at || '';
          if (incomingTs > existingTs) {
            willUpdateCount += 1;
          } else {
            duplicatesSkipped += 1;
          }
        }
      }
      moduleBreakdown[key] = {
        incoming: items.length,
        existing: existingRows.length,
        newRecords,
      };
    }

    return {
      valid: true,
      errors: [],
      exportedAt: payload.exportedAt,
      willAddCount,
      willUpdateCount,
      duplicatesSkipped,
      moduleBreakdown,
    };
  },

  async restoreFromBackup(
    raw: unknown,
    mode: 'merge' | 'replace' = 'merge'
  ): Promise<{ added: number; updated: number; skipped: number }> {
    const check = this.validateBackupPayload(raw);
    if (!check.valid || !check.payload) {
      throw new Error(check.errors.join(' '));
    }

    const db = await getDatabase();
    const payload = check.payload;
    let added = 0;
    let updated = 0;
    let skipped = 0;

    await db.withTransactionAsync(async () => {
      if (mode === 'replace') {
        await db.execAsync(`
          DELETE FROM performance_list_items;
          DELETE FROM performance_lists;
          DELETE FROM pdf_page_references;
          DELETE FROM pdf_bookmarks;
          DELETE FROM bhajans;
          DELETE FROM music_tracks;
          DELETE FROM pdf_books;
          DELETE FROM favorites;
        `);
      }

      // Restore Prahars & Raags before Bhajans/Tracks so FK references remain valid
      for (const pr of (payload.modules.prahars ?? []) as Record<string, unknown>[]) {
        const id = String(pr.id);
        const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM prahars WHERE id = ?', [id]);
        if (!exists) {
          await db.runAsync(
            `INSERT INTO prahars (id, index_number, name, gujarati_name, time_of_day_label, start_time_24, end_time_24, icon_name, color_hex, description, created_at, updated_at, version, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
              id,
              Number(pr.indexNumber || 1),
              String(pr.name || ''),
              String(pr.gujaratiName || ''),
              String(pr.timeOfDayLabel || ''),
              String(pr.startTime24 || '06:00'),
              String(pr.endTime24 || '09:00'),
              String(pr.iconName || 'sunny'),
              String(pr.colorHex || '#D97706'),
              String(pr.description || ''),
              String(pr.createdAt || nowIso()),
              String(pr.updatedAt || nowIso()),
              Number(pr.version || 1),
            ]
          );
          added += 1;
        }
      }

      for (const rg of (payload.modules.raags ?? []) as Record<string, unknown>[]) {
        const id = String(rg.id);
        const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM raags WHERE id = ?', [id]);
        if (!exists) {
          await db.runAsync(
            `INSERT INTO raags (id, name, gujarati_name, hindi_name, thaat, jaati, vadi, samvadi, aaroh, avaroh, pakad, singing_time, prahar_id, prahar_name, mood_rasa, category, icon_key, color_hex, description, special_characteristics, riyaz_notes, is_favorite, created_at, updated_at, version, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
              id,
              String(rg.name || ''),
              String(rg.gujaratiName || ''),
              String(rg.hindiName || ''),
              String(rg.thaat || ''),
              String(rg.jaati || ''),
              String(rg.vadi || ''),
              String(rg.samvadi || ''),
              String(rg.aaroh || ''),
              String(rg.avaroh || ''),
              String(rg.pakad || ''),
              String(rg.singingTime || ''),
              (rg.praharId as string | null) ?? null,
              String(rg.praharName || ''),
              String(rg.moodRasa || ''),
              String(rg.category || 'Classical'),
              String(rg.iconKey || 'musical-notes'),
              String(rg.colorHex || '#4338CA'),
              String(rg.description || ''),
              String(rg.specialCharacteristics || ''),
              String(rg.riyazNotes || ''),
              rg.isFavorite ? 1 : 0,
              String(rg.createdAt || nowIso()),
              String(rg.updatedAt || nowIso()),
              Number(rg.version || 1),
            ]
          );
          added += 1;
        }
      }

      // Restore Categories
      for (const c of (payload.modules.categories ?? []) as Record<string, unknown>[]) {
        const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM categories WHERE id = ?', [String(c.id)]);
        if (!exists) {
          await db.runAsync(
            `INSERT INTO categories (id, name, gujarati_name, slug, kind, color, icon, sort_order, is_default, created_at, updated_at, version, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
              String(c.id),
              String(c.name || ''),
              String(c.gujaratiName || ''),
              String(c.slug || ''),
              String(c.kind || 'bhajan'),
              String(c.color || '#D97706'),
              String(c.icon || 'folder'),
              Number(c.sortOrder || 0),
              c.isDefault ? 1 : 0,
              String(c.createdAt || nowIso()),
              String(c.updatedAt || nowIso()),
              Number(c.version || 1),
            ]
          );
          added += 1;
        }
      }

      // Restore Music Tracks before Bhajans & Performance Items so FK references remain valid
      for (const m of (payload.modules.musicTracks ?? []) as Record<string, unknown>[]) {
        const id = String(m.id);
        const existing = await db.getFirstAsync<{ updated_at: string }>('SELECT updated_at FROM music_tracks WHERE id = ?', [id]);
        if (!existing) {
          await db.runAsync(
            `INSERT INTO music_tracks (id, title, album_name, category, singer, instrument, raag_name, scale_sur, taal, tempo_bpm, duration_seconds, mime_type, file_size_bytes, local_path, is_downloaded, is_favorite, tags_json, notes, created_at, updated_at, version, sync_status, cloud_file_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
            [
              id,
              String(m.title || 'Track'),
              String(m.albumName || ''),
              String(m.category || 'Audio'),
              String(m.singer || ''),
              String(m.instrument || ''),
              String(m.raagName || ''),
              String(m.scaleSur || ''),
              String(m.taal || ''),
              (m.tempoBpm as number | null) ?? null,
              Number(m.durationSeconds || 0),
              String(m.mimeType || 'audio/mpeg'),
              Number(m.fileSizeBytes || 0),
              (m.localPath as string | null) ?? null,
              m.isDownloaded ? 1 : 0,
              m.isFavorite ? 1 : 0,
              JSON.stringify(m.tags || []),
              String(m.notes || ''),
              String(m.createdAt || nowIso()),
              String(m.updatedAt || nowIso()),
              Number(m.version || 1),
              (m.cloudFileId as string | null) ?? null,
            ]
          );
          added += 1;
        } else {
          skipped += 1;
        }
      }

      // Restore PDF Books
      for (const p of (payload.modules.pdfBooks ?? []) as Record<string, unknown>[]) {
        const id = String(p.id);
        const existing = await db.getFirstAsync<{ updated_at: string }>('SELECT updated_at FROM pdf_books WHERE id = ?', [id]);
        if (!existing) {
          await db.runAsync(
            `INSERT INTO pdf_books (id, title, book_category, description, author, tags_json, file_name, file_size_bytes, page_count, last_opened_page, local_path, is_downloaded, is_favorite, created_at, updated_at, version, sync_status, cloud_file_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
            [
              id,
              String(p.title || 'PDF Book'),
              String(p.bookCategory || 'Bhajan Books'),
              String(p.description || ''),
              String(p.author || ''),
              JSON.stringify(p.tags || []),
              String(p.fileName || 'book.pdf'),
              Number(p.fileSizeBytes || 0),
              Number(p.pageCount || 0),
              Number(p.lastOpenedPage || 1),
              (p.localPath as string | null) ?? null,
              p.isDownloaded ? 1 : 0,
              p.isFavorite ? 1 : 0,
              String(p.createdAt || nowIso()),
              String(p.updatedAt || nowIso()),
              Number(p.version || 1),
              (p.cloudFileId as string | null) ?? null,
            ]
          );
          added += 1;
        } else {
          skipped += 1;
        }
      }

      // Restore PDF Page References before Performance List Items
      for (const ref of (payload.modules.pdfPageReferences ?? []) as Record<string, unknown>[]) {
        const id = String(ref.id);
        const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM pdf_page_references WHERE id = ?', [id]);
        if (!exists) {
          await db.runAsync(
            `INSERT INTO pdf_page_references (id, pdf_book_id, cloud_file_id_snapshot, pdf_title_snapshot, page_number, custom_title, category_name, notes, created_at, updated_at, version, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
              id,
              String(ref.pdf_book_id ?? ref.pdfBookId),
              (ref.cloud_file_id_snapshot ?? ref.cloudFileIdSnapshot ?? null) as string | null,
              String(ref.pdf_title_snapshot ?? ref.pdfTitleSnapshot ?? ''),
              Number(ref.page_number ?? ref.pageNumber ?? 1),
              String(ref.custom_title ?? ref.customTitle ?? ''),
              String(ref.category_name ?? ref.categoryName ?? ''),
              String(ref.notes || ''),
              String(ref.created_at ?? ref.createdAt ?? nowIso()),
              String(ref.updated_at ?? ref.updatedAt ?? nowIso()),
              Number(ref.version || 1),
            ]
          );
          added += 1;
        }
      }

      // Restore Bhajans (preserving musicTrackId and linkedPdfBookId/Page)
      for (const b of (payload.modules.bhajans ?? []) as Record<string, unknown>[]) {
        const id = String(b.id);
        const existing = await db.getFirstAsync<{ updated_at: string }>('SELECT updated_at FROM bhajans WHERE id = ?', [id]);
        const incomingTs = String(b.updatedAt || nowIso());
        if (!existing) {
          await db.runAsync(
            `INSERT INTO bhajans (id, entry_type, title, alternate_title, gujarati_lyrics, hindi_lyrics, other_lyrics, category_id, poet_writer, singer, raag_id, raag_name, thaat, prahar, scale_sur, taal, laya, music_track_id, linked_pdf_book_id, linked_pdf_page, notes, tags_json, is_favorite, created_at, updated_at, version, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
              id,
              String(b.entryType || 'bhajan'),
              String(b.title || 'Untitled'),
              String(b.alternateTitle || ''),
              String(b.gujaratiLyrics || ''),
              String(b.hindiLyrics || ''),
              String(b.otherLyrics || ''),
              (b.categoryId as string | null) ?? null,
              String(b.poetWriter || ''),
              String(b.singer || ''),
              (b.raagId as string | null) ?? null,
              String(b.raagName || ''),
              String(b.thaat || ''),
              String(b.prahar || ''),
              String(b.scaleSur || ''),
              String(b.taal || ''),
              String(b.laya || ''),
              (b.musicTrackId as string | null) ?? null,
              (b.linkedPdfBookId as string | null) ?? null,
              (b.linkedPdfPage as number | null) ?? null,
              String(b.notes || ''),
              JSON.stringify(b.tags || []),
              b.isFavorite ? 1 : 0,
              String(b.createdAt || nowIso()),
              incomingTs,
              Number(b.version || 1),
            ]
          );
          added += 1;
        } else if (incomingTs > existing.updated_at) {
          await db.runAsync(
            `UPDATE bhajans SET title = ?, gujarati_lyrics = ?, hindi_lyrics = ?, music_track_id = ?, notes = ?, updated_at = ?, version = version + 1 WHERE id = ?`,
            [
              String(b.title || 'Untitled'),
              String(b.gujaratiLyrics || ''),
              String(b.hindiLyrics || ''),
              (b.musicTrackId as string | null) ?? null,
              String(b.notes || ''),
              incomingTs,
              id,
            ]
          );
          updated += 1;
        } else {
          skipped += 1;
        }
      }

      // Restore Performance Lists & Items (preserving PDF page references)
      for (const pl of (payload.modules.performanceLists ?? []) as Record<string, unknown>[]) {
        const id = String(pl.id);
        const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM performance_lists WHERE id = ?', [id]);
        if (!existing) {
          await db.runAsync(
            `INSERT INTO performance_lists (id, title, category_name, subcategory_name, description, cover_color, cover_icon, event_date, venue, estimated_minutes, sort_order, is_archived, is_favorite, created_at, updated_at, version, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
              id,
              String(pl.title || 'List'),
              String(pl.categoryName || ''),
              String(pl.subcategoryName || ''),
              String(pl.description || ''),
              String(pl.coverColor || '#EA580C'),
              String(pl.coverIcon || 'mic'),
              (pl.eventDate as string | null) ?? null,
              String(pl.venue || ''),
              Number(pl.estimatedMinutes || 0),
              Number(pl.sortOrder || 0),
              pl.isArchived ? 1 : 0,
              pl.isFavorite ? 1 : 0,
              String(pl.createdAt || nowIso()),
              String(pl.updatedAt || nowIso()),
              Number(pl.version || 1),
            ]
          );
          added += 1;
        }
      }

      for (const item of (payload.modules.performanceListItems ?? []) as Record<string, unknown>[]) {
        const id = String(item.id);
        const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM performance_list_items WHERE id = ?', [id]);
        if (!existing) {
          await db.runAsync(
            `INSERT INTO performance_list_items (id, performance_list_id, item_kind, sequence_number, title, category_name, source_label, bhajan_id, pdf_book_id, pdf_page_number, pdf_page_ref_id, music_track_id, raag_name, prahar, scale_sur, estimated_minutes, notes, is_favorite, created_at, updated_at, version, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
              id,
              String(item.performance_list_id ?? item.performanceListId),
              String(item.item_kind ?? item.itemKind ?? 'bhajan'),
              Number(item.sequence_number ?? item.sequenceNumber ?? 1),
              String(item.title || 'Item'),
              String(item.category_name ?? item.categoryName ?? ''),
              String(item.source_label ?? item.sourceLabel ?? ''),
              (item.bhajan_id ?? item.bhajanId ?? null) as string | null,
              (item.pdf_book_id ?? item.pdfBookId ?? null) as string | null,
              (item.pdf_page_number ?? item.pdfPageNumber ?? null) as number | null,
              (item.pdf_page_ref_id ?? item.pdfPageRefId ?? null) as string | null,
              (item.music_track_id ?? item.musicTrackId ?? null) as string | null,
              String(item.raag_name ?? item.raagName ?? ''),
              String(item.prahar ?? ''),
              String(item.scale_sur ?? item.scaleSur ?? ''),
              Number(item.estimated_minutes ?? item.estimatedMinutes ?? 5),
              String(item.notes || ''),
              item.is_favorite || item.isFavorite ? 1 : 0,
              String(item.created_at ?? item.createdAt ?? nowIso()),
              String(item.updated_at ?? item.updatedAt ?? nowIso()),
              Number(item.version || 1),
            ]
          );
          added += 1;
        }
      }
    });

    return { added, updated, skipped };
  },

  async exportToFile(options: {
    format: 'json' | 'csv' | 'txt' | 'pdf' | 'zip';
    selectedModules?: ExportModuleKey[];
    shareAfterExport?: boolean;
  }): Promise<BackupRecord> {
    const payload = await this.buildBackupPayload(options.selectedModules);
    const stamp = nowIso().replace(/[:.]/g, '-');
    const fileName = `sur-sangrah-backup-${stamp}.${options.format}`;

    let contentToSave: string | Uint8Array;
    let mimeType = 'application/octet-stream';

    if (options.format === 'json') {
      contentToSave = JSON.stringify(payload, null, 2);
      mimeType = 'application/json';
    } else if (options.format === 'csv') {
      const bhajans = (payload.modules.bhajans ?? []) as Record<string, unknown>[];
      const headers = ['id', 'entryType', 'title', 'poetWriter', 'raagName', 'thaat', 'prahar', 'scaleSur', 'taal'];
      const lines = [
        headers.join(','),
        ...bhajans.map((b) =>
          headers.map((h) => `"${String(b[h] ?? '').replace(/"/g, '""')}"`).join(',')
        ),
      ];
      contentToSave = lines.join('\n');
      mimeType = 'text/csv';
    } else if (options.format === 'txt') {
      const bhajans = (payload.modules.bhajans ?? []) as Record<string, unknown>[];
      contentToSave = bhajans
        .map(
          (b) =>
            `=== ${String(b.title)} ===\nRaag: ${String(b.raagName || '-')} | Poet: ${String(b.poetWriter || '-')}\n\n${String(b.gujaratiLyrics || b.hindiLyrics || '')}\n`
        )
        .join('\n----------------------------------------\n\n');
      mimeType = 'text/plain';
    } else if (options.format === 'pdf') {
      const bhajans = (payload.modules.bhajans ?? []) as Record<string, unknown>[];
      const html = `
        <html><head><meta charset="utf-8" />
        <style>body{font-family:sans-serif;padding:24px;} h1{color:#1E1B4B;} .card{margin-bottom:24px;border-bottom:1px solid #ddd;padding-bottom:16px;} pre{white-space:pre-wrap;font-family:inherit;line-height:1.6;}</style>
        </head><body>
        <h1>Sur Sangrah Export</h1>
        <p>Exported: ${payload.exportedAt}</p>
        ${bhajans
          .map(
            (b) =>
              `<div class="card"><h2>${String(b.title)}</h2><p><strong>Raag:</strong> ${String(b.raagName || '-')} | <strong>Taal:</strong> ${String(b.taal || '-')}</p><pre>${String(b.gujaratiLyrics || b.hindiLyrics || '')}</pre></div>`
          )
          .join('')}
        </body></html>`;
      const printed = await Print.printToFileAsync({ html });
      contentToSave = await readFileBytesCrossPlatform(printed.uri);
      mimeType = 'application/pdf';
    } else {
      const zip = new JSZip();
      zip.file('backup.json', JSON.stringify(payload, null, 2));
      contentToSave = await zip.generateAsync({ type: 'uint8array' });
      mimeType = 'application/zip';
    }

    const { uri: savedUri, sizeBytes } = await saveDocumentFile('exports', fileName, contentToSave, mimeType);

    const record = await activityRepo.recordBackup({
      fileName,
      backupType: options.selectedModules && options.selectedModules.length < ALL_MODULES.length ? 'selective' : 'full',
      format: options.format === 'zip' ? 'zip' : 'json',
      sizeBytes,
      localPath: savedUri,
      cloudFileId: null,
      recordSummaryJson: JSON.stringify({
        bhajans: payload.modules.bhajans?.length ?? 0,
        performanceLists: payload.modules.performanceLists?.length ?? 0,
        pdfBooks: payload.modules.pdfBooks?.length ?? 0,
        musicTracks: payload.modules.musicTracks?.length ?? 0,
        raags: payload.modules.raags?.length ?? 0,
      }),
    });

    await activityRepo.log({
      eventType: 'export',
      recordId: record.id,
      recordTitle: fileName,
      metadata: { format: options.format, sizeBytes },
    });

    if (options.shareAfterExport) {
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(savedUri);
      }
    }

    return record;
  },
};

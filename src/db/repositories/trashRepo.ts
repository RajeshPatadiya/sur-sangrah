import { getDatabase } from '@/db/client';
import { enqueueSyncOperation } from '@/db/repositories/syncHelper';
import { googleDriveApi } from '@/services/googleDriveApi';
import type { RecordEntityType } from '@/types/models';
import { nowIso } from '@/utils/id';
import { deleteLocalFileIfExists } from '@/utils/platformFile';
import { canUserDeleteRecord } from '@/services/planEntitlements';
import { getActiveEffectivePermissions, getActiveUser } from '@/utils/activeUserContext';

export type TrashEntityType =
  | 'bhajan'
  | 'category'
  | 'subcategory'
  | 'pdf_book'
  | 'pdf_bookmark'
  | 'music_track'
  | 'playlist'
  | 'performance_list'
  | 'performance_list_item'
  | 'raag'
  | 'poster'
  | 'event_booking'
  | 'taal_kit_item'
  | 'saakhi_item'
  | 'poster_asset'
  | 'riyaz_routine'
  | 'riyaz_session'
  | 'practice_recording'
  | 'favorite'
  | 'favorite_group';

export interface TrashItem {
  id: string;
  entityType: TrashEntityType;
  moduleLabel: string;
  title: string;
  subtitle: string;
  deletedAt: string;
  localFilePath: string | null;
  cloudFileId: string | null;
  ownerUserId?: string | null;
}

const TABLES_WITH_OWNER = new Set<string>([
  'bhajans',
  'saakhi_items',
  'pdf_books',
  'music_tracks',
  'playlists',
  'performance_lists',
  'posters',
  'event_bookings',
  'favorites',
]);

interface TrashTableSpec {
  entityType: TrashEntityType;
  table: string;
  moduleLabel: string;
  titleCol: string;
  subtitleCol: string | null;
  fileCol?: string;
  driveFolderKey: string;
}

const TRASH_SPECS: TrashTableSpec[] = [
  { entityType: 'bhajan', table: 'bhajans', moduleLabel: 'Bhajan / Song', titleCol: 'title', subtitleCol: 'entry_type', driveFolderKey: 'database.bhajans' },
  { entityType: 'category', table: 'categories', moduleLabel: 'Category', titleCol: 'name', subtitleCol: 'kind', driveFolderKey: 'database.categories' },
  { entityType: 'subcategory', table: 'subcategories', moduleLabel: 'Subcategory', titleCol: 'name', subtitleCol: null, driveFolderKey: 'database.categories' },
  { entityType: 'pdf_book', table: 'pdf_books', moduleLabel: 'PDF Book', titleCol: 'title', subtitleCol: 'book_category', fileCol: 'local_path', driveFolderKey: 'pdfBooks.bhajanBooks' },
  { entityType: 'pdf_bookmark', table: 'pdf_bookmarks', moduleLabel: 'PDF Bookmark', titleCol: 'title', subtitleCol: null, driveFolderKey: 'database.settings' },
  { entityType: 'music_track', table: 'music_tracks', moduleLabel: 'Music Track', titleCol: 'title', subtitleCol: 'category', fileCol: 'local_path', driveFolderKey: 'musicLibrary.audio' },
  { entityType: 'playlist', table: 'playlists', moduleLabel: 'Playlist', titleCol: 'title', subtitleCol: 'description', driveFolderKey: 'database.playlists' },
  { entityType: 'performance_list', table: 'performance_lists', moduleLabel: 'Performance List', titleCol: 'title', subtitleCol: 'category_name', driveFolderKey: 'database.performanceLists' },
  { entityType: 'performance_list_item', table: 'performance_list_items', moduleLabel: 'Setlist Item', titleCol: 'title', subtitleCol: 'item_kind', driveFolderKey: 'database.performanceLists' },
  { entityType: 'raag', table: 'raags', moduleLabel: 'Raag', titleCol: 'name', subtitleCol: 'thaat', driveFolderKey: 'database.raags' },
  { entityType: 'poster', table: 'posters', moduleLabel: 'Poster', titleCol: 'title', subtitleCol: 'category', fileCol: 'exported_image_path', driveFolderKey: 'posters.exportedPosters' },
  { entityType: 'event_booking', table: 'event_bookings', moduleLabel: 'Program / Event', titleCol: 'title', subtitleCol: 'event_date', driveFolderKey: 'database.events' },
  { entityType: 'taal_kit_item', table: 'taal_kit_items', moduleLabel: 'Taal Kit', titleCol: 'title', subtitleCol: 'taal_name', fileCol: 'local_path', driveFolderKey: 'taalKit.audio' },
  { entityType: 'saakhi_item', table: 'saakhi_items', moduleLabel: 'Saakhi / Doha / Chhaand', titleCol: 'title', subtitleCol: 'verse_type', driveFolderKey: 'database.bhajans' },
  { entityType: 'poster_asset', table: 'poster_assets', moduleLabel: 'Poster Studio Asset', titleCol: 'name', subtitleCol: 'asset_category', fileCol: 'local_path', driveFolderKey: 'posters.assets' },
  { entityType: 'riyaz_routine', table: 'riyaz_routines', moduleLabel: 'Riyaz Routine', titleCol: 'title', subtitleCol: 'focus_type', driveFolderKey: 'database.settings' },
  { entityType: 'riyaz_session', table: 'riyaz_sessions', moduleLabel: 'Riyaz Session', titleCol: 'title', subtitleCol: 'focus_type', driveFolderKey: 'database.settings' },
  { entityType: 'practice_recording', table: 'practice_recordings', moduleLabel: 'Practice Recording', titleCol: 'title', subtitleCol: 'raag_name', fileCol: 'local_path', driveFolderKey: 'musicLibrary.audio' },
  { entityType: 'favorite', table: 'favorites', moduleLabel: 'Favorite', titleCol: 'title_snapshot', subtitleCol: 'target_type', driveFolderKey: 'database.favorites' },
  { entityType: 'favorite_group', table: 'favorite_groups', moduleLabel: 'Favorite Group', titleCol: 'name', subtitleCol: null, driveFolderKey: 'database.favorites' },
];

function getSpec(entityType: TrashEntityType): TrashTableSpec {
  const found = TRASH_SPECS.find((s) => s.entityType === entityType);
  if (!found) throw new Error(`Unsupported trash entity type: ${entityType}`);
  return found;
}

export const trashRepo = {
  /** Soft-deletes any supported entity type by moving it into Master Trash Bin. */
  async moveToTrash(entityType: TrashEntityType, id: string): Promise<void> {
    const spec = getSpec(entityType);
    const db = await getDatabase();
    if (TABLES_WITH_OWNER.has(spec.table)) {
      const ownerRow = await db
        .getFirstAsync<{ owner_user_id: string | null }>(
          `SELECT owner_user_id FROM ${spec.table} WHERE id = ?`,
          [id]
        )
        .catch(() => null);
      if (!canUserDeleteRecord(getActiveUser(), ownerRow?.owner_user_id ?? null, getActiveEffectivePermissions())) {
        throw new Error('You can only delete items that you uploaded or created.');
      }
    } else {
      const actor = getActiveUser();
      if (actor && actor.role !== 'admin' && !getActiveEffectivePermissions().capabilities.canEditMasterData) {
        throw new Error('Master records can only be deleted by Admin.');
      }
    }
    const ts = nowIso();
    await db.runAsync(
      `UPDATE ${spec.table} SET deleted_at = ?, updated_at = ?, version = version + 1, sync_status = 'pending' WHERE id = ?`,
      [ts, ts, id]
    );
    await enqueueSyncOperation({
      entityType: entityType as RecordEntityType,
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: ts },
      targetFolderKey: spec.driveFolderKey,
    });
  },

  /** Lists all soft-deleted items across modules. End users only see their own trashed content; Admin sees all. */
  async listAll(
    filter: TrashEntityType | 'all' = 'all',
    options?: { includeAllUsers?: boolean; ownerUserId?: string | null }
  ): Promise<TrashItem[]> {
    const db = await getDatabase();
    const specs = filter === 'all' ? TRASH_SPECS : TRASH_SPECS.filter((s) => s.entityType === filter);
    const results: TrashItem[] = [];
    const activeUser = getActiveUser();
    const includeAll = options?.includeAllUsers ?? (!activeUser || activeUser.role === 'admin');
    const scopedOwnerId = options?.ownerUserId !== undefined ? options.ownerUserId : activeUser?.id ?? null;

    for (const spec of specs) {
      const hasOwnerCol = TABLES_WITH_OWNER.has(spec.table);
      if (!includeAll && !hasOwnerCol) {
        continue;
      }
      const subExpr = spec.subtitleCol ? `COALESCE(${spec.subtitleCol}, '')` : `''`;
      const fileExpr = spec.fileCol ? spec.fileCol : `NULL`;
      const ownerExpr = hasOwnerCol ? `owner_user_id` : `NULL`;
      const ownerWhere = !includeAll && scopedOwnerId ? ` AND owner_user_id = ?` : '';
      const params = !includeAll && scopedOwnerId ? [scopedOwnerId] : [];
      const rows = await db.getAllAsync<{
        id: string;
        title: string | null;
        subtitle: string | null;
        deleted_at: string;
        local_file_path: string | null;
        cloud_file_id: string | null;
        owner_user_id: string | null;
      }>(
        `SELECT id, ${spec.titleCol} AS title, ${subExpr} AS subtitle, deleted_at, ${fileExpr} AS local_file_path, cloud_file_id, ${ownerExpr} AS owner_user_id
         FROM ${spec.table}
         WHERE deleted_at IS NOT NULL${ownerWhere}`,
        params
      );
      for (const r of rows) {
        results.push({
          id: r.id,
          entityType: spec.entityType,
          moduleLabel: spec.moduleLabel,
          title: r.title?.trim() || 'Untitled Item',
          subtitle: r.subtitle?.trim() || spec.moduleLabel,
          deletedAt: r.deleted_at,
          localFilePath: r.local_file_path,
          cloudFileId: r.cloud_file_id,
          ownerUserId: r.owner_user_id ?? null,
        });
      }
    }

    return results.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  },

  async getCount(options?: { includeAllUsers?: boolean; ownerUserId?: string | null }): Promise<number> {
    const list = await this.listAll('all', options);
    return list.length;
  },

  /** Restores an item from Master Trash Bin back to its active collection. */
  async restoreItem(entityType: TrashEntityType, id: string): Promise<void> {
    const spec = getSpec(entityType);
    const db = await getDatabase();
    if (TABLES_WITH_OWNER.has(spec.table)) {
      const ownerRow = await db
        .getFirstAsync<{ owner_user_id: string | null }>(
          `SELECT owner_user_id FROM ${spec.table} WHERE id = ?`,
          [id]
        )
        .catch(() => null);
      if (!canUserDeleteRecord(getActiveUser(), ownerRow?.owner_user_id ?? null, getActiveEffectivePermissions())) {
        throw new Error('You can only restore content that you created.');
      }
    } else {
      const actor = getActiveUser();
      if (actor && actor.role !== 'admin' && !getActiveEffectivePermissions().capabilities.canEditMasterData) {
        throw new Error('Master records can only be restored by Admin.');
      }
    }
    const ts = nowIso();
    await db.runAsync(
      `UPDATE ${spec.table} SET deleted_at = NULL, updated_at = ?, version = version + 1, sync_status = 'pending' WHERE id = ?`,
      [ts, id]
    );
    const row = await db.getFirstAsync<Record<string, unknown>>(
      `SELECT * FROM ${spec.table} WHERE id = ?`,
      [id]
    );
    if (row) {
      await enqueueSyncOperation({
        entityType: entityType as RecordEntityType,
        entityId: id,
        operationType: 'RESTORE',
        payload: row,
        targetFolderKey: spec.driveFolderKey,
      });
    }
  },

  /**
   * Permanently deletes an item ONLY from the Master Trash Bin:
   * erases SQLite row, unreferenced local file, and linked Drive file.
   */
  async permanentlyDeleteItem(entityType: TrashEntityType, id: string): Promise<void> {
    const spec = getSpec(entityType);
    const db = await getDatabase();
    if (TABLES_WITH_OWNER.has(spec.table)) {
      const ownerRow = await db
        .getFirstAsync<{ owner_user_id: string | null }>(
          `SELECT owner_user_id FROM ${spec.table} WHERE id = ?`,
          [id]
        )
        .catch(() => null);
      if (!canUserDeleteRecord(getActiveUser(), ownerRow?.owner_user_id ?? null, getActiveEffectivePermissions())) {
        throw new Error('You can only permanently delete items that you created.');
      }
    } else {
      const actor = getActiveUser();
      if (actor && actor.role !== 'admin' && !getActiveEffectivePermissions().capabilities.canEditMasterData) {
        throw new Error('Master records can only be permanently deleted by Admin.');
      }
    }
    const fileExpr = spec.fileCol ? spec.fileCol : `NULL`;
    const meta = await db.getFirstAsync<{
      local_file_path: string | null;
      cloud_file_id: string | null;
    }>(
      `SELECT ${fileExpr} AS local_file_path, cloud_file_id FROM ${spec.table} WHERE id = ?`,
      [id]
    );

    if (meta?.cloud_file_id) {
      await googleDriveApi.deleteFile(meta.cloud_file_id).catch(() => undefined);
    }

    await db.runAsync(`DELETE FROM ${spec.table} WHERE id = ?`, [id]);
    await db.runAsync(
      `DELETE FROM sync_operations WHERE entity_type = ? AND entity_id = ? AND status = 'queued'`,
      [entityType, id]
    );

    if (meta?.local_file_path && spec.fileCol) {
      const refRow = await db.getFirstAsync<{ c: number }>(
        `SELECT COUNT(*) AS c FROM ${spec.table} WHERE ${spec.fileCol} = ?`,
        [meta.local_file_path]
      );
      if ((refRow?.c ?? 0) === 0) {
        deleteLocalFileIfExists(meta.local_file_path);
      }
    }
  },

  async emptyAll(): Promise<number> {
    const all = await this.listAll('all');
    for (const item of all) {
      await this.permanentlyDeleteItem(item.entityType, item.id);
    }
    return all.length;
  },
};

import { getDatabase } from '@/db/client';
import type { Favorite, FavoriteGroup, FavoriteTargetType } from '@/types/models';
import { generateUUID, nowIso } from '@/utils/id';
import { enqueueSyncOperation } from './syncHelper';

export const favoriteRepo = {
  async listGroups(): Promise<FavoriteGroup[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      name: string;
      icon: string;
      color: string;
      sort_order: number;
      is_default: number;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      version: number;
      sync_status: FavoriteGroup['syncStatus'];
      cloud_file_id: string | null;
      cloud_revision: string | null;
      checksum: string | null;
    }>('SELECT * FROM favorite_groups WHERE deleted_at IS NULL ORDER BY sort_order ASC, name ASC');

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      icon: r.icon,
      color: r.color,
      sortOrder: r.sort_order,
      isDefault: Boolean(r.is_default),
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

  async createGroup(name: string, icon = 'heart', color = '#EA580C'): Promise<FavoriteGroup> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const group: FavoriteGroup = {
      id,
      name: name.trim(),
      icon,
      color,
      sortOrder: 99,
      isDefault: false,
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
      entityType: 'favorite_group',
      entityId: id,
      operationType: 'CREATE',
      payload: group,
      targetFolderKey: 'database.favorites',
    });
    group.checksum = checksum;
    await db.runAsync(
      `INSERT INTO favorite_groups (id, name, icon, color, sort_order, is_default, created_at, updated_at, version, sync_status, checksum)
       VALUES (?, ?, ?, ?, 99, 0, ?, ?, 1, 'pending', ?)`,
      [id, group.name, icon, color, ts, ts, checksum]
    );
    return group;
  },

  async listFavorites(groupId?: string): Promise<Favorite[]> {
    const db = await getDatabase();
    const rows = groupId
      ? await db.getAllAsync<{
          id: string;
          group_id: string;
          target_type: FavoriteTargetType;
          target_id: string;
          title_snapshot: string;
          subtitle_snapshot: string;
          meta_json: string;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
          version: number;
          sync_status: Favorite['syncStatus'];
          cloud_file_id: string | null;
          cloud_revision: string | null;
          checksum: string | null;
        }>('SELECT * FROM favorites WHERE deleted_at IS NULL AND group_id = ? ORDER BY updated_at DESC', [groupId])
      : await db.getAllAsync<{
          id: string;
          group_id: string;
          target_type: FavoriteTargetType;
          target_id: string;
          title_snapshot: string;
          subtitle_snapshot: string;
          meta_json: string;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
          version: number;
          sync_status: Favorite['syncStatus'];
          cloud_file_id: string | null;
          cloud_revision: string | null;
          checksum: string | null;
        }>('SELECT * FROM favorites WHERE deleted_at IS NULL ORDER BY updated_at DESC');

    return rows.map((r) => ({
      id: r.id,
      groupId: r.group_id,
      targetType: r.target_type,
      targetId: r.target_id,
      titleSnapshot: r.title_snapshot,
      subtitleSnapshot: r.subtitle_snapshot,
      metaJson: r.meta_json,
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

  async addToGroup(input: {
    groupId: string;
    targetType: FavoriteTargetType;
    targetId: string;
    title: string;
    subtitle?: string;
    meta?: Record<string, unknown>;
  }): Promise<Favorite> {
    const db = await getDatabase();
    const existing = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM favorites WHERE group_id = ? AND target_type = ? AND target_id = ? AND deleted_at IS NULL',
      [input.groupId, input.targetType, input.targetId]
    );
    const id = existing?.id ?? generateUUID();
    const ts = nowIso();
    const fav: Favorite = {
      id,
      groupId: input.groupId,
      targetType: input.targetType,
      targetId: input.targetId,
      titleSnapshot: input.title,
      subtitleSnapshot: input.subtitle ?? '',
      metaJson: JSON.stringify(input.meta ?? {}),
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
      entityType: 'favorite',
      entityId: id,
      operationType: existing ? 'UPDATE' : 'CREATE',
      payload: fav,
      targetFolderKey: 'database.favorites',
    });
    fav.checksum = checksum;
    if (existing) {
      await db.runAsync(
        `UPDATE favorites SET title_snapshot = ?, subtitle_snapshot = ?, meta_json = ?, updated_at = ?, checksum = ? WHERE id = ?`,
        [fav.titleSnapshot, fav.subtitleSnapshot, fav.metaJson, ts, checksum, id]
      );
    } else {
      await db.runAsync(
        `INSERT INTO favorites (id, group_id, target_type, target_id, title_snapshot, subtitle_snapshot, meta_json, created_at, updated_at, version, sync_status, checksum)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)`,
        [id, fav.groupId, fav.targetType, fav.targetId, fav.titleSnapshot, fav.subtitleSnapshot, fav.metaJson, ts, ts, checksum]
      );
    }
    return fav;
  },

  async removeFavorite(id: string): Promise<void> {
    const db = await getDatabase();
    const ts = nowIso();
    await db.runAsync(
      `UPDATE favorites SET deleted_at = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
      [ts, ts, id]
    );
    await enqueueSyncOperation({
      entityType: 'favorite',
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: ts },
      targetFolderKey: 'database.favorites',
    });
  },
};

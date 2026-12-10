import { getDatabase } from '@/db/client';
import type { Poster, PosterFormatId, PosterTemplate } from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { generateUUID, nowIso } from '@/utils/id';
import { canUserDeleteRecord } from '@/services/planEntitlements';
import { getActiveEffectivePermissions, getActiveUser, getActiveUserId } from '@/utils/activeUserContext';
import { enqueueSyncOperation } from './syncHelper';

export const posterRepo = {
  async listTemplates(): Promise<PosterTemplate[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      name: string;
      category: PosterTemplate['category'];
      format_id: PosterFormatId;
      background_color: string;
      gradient_colors_json: string;
      layers_json: string;
      default_event_fields_json: string;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      version: number;
      sync_status: PosterTemplate['syncStatus'];
      cloud_file_id: string | null;
      cloud_revision: string | null;
      checksum: string | null;
    }>('SELECT * FROM poster_templates WHERE deleted_at IS NULL ORDER BY name ASC');

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      formatId: r.format_id,
      backgroundColor: r.background_color,
      gradientColors: safeJsonParse<[string, string]>(r.gradient_colors_json, ['#1E1B4B', '#7C2D12']),
      layersJson: r.layers_json,
      defaultEventFieldsJson: r.default_event_fields_json,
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

  async listPosters(): Promise<Poster[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      title: string;
      template_id: string | null;
      category: string;
      format_id: PosterFormatId;
      background_color: string;
      gradient_colors_json: string;
      layers_json: string;
      event_fields_json: string;
      exported_image_path: string | null;
      is_draft: number;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      version: number;
      sync_status: Poster['syncStatus'];
      cloud_file_id: string | null;
      cloud_revision: string | null;
      checksum: string | null;
      owner_user_id?: string | null;
    }>('SELECT * FROM posters WHERE deleted_at IS NULL ORDER BY updated_at DESC');

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      templateId: r.template_id,
      category: r.category,
      formatId: r.format_id,
      backgroundColor: r.background_color,
      gradientColorsJson: r.gradient_colors_json,
      layersJson: r.layers_json,
      eventFieldsJson: r.event_fields_json,
      exportedImagePath: r.exported_image_path,
      isDraft: Boolean(r.is_draft),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      deletedAt: r.deleted_at,
      version: r.version,
      syncStatus: r.sync_status,
      cloudFileId: r.cloud_file_id,
      cloudRevision: r.cloud_revision,
      checksum: r.checksum,
      ownerUserId: r.owner_user_id ?? null,
    }));
  },

  async getPosterById(id: string): Promise<Poster | null> {
    const all = await this.listPosters();
    return all.find((p) => p.id === id) ?? null;
  },

  async savePoster(input: {
    id?: string;
    title: string;
    templateId?: string | null;
    category: string;
    formatId: PosterFormatId;
    backgroundColor: string;
    gradientColorsJson: string;
    layersJson: string;
    eventFieldsJson: string;
    exportedImagePath?: string | null;
    isDraft?: boolean;
    ownerUserId?: string | null;
  }): Promise<Poster> {
    const db = await getDatabase();
    const existing = input.id ? await this.getPosterById(input.id) : null;
    const id = existing ? existing.id : generateUUID();
    const ts = nowIso();
    const poster: Poster = {
      id,
      title: input.title.trim() || 'Untitled Poster',
      templateId: input.templateId ?? existing?.templateId ?? null,
      category: input.category,
      formatId: input.formatId,
      backgroundColor: input.backgroundColor,
      gradientColorsJson: input.gradientColorsJson,
      layersJson: input.layersJson,
      eventFieldsJson: input.eventFieldsJson,
      exportedImagePath: input.exportedImagePath ?? existing?.exportedImagePath ?? null,
      isDraft: input.isDraft ?? existing?.isDraft ?? true,
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
      deletedAt: null,
      version: (existing?.version ?? 0) + 1,
      syncStatus: 'pending',
      cloudFileId: existing?.cloudFileId ?? null,
      cloudRevision: existing?.cloudRevision ?? null,
      checksum: null,
      ownerUserId: existing?.ownerUserId ?? input.ownerUserId ?? getActiveUserId(),
    };

    const checksum = await enqueueSyncOperation({
      entityType: 'poster',
      entityId: id,
      operationType: poster.exportedImagePath ? 'UPLOAD_MEDIA' : existing ? 'UPDATE' : 'CREATE',
      payload: poster,
      localFilePath: poster.exportedImagePath,
      targetFolderKey: poster.isDraft ? 'posters.drafts' : 'posters.exportedPosters',
    });
    poster.checksum = checksum;

    if (existing) {
      await db.runAsync(
        `UPDATE posters SET title = ?, category = ?, format_id = ?, background_color = ?, gradient_colors_json = ?, layers_json = ?, event_fields_json = ?, exported_image_path = ?, is_draft = ?, updated_at = ?, version = ?, sync_status = 'pending', checksum = ? WHERE id = ?`,
        [
          poster.title,
          poster.category,
          poster.formatId,
          poster.backgroundColor,
          poster.gradientColorsJson,
          poster.layersJson,
          poster.eventFieldsJson,
          poster.exportedImagePath,
          poster.isDraft ? 1 : 0,
          ts,
          poster.version,
          checksum,
          id,
        ]
      );
    } else {
      await db.runAsync(
        `INSERT INTO posters (id, title, template_id, category, format_id, background_color, gradient_colors_json, layers_json, event_fields_json, exported_image_path, is_draft, created_at, updated_at, version, sync_status, checksum, owner_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?, ?)`,
        [
          poster.id,
          poster.title,
          poster.templateId,
          poster.category,
          poster.formatId,
          poster.backgroundColor,
          poster.gradientColorsJson,
          poster.layersJson,
          poster.eventFieldsJson,
          poster.exportedImagePath,
          poster.isDraft ? 1 : 0,
          ts,
          ts,
          checksum,
          poster.ownerUserId ?? null,
        ]
      );
    }
    return poster;
  },

  async duplicatePoster(id: string): Promise<Poster | null> {
    const src = await this.getPosterById(id);
    if (!src) return null;
    return this.savePoster({
      title: `${src.title} (Copy)`,
      templateId: src.templateId,
      category: src.category,
      formatId: src.formatId,
      backgroundColor: src.backgroundColor,
      gradientColorsJson: src.gradientColorsJson,
      layersJson: src.layersJson,
      eventFieldsJson: src.eventFieldsJson,
      isDraft: true,
    });
  },

  async deletePoster(id: string): Promise<void> {
    const db = await getDatabase();
    const existing = await this.getPosterById(id);
    if (
      existing &&
      !canUserDeleteRecord(getActiveUser(), existing.ownerUserId, getActiveEffectivePermissions())
    ) {
      throw new Error('You can only delete posters that you created.');
    }
    const ts = nowIso();
    await db.runAsync(
      `UPDATE posters SET deleted_at = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
      [ts, ts, id]
    );
    await enqueueSyncOperation({
      entityType: 'poster',
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: ts },
      targetFolderKey: 'posters.drafts',
    });
  },
};

import { getDatabase } from '@/db/client';
import type { Prahar, Raag, Thaat } from '@/types/models';
import { generateUUID, nowIso } from '@/utils/id';
import { enqueueSyncOperation } from './syncHelper';

interface RawRaagRow {
  id: string;
  name: string;
  gujarati_name: string;
  hindi_name: string;
  thaat: string;
  jaati: string;
  vadi: string;
  samvadi: string;
  aaroh: string;
  avaroh: string;
  pakad: string;
  singing_time: string;
  prahar_id: string | null;
  prahar_name: string;
  mood_rasa: string;
  category: string;
  icon_key: string;
  color_hex: string;
  description: string;
  special_characteristics: string;
  riyaz_notes: string;
  is_favorite: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
  sync_status: Raag['syncStatus'];
  cloud_file_id: string | null;
  cloud_revision: string | null;
  checksum: string | null;
}

interface RawPraharRow {
  id: string;
  index_number: number;
  name: string;
  gujarati_name: string;
  time_of_day_label: string;
  start_time_24: string;
  end_time_24: string;
  icon_name: string;
  color_hex: string;
  description: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
  sync_status: Prahar['syncStatus'];
  cloud_file_id: string | null;
  cloud_revision: string | null;
  checksum: string | null;
}

function mapRaag(r: RawRaagRow): Raag {
  return {
    id: r.id,
    name: r.name,
    gujaratiName: r.gujarati_name,
    hindiName: r.hindi_name,
    thaat: r.thaat,
    jaati: r.jaati,
    vadi: r.vadi,
    samvadi: r.samvadi,
    aaroh: r.aaroh,
    avaroh: r.avaroh,
    pakad: r.pakad,
    singingTime: r.singing_time,
    praharId: r.prahar_id,
    praharName: r.prahar_name,
    moodRasa: r.mood_rasa,
    category: r.category,
    iconKey: r.icon_key,
    colorHex: r.color_hex,
    description: r.description,
    specialCharacteristics: r.special_characteristics,
    riyazNotes: r.riyaz_notes,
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

function mapPrahar(r: RawPraharRow): Prahar {
  return {
    id: r.id,
    indexNumber: r.index_number,
    name: r.name,
    gujaratiName: r.gujarati_name,
    timeOfDayLabel: r.time_of_day_label,
    startTime24: r.start_time_24,
    endTime24: r.end_time_24,
    iconName: r.icon_name,
    colorHex: r.color_hex,
    description: r.description,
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

export const raagRepo = {
  async listRaags(options?: {
    search?: string;
    thaat?: string;
    praharId?: string;
    jaati?: string;
    mood?: string;
    vadi?: string;
    category?: string;
    favoritesOnly?: boolean;
  }): Promise<Raag[]> {
    const db = await getDatabase();
    const clauses = ['deleted_at IS NULL'];
    const params: (string | number | null)[] = [];

    if (options?.thaat && options.thaat !== 'All') {
      clauses.push('thaat = ?');
      params.push(options.thaat);
    }
    if (options?.praharId && options.praharId !== 'All') {
      clauses.push('prahar_id = ?');
      params.push(options.praharId);
    }
    if (options?.jaati && options.jaati !== 'All') {
      clauses.push('jaati LIKE ?');
      params.push(`%${options.jaati}%`);
    }
    if (options?.mood && options.mood !== 'All') {
      clauses.push('mood_rasa LIKE ?');
      params.push(`%${options.mood}%`);
    }
    if (options?.vadi && options.vadi !== 'All') {
      clauses.push('vadi LIKE ?');
      params.push(`%${options.vadi}%`);
    }
    if (options?.category && options.category !== 'All') {
      clauses.push('category = ?');
      params.push(options.category);
    }
    if (options?.favoritesOnly) {
      clauses.push('is_favorite = 1');
    }
    if (options?.search && options.search.trim()) {
      const q = `%${options.search.trim()}%`;
      clauses.push('(name LIKE ? OR gujarati_name LIKE ? OR hindi_name LIKE ? OR thaat LIKE ? OR pakad LIKE ? OR mood_rasa LIKE ?)');
      params.push(q, q, q, q, q, q);
    }

    const rows = await db.getAllAsync<RawRaagRow>(
      `SELECT * FROM raags WHERE ${clauses.join(' AND ')} ORDER BY name ASC`,
      params
    );
    return rows.map(mapRaag);
  },

  async getRaagById(id: string): Promise<Raag | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<RawRaagRow>(
      'SELECT * FROM raags WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    return row ? mapRaag(row) : null;
  },

  async createOrUpdateRaag(input: Partial<Raag> & { id?: string; name: string }): Promise<Raag> {
    const db = await getDatabase();
    const existing = input.id ? await this.getRaagById(input.id) : null;
    const id = existing ? existing.id : generateUUID();
    const ts = nowIso();

    const raag: Raag = {
      id,
      name: input.name.trim(),
      gujaratiName: input.gujaratiName ?? existing?.gujaratiName ?? '',
      hindiName: input.hindiName ?? existing?.hindiName ?? '',
      thaat: input.thaat ?? existing?.thaat ?? '',
      jaati: input.jaati ?? existing?.jaati ?? '',
      vadi: input.vadi ?? existing?.vadi ?? '',
      samvadi: input.samvadi ?? existing?.samvadi ?? '',
      aaroh: input.aaroh ?? existing?.aaroh ?? '',
      avaroh: input.avaroh ?? existing?.avaroh ?? '',
      pakad: input.pakad ?? existing?.pakad ?? '',
      singingTime: input.singingTime ?? existing?.singingTime ?? '',
      praharId: input.praharId ?? existing?.praharId ?? null,
      praharName: input.praharName ?? existing?.praharName ?? '',
      moodRasa: input.moodRasa ?? existing?.moodRasa ?? '',
      category: input.category ?? existing?.category ?? 'Classical',
      iconKey: input.iconKey ?? existing?.iconKey ?? 'musical-notes',
      colorHex: input.colorHex ?? existing?.colorHex ?? '#4338CA',
      description: input.description ?? existing?.description ?? '',
      specialCharacteristics: input.specialCharacteristics ?? existing?.specialCharacteristics ?? '',
      riyazNotes: input.riyazNotes ?? existing?.riyazNotes ?? '',
      isFavorite: input.isFavorite ?? existing?.isFavorite ?? false,
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
      deletedAt: null,
      version: (existing?.version ?? 0) + 1,
      syncStatus: 'pending',
      cloudFileId: existing?.cloudFileId ?? null,
      cloudRevision: existing?.cloudRevision ?? null,
      checksum: null,
    };

    const checksum = await enqueueSyncOperation({
      entityType: 'raag',
      entityId: id,
      operationType: existing ? 'UPDATE' : 'CREATE',
      payload: raag,
      targetFolderKey: 'database.raags',
    });
    raag.checksum = checksum;

    if (existing) {
      await db.runAsync(
        `UPDATE raags SET
          name = ?, gujarati_name = ?, hindi_name = ?, thaat = ?, jaati = ?,
          vadi = ?, samvadi = ?, aaroh = ?, avaroh = ?, pakad = ?,
          singing_time = ?, prahar_id = ?, prahar_name = ?, mood_rasa = ?,
          category = ?, icon_key = ?, color_hex = ?, description = ?,
          special_characteristics = ?, riyaz_notes = ?, is_favorite = ?,
          updated_at = ?, version = ?, sync_status = 'pending', checksum = ?
        WHERE id = ?`,
        [
          raag.name,
          raag.gujaratiName,
          raag.hindiName,
          raag.thaat,
          raag.jaati,
          raag.vadi,
          raag.samvadi,
          raag.aaroh,
          raag.avaroh,
          raag.pakad,
          raag.singingTime,
          raag.praharId,
          raag.praharName,
          raag.moodRasa,
          raag.category,
          raag.iconKey,
          raag.colorHex,
          raag.description,
          raag.specialCharacteristics,
          raag.riyazNotes,
          raag.isFavorite ? 1 : 0,
          ts,
          raag.version,
          checksum,
          id,
        ]
      );
    } else {
      await db.runAsync(
        `INSERT INTO raags (
          id, name, gujarati_name, hindi_name, thaat, jaati, vadi, samvadi,
          aaroh, avaroh, pakad, singing_time, prahar_id, prahar_name,
          mood_rasa, category, icon_key, color_hex, description,
          special_characteristics, riyaz_notes, is_favorite,
          created_at, updated_at, version, sync_status, checksum
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)`,
        [
          raag.id,
          raag.name,
          raag.gujaratiName,
          raag.hindiName,
          raag.thaat,
          raag.jaati,
          raag.vadi,
          raag.samvadi,
          raag.aaroh,
          raag.avaroh,
          raag.pakad,
          raag.singingTime,
          raag.praharId,
          raag.praharName,
          raag.moodRasa,
          raag.category,
          raag.iconKey,
          raag.colorHex,
          raag.description,
          raag.specialCharacteristics,
          raag.riyazNotes,
          raag.isFavorite ? 1 : 0,
          ts,
          ts,
          checksum,
        ]
      );
    }
    return raag;
  },

  async softDeleteRaag(id: string): Promise<void> {
    const db = await getDatabase();
    const ts = nowIso();
    await db.runAsync(
      `UPDATE raags SET deleted_at = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
      [ts, ts, id]
    );
    await enqueueSyncOperation({
      entityType: 'raag',
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: ts },
      targetFolderKey: 'database.raags',
    });
  },

  async listPrahars(): Promise<Prahar[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<RawPraharRow>(
      'SELECT * FROM prahars WHERE deleted_at IS NULL ORDER BY index_number ASC'
    );
    return rows.map(mapPrahar);
  },

  async updatePraharSchedule(id: string, patch: { startTime24: string; endTime24: string; name?: string; description?: string }): Promise<void> {
    const db = await getDatabase();
    const ts = nowIso();
    const current = await db.getFirstAsync<RawPraharRow>('SELECT * FROM prahars WHERE id = ?', [id]);
    if (!current) return;
    await db.runAsync(
      `UPDATE prahars SET start_time_24 = ?, end_time_24 = ?, name = ?, description = ?, updated_at = ?, version = version + 1, sync_status = 'pending' WHERE id = ?`,
      [
        patch.startTime24,
        patch.endTime24,
        patch.name ?? current.name,
        patch.description ?? current.description,
        ts,
        id,
      ]
    );
    await enqueueSyncOperation({
      entityType: 'prahar',
      entityId: id,
      operationType: 'UPDATE',
      payload: { id, ...patch, updatedAt: ts },
      targetFolderKey: 'database.prahars',
    });
  },

  async listThaats(): Promise<Thaat[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      name: string;
      gujarati_name: string;
      notes: string;
      description: string;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      version: number;
      sync_status: Thaat['syncStatus'];
      cloud_file_id: string | null;
      cloud_revision: string | null;
      checksum: string | null;
    }>('SELECT * FROM thaats WHERE deleted_at IS NULL ORDER BY name ASC');
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      gujaratiName: r.gujarati_name,
      notes: r.notes,
      description: r.description,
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
};

import { getDatabase } from '@/db/client';
import type { MusicAlbum, MusicTrack, Playlist, PlaylistItem } from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { generateUUID, nowIso } from '@/utils/id';
import { getActiveUserId } from '@/utils/activeUserContext';
import { enqueueSyncOperation } from './syncHelper';

interface RawTrackRow {
  id: string;
  title: string;
  album_id: string | null;
  album_name: string;
  category: string;
  singer: string;
  instrument: string;
  raag_id: string | null;
  raag_name: string;
  scale_sur: string;
  taal: string;
  tempo_bpm: number | null;
  duration_seconds: number;
  mime_type: string;
  file_size_bytes: number;
  local_path: string | null;
  cover_uri: string | null;
  is_downloaded: number;
  is_drm_protected?: number;
  is_favorite: number;
  tags_json: string;
  notes: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
  sync_status: MusicTrack['syncStatus'];
  cloud_file_id: string | null;
  cloud_revision: string | null;
  checksum: string | null;
  owner_user_id?: string | null;
}

function mapTrack(r: RawTrackRow): MusicTrack {
  return {
    id: r.id,
    title: r.title,
    albumId: r.album_id,
    albumName: r.album_name,
    category: r.category,
    singer: r.singer,
    instrument: r.instrument,
    raagId: r.raag_id,
    raagName: r.raag_name,
    scaleSur: r.scale_sur,
    taal: r.taal,
    tempoBpm: r.tempo_bpm,
    durationSeconds: r.duration_seconds,
    mimeType: r.mime_type,
    fileSizeBytes: r.file_size_bytes,
    localPath: r.local_path,
    coverUri: r.cover_uri,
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
    ownerUserId: r.owner_user_id ?? null,
  };
}

export const musicRepo = {
  async listTracks(options?: {
    search?: string;
    category?: string;
    raagName?: string;
    favoritesOnly?: boolean;
  }): Promise<MusicTrack[]> {
    const db = await getDatabase();
    const clauses = ['deleted_at IS NULL'];
    const params: (string | number | null)[] = [];

    if (options?.category && options.category !== 'All') {
      clauses.push('category = ?');
      params.push(options.category);
    }
    if (options?.raagName) {
      clauses.push('raag_name LIKE ?');
      params.push(`%${options.raagName}%`);
    }
    if (options?.favoritesOnly) {
      clauses.push('is_favorite = 1');
    }
    if (options?.search && options.search.trim()) {
      const q = `%${options.search.trim()}%`;
      clauses.push('(title LIKE ? OR album_name LIKE ? OR singer LIKE ? OR instrument LIKE ? OR raag_name LIKE ? OR tags_json LIKE ?)');
      params.push(q, q, q, q, q, q);
    }

    const rows = await db.getAllAsync<RawTrackRow>(
      `SELECT * FROM music_tracks WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC`,
      params
    );
    return rows.map(mapTrack);
  },

  async getTrackById(id: string): Promise<MusicTrack | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<RawTrackRow>(
      'SELECT * FROM music_tracks WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    return row ? mapTrack(row) : null;
  },

  async createTrack(input: Partial<MusicTrack> & { title: string }): Promise<MusicTrack> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const track: MusicTrack = {
      id,
      title: input.title.trim(),
      albumId: input.albumId ?? null,
      albumName: input.albumName ?? '',
      category: input.category ?? 'Audio',
      singer: input.singer ?? '',
      instrument: input.instrument ?? '',
      raagId: input.raagId ?? null,
      raagName: input.raagName ?? '',
      scaleSur: input.scaleSur ?? '',
      taal: input.taal ?? '',
      tempoBpm: input.tempoBpm ?? null,
      durationSeconds: input.durationSeconds ?? 0,
      mimeType: input.mimeType ?? 'audio/mpeg',
      fileSizeBytes: input.fileSizeBytes ?? 0,
      localPath: input.localPath ?? null,
      coverUri: input.coverUri ?? null,
      isDownloaded: Boolean(input.localPath),
      isDrmProtected: input.isDrmProtected ?? false,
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
      ownerUserId: input.ownerUserId !== undefined ? input.ownerUserId : getActiveUserId(),
    };

    const folderKey =
      track.category === 'Instrumentals'
        ? 'musicLibrary.instrumentals'
        : track.category === 'Tanpura'
          ? 'musicLibrary.tanpura'
          : track.category === 'Albums'
            ? 'musicLibrary.albums'
            : 'musicLibrary.audio';

    const checksum = await enqueueSyncOperation({
      entityType: 'music_track',
      entityId: id,
      operationType: track.localPath && !track.cloudFileId ? 'UPLOAD_MEDIA' : 'CREATE',
      payload: track,
      localFilePath: track.localPath,
      targetFolderKey: folderKey,
      totalBytes: track.fileSizeBytes,
    });
    track.checksum = checksum;

    await db.runAsync(
      `INSERT INTO music_tracks (
        id, title, album_id, album_name, category, singer, instrument,
        raag_id, raag_name, scale_sur, taal, tempo_bpm, duration_seconds,
        mime_type, file_size_bytes, local_path, cover_uri, is_downloaded,
        is_drm_protected, is_favorite, tags_json, notes, created_at, updated_at, version,
        sync_status, cloud_file_id, checksum, owner_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [
        track.id,
        track.title,
        track.albumId,
        track.albumName,
        track.category,
        track.singer,
        track.instrument,
        track.raagId,
        track.raagName,
        track.scaleSur,
        track.taal,
        track.tempoBpm,
        track.durationSeconds,
        track.mimeType,
        track.fileSizeBytes,
        track.localPath,
        track.coverUri,
        track.isDownloaded ? 1 : 0,
        track.isDrmProtected ? 1 : 0,
        track.isFavorite ? 1 : 0,
        JSON.stringify(track.tags),
        track.notes,
        ts,
        ts,
        track.syncStatus,
        track.cloudFileId,
        checksum,
        track.ownerUserId ?? null,
      ]
    );

    return track;
  },

  async updateTrack(id: string, patch: Partial<MusicTrack>): Promise<MusicTrack | null> {
    const db = await getDatabase();
    const existing = await this.getTrackById(id);
    if (!existing) return null;
    const ts = nowIso();
    const next: MusicTrack = {
      ...existing,
      ...patch,
      updatedAt: ts,
      version: existing.version + 1,
      syncStatus: 'pending',
    };
    const checksum = await enqueueSyncOperation({
      entityType: 'music_track',
      entityId: id,
      operationType: 'UPDATE',
      payload: next,
      targetFolderKey: 'musicLibrary.audio',
    });
    next.checksum = checksum;
    await db.runAsync(
      `UPDATE music_tracks SET
        title = ?, album_name = ?, category = ?, singer = ?, instrument = ?,
        raag_name = ?, scale_sur = ?, taal = ?, tempo_bpm = ?, duration_seconds = ?,
        local_path = ?, cover_uri = ?, is_downloaded = ?, is_favorite = ?,
        tags_json = ?, notes = ?, updated_at = ?, version = ?, sync_status = 'pending',
        cloud_file_id = ?, checksum = ?
      WHERE id = ?`,
      [
        next.title,
        next.albumName,
        next.category,
        next.singer,
        next.instrument,
        next.raagName,
        next.scaleSur,
        next.taal,
        next.tempoBpm,
        next.durationSeconds,
        next.localPath,
        next.coverUri,
        next.isDownloaded ? 1 : 0,
        next.isFavorite ? 1 : 0,
        JSON.stringify(next.tags),
        next.notes,
        ts,
        next.version,
        next.cloudFileId,
        checksum,
        id,
      ]
    );
    return next;
  },

  async clearLocalCache(id: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      'UPDATE music_tracks SET local_path = NULL, is_downloaded = 0, updated_at = ? WHERE id = ?',
      [nowIso(), id]
    );
  },

  async softDeleteTrack(id: string): Promise<void> {
    const db = await getDatabase();
    const ts = nowIso();
    await db.runAsync(
      `UPDATE music_tracks SET deleted_at = ?, updated_at = ?, version = version + 1, sync_status = 'pending' WHERE id = ?`,
      [ts, ts, id]
    );
    await enqueueSyncOperation({
      entityType: 'music_track',
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: ts },
      targetFolderKey: 'musicLibrary.audio',
    });
  },

  async listAlbums(): Promise<MusicAlbum[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      title: string;
      artist: string;
      cover_uri: string | null;
      description: string;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      version: number;
      sync_status: MusicAlbum['syncStatus'];
      cloud_file_id: string | null;
      cloud_revision: string | null;
      checksum: string | null;
    }>('SELECT * FROM music_albums WHERE deleted_at IS NULL ORDER BY title ASC');
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      artist: r.artist,
      coverUri: r.cover_uri,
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

  async listPlaylists(): Promise<Playlist[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      title: string;
      description: string;
      is_favorite: number;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      version: number;
      sync_status: Playlist['syncStatus'];
      cloud_file_id: string | null;
      cloud_revision: string | null;
      checksum: string | null;
    }>('SELECT * FROM playlists WHERE deleted_at IS NULL ORDER BY updated_at DESC');
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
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

  async createPlaylist(title: string, description = ''): Promise<Playlist> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const playlist: Playlist = {
      id,
      title: title.trim(),
      description,
      isFavorite: false,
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
      entityType: 'playlist',
      entityId: id,
      operationType: 'CREATE',
      payload: playlist,
      targetFolderKey: 'database.playlists',
    });
    playlist.checksum = checksum;
    await db.runAsync(
      `INSERT INTO playlists (id, title, description, is_favorite, created_at, updated_at, version, sync_status, checksum)
       VALUES (?, ?, ?, 0, ?, ?, 1, 'pending', ?)`,
      [playlist.id, playlist.title, playlist.description, ts, ts, checksum]
    );
    return playlist;
  },

  async addTrackToPlaylist(playlistId: string, musicTrackId: string): Promise<PlaylistItem> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const maxRow = await db.getFirstAsync<{ m: number | null }>(
      'SELECT MAX(sort_order) AS m FROM playlist_items WHERE playlist_id = ? AND deleted_at IS NULL',
      [playlistId]
    );
    const sortOrder = (maxRow?.m ?? 0) + 1;
    const item: PlaylistItem = {
      id,
      playlistId,
      musicTrackId,
      sortOrder,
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
      entityType: 'playlist_item',
      entityId: id,
      operationType: 'CREATE',
      payload: item,
      targetFolderKey: 'database.playlists',
    });
    item.checksum = checksum;
    await db.runAsync(
      `INSERT INTO playlist_items (id, playlist_id, music_track_id, sort_order, created_at, updated_at, version, sync_status, checksum)
       VALUES (?, ?, ?, ?, ?, ?, 1, 'pending', ?)`,
      [id, playlistId, musicTrackId, sortOrder, ts, ts, checksum]
    );
    return item;
  },
};

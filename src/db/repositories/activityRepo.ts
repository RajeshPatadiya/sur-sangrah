import { getDatabase } from '@/db/client';
import type { ActivityEventType, ActivityLog, BackupRecord } from '@/types/models';
import { generateUUID, nowIso } from '@/utils/id';

export interface ActivityAnalytics {
  totalAppLaunches: number;
  totalRiyazSeconds: number;
  topBhajans: { recordId: string; title: string; count: number }[];
  topPdfBooks: { recordId: string; title: string; count: number }[];
  topMusicTracks: { recordId: string; title: string; count: number }[];
  topPerformanceLists: { recordId: string; title: string; count: number }[];
  topRaags: { recordId: string; title: string; count: number }[];
}

export const activityRepo = {
  async log(input: {
    eventType: ActivityEventType;
    recordId?: string | null;
    recordTitle?: string | null;
    durationSeconds?: number | null;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const db = await getDatabase();
    const safeMetadata = input.metadata ? sanitizeMetadata(input.metadata) : null;
    await db.runAsync(
      `INSERT INTO activity_logs (id, event_type, record_id, record_title, duration_seconds, metadata_json, timestamp, synced_to_drive)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        generateUUID(),
        input.eventType,
        input.recordId ?? null,
        input.recordTitle ?? null,
        input.durationSeconds ?? null,
        safeMetadata ? JSON.stringify(safeMetadata) : null,
        nowIso(),
      ]
    );
  },

  async listRecent(limit = 100): Promise<ActivityLog[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      event_type: ActivityEventType;
      record_id: string | null;
      record_title: string | null;
      duration_seconds: number | null;
      metadata_json: string | null;
      timestamp: string;
      synced_to_drive: number;
    }>('SELECT * FROM activity_logs ORDER BY timestamp DESC LIMIT ?', [limit]);

    return rows.map((r) => ({
      id: r.id,
      eventType: r.event_type,
      recordId: r.record_id,
      recordTitle: r.record_title,
      durationSeconds: r.duration_seconds,
      metadataJson: r.metadata_json,
      timestamp: r.timestamp,
      syncedToDrive: Boolean(r.synced_to_drive),
    }));
  },

  async getAnalytics(): Promise<ActivityAnalytics> {
    const db = await getDatabase();
    const launchRow = await db.getFirstAsync<{ c: number }>(
      `SELECT COUNT(*) AS c FROM activity_logs WHERE event_type = 'app_open'`
    );
    const riyazRow = await db.getFirstAsync<{ s: number | null }>(
      `SELECT SUM(duration_seconds) AS s FROM riyaz_sessions WHERE deleted_at IS NULL`
    );

    const topByEvent = async (eventTypes: ActivityEventType[]) => {
      const placeholders = eventTypes.map(() => '?').join(',');
      const rows = await db.getAllAsync<{ record_id: string; record_title: string | null; c: number }>(
        `SELECT record_id, COALESCE(MAX(record_title), 'Untitled') AS record_title, COUNT(*) AS c
         FROM activity_logs
         WHERE event_type IN (${placeholders}) AND record_id IS NOT NULL
         GROUP BY record_id ORDER BY c DESC LIMIT 5`,
        eventTypes
      );
      return rows.map((r) => ({
        recordId: r.record_id,
        title: r.record_title ?? 'Untitled',
        count: r.c,
      }));
    };

    return {
      totalAppLaunches: launchRow?.c ?? 0,
      totalRiyazSeconds: riyazRow?.s ?? 0,
      topBhajans: await topByEvent(['bhajan_open', 'song_open']),
      topPdfBooks: await topByEvent(['pdf_open']),
      topMusicTracks: await topByEvent(['music_play']),
      topPerformanceLists: await topByEvent(['performance_open']),
      topRaags: await topByEvent(['raag_view']),
    };
  },

  async pruneOldLogs(retentionDays: number): Promise<void> {
    const db = await getDatabase();
    const cutoff = new Date(Date.now() - Math.max(1, retentionDays) * 86400 * 1000).toISOString();
    await db.runAsync('DELETE FROM activity_logs WHERE timestamp < ?', [cutoff]);
  },

  async clearAllLogs(): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM activity_logs');
  },

  async addSearchHistory(query: string, filterType = 'all'): Promise<void> {
    const clean = query.trim();
    if (!clean) return;
    const db = await getDatabase();
    await db.runAsync('DELETE FROM search_history WHERE query = ?', [clean]);
    await db.runAsync(
      'INSERT INTO search_history (id, query, filter_type, searched_at) VALUES (?, ?, ?, ?)',
      [generateUUID(), clean, filterType, nowIso()]
    );
  },

  async listSearchHistory(limit = 15): Promise<string[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{ query: string }>(
      'SELECT query FROM search_history ORDER BY searched_at DESC LIMIT ?',
      [limit]
    );
    return rows.map((r) => r.query);
  },

  async recordBackup(backup: Omit<BackupRecord, 'id' | 'createdAt'>): Promise<BackupRecord> {
    const db = await getDatabase();
    const id = generateUUID();
    const createdAt = nowIso();
    await db.runAsync(
      `INSERT INTO backup_records (id, file_name, backup_type, format, size_bytes, local_path, cloud_file_id, record_summary_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        backup.fileName,
        backup.backupType,
        backup.format,
        backup.sizeBytes,
        backup.localPath,
        backup.cloudFileId,
        backup.recordSummaryJson,
        createdAt,
      ]
    );
    return { ...backup, id, createdAt };
  },

  async listBackups(): Promise<BackupRecord[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      file_name: string;
      backup_type: BackupRecord['backupType'];
      format: BackupRecord['format'];
      size_bytes: number;
      local_path: string | null;
      cloud_file_id: string | null;
      record_summary_json: string;
      created_at: string;
    }>('SELECT * FROM backup_records ORDER BY created_at DESC');
    return rows.map((r) => ({
      id: r.id,
      fileName: r.file_name,
      backupType: r.backup_type,
      format: r.format,
      sizeBytes: r.size_bytes,
      localPath: r.local_path,
      cloudFileId: r.cloud_file_id,
      recordSummaryJson: r.record_summary_json,
      createdAt: r.created_at,
    }));
  },
};

function sanitizeMetadata(meta: Record<string, unknown>): Record<string, unknown> {
  const blockedKeys = ['token', 'access_token', 'refresh_token', 'password', 'pin', 'secret', 'authorization'];
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (!blockedKeys.some((b) => k.toLowerCase().includes(b))) {
      clean[k] = v;
    }
  }
  return clean;
}

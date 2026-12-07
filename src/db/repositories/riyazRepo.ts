import { getDatabase } from '@/db/client';
import type {
  MetronomePreset,
  PracticeRecording,
  RiyazRoutine,
  RiyazSession,
  TanpuraPreset,
} from '@/types/models';
import { generateUUID, nowIso } from '@/utils/id';
import { enqueueSyncOperation } from './syncHelper';

export interface RiyazStats {
  totalSeconds: number;
  sessionsCount: number;
  completedCount: number;
  streakDays: number;
  weeklySeconds: number;
  monthlySeconds: number;
}

export const riyazRepo = {
  async listRoutines(): Promise<RiyazRoutine[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      title: string;
      focus_type: RiyazRoutine['focusType'];
      target_minutes: number;
      raag_id: string | null;
      bhajan_id: string | null;
      tanpura_pitch: string;
      metronome_bpm: number;
      notes: string;
      is_favorite: number;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      version: number;
      sync_status: RiyazRoutine['syncStatus'];
      cloud_file_id: string | null;
      cloud_revision: string | null;
      checksum: string | null;
    }>('SELECT * FROM riyaz_routines WHERE deleted_at IS NULL ORDER BY is_favorite DESC, updated_at DESC');

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      focusType: r.focus_type,
      targetMinutes: r.target_minutes,
      raagId: r.raag_id,
      bhajanId: r.bhajan_id,
      tanpuraPitch: r.tanpura_pitch,
      metronomeBpm: r.metronome_bpm,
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
    }));
  },

  async createRoutine(input: {
    title: string;
    focusType: RiyazRoutine['focusType'];
    targetMinutes: number;
    raagId?: string | null;
    bhajanId?: string | null;
    tanpuraPitch?: string;
    metronomeBpm?: number;
    notes?: string;
  }): Promise<RiyazRoutine> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const routine: RiyazRoutine = {
      id,
      title: input.title.trim(),
      focusType: input.focusType,
      targetMinutes: input.targetMinutes,
      raagId: input.raagId ?? null,
      bhajanId: input.bhajanId ?? null,
      tanpuraPitch: input.tanpuraPitch ?? 'C',
      metronomeBpm: input.metronomeBpm ?? 84,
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
    };
    const checksum = await enqueueSyncOperation({
      entityType: 'riyaz_routine',
      entityId: id,
      operationType: 'CREATE',
      payload: routine,
      targetFolderKey: 'database.settings',
    });
    routine.checksum = checksum;
    await db.runAsync(
      `INSERT INTO riyaz_routines (id, title, focus_type, target_minutes, raag_id, bhajan_id, tanpura_pitch, metronome_bpm, notes, is_favorite, created_at, updated_at, version, sync_status, checksum)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 1, 'pending', ?)`,
      [
        routine.id,
        routine.title,
        routine.focusType,
        routine.targetMinutes,
        routine.raagId,
        routine.bhajanId,
        routine.tanpuraPitch,
        routine.metronomeBpm,
        routine.notes,
        ts,
        ts,
        checksum,
      ]
    );
    return routine;
  },

  async listSessions(limit = 50): Promise<RiyazSession[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      routine_id: string | null;
      title: string;
      focus_type: RiyazSession['focusType'];
      raag_id: string | null;
      bhajan_id: string | null;
      duration_seconds: number;
      target_minutes: number;
      completed: number;
      tanpura_note: string;
      metronome_bpm: number | null;
      notes: string;
      practiced_at: string;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      version: number;
      sync_status: RiyazSession['syncStatus'];
      cloud_file_id: string | null;
      cloud_revision: string | null;
      checksum: string | null;
    }>('SELECT * FROM riyaz_sessions WHERE deleted_at IS NULL ORDER BY practiced_at DESC LIMIT ?', [limit]);

    return rows.map((r) => ({
      id: r.id,
      routineId: r.routine_id,
      title: r.title,
      focusType: r.focus_type,
      raagId: r.raag_id,
      bhajanId: r.bhajan_id,
      durationSeconds: r.duration_seconds,
      targetMinutes: r.target_minutes,
      completed: Boolean(r.completed),
      tanpuraNote: r.tanpura_note,
      metronomeBpm: r.metronome_bpm,
      notes: r.notes,
      practicedAt: r.practiced_at,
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

  async logSession(input: {
    routineId?: string | null;
    title: string;
    focusType: RiyazSession['focusType'];
    raagId?: string | null;
    bhajanId?: string | null;
    durationSeconds: number;
    targetMinutes: number;
    completed?: boolean;
    tanpuraNote?: string;
    metronomeBpm?: number | null;
    notes?: string;
  }): Promise<RiyazSession> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const session: RiyazSession = {
      id,
      routineId: input.routineId ?? null,
      title: input.title,
      focusType: input.focusType,
      raagId: input.raagId ?? null,
      bhajanId: input.bhajanId ?? null,
      durationSeconds: input.durationSeconds,
      targetMinutes: input.targetMinutes,
      completed: input.completed ?? true,
      tanpuraNote: input.tanpuraNote ?? 'C',
      metronomeBpm: input.metronomeBpm ?? null,
      notes: input.notes ?? '',
      practicedAt: ts,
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
      entityType: 'riyaz_session',
      entityId: id,
      operationType: 'CREATE',
      payload: session,
      targetFolderKey: 'analytics',
    });
    session.checksum = checksum;
    await db.runAsync(
      `INSERT INTO riyaz_sessions (id, routine_id, title, focus_type, raag_id, bhajan_id, duration_seconds, target_minutes, completed, tanpura_note, metronome_bpm, notes, practiced_at, created_at, updated_at, version, sync_status, checksum)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)`,
      [
        session.id,
        session.routineId,
        session.title,
        session.focusType,
        session.raagId,
        session.bhajanId,
        session.durationSeconds,
        session.targetMinutes,
        session.completed ? 1 : 0,
        session.tanpuraNote,
        session.metronomeBpm,
        session.notes,
        session.practicedAt,
        ts,
        ts,
        checksum,
      ]
    );
    return session;
  },

  async getStats(): Promise<RiyazStats> {
    const sessions = await this.listSessions(500);
    const now = Date.now();
    const weekAgo = now - 7 * 86400 * 1000;
    const monthAgo = now - 30 * 86400 * 1000;

    let totalSeconds = 0;
    let completedCount = 0;
    let weeklySeconds = 0;
    let monthlySeconds = 0;
    const practicedDays = new Set<string>();

    for (const s of sessions) {
      totalSeconds += s.durationSeconds;
      if (s.completed) completedCount += 1;
      const t = new Date(s.practicedAt).getTime();
      if (t >= weekAgo) weeklySeconds += s.durationSeconds;
      if (t >= monthAgo) monthlySeconds += s.durationSeconds;
      practicedDays.add(s.practicedAt.slice(0, 10));
    }

    let streakDays = 0;
    for (let i = 0; i < 365; i++) {
      const dayKey = new Date(now - i * 86400 * 1000).toISOString().slice(0, 10);
      if (practicedDays.has(dayKey)) {
        streakDays += 1;
      } else if (i > 0) {
        break;
      }
    }

    return {
      totalSeconds,
      sessionsCount: sessions.length,
      completedCount,
      streakDays,
      weeklySeconds,
      monthlySeconds,
    };
  },

  async listRecordings(): Promise<PracticeRecording[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      session_id: string | null;
      title: string;
      raag_name: string;
      duration_seconds: number;
      local_path: string;
      notes: string;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      version: number;
      sync_status: PracticeRecording['syncStatus'];
      cloud_file_id: string | null;
      cloud_revision: string | null;
      checksum: string | null;
    }>('SELECT * FROM practice_recordings WHERE deleted_at IS NULL ORDER BY created_at DESC');

    return rows.map((r) => ({
      id: r.id,
      sessionId: r.session_id,
      title: r.title,
      raagName: r.raag_name,
      durationSeconds: r.duration_seconds,
      localPath: r.local_path,
      notes: r.notes,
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

  async saveRecording(input: {
    title: string;
    raagName?: string;
    durationSeconds: number;
    localPath: string;
    sessionId?: string | null;
    notes?: string;
  }): Promise<PracticeRecording> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const rec: PracticeRecording = {
      id,
      sessionId: input.sessionId ?? null,
      title: input.title,
      raagName: input.raagName ?? '',
      durationSeconds: input.durationSeconds,
      localPath: input.localPath,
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
      entityType: 'practice_recording',
      entityId: id,
      operationType: 'UPLOAD_MEDIA',
      payload: rec,
      localFilePath: rec.localPath,
      targetFolderKey: 'musicLibrary.otherMusic',
    });
    rec.checksum = checksum;
    await db.runAsync(
      `INSERT INTO practice_recordings (id, session_id, title, raag_name, duration_seconds, local_path, notes, created_at, updated_at, version, sync_status, checksum)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)`,
      [rec.id, rec.sessionId, rec.title, rec.raagName, rec.durationSeconds, rec.localPath, rec.notes, ts, ts, checksum]
    );
    return rec;
  },

  async listTanpuraPresets(): Promise<TanpuraPreset[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      name: string;
      sa_note_index: number;
      octave: number;
      fine_cents: number;
      pattern: TanpuraPreset['pattern'];
      timbre: TanpuraPreset['timbre'];
      volume: number;
      gender_preset: TanpuraPreset['genderPreset'];
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      version: number;
      sync_status: TanpuraPreset['syncStatus'];
      cloud_file_id: string | null;
      cloud_revision: string | null;
      checksum: string | null;
    }>('SELECT * FROM tanpura_presets WHERE deleted_at IS NULL ORDER BY updated_at DESC');

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      saNoteIndex: r.sa_note_index,
      octave: r.octave,
      fineCents: r.fine_cents,
      pattern: r.pattern,
      timbre: r.timbre,
      volume: r.volume,
      genderPreset: r.gender_preset,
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

  async saveTanpuraPreset(input: Omit<TanpuraPreset, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'version' | 'syncStatus' | 'cloudFileId' | 'cloudRevision' | 'checksum'>): Promise<TanpuraPreset> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const preset: TanpuraPreset = {
      ...input,
      id,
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
      entityType: 'tanpura_preset',
      entityId: id,
      operationType: 'CREATE',
      payload: preset,
      targetFolderKey: 'musicLibrary.tanpura',
    });
    preset.checksum = checksum;
    await db.runAsync(
      `INSERT INTO tanpura_presets (id, name, sa_note_index, octave, fine_cents, pattern, timbre, volume, gender_preset, created_at, updated_at, version, sync_status, checksum)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)`,
      [id, preset.name, preset.saNoteIndex, preset.octave, preset.fineCents, preset.pattern, preset.timbre, preset.volume, preset.genderPreset, ts, ts, checksum]
    );
    return preset;
  },

  async listMetronomePresets(): Promise<MetronomePreset[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      name: string;
      bpm: number;
      beats_per_bar: number;
      time_signature: MetronomePreset['timeSignature'];
      sound_type: MetronomePreset['soundType'];
      accent_first_beat: number;
      volume: number;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      version: number;
      sync_status: MetronomePreset['syncStatus'];
      cloud_file_id: string | null;
      cloud_revision: string | null;
      checksum: string | null;
    }>('SELECT * FROM metronome_presets WHERE deleted_at IS NULL ORDER BY updated_at DESC');

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      bpm: r.bpm,
      beatsPerBar: r.beats_per_bar,
      timeSignature: r.time_signature,
      soundType: r.sound_type,
      accentFirstBeat: Boolean(r.accent_first_beat),
      volume: r.volume,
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

  async saveMetronomePreset(input: Omit<MetronomePreset, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'version' | 'syncStatus' | 'cloudFileId' | 'cloudRevision' | 'checksum'>): Promise<MetronomePreset> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const preset: MetronomePreset = {
      ...input,
      id,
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
      entityType: 'metronome_preset',
      entityId: id,
      operationType: 'CREATE',
      payload: preset,
      targetFolderKey: 'database.settings',
    });
    preset.checksum = checksum;
    await db.runAsync(
      `INSERT INTO metronome_presets (id, name, bpm, beats_per_bar, time_signature, sound_type, accent_first_beat, volume, created_at, updated_at, version, sync_status, checksum)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)`,
      [id, preset.name, preset.bpm, preset.beatsPerBar, preset.timeSignature, preset.soundType, preset.accentFirstBeat ? 1 : 0, preset.volume, ts, ts, checksum]
    );
    return preset;
  },
};

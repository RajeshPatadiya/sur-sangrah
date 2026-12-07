// Mock native Expo & React Native modules for Node Jest execution
jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));
jest.mock('expo-auth-session', () => ({
  makeRedirectUri: () => 'sursangrah://redirect',
  exchangeCodeAsync: jest.fn(),
}));
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => require('crypto').randomUUID(),
  digestStringAsync: async (_alg: string, input: string) =>
    require('crypto').createHash('sha256').update(input).digest('hex'),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));
jest.mock('expo-file-system', () => ({
  Paths: { document: '/tmp/docs', cache: '/tmp/cache' },
  Directory: class {},
  File: class {
    exists = true;
    size = 1024;
    uri = '';
    constructor(uri: string) {
      this.uri = uri;
    }
  },
}));
jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(),
  setAudioModeAsync: jest.fn(),
}));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Medium: 'medium' },
}));
jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true, type: 'WIFI' })),
  NetworkStateType: { WIFI: 'WIFI', CELLULAR: 'CELLULAR' },
}));
jest.mock('expo-task-manager', () => ({
  isTaskDefined: () => false,
  defineTask: jest.fn(),
}));
jest.mock('expo-background-task', () => ({
  registerTaskAsync: jest.fn(),
  BackgroundTaskResult: { Success: 1, Failed: 2 },
}));
jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => false) }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

import { setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, resetDatabaseInitFlag } from '@/db/migrations';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { backupService } from '@/services/backupService';
import type { DriveClient, DriveFileMeta } from '@/services/googleDriveApi';
import { computeTapTempoBpm, synthesizeMetronomeClickWav } from '@/services/metronomeEngine';
import { estimatePitchRelativeToSa } from '@/services/pitchEstimator';
import { getCurrentPraharSnapshot, resolvePraharForMinute } from '@/services/praharEngine';
import { syncEngine } from '@/services/syncEngine';
import { computeSaFrequencyHz, formatPitchBanner, synthesizeTanpuraWavBytes } from '@/services/tanpuraSynth';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

function createInMemoryDriveClient(): DriveClient & { files: Map<string, { meta: DriveFileMeta; json?: unknown }> } {
  const files = new Map<string, { meta: DriveFileMeta; json?: unknown }>();
  let seq = 1;

  return {
    files,
    async ensureFolderStructure() {
      return {
        root: 'folder-root',
        'database.bhajans': 'folder-bhajans',
        'database.songs': 'folder-songs',
        'database.performanceLists': 'folder-perf',
        'database.settings': 'folder-settings',
        'database.playlists': 'folder-playlists',
        'pdfBooks.bhajanBooks': 'folder-pdf',
        'musicLibrary.audio': 'folder-audio',
      };
    },
    async uploadJsonRecord({ folderId, fileName, data, existingFileId, appProperties }) {
      const id = existingFileId || `drive-file-${seq++}`;
      const rev = `rev-${seq++}`;
      const meta: DriveFileMeta = {
        id,
        name: fileName,
        mimeType: 'application/json',
        modifiedTime: new Date().toISOString(),
        headRevisionId: rev,
        parents: [folderId],
        appProperties,
      };
      files.set(id, { meta, json: data });
      return meta;
    },
    async uploadBinaryResumable({ folderId, fileName, mimeType, existingFileId }) {
      const id = existingFileId || `drive-bin-${seq++}`;
      const meta: DriveFileMeta = {
        id,
        name: fileName,
        mimeType,
        size: '2048',
        modifiedTime: new Date().toISOString(),
        headRevisionId: `rev-${seq++}`,
        parents: [folderId],
      };
      files.set(id, { meta });
      return meta;
    },
    async downloadFileToLocal(_fileId, destPath) {
      return destPath;
    },
    async getFileMetadata(fileId) {
      const entry = files.get(fileId);
      if (!entry) throw new Error('Not found');
      return entry.meta;
    },
    async downloadJsonFile<T>(fileId: string): Promise<T> {
      const entry = files.get(fileId);
      if (!entry) throw new Error('Not found');
      return entry.json as T;
    },
    async listFilesInFolder(folderId) {
      return Array.from(files.values())
        .filter((f) => f.meta.parents?.includes(folderId))
        .map((f) => f.meta);
    },
    async searchFiles() {
      return Array.from(files.values()).map((f) => f.meta);
    },
    async renameOrMoveFile(fileId, opts) {
      const entry = files.get(fileId)!;
      if (opts.name) entry.meta.name = opts.name;
      return entry.meta;
    },
    async deleteFile(fileId) {
      files.delete(fileId);
    },
    async listRevisions() {
      return [];
    },
    async downloadRevisionJson<T>(_f: string, _r: string) {
      return {} as T;
    },
    async refreshQuota() {
      return { limit: 15_000_000_000, usage: 1024 };
    },
  };
}

describe('Sur Sangrah End-to-End Acceptance Scenarios & Audio DSP', () => {
  beforeEach(async () => {
    resetDatabaseInitFlag();
    const adapter = await createSqlJsTestAdapter();
    setDatabaseAdapter(adapter);
    await initializeDatabase();
  });

  test('Scenario A: Offline Bhajan creation, persistence, sync upload, and reinstall restore', async () => {
    // 1. Offline: create Gujarati Bhajan
    const created = await bhajanRepo.create({
      entryType: 'bhajan',
      title: 'સંતવાણી ટેસ્ટ ભજન',
      gujaratiLyrics: 'હે જી તારા આંગણિયા પૂછીને જે કોઈ આવે રે...',
      poetWriter: 'Dula Bhaya Kag',
      raagName: 'Desh',
      scaleSur: 'C# / કાળી 1',
    });

    // 2. Confirm saved locally with pending sync operation
    const loaded = await bhajanRepo.getById(created.id);
    expect(loaded).not.toBeNull();
    expect(loaded?.title).toBe('સંતવાણી ટેસ્ટ ભજન');
    expect(loaded?.syncStatus).toBe('pending');
    const pendingBefore = await syncRepo.listPendingOperations();
    expect(pendingBefore.some((op) => op.entityId === created.id)).toBe(true);

    // 3. Reconnect internet -> connect Drive client & run sync
    const mockDrive = createInMemoryDriveClient();
    syncEngine.setDriveClient(mockDrive);
    await syncRepo.upsertDriveAccount({
      id: 'user-1',
      email: 'artist@example.com',
      displayName: 'Sur Artist',
      photoUrl: null,
      connectedAt: new Date().toISOString(),
      rootFolderId: 'folder-root',
      quotaLimitBytes: 15_000_000_000,
      quotaUsedBytes: 0,
      lastSyncedAt: null,
    });

    const syncRes = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
    expect(syncRes.executed).toBe(true);
    expect(syncRes.uploadedCount).toBeGreaterThanOrEqual(1);

    const syncedRecord = await bhajanRepo.getById(created.id);
    expect(syncedRecord?.syncStatus).toBe('synced');
    expect(syncedRecord?.cloudFileId).toBeTruthy();

    // 4. Simulate fresh reinstall: wipe DB, keep same Drive cloud store, sync back down
    resetDatabaseInitFlag();
    const freshAdapter = await createSqlJsTestAdapter();
    setDatabaseAdapter(freshAdapter);
    await initializeDatabase();

    expect(await bhajanRepo.getById(created.id)).toBeNull();
    await syncRepo.upsertDriveAccount({
      id: 'user-1',
      email: 'artist@example.com',
      displayName: 'Sur Artist',
      photoUrl: null,
      connectedAt: new Date().toISOString(),
      rootFolderId: 'folder-root',
      quotaLimitBytes: 15_000_000_000,
      quotaUsedBytes: 0,
      lastSyncedAt: null,
    });

    const pullRes = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
    expect(pullRes.downloadedCount).toBeGreaterThanOrEqual(1);

    const restored = await bhajanRepo.getById(created.id);
    expect(restored?.title).toBe('સંતવાણી ટેસ્ટ ભજન');
    expect(restored?.gujaratiLyrics).toContain('આંગણિયા');
  });

  test('Scenario B: PDF page 45 added to Performance List opens exact PDF & page without duplicating PDF', async () => {
    const pdf = await pdfRepo.createBook({
      title: 'Santvani Sangrah',
      fileName: 'santvani-sangrah.pdf',
      bookCategory: 'Santvani Books',
      pageCount: 120,
      cloudFileId: 'drive-pdf-101',
      localPath: '/local/docs/santvani-sangrah.pdf',
    });

    const perfList = await performanceRepo.createList({
      title: 'રામાપીર સંતવાણી કાર્યક્રમ',
      categoryName: 'સંતવાણી કાર્યક્રમ',
    });

    const item = await performanceRepo.addPdfPageToPerformanceList({
      performanceListId: perfList.id,
      pdfBookId: pdf.id,
      cloudFileId: pdf.cloudFileId,
      pdfTitle: pdf.title,
      pageNumber: 45,
      customTitle: 'રામાપીરનું ભજન',
      categoryName: 'સંતવાણી',
      notes: 'Sing in D#',
    });

    // Verify zero PDF book duplication
    const allBooks = await pdfRepo.listBooks();
    expect(allBooks.filter((b) => b.title === 'Santvani Sangrah')).toHaveLength(1);

    // Verify exact reference stored
    const listItems = await performanceRepo.listItems(perfList.id);
    const savedItem = listItems.find((i) => i.id === item.id);
    expect(savedItem?.pdfBookId).toBe(pdf.id);
    expect(savedItem?.pdfPageNumber).toBe(45);
    expect(savedItem?.title).toBe('રામાપીરનું ભજન');
  });

  test('Scenario C: Bhajan music assignment updates link without duplicating audio track', async () => {
    const bhajan = await bhajanRepo.create({
      title: 'નવું ભજન',
      gujaratiLyrics: 'ભજન શબ્દો',
    });
    expect(bhajan.musicTrackId).toBeNull();

    const masterTrack = await musicRepo.createTrack({
      title: 'Harmonium Yaman Track',
      category: 'Instrumentals',
      raagName: 'Yaman',
      durationSeconds: 245,
      localPath: '/local/music/yaman.mp3',
    });

    const linked = await bhajanRepo.linkMusicTrack(bhajan.id, masterTrack.id);
    expect(linked?.musicTrackId).toBe(masterTrack.id);

    const bhajan2 = await bhajanRepo.create({ title: 'બીજું ભજન' });
    await bhajanRepo.linkMusicTrack(bhajan2.id, masterTrack.id);

    // Master track exists only once
    const tracks = await musicRepo.listTracks();
    expect(tracks.filter((t) => t.id === masterTrack.id)).toHaveLength(1);
  });

  test('Scenario D: Raag & Prahar engine calculates current Prahar, countdown, and next Prahar', async () => {
    const prahars = await raagRepo.listPrahars();
    expect(prahars).toHaveLength(8);

    // 19:30 (7:30 PM) => Pratham Prahar (Night) (18:00 - 21:00)
    const evening = resolvePraharForMinute(prahars, 19 * 60 + 30);
    expect(evening.current?.id).toBe('prahar-5');
    expect(evening.next?.id).toBe('prahar-6');
    expect(evening.minutesRemaining).toBe(90);

    // Configurable timetable check: 2026-12-05T14:00:00Z = 19:30 IST in Asia/Kolkata
    const snapshot = await getCurrentPraharSnapshot(new Date('2026-12-05T14:00:00.000Z'));
    expect(snapshot.timezone).toBe('Asia/Kolkata');
    expect(snapshot.currentPrahar?.id).toBe('prahar-5');
    expect(snapshot.recommendedRaags.some((r) => r.name.includes('Yaman'))).toBe(true);
    expect(snapshot.nextPrahar?.id).toBe('prahar-6');
  });

  test('Scenario E: Sync conflict detection and resolution (Save Both / Keep Local / Keep Cloud)', async () => {
    const mockDrive = createInMemoryDriveClient();
    syncEngine.setDriveClient(mockDrive);
    await syncRepo.upsertDriveAccount({
      id: 'user-1',
      email: 'artist@example.com',
      displayName: 'Sur Artist',
      photoUrl: null,
      connectedAt: new Date().toISOString(),
      rootFolderId: 'folder-root',
      quotaLimitBytes: 15_000_000_000,
      quotaUsedBytes: 0,
      lastSyncedAt: null,
    });

    const b = await bhajanRepo.create({ title: 'Original Title', gujaratiLyrics: 'Initial' });
    await syncEngine.runSyncNow({ bypassNetworkCheck: true });
    const synced = await bhajanRepo.getById(b.id);
    expect(synced?.cloudFileId).toBeTruthy();

    // Simulate another device updating the cloud file revision
    const cloudEntry = mockDrive.files.get(synced!.cloudFileId!)!;
    cloudEntry.meta.headRevisionId = 'rev-remote-999';
    cloudEntry.json = { ...(cloudEntry.json as object), title: 'Cloud Edited Title', gujaratiLyrics: 'Cloud Lyrics' };

    // Local offline edit
    await bhajanRepo.update(b.id, { title: 'Local Edited Title' });

    const res = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
    expect(res.conflictCount).toBe(1);

    const conflicts = await syncRepo.listConflicts();
    expect(conflicts).toHaveLength(1);

    await syncEngine.resolveConflict(conflicts[0], 'save_both');
    expect(await syncRepo.listConflicts()).toHaveLength(0);
    const allBhajans = await bhajanRepo.list({ limit: 100 });
    expect(allBhajans.some((x) => x.title.includes('Cloud Copy'))).toBe(true);
  });

  test('Scenario F: Backup export, validation, preview, and restore preserves relationships', async () => {
    const pdf = await pdfRepo.createBook({
      title: 'Backup Test Book',
      fileName: 'backup-book.pdf',
      pageCount: 80,
    });
    const track = await musicRepo.createTrack({ title: 'Backup Master Audio' });
    const bhajan = await bhajanRepo.create({
      title: 'Backup Test Bhajan',
      musicTrackId: track.id,
    });
    const pl = await performanceRepo.createList({ title: 'Backup Setlist' });
    await performanceRepo.addPdfPageToPerformanceList({
      performanceListId: pl.id,
      pdfBookId: pdf.id,
      cloudFileId: null,
      pdfTitle: pdf.title,
      pageNumber: 22,
      customTitle: 'Page 22 Bhajan',
      categoryName: 'ભજન',
    });

    const payload = await backupService.buildBackupPayload();
    const preview = await backupService.previewRestore(payload);
    expect(preview.valid).toBe(true);

    // Wipe DB and restore from backup payload
    resetDatabaseInitFlag();
    setDatabaseAdapter(await createSqlJsTestAdapter());
    await initializeDatabase({ skipSeed: true });

    const restoreResult = await backupService.restoreFromBackup(payload, 'merge');
    expect(restoreResult.added).toBeGreaterThan(0);

    const restoredBhajan = await bhajanRepo.getById(bhajan.id);
    expect(restoredBhajan?.musicTrackId).toBe(track.id);

    const restoredItems = await performanceRepo.listItems(pl.id);
    expect(restoredItems).toHaveLength(1);
    expect(restoredItems[0].pdfBookId).toBe(pdf.id);
    expect(restoredItems[0].pdfPageNumber).toBe(22);
  });

  test('Tanpura WAV synthesis, Metronome Tap Tempo & Pitch Estimator produce valid DSP outputs', () => {
    expect(formatPitchBanner(0)).toBe('Sa = C / સફેદ 1');
    expect(computeSaFrequencyHz(0, 3, 0)).toBeCloseTo(130.81, 1);

    const wav = synthesizeTanpuraWavBytes({
      saNoteIndex: 0,
      octave: 3,
      fineCents: 0,
      pattern: 'Sa-Pa',
      timbre: 'classical_warm',
      volume: 0.85,
    }, 22050, 1.0);
    // Valid RIFF/WAVE header + 22050 * 2 bytes
    expect(String.fromCharCode(wav[0], wav[1], wav[2], wav[3])).toBe('RIFF');
    expect(String.fromCharCode(wav[8], wav[9], wav[10], wav[11])).toBe('WAVE');
    expect(wav.byteLength).toBe(44 + 22050 * 2);

    const click = synthesizeMetronomeClickWav('tabla_dhin', true);
    expect(String.fromCharCode(click[0], click[1], click[2], click[3])).toBe('RIFF');

    expect(computeTapTempoBpm([1000, 1500, 2000, 2500])).toBe(120);

    // Synthesize pure 261.63 Hz sine wave (Sa = C4) and verify pitch estimator finds Sa
    const sr = 16000;
    const frame = new Float32Array(2048);
    for (let i = 0; i < frame.length; i++) {
      frame[i] = 0.5 * Math.sin((2 * Math.PI * 261.63 * i) / sr);
    }
    const est = estimatePitchRelativeToSa(frame, sr, 261.63);
    expect(est).not.toBeNull();
    expect(est?.swaraLabel).toBe('Sa');
    expect(est?.isEstimated).toBe(true);
  });
});

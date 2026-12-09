jest.setTimeout(30000);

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
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

import { APP_CONFIG } from '@/config/appConfig';
import { setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, resetDatabaseInitFlag } from '@/db/migrations';
import { musicRepo } from '@/db/repositories/musicRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { SCHEMA_V1_SQL } from '@/db/schema';
import {
  DriveAccessScopeError,
  isDriveReadScopeErrorMessage,
  type DriveClient,
  type DriveFileMeta,
} from '@/services/googleDriveApi';
import { tokenScopeIncludesDirectDriveRead } from '@/services/googleDriveAuth';
import { syncEngine, type SyncProgressState } from '@/services/syncEngine';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

describe('Sync progress tracking, direct Drive discovery, and offline queue recovery', () => {
  beforeEach(async () => {
    resetDatabaseInitFlag();
    const adapter = await createSqlJsTestAdapter();
    await adapter.execAsync(SCHEMA_V1_SQL);
    setDatabaseAdapter(adapter);
    await initializeDatabase();

    await settingsRepo.updateSettings({
      mediaStorageBackend: 'google_drive',
      structuredDatabaseBackend: 'google_drive_json',
      autoSyncEnabled: true,
      syncPaused: false,
    });
    await syncRepo.upsertDriveAccount({
      id: 'acc_1',
      email: 'rajesh@example.com',
      displayName: 'Rajesh Patadiya',
      photoUrl: null,
      connectedAt: '2026-12-09T09:00:00.000Z',
      rootFolderId: 'fld_root',
      quotaUsedBytes: 1024,
      quotaLimitBytes: 1024 * 1024 * 1024,
      lastSyncedAt: null,
    });
  });

  function createMockDriveClient(folderFiles: Record<string, DriveFileMeta[]>): DriveClient {
    const folderMap: Record<string, string> = {
      root: 'fld_root',
      pdfBooks: 'fld_pdfBooks',
      'pdfBooks.bhajanBooks': 'fld_pdf_bhajan',
      'pdfBooks.santvaniBooks': 'fld_pdf_santvani',
      'pdfBooks.raagBooks': 'fld_pdf_raag',
      'pdfBooks.otherBooks': 'fld_pdf_other',
      musicLibrary: 'fld_musicLibrary',
      'musicLibrary.audio': 'fld_music_audio',
      'musicLibrary.albums': 'fld_music_albums',
      'musicLibrary.instrumentals': 'fld_music_inst',
      'musicLibrary.tanpura': 'fld_music_tanpura',
      'musicLibrary.otherMusic': 'fld_music_other',
      taalKit: 'fld_taalKit',
      'taalKit.audio': 'fld_taal_audio',
      'taalKit.video': 'fld_taal_video',
      'database.settings': 'fld_db_settings',
      'database.categories': 'fld_db_cats',
      'database.raags': 'fld_db_raags',
      'database.bhajans': 'fld_db_bhajans',
      'database.songs': 'fld_db_songs',
      'database.performanceLists': 'fld_db_perf',
      'database.events': 'fld_db_events',
      'database.taalKit': 'fld_db_taal',
      backups: 'fld_backups',
    };

    return {
      ensureFolderStructure: async () => folderMap,
      uploadJsonRecord: async ({ fileName }) => ({
        id: `up_${fileName}`,
        name: fileName,
        mimeType: 'application/json',
        modifiedTime: new Date().toISOString(),
        headRevisionId: 'rev1',
      }),
      uploadBinaryResumable: async ({ fileName, mimeType }) => ({
        id: `bin_${fileName}`,
        name: fileName,
        mimeType,
        modifiedTime: new Date().toISOString(),
        headRevisionId: 'rev1',
      }),
      downloadFileToLocal: async (_fileId, destinationPath) => destinationPath,
      getFileMetadata: async (fileId) => ({
        id: fileId,
        name: 'file.bin',
        mimeType: 'application/octet-stream',
      }),
      downloadJsonFile: async <T,>() => ({} as T),
      listFilesInFolder: async (folderId) => folderFiles[folderId] ?? [],
      searchFiles: async () => [],
      renameOrMoveFile: async (fileId) => ({
        id: fileId,
        name: 'renamed',
        mimeType: 'application/octet-stream',
      }),
      deleteFile: async () => undefined,
      listRevisions: async () => [],
      downloadRevisionJson: async <T,>() => ({} as T),
      refreshQuota: async () => ({ limit: 1024 * 1024, usage: 512 }),
    };
  }

  test('emits determinate progress across Drive Folders, Scanning Drive, and Completed even with 0 pending uploads', async () => {
    const client = createMockDriveClient({
      fld_root: [
        {
          id: 'drv_root_pdf',
          name: 'Direct Root Bhajan.pdf',
          mimeType: 'application/pdf',
          size: '450000',
          modifiedTime: '2026-12-09T10:00:00.000Z',
        },
      ],
      fld_pdfBooks: [
        {
          id: 'drv_parent_pdf',
          name: 'Santvani Sangrah.pdf',
          mimeType: 'application/pdf',
          size: '820000',
          modifiedTime: '2026-12-09T10:00:00.000Z',
        },
      ],
      fld_musicLibrary: [
        {
          id: 'drv_parent_mp3',
          name: 'Morning Prarthana.mp3',
          mimeType: 'audio/mpeg',
          size: '3400000',
          modifiedTime: '2026-12-09T10:00:00.000Z',
        },
      ],
    });
    syncEngine.setDriveClient(client);

    const events: SyncProgressState[] = [];
    const unsubscribe = syncEngine.subscribe((s) => events.push({ ...s }));

    const result = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
    unsubscribe();

    expect(result.executed).toBe(true);
    expect(result.downloadedCount).toBe(3);

    const phases = events.map((e) => e.phase);
    expect(phases).toContain('Drive Folders');
    expect(phases).toContain('Scanning Drive');
    expect(phases).toContain('Completed');

    const scanEvents = events.filter((e) => e.phase === 'Scanning Drive');
    expect(scanEvents.length).toBeGreaterThan(3);
    expect(scanEvents.some((e) => e.total > 1 && e.processed > 0)).toBe(true);

    const lastEvent = events[events.length - 1];
    expect(lastEvent.isSyncing).toBe(false);
    expect(lastEvent.phase).toBe('Completed');
    expect(lastEvent.total).toBeGreaterThan(0);
    expect(lastEvent.processed).toBe(lastEvent.total);
    expect(lastEvent.remaining).toBe(0);

    // Discovered files appear as cloud-only until opened once
    const books = await pdfRepo.listBooks();
    const discoveredPdfTitles = books.map((b) => b.title);
    expect(discoveredPdfTitles).toContain('Direct Root Bhajan');
    expect(discoveredPdfTitles).toContain('Santvani Sangrah');
    for (const book of books.filter((b) => b.cloudFileId?.startsWith('drv_'))) {
      expect(book.isDownloaded).toBe(false);
      expect(book.localPath).toBeNull();
    }

    const tracks = await musicRepo.listTracks();
    const discoveredTrack = tracks.find((t) => t.cloudFileId === 'drv_parent_mp3');
    expect(discoveredTrack).toBeDefined();
    expect(discoveredTrack?.title).toBe('Morning Prarthana');
    expect(discoveredTrack?.isDownloaded).toBe(false);
    expect(discoveredTrack?.localPath).toBeNull();

    // Re-running sync deduplicates already-discovered Drive uploads
    const secondRun = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
    expect(secondRun.downloadedCount).toBe(0);

    // Simulating opening once downloads locally and enables offline availability
    const rootBook = books.find((b) => b.cloudFileId === 'drv_root_pdf')!;
    const cachedBook = await pdfRepo.updateBook(rootBook.id, {
      localPath: '/tmp/docs/pdf_books/cached.pdf',
      isDownloaded: true,
    });
    expect(cachedBook?.isDownloaded).toBe(true);
    expect(cachedBook?.localPath).toBe('/tmp/docs/pdf_books/cached.pdf');
  });

  test('syncRepo retries failed offline queue operations and clears failed entries', async () => {
    const book = await pdfRepo.createBook({
      title: 'Queue Test Book',
      fileName: 'queue-test.pdf',
      bookCategory: 'Bhajan Books',
      fileSizeBytes: 1024,
    });

    let pending = await syncRepo.listPendingOperations();
    const op = pending.find((p) => p.entityId === book.id);
    expect(op).toBeDefined();

    await syncRepo.updateOperationProgress(op!.id, {
      status: 'failed',
      lastError: 'Temporary network timeout',
      incrementRetry: true,
    });

    pending = await syncRepo.listPendingOperations();
    expect(pending.some((p) => p.id === op!.id && p.status === 'failed')).toBe(true);
    expect(pending.find((p) => p.id === op!.id)?.lastError).toBe('Temporary network timeout');

    const retried = await syncRepo.retryFailedOperations();
    expect(retried).toBe(1);

    pending = await syncRepo.listPendingOperations();
    const retriedOp = pending.find((p) => p.id === op!.id);
    expect(retriedOp?.status).toBe('queued');
    expect(retriedOp?.lastError).toBeNull();
    expect(retriedOp?.retryCount).toBe(0);

    await syncRepo.updateOperationProgress(op!.id, {
      status: 'failed',
      lastError: 'Permanent error',
    });
    const cleared = await syncRepo.clearFailedOperations();
    expect(cleared).toBe(1);
    pending = await syncRepo.listPendingOperations();
    expect(pending.some((p) => p.id === op!.id)).toBe(false);
  });

  test('OAuth config includes drive.readonly for direct Drive uploads and detects 403 app-access errors', () => {
    expect(APP_CONFIG.oauth.scopes).toContain('https://www.googleapis.com/auth/drive.file');
    expect(APP_CONFIG.oauth.scopes).toContain('https://www.googleapis.com/auth/drive.readonly');

    expect(
      tokenScopeIncludesDirectDriveRead(
        'openid profile email https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly'
      )
    ).toBe(true);
    expect(
      tokenScopeIncludesDirectDriveRead(
        'openid email https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.metadata.readonly'
      )
    ).toBe(false);

    expect(
      isDriveReadScopeErrorMessage(
        'The user has not granted the app 289432203259 read access to the file 1mHcST3Q0AcQswUxv6lrD2qukRCwLiyao.'
      )
    ).toBe(true);
    expect(isDriveReadScopeErrorMessage('Network offline')).toBe(false);

    const err = new DriveAccessScopeError('Needs direct read scope', '1mHcST3Q0AcQswUxv6lrD2qukRCwLiyao');
    expect(err.fileId).toBe('1mHcST3Q0AcQswUxv6lrD2qukRCwLiyao');
    expect(err.name).toBe('DriveAccessScopeError');
  });
});

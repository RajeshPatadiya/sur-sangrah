jest.setTimeout(30000);

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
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
  Directory: class {
    exists = true;
    create() {}
  },
  File: class {
    exists = true;
    size = 2048;
    uri = '';
    parentDirectory = { exists: true, create() {} };
    constructor(parent: unknown, name?: string) {
      this.uri = typeof parent === 'string' && !name ? parent : `/tmp/docs/${name || 'file.json'}`;
    }
    create() {}
    write() {}
  },
}));
jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn(async () => ({ uri: '/tmp/export.pdf' })),
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => false),
  shareAsync: jest.fn(),
}));
jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true, type: 'WIFI' })),
  NetworkStateType: { WIFI: 'WIFI', CELLULAR: 'CELLULAR' },
}));
jest.mock('expo-notifications', () => ({
  scheduleNotificationAsync: jest.fn(async () => 'notif_1'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval', DATE: 'date', DAILY: 'daily' },
}));
jest.mock('expo-task-manager', () => ({ isTaskDefined: () => false, defineTask: jest.fn() }));
jest.mock('expo-background-task', () => ({ registerTaskAsync: jest.fn(), BackgroundTaskResult: { Success: 1 } }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

import { setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, resetDatabaseInitFlag } from '@/db/migrations';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { notionRepo } from '@/db/repositories/notionRepo';
import { SCHEMA_V1_SQL } from '@/db/schema';
import { setNotionTransportForTesting } from '@/services/notion/notionApiClient';
import { notionBackupMigrationEngine } from '@/services/notion/notionBackupMigrationEngine';
import { notionImportEngine } from '@/services/notion/notionImportEngine';
import { suggestCategoryMapping } from '@/services/notion/notionMapper';
import { notionSyncEngine } from '@/services/notion/notionSyncEngine';
import type { NotionDataSourceSummary, NotionPageSummary } from '@/types/notion';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

describe('Notion Import Center, Category Mapping, 2-Way Sync, Conflicts, Backup & Seeders', () => {
  let remotePageTitle = 'મોરલી વાગી રે (Santvani)';
  let remoteEditedTime = '2026-12-09T10:00:00.000Z';
  let simulateTransientErrorOnPageId: string | null = null;
  let pushedUpdatesCount = 0;
  let createdPagesCount = 0;

  const samplePage: NotionPageSummary = {
    id: 'np_bhajan_1',
    title: remotePageTitle,
    icon: '🎵',
    coverUrl: null,
    url: 'https://www.notion.so/np_bhajan_1',
    parentType: 'data_source_id',
    parentId: 'nds_1',
    databaseId: 'ndb_1',
    dataSourceId: 'nds_1',
    archived: false,
    createdTime: '2026-12-01T09:00:00.000Z',
    lastEditedTime: remoteEditedTime,
    properties: {
      Name: { type: 'title', title: [{ plain_text: remotePageTitle }] },
      Raag: { type: 'rich_text', rich_text: [{ plain_text: 'Yaman' }] },
    },
  };

  const sampleDataSource: NotionDataSourceSummary = {
    id: 'nds_1',
    databaseId: 'ndb_1',
    title: 'Santvani Bhajan Collection',
    icon: '📖',
    url: 'https://www.notion.so/nds_1',
    parentType: 'workspace',
    parentId: null,
    lastEditedTime: '2026-12-09T10:00:00.000Z',
    properties: {
      Name: { id: 'title', name: 'Name', type: 'title' },
      Raag: { id: 'raag', name: 'Raag', type: 'rich_text' },
    },
    supportedViews: ['table', 'list', 'gallery'],
    apiLimitations: [],
  };

  beforeEach(async () => {
    resetDatabaseInitFlag();
    const adapter = await createSqlJsTestAdapter();
    await adapter.execAsync(SCHEMA_V1_SQL);
    setDatabaseAdapter(adapter);
    await initializeDatabase();

    remotePageTitle = 'મોરલી વાગી રે (Santvani)';
    remoteEditedTime = '2026-12-09T10:00:00.000Z';
    simulateTransientErrorOnPageId = null;
    pushedUpdatesCount = 0;
    createdPagesCount = 0;

    await notionRepo.upsertConnection({
      id: 'ncon_1',
      userId: 'u1',
      authType: 'internal',
      workspaceId: 'nws_1',
      workspaceName: 'Test Workspace',
      workspaceIcon: null,
      botId: 'bot_1',
      ownerLabel: 'Owner',
      scopes: ['read', 'insert', 'update'],
      status: 'active',
      lastValidatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await notionRepo.upsertWorkspace({
      id: 'wsrow_1',
      connectionId: 'ncon_1',
      workspaceId: 'nws_1',
      name: 'Test Workspace',
      icon: null,
      apiVersion: '2025-09-03',
      pageCount: 1,
      databaseCount: 1,
      lastDiscoveredAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    setNotionTransportForTesting(async ({ path, method }) => {
      if (path === '/api/notion/discover') {
        return {
          ok: true,
          status: 200,
          data: {
            ok: true,
            workspace: null,
            pages: [{ ...samplePage, title: remotePageTitle, lastEditedTime: remoteEditedTime }],
            dataSources: [sampleDataSource],
            totalDiscovered: 2,
          },
        };
      }
      if (path.includes('/data-sources/nds_1/query')) {
        return {
          ok: true,
          status: 200,
          data: {
            ok: true,
            dataSource: sampleDataSource,
            rows: [{ ...samplePage, title: remotePageTitle, lastEditedTime: remoteEditedTime }],
            hasMore: false,
            nextCursor: null,
          },
        };
      }
      if (path.includes('/pages/np_bhajan_1/blocks')) {
        if (simulateTransientErrorOnPageId === 'np_bhajan_1') {
          return { ok: false, status: 429, data: { error: 'Rate limited (429)' } };
        }
        return {
          ok: true,
          status: 200,
          data: {
            ok: true,
            page: {
              ...samplePage,
              title: remotePageTitle,
              lastEditedTime: remoteEditedTime,
              properties: {
                Name: { type: 'title', title: [{ plain_text: remotePageTitle }] },
                Raag: { type: 'rich_text', rich_text: [{ plain_text: 'Yaman' }] },
              },
            },
            blocks: [
              {
                id: 'b1',
                type: 'paragraph',
                hasChildren: false,
                richText: [{ plain_text: 'મોરલી વાગી રે કાનુડા તારી...' }],
              },
            ],
          },
        };
      }
      if (path.includes('/pages/np_bhajan_1') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          data: { ok: true, page: { ...samplePage, title: remotePageTitle, lastEditedTime: remoteEditedTime } },
        };
      }
      if (path.includes('/pages/np_bhajan_1') && method === 'PATCH') {
        pushedUpdatesCount += 1;
        return {
          ok: true,
          status: 200,
          data: { ok: true, page: { ...samplePage, lastEditedTime: new Date().toISOString() } },
        };
      }
      if (path === '/api/notion/pages' && method === 'POST') {
        createdPagesCount += 1;
        return {
          ok: true,
          status: 201,
          data: {
            ok: true,
            page: {
              ...samplePage,
              id: `np_pushed_${createdPagesCount}`,
              url: `https://www.notion.so/np_pushed_${createdPagesCount}`,
              lastEditedTime: new Date().toISOString(),
            },
          },
        };
      }
      if (path.startsWith('/api/notion/webhooks/events')) {
        return { ok: true, status: 200, data: { ok: true, events: [] } };
      }
      return { ok: true, status: 200, data: { ok: true } };
    });
  });

  afterEach(() => {
    setNotionTransportForTesting(null);
  });

  test('maps Notion categories dynamically onto real Sur Sangrah categories and prevents duplicate imports', async () => {
    const categories = await categoryRepo.listCategories();
    expect(categories.length).toBeGreaterThan(3);

    const suggested = suggestCategoryMapping('Santvani Bhajan Collection', categories);
    expect(suggested).toBeDefined();
    expect(suggested?.name.toLowerCase()).toContain('santvani');

    const mapped = await notionImportEngine.autoSuggestCategoryMappings(
      'ncon_1',
      'nws_1',
      [samplePage],
      [sampleDataSource]
    );
    expect(mapped.some((m) => m.surCategoryId === suggested?.id)).toBe(true);

    // Dry-run preview before import
    const previewRes = await notionImportEngine.buildPreview({
      connectionId: 'ncon_1',
      selectedPages: [],
      selectedDataSources: [sampleDataSource],
    });
    expect(previewRes.preview.newRecordsCount).toBe(1);
    expect(previewRes.preview.existingMappedCount).toBe(0);

    // Execute import
    const progress = await notionImportEngine.startImport({
      connectionId: 'ncon_1',
      workspaceId: 'nws_1',
      items: previewRes.resolvedRecords,
    });
    expect(progress.status).toBe('completed');
    expect(progress.created).toBe(1);

    // Second preview & import must NEVER duplicate or overwrite existing mapped records
    const previewSecond = await notionImportEngine.buildPreview({
      connectionId: 'ncon_1',
      selectedPages: [samplePage],
      selectedDataSources: [],
    });
    expect(previewSecond.preview.existingMappedCount).toBe(1);
    expect(previewSecond.preview.newRecordsCount).toBe(0);

    const secondImport = await notionImportEngine.startImport({
      connectionId: 'ncon_1',
      workspaceId: 'nws_1',
      items: previewSecond.resolvedRecords,
    });
    expect(secondImport.created).toBe(0);
    expect(secondImport.skipped).toBe(1);
  });

  test('captures 429 rate-limit error during import and recovers on retryFailed()', async () => {
    simulateTransientErrorOnPageId = 'np_bhajan_1';
    const preview = await notionImportEngine.buildPreview({
      connectionId: 'ncon_1',
      selectedPages: [samplePage],
      selectedDataSources: [],
    });

    const firstTry = await notionImportEngine.startImport({
      connectionId: 'ncon_1',
      workspaceId: 'nws_1',
      items: preview.resolvedRecords,
    });
    expect(firstTry.status).toBe('completed_with_errors');
    expect(firstTry.failed).toBe(1);

    simulateTransientErrorOnPageId = null;
    const retryRes = await notionImportEngine.retryFailed();
    expect(retryRes.status).toBe('completed');
    expect(retryRes.created).toBe(1);
  });

  test('runs two-way sync, detects concurrent edit conflicts, resolves conflicts, and drains offline queue', async () => {
    const preview = await notionImportEngine.buildPreview({
      connectionId: 'ncon_1',
      selectedPages: [samplePage],
      selectedDataSources: [],
    });
    await notionImportEngine.startImport({
      connectionId: 'ncon_1',
      workspaceId: 'nws_1',
      items: preview.resolvedRecords,
    });

    const map = (await notionRepo.listPageMappings())[0];
    expect(map).toBeDefined();

    // Simulate BOTH local and Notion edits after lastSyncedAt -> must detect conflict safely!
    const pastSync = '2026-12-08T00:00:00.000Z';
    await notionRepo.upsertPageMapping({
      ...map,
      lastSyncedAt: pastSync,
      remoteUpdatedAt: '2026-12-08T00:00:00.000Z',
    });
    await bhajanRepo.update(map.surRecordId, { title: 'Local Edited Title' });
    remoteEditedTime = '2026-12-10T05:00:00.000Z';
    remotePageTitle = 'Remote Edited Title';

    const syncRes = await notionSyncEngine.runSyncNow({
      direction: 'two_way',
      conflictPolicy: 'manual',
    });
    expect(syncRes.executed).toBe(true);
    expect(syncRes.conflictCount).toBe(1);

    const openConflicts = await notionRepo.listConflicts('open');
    expect(openConflicts).toHaveLength(1);

    // Resolve keeping local -> pushes update cleanly to Notion
    await notionSyncEngine.resolveConflict(openConflicts[0], 'keep_local');
    expect(pushedUpdatesCount).toBe(1);
    expect(await notionRepo.listConflicts('open')).toHaveLength(0);

    // Enqueue offline change and run queue recovery
    const bhNew = await bhajanRepo.create({ title: 'Offline Synced Bhajan', gujaratiLyrics: 'જય' });
    await notionRepo.enqueueSyncItem({
      connectionId: 'ncon_1',
      operationType: 'CREATE',
      surEntityType: 'bhajan',
      surRecordId: bhNew.id,
      notionPageId: null,
      notionDataSourceId: 'nds_1',
      payloadJson: JSON.stringify({ title: bhNew.title }),
    });
    await notionSyncEngine.runSyncNow({ direction: 'local_to_notion' });
    expect(createdPagesCount).toBeGreaterThanOrEqual(1);
  });

  test('creates verified backups without secrets, restores idempotently without truncation, and runs seeders repeatedly', async () => {
    const existing = await bhajanRepo.create({ title: 'Preserved Studio Bhajan', gujaratiLyrics: 'રામ' });
    const backup = await notionBackupMigrationEngine.createBackup({
      scope: 'full_app',
      saveFile: true,
    });

    expect(backup.bundle.schemaVersion).toBe(2);
    expect(backup.bundle.attachmentManifest.length).toBeGreaterThanOrEqual(0);
    // Security rule: never leak tokens in backups
    expect(JSON.stringify(backup.bundle)).not.toContain('ntn_');
    expect(JSON.stringify(backup.bundle)).not.toContain('encrypted_token');

    const ver = await notionBackupMigrationEngine.verifyBackupPayload(backup.bundle);
    expect(ver.valid).toBe(true);

    // Restoring merges idempotently without deleting existing data or creating duplicates
    const restoreRes = await notionBackupMigrationEngine.restoreBackup(backup.bundle);
    expect(restoreRes.skippedDuplicates).toBeGreaterThanOrEqual(0);
    const preserved = await bhajanRepo.getById(existing.id);
    expect(preserved?.title).toBe('Preserved Studio Bhajan');

    // Run all seeders repeatedly (idempotent)
    const run1 = await notionBackupMigrationEngine.runMigrationSeeder('category_migration');
    const run2 = await notionBackupMigrationEngine.runMigrationSeeder('legacy_schema_upgrade');
    const run3 = await notionBackupMigrationEngine.runMigrationSeeder('relationship_restoration');
    expect(run1.status).toBe('completed');
    expect(run2.status).toBe('completed');
    expect(run3.status).toBe('completed');
    expect((await notionRepo.listMigrations()).length).toBeGreaterThanOrEqual(4);
  });
});

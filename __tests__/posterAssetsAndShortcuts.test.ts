jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  NativeModules: {},
  TurboModuleRegistry: { get: () => null },
  UIManager: { getViewManagerConfig: () => null },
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
    delete() {}
  },
}));
jest.mock('expo-auth-session', () => ({
  makeRedirectUri: () => 'sursangrah://redirect',
  exchangeCodeAsync: jest.fn(),
}));
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));
jest.mock('expo-background-task', () => ({
  registerTaskAsync: jest.fn(async () => undefined),
  BackgroundTaskStatus: { Available: 1 },
}));
jest.mock('expo-task-manager', () => ({
  defineTask: jest.fn(),
  isTaskRegisteredAsync: jest.fn(async () => false),
}));

import { getDatabase, setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, resetDatabaseInitFlag } from '@/db/migrations';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { posterAssetRepo } from '@/db/repositories/posterAssetRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { trashRepo } from '@/db/repositories/trashRepo';
import {
  AI_ENGINE_OPTIONS,
  applyAiEnhancementToExistingLayers,
  buildThemedPosterPreset,
  generateAiGujaratiPosterCopy,
  generatePosterBackdropWithAi,
} from '@/services/posterAiService';
import { DEFAULT_DRIVE_STRUCTURE } from '@/config/appConfig';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

describe('Poster Assets, Shortcuts Migration v9 & Multi-Model AI Studio', () => {
  beforeEach(async () => {
    resetDatabaseInitFlag();
    const adapter = await createSqlJsTestAdapter();
    setDatabaseAdapter(adapter);
    await initializeDatabase();
  });

  test('Migration v9 seeds starter devotional poster assets and Hindi Songs Library items', async () => {
    const assets = await posterAssetRepo.listAssets();
    expect(assets.length).toBeGreaterThanOrEqual(5);
    expect(assets.some((a) => a.assetCategory === 'calligraphy')).toBe(true);
    expect(assets.some((a) => a.assetCategory === 'social')).toBe(true);
    expect(assets.some((a) => a.assetCategory === 'frame')).toBe(true);

    const songs = await bhajanRepo.list({ entryType: 'song' });
    expect(songs.length).toBeGreaterThanOrEqual(2);
    expect(songs.some((s) => s.title.includes('मन तड़पत') || s.alternateTitle.includes('Man Tadpat'))).toBe(true);
  });

  test('Seeded Quick Studio Access includes combined Bhajan / Santvani, Songs Library, Saakhi & Tuner', async () => {
    const settings = await settingsRepo.getSettings();
    const order = JSON.parse(settings.shortcutOrderJson) as string[];
    expect(order).toContain('bhajan_library');
    expect(order).toContain('songs_library');
    expect(order).toContain('saakhi_master');
    expect(order).toContain('harmonium_tuner');
    expect(order).not.toContain('santvani_library');
    expect(DEFAULT_DRIVE_STRUCTURE.posters.assets).toBe('Poster Assets');
  });

  test('PosterAsset CRUD queues Google Drive upload in posters.assets and integrates with Master Trash', async () => {
    const created = await posterAssetRepo.createAsset({
      name: 'Ramapir Golden Toran',
      assetCategory: 'clipart',
      mimeType: 'image/png',
      fileName: 'toran.png',
      fileSizeBytes: 24500,
      localPath: '/tmp/docs/poster_assets/toran.png',
    });

    const db = await getDatabase();
    const syncOp = await db.getFirstAsync<{ operation_type: string; target_folder_key: string }>(
      `SELECT operation_type, target_folder_key FROM sync_operations WHERE entity_type = 'poster_asset' AND entity_id = ?`,
      [created.id]
    );
    expect(syncOp?.operation_type).toBe('UPLOAD_MEDIA');
    expect(syncOp?.target_folder_key).toBe('posters.assets');

    await posterAssetRepo.softDelete(created.id);
    expect((await posterAssetRepo.listAssets()).some((a) => a.id === created.id)).toBe(false);

    const trashItems = await trashRepo.listAll();
    expect(trashItems.some((t) => t.entityType === 'poster_asset' && t.id === created.id)).toBe(true);

    await trashRepo.restoreItem('poster_asset', created.id);
    expect((await posterAssetRepo.listAssets()).some((a) => a.id === created.id)).toBe(true);
  });

  test('Multi-model AI Poster Service generates backdrops, Gujarati copy & enhances existing posters preserving photos/logos', async () => {
    expect(AI_ENGINE_OPTIONS.map((e) => e.id)).toEqual(
      expect.arrayContaining(['inhouse', 'chatgpt', 'gemini', 'custom_endpoint', 'canva'])
    );

    const baseFields = {
      artistName: 'Kirtidan Gadhvi',
      programTitle: 'Bhajan Sandhya',
      eventDate: '2026-12-20',
      gujaratiDate: '',
      dayName: '',
      venue: 'Rajkot',
      address: 'Gujarat',
      startTime: '21:00',
      jyotPragatyaTime: '20:30',
      santvaniStartTime: '21:15',
      guestNames: '',
      contactNumber: '+91 99999 00000',
      socialHandle: '@sur_sangrah',
    };

    const built = buildThemedPosterPreset({
      presetId: 'bhajan_sandhya',
      fields: baseFields,
      artistPhotoUri: 'file:///artist-cutout.png',
      artistLogoUri: 'file:///artist-logo.png',
    });

    const aiBackdrop = await generatePosterBackdropWithAi({
      presetId: 'ramapir_santvani',
      fields: built.updatedFields,
      engine: 'inhouse',
      moodId: 'emerald_peacock',
    });
    expect(aiBackdrop.imageUri.startsWith('data:image/svg+xml;utf8,')).toBe(true);
    expect(aiBackdrop.gradient).toEqual(['#064E3B', '#1E3A8A']);

    const copy = await generateAiGujaratiPosterCopy({
      presetId: 'ramapir_santvani',
      fields: built.updatedFields,
      engine: 'inhouse',
    });
    expect(copy.programTitle).toContain('રામાપીર');

    const enhanced = applyAiEnhancementToExistingLayers(built.layers, {
      presetId: 'ramapir_santvani',
      moodId: 'emerald_peacock',
      backdropUri: aiBackdrop.imageUri,
      copy,
      harmonizeColors: true,
    });

    // Must preserve both user photos (Artist Portrait + Artist Own Logo)
    expect(enhanced.layers.some((l) => l.imageUri === 'file:///artist-cutout.png')).toBe(true);
    expect(enhanced.layers.some((l) => l.imageUri === 'file:///artist-logo.png' && l.isLogoLayer)).toBe(true);
    // Must insert new AI backdrop and update program title
    expect(enhanced.layers.some((l) => l.name === 'AI Devotional Backdrop' && l.imageUri === aiBackdrop.imageUri)).toBe(
      true
    );
    expect(enhanced.layers.some((l) => l.name.toLowerCase().includes('main title') && l.text === copy.programTitle)).toBe(
      true
    );
  });
});

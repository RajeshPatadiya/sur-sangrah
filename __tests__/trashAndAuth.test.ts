const mockConstantsState = {
  executionEnvironment: 'storeClient',
  appOwnership: 'expo',
};

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  NativeModules: {},
  TurboModuleRegistry: { get: () => null },
  UIManager: { getViewManagerConfig: () => null },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: mockConstantsState,
  ExecutionEnvironment: {
    Bare: 'bare',
    Standalone: 'standalone',
    StoreClient: 'storeClient',
  },
}));
jest.mock('expo-auth-session', () => ({
  makeRedirectUri: ({ scheme }: { scheme?: string } = {}) => `${scheme || 'exp'}://127.0.0.1:8081`,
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
    exists = false;
    delete() {}
  },
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

import { setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, resetDatabaseInitFlag } from '@/db/migrations';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { trashRepo } from '@/db/repositories/trashRepo';
import { APP_CONFIG } from '@/config/appConfig';
import {
  getGoogleOAuthRuntimeConfig,
  getReversedGoogleClientScheme,
} from '@/services/googleDriveAuth';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

describe('Master Trash Bin & Google Drive OAuth Runtime Guard', () => {
  beforeEach(async () => {
    resetDatabaseInitFlag();
    const adapter = await createSqlJsTestAdapter();
    setDatabaseAdapter(adapter);
    await initializeDatabase();
  });

  test('Soft delete moves items to Master Trash Bin, supports Restore, and permanently deletes only from Trash', async () => {
    const bhajan = await bhajanRepo.create({
      entryType: 'bhajan',
      title: 'Prabhatiya Test',
      gujaratiLyrics: 'જાગને જાદવા',
    });
    const book = await pdfRepo.createBook({
      title: 'Santvani Granth',
      fileName: 'granth.pdf',
      fileSizeBytes: 1024,
      localPath: 'file:///tmp/granth.pdf',
    });

    await trashRepo.moveToTrash('bhajan', bhajan.id);
    await trashRepo.moveToTrash('pdf_book', book.id);

    expect(await bhajanRepo.getById(bhajan.id)).toBeNull();
    expect(await pdfRepo.getById(book.id)).toBeNull();
    expect(await trashRepo.getCount()).toBe(2);

    const trashed = await trashRepo.listAll('all');
    expect(trashed.map((t) => t.id)).toEqual(expect.arrayContaining([bhajan.id, book.id]));

    // Restore Bhajan -> returns to active library
    await trashRepo.restoreItem('bhajan', bhajan.id);
    expect((await bhajanRepo.getById(bhajan.id))?.title).toBe('Prabhatiya Test');
    expect(await trashRepo.getCount()).toBe(1);

    // Permanently delete PDF book -> erased completely
    await trashRepo.permanentlyDeleteItem('pdf_book', book.id);
    expect(await trashRepo.getCount()).toBe(0);
    expect(await pdfRepo.getById(book.id)).toBeNull();
  });

  test('Derives reversed client scheme and blocks raw exp:// OAuth in Expo Go', () => {
    expect(getReversedGoogleClientScheme('12345-abc.apps.googleusercontent.com')).toBe(
      'com.googleusercontent.apps.12345-abc'
    );

    const mutableOauth = APP_CONFIG.oauth as { iosClientId: string };
    const prevIos = mutableOauth.iosClientId;
    mutableOauth.iosClientId = '99999-xyz.apps.googleusercontent.com';

    // Expo Go blocks exp:// redirect
    mockConstantsState.executionEnvironment = 'storeClient';
    mockConstantsState.appOwnership = 'expo';
    const expoGoCfg = getGoogleOAuthRuntimeConfig();
    expect(expoGoCfg.canUseBrowserOAuth).toBe(false);
    expect(expoGoCfg.blockReason).toContain('Expo Go');

    // Standalone / Dev build uses Google reversed client ID redirect
    mockConstantsState.executionEnvironment = 'standalone';
    mockConstantsState.appOwnership = 'standalone';
    const nativeCfg = getGoogleOAuthRuntimeConfig();
    expect(nativeCfg.canUseBrowserOAuth).toBe(true);
    expect(nativeCfg.redirectUri).toBe('com.googleusercontent.apps.99999-xyz:/oauth2redirect/google');

    mutableOauth.iosClientId = prevIos;
  });
});

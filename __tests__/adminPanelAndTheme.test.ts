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
jest.mock('expo-audio', () => ({
  AudioModule: {},
  setAudioModeAsync: jest.fn(async () => undefined),
  requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
  createAudioPlayer: jest.fn(() => ({
    play: jest.fn(),
    pause: jest.fn(),
    replace: jest.fn(),
    seekTo: jest.fn(async () => undefined),
    setPlaybackRate: jest.fn(),
    setActiveForLockScreen: jest.fn(),
    clearLockScreenControls: jest.fn(),
    addListener: jest.fn(),
    loop: false,
    volume: 1,
    playing: false,
    duration: 120,
    currentTime: 0,
  })),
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

import { setAudioModeAsync } from 'expo-audio';
import { setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, LATEST_SCHEMA_VERSION, resetDatabaseInitFlag } from '@/db/migrations';
import { DEFAULT_ADMIN_DEVELOPER_CONFIG, parseAdminDeveloperConfig, settingsRepo } from '@/db/repositories/settingsRepo';
import { audioPlayerService } from '@/services/audioPlayerService';
import { ADMIN_CUSTOM_THEME_PRESETS, buildThemeColors } from '@/theme/tokens';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

describe('Migration v10 Defaults, Background Audio & Admin Custom Theme', () => {
  beforeEach(async () => {
    resetDatabaseInitFlag();
    const adapter = await createSqlJsTestAdapter();
    setDatabaseAdapter(adapter);
    await initializeDatabase();
  });

  test('Migration v10 enables global keepScreenAwake & backgroundAudioEnabled by default', async () => {
    expect(LATEST_SCHEMA_VERSION).toBeGreaterThanOrEqual(10);
    const settings = await settingsRepo.getSettings();
    expect(settings.keepScreenAwake).toBe(true);
    expect(settings.backgroundAudioEnabled).toBe(true);
    expect(JSON.parse(settings.developerConfigJson || '{}')).toMatchObject({
      enabledIntegrations: { googleDrive: true, notion: true, centralCloud: true },
      featureFlags: { enableLiveMicTuner: true, enableBackgroundAudio: true },
    });

    await settingsRepo.updateSettings({ keepScreenAwake: false, backgroundAudioEnabled: false });
    const updated = await settingsRepo.getSettings();
    expect(updated.keepScreenAwake).toBe(false);
    expect(updated.backgroundAudioEnabled).toBe(false);
  });

  test('buildThemeColors applies Admin custom Light/Dark hex overrides & ignores malformed hex', () => {
    const preset = ADMIN_CUSTOM_THEME_PRESETS[1];
    const light = buildThemeColors(false, 'saffron', {
      light: { background: '#FAFAFA', primary: '#123456', gold: 'invalid-color' },
    });
    expect(light.background).toBe('#FAFAFA');
    expect(light.primary).toBe('#123456');
    expect(light.gold).toBe('#F59E0B');

    const dark = buildThemeColors(true, 'saffron', preset.overrides);
    expect(dark.background).toBe('#061A14');
    expect(dark.primary).toBe('#34D399');
  });

  test('audioPlayerService toggles background playback mode and configures audio session', async () => {
    await audioPlayerService.setBackgroundAudioEnabled(false);
    expect(audioPlayerService.getSnapshot().backgroundAudioEnabled).toBe(false);
    expect(setAudioModeAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({ shouldPlayInBackground: false, playsInSilentMode: true })
    );

    await audioPlayerService.setBackgroundAudioEnabled(true);
    expect(audioPlayerService.getSnapshot().backgroundAudioEnabled).toBe(true);
    expect(setAudioModeAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({ shouldPlayInBackground: true, playsInSilentMode: true })
    );
  });

  test('DEFAULT_ADMIN_DEVELOPER_CONFIG & parseAdminDeveloperConfig safely recover from empty or partial JSON', () => {
    expect(DEFAULT_ADMIN_DEVELOPER_CONFIG.dataSourceModes.posters).toContain('Poster Assets');
    expect(Object.keys(DEFAULT_ADMIN_DEVELOPER_CONFIG.enabledIntegrations)).toEqual(
      expect.arrayContaining(['googleDrive', 'notion', 'centralCloud', 'mongodb', 'mysql', 'postgres', 'openai', 'gemini'])
    );

    const fromEmpty = parseAdminDeveloperConfig('{}');
    expect(fromEmpty.dataSourceModes.bhajans).toBeTruthy();
    expect(fromEmpty.enabledIntegrations.googleDrive).toBe(true);
    expect(fromEmpty.featureFlags.enableKeepScreenAwake).toBe(true);

    const fromPartial = parseAdminDeveloperConfig(JSON.stringify({ enabledIntegrations: { openai: false } }));
    expect(fromPartial.enabledIntegrations.openai).toBe(false);
    expect(fromPartial.enabledIntegrations.gemini).toBe(true);
    expect(fromPartial.dataSourceModes.raags).toBeTruthy();
  });
});

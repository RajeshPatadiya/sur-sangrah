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
    exists = false;
    delete() {}
  },
}));
jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(),
  setAudioModeAsync: jest.fn(),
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
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ granted: false })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: false })),
  scheduleNotificationAsync: jest.fn(async () => 'notif-1'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  SchedulableTriggerInputTypes: { DATE: 'date', DAILY: 'daily', TIME_INTERVAL: 'timeInterval' },
}));

import { setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, resetDatabaseInitFlag } from '@/db/migrations';
import {
  describeDaysUntilEvent,
  eventRepo,
  formatLocalYmd,
} from '@/db/repositories/eventRepo';
import { trashRepo } from '@/db/repositories/trashRepo';
import { synthesizeHarmoniumNoteWavBytes } from '@/services/tanpuraSynth';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

describe('Harmonium Sur Reference & Event Bookings Calendar', () => {
  beforeEach(async () => {
    resetDatabaseInitFlag();
    const adapter = await createSqlJsTestAdapter();
    setDatabaseAdapter(adapter);
    await initializeDatabase();
  });

  test('Synthesizes valid 16-bit PCM WAV buffers for Harmonium reference tones', () => {
    const wav = synthesizeHarmoniumNoteWavBytes(1, 4, 0.5, 22050); // C# / Kali 1
    expect(String.fromCharCode(wav[0], wav[1], wav[2], wav[3])).toBe('RIFF');
    expect(String.fromCharCode(wav[8], wav[9], wav[10], wav[11])).toBe('WAVE');
    expect(wav.byteLength).toBe(44 + 11025 * 2);
  });

  test('Manages event bookings, urgent upcoming highlights, and Master Trash recovery', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowYmd = formatLocalYmd(tomorrow);

    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 12);
    const laterYmd = formatLocalYmd(nextWeek);

    const laterEv = await eventRepo.save({
      title: 'Distant Concert',
      eventDate: laterYmd,
      eventTime: '19:30',
      venue: 'Rajkot',
      status: 'confirmed',
      reminderEnabled: false,
    });
    const urgentEv = await eventRepo.save({
      title: 'Santvani Mahotsav',
      eventDate: tomorrowYmd,
      eventTime: '21:00',
      venue: 'Junagadh',
      organizerName: 'Haribhai',
      status: 'booked',
      reminderEnabled: false,
    });

    const countdown = describeDaysUntilEvent(tomorrowYmd);
    expect(countdown.label).toBe('TOMORROW');
    expect(countdown.isUrgent).toBe(true);

    const highlight = await eventRepo.getUpcomingHighlight(30);
    expect(highlight.nextEvent?.id).toBe(urgentEv.id);
    expect(highlight.urgentCount).toBe(1);
    expect(highlight.upcomingEvents).toHaveLength(2);

    // Move urgent event to Master Trash Bin, then restore it
    await eventRepo.softDelete(urgentEv.id);
    expect((await eventRepo.getUpcomingHighlight(30)).nextEvent?.id).toBe(laterEv.id);
    expect(await trashRepo.getCount()).toBe(1);

    await trashRepo.restoreItem('event_booking', urgentEv.id);
    expect((await eventRepo.getUpcomingHighlight(30)).nextEvent?.id).toBe(urgentEv.id);
  });
});

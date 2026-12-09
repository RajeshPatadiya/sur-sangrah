jest.mock('react-native', () => ({
  Platform: { OS: 'web' },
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
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ granted: false })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: false })),
  scheduleNotificationAsync: jest.fn(async () => 'notif-1'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  SchedulableTriggerInputTypes: { DATE: 'date', DAILY: 'daily', TIME_INTERVAL: 'timeInterval' },
}));
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => {
      store.set(k, v);
    }),
    deleteItemAsync: jest.fn(async (k: string) => {
      store.delete(k);
    }),
  };
});

import { setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, resetDatabaseInitFlag } from '@/db/migrations';
import { EXTENDED_RAAG_CATALOG } from '@/db/raagCatalog';
import { raagRepo } from '@/db/repositories/raagRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import {
  detectPitchFromPcm,
  estimateBpmFromOnsets,
  estimateBpmFromPcm,
  matchAudioSignatureToLibrary,
} from '@/services/audioAiAnalyzer';
import { getContextualAiSuggestions } from '@/services/aiSuggestionService';
import { getGujaratiPanchangForYmd, getMonthFestivalsAndHolidays } from '@/services/gujaratiPanchang';
import { buildDevotionalPrompt, buildThemedPosterPreset } from '@/services/posterAiService';
import { formatClockRange, formatClockTime } from '@/utils/format';
import { handleApiRequest } from '../worker/router';
import { resetWorkerSchemaFlag } from '../worker/schema';
import type { D1DatabaseLike, D1PreparedStatementLike, WorkerEnv } from '../worker/types';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

jest.setTimeout(30000);

async function createD1TestDb(): Promise<D1DatabaseLike> {
  const adapter = await createSqlJsTestAdapter();
  const makeStmt = (sql: string, bound: unknown[] = []): D1PreparedStatementLike => ({
    bind: (...values: unknown[]) => makeStmt(sql, values),
    first: async <T = Record<string, unknown>>() => {
      const clean = bound.map((v) => (v === undefined ? null : (v as string | number | null)));
      return adapter.getFirstAsync<T>(sql, clean);
    },
    all: async <T = Record<string, unknown>>() => {
      const clean = bound.map((v) => (v === undefined ? null : (v as string | number | null)));
      return { results: await adapter.getAllAsync<T>(sql, clean) };
    },
    run: async () => {
      const clean = bound.map((v) => (v === undefined ? null : (v as string | number | null)));
      const trimmed = sql.trim().toUpperCase();
      if (trimmed.startsWith('CREATE ') || trimmed.startsWith('PRAGMA ')) {
        await adapter.execAsync(sql);
        return { success: true, meta: { changes: 0 } };
      }
      const res = await adapter.runAsync(sql, clean);
      return { success: true, meta: { changes: res.changes } };
    },
  });
  return {
    prepare: (q: string) => makeStmt(q),
    batch: async (stmts) => Promise.all(stmts.map((s) => s.run())),
  };
}

describe('Panchang Calendar, 8-Prahar Raags, AI Audio DSP, Admin Self-Login & Poster Studio', () => {
  beforeEach(async () => {
    resetWorkerSchemaFlag();
    resetDatabaseInitFlag();
    setDatabaseAdapter(await createSqlJsTestAdapter());
    await initializeDatabase();
  });

  test('Gujarati Panchang computes Vikram Samvat, Tithi, Nakshatra, Vaar & Makar Sankranti', () => {
    const uttarayan = getGujaratiPanchangForYmd('2026-01-14');
    expect(uttarayan.vikramSamvat).toBeGreaterThanOrEqual(2082);
    expect(uttarayan.gujaratiMonth).toBeTruthy();
    expect(uttarayan.nakshatraGuj).toBeTruthy();
    expect(uttarayan.festivals.some((f) => f.includes('ઉત્તરાયણ'))).toBe(true);

    const anyDay = getGujaratiPanchangForYmd('2026-12-09');
    expect(anyDay.tithiNumber).toBeGreaterThanOrEqual(1);
    expect(anyDay.tithiNumber).toBeLessThanOrEqual(30);
    expect(anyDay.fullGujaratiLabel).toContain('વિ.સં.');
  });

  test('Extended 8-Prahar Raag catalog populates 10+ Raags per Prahar including Yaman & Bhopali', async () => {
    expect(EXTENDED_RAAG_CATALOG.length).toBeGreaterThanOrEqual(88);
    const prahars = await raagRepo.listPrahars();
    expect(prahars.length).toBe(8);

    const allRaags = await raagRepo.listRaags();
    expect(allRaags.some((r) => r.name.includes('Yaman'))).toBe(true);
    expect(allRaags.some((r) => r.name.includes('Bhopali'))).toBe(true);

    for (const p of prahars) {
      const count = allRaags.filter((r) => r.praharId === p.id).length;
      expect(count).toBeGreaterThanOrEqual(10);
    }
  });

  test('AI YIN Pitch, Tempo BPM, Song Match & Contextual Suggestions', async () => {
    const sampleRate = 44100;
    const len = 4096;
    const sineA4 = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      sineA4[i] = 0.6 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
    }
    const pitchA4 = detectPitchFromPcm(sineA4, sampleRate, 'C');
    expect(pitchA4).not.toBeNull();
    expect(pitchA4!.noteName).toBe('A4');
    expect(Math.abs(pitchA4!.frequencyHz - 440)).toBeLessThan(2);

    const sineCSharp = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      sineCSharp[i] = 0.6 * Math.sin((2 * Math.PI * 277.18 * i) / sampleRate);
    }
    const pitchCs = detectPitchFromPcm(sineCSharp, sampleRate, 'C#');
    expect(pitchCs?.pitchClass).toBe('C#');
    expect(pitchCs?.swaraRelativeToSa).toContain('Sa');

    // Beat pulse @ 120 BPM (every 0.5s)
    const beatLen = sampleRate * 4;
    const pulses = new Float32Array(beatLen);
    for (let s = 0; s < beatLen; s++) {
      const mod = s % (sampleRate / 2);
      pulses[s] = mod < 600 ? 0.8 : 0.01;
    }
    const bpmEst = estimateBpmFromPcm(pulses, sampleRate);
    expect(bpmEst.bpm).toBeGreaterThanOrEqual(116);
    expect(bpmEst.bpm).toBeLessThanOrEqual(124);
    expect(estimateBpmFromOnsets([0, 500, 1000, 1500])).toBe(120);

    const match = await matchAudioSignatureToLibrary({
      dominantPitchClass: 'C',
      averageHz: 261.63,
      estimatedBpm: 92,
      bpmConfidence: 0.8,
      durationSeconds: 12,
      swaraHistogram: { C: 10, E: 7, G: 8, B: 6 },
      transcriptHint: 'પાયો જી',
    });
    expect(match.matchedSongs.length).toBeGreaterThan(0);
    expect(`${match.matchedSongs[0].title} ${match.matchedSongs[0].bhajan?.gujaratiLyrics || ''}`).toMatch(/પાયો જી|पायो जी/);

    const suggestions = await getContextualAiSuggestions({ module: 'bhajan_library' });
    expect(suggestions.recommendedBhajans.length).toBeGreaterThan(0);
    expect(suggestions.recommendedRaags.length).toBeGreaterThanOrEqual(10);
  });

  test('Admin allowAdminSelfLogin toggle restricts end-user login while keeping /admin-portal open', async () => {
    const db = await createD1TestDb();
    const env: WorkerEnv = {
      DB: db,
      ADMIN_BOOTSTRAP_EMAIL: 'admin@test.example',
      ADMIN_BOOTSTRAP_USERNAME: 'adminmaster',
      ADMIN_BOOTSTRAP_PASSWORD: 'StrongAdminPass99',
      AUTH_TOKEN_SECRET: 'test-secret-minimum-thirty-two-characters',
    };

    const call = async (path: string, method = 'GET', body?: unknown, token?: string) => {
      const res = await handleApiRequest(
        new Request(`https://sur-sangrah.test${path}`, {
          method,
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        }),
        env
      );
      return { status: res.status, data: (await res.json()) as Record<string, unknown> };
    };

    const adminLogin = await call('/api/auth/login', 'POST', {
      identifier: 'adminmaster',
      password: 'StrongAdminPass99',
      source: 'admin_portal',
    });
    expect(adminLogin.status).toBe(200);
    const adminToken = String(adminLogin.data.token);

    // Disable Admin self-login in End-User App
    const upd = await call('/api/admin/settings', 'PUT', { allowAdminSelfLogin: false }, adminToken);
    expect(upd.status).toBe(200);

    // End-user app login for Admin is blocked cleanly with 403
    const endUserTry = await call('/api/auth/login', 'POST', {
      identifier: 'adminmaster',
      password: 'StrongAdminPass99',
      source: 'end_user_app',
    });
    expect(endUserTry.status).toBe(403);

    // Dedicated Admin Portal login still succeeds
    const portalTry = await call('/api/auth/login', 'POST', {
      identifier: 'adminmaster',
      password: 'StrongAdminPass99',
      source: 'admin_portal',
    });
    expect(portalTry.status).toBe(200);
  });

  test('Poster Studio builds devotional 33 Jyot & Shradhanjali layer presets with Face Glow & Tithi', () => {
    const preset = buildThemedPosterPreset({
      presetId: 'thirty_three_jyot',
      fields: {
        artistName: 'Rajesh Artist',
        programTitle: 'શ્રી ૩૩ જ્યોત પાઠ',
        eventDate: '2026-12-09',
        gujaratiDate: '',
        dayName: '',
        venue: 'સંત આશ્રમ',
        address: 'રાજકોટ',
        startTime: '20:00',
        jyotPragatyaTime: '19:30',
        santvaniStartTime: '21:00',
        guestNames: '',
        contactNumber: '9999999999',
        socialHandle: '@sursangrah',
      },
      artistPhotoUri: 'file:///artist.png',
      artistLogoUri: 'file:///logo.png',
    });

    expect(preset.layers.some((l) => l.cropMode === 'cutout_glow' && (l.faceGlowRadius ?? 0) > 0)).toBe(true);
    expect(preset.layers.some((l) => l.isLogoLayer)).toBe(true);
    expect(preset.updatedFields.gujaratiDate.length).toBeGreaterThan(2);

    const prompt = buildDevotionalPrompt('ramapir_santvani', preset.updatedFields);
    expect(prompt).toContain('Ramapir Santvani');
  });

  test('Global 12h/24h time formatter, hidden shortcuts persistence, and month festivals/holidays work cleanly', async () => {
    expect(formatClockTime('00:00', '12h')).toBe('12:00 AM');
    expect(formatClockTime('21:30', '12h')).toBe('9:30 PM');
    expect(formatClockTime('21:30', '24h')).toBe('21:30');
    expect(formatClockRange('00:00', '03:00', '12h')).toBe('12:00 AM–3:00 AM');

    const decItems = getMonthFestivalsAndHolidays(2026, 11);
    expect(decItems.some((item) => item.kind === 'holiday' && item.day === 25)).toBe(true);
    expect(decItems.some((item) => item.kind === 'festival')).toBe(true);

    await settingsRepo.updateSettings({
      timeFormat: '24h',
      hiddenShortcutsJson: JSON.stringify(['recent_activity']),
    });
    const updated = await settingsRepo.getSettings();
    expect(updated.timeFormat).toBe('24h');
    expect(updated.hiddenShortcutsJson).toContain('recent_activity');
  });
});

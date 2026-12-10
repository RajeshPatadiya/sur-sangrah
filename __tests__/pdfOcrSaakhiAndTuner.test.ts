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
  createAudioPlayer: jest.fn(() => ({
    play: jest.fn(),
    pause: jest.fn(),
    replace: jest.fn(),
    seekTo: jest.fn(async () => undefined),
    setPlaybackRate: jest.fn(),
    addListener: jest.fn(),
    loop: false,
    volume: 1,
    playing: false,
    duration: 120,
    currentTime: 0,
  })),
  setAudioModeAsync: jest.fn(async () => undefined),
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

import { setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, resetDatabaseInitFlag } from '@/db/migrations';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { saakhiRepo } from '@/db/repositories/saakhiRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { trashRepo } from '@/db/repositories/trashRepo';
import { audioPlayerService } from '@/services/audioPlayerService';
import {
  analyzeFrequencyAgainstHarmonium,
  computeEqualTemperamentHz,
  computeHarmoniumReedTable,
  detectHarmoniumTunerFromPcm,
} from '@/services/harmoniumTunerEngine';
import {
  formatExtractedPdfExport,
  parseExtractedPdfTextToBhajans,
} from '@/services/pdfBhajanSplitter';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

describe('PDF OCR Bhajan Splitter, Master Saakhi Module & Harmonium Tuner', () => {
  beforeEach(async () => {
    resetDatabaseInitFlag();
    const adapter = await createSqlJsTestAdapter();
    setDatabaseAdapter(adapter);
    await initializeDatabase();
  });

  test('Separates PDF text into individual Bhajans with opening Saakhi/Doha and exports multi-format files', () => {
    const samplePages = [
      {
        pageNumber: 12,
        ocrUsed: false,
        text: [
          '૧. મારો હેલો સાંભળો રામાપીર',
          'રાગ: ભૈરવી',
          'તાલ: ભજની',
          'સાખી:',
          'સમરણ કરું શ્રી રામદેવનું, રણુજાના રાય;',
          'ભક્તોના ભય ભાંગવા, વહેલા કરજો સહાય.',
          'ટેક:',
          'મારો હેલો સાંભળો રામાપીર,',
          'હે જી મેં તો અરજ કરી છે અપાર...',
          '',
          '૨. વૈષ્ણવ જન તો તેને રે કહીએ',
          'કવિ: નરસિંહ મહેતા',
          'રાગ: દેશ',
          'ટેક: વૈષ્ણવ જન તો તેને રે કહીએ,',
          'જે પીડ પરાઈ જાણે રે.',
        ].join('\n'),
      },
    ];

    const detected = parseExtractedPdfTextToBhajans(samplePages, 'Santvani Sangrah');
    expect(detected.length).toBeGreaterThanOrEqual(2);
    expect(detected[0].pageNumber).toBe(12);
    expect(detected[0].title).toContain('મારો હેલો');
    expect(detected[0].saakhiDoha).toContain('સમરણ કરું શ્રી રામદેવનું');
    expect(detected[0].lyrics).toContain('અરજ કરી છે અપાર');
    expect(detected[0].raagName).toContain('ભૈરવી');

    expect(detected[1].poetWriter).toContain('નરસિંહ મહેતા');

    const md = formatExtractedPdfExport(samplePages, 'Santvani Sangrah', 'md');
    const json = formatExtractedPdfExport(samplePages, 'Santvani Sangrah', 'json');
    const csv = formatExtractedPdfExport(samplePages, 'Santvani Sangrah', 'csv');
    expect(md.fileName).toBe('santvani_sangrah_extracted.md');
    expect(md.content).toContain('## Page 12');
    expect(json.mimeType).toBe('application/json');
    expect(JSON.parse(json.content).detectedBhajans.length).toBeGreaterThanOrEqual(2);
    expect(csv.content).toContain('Page,OCR Used,Extracted Text');
  });

  test('Migration v8 supports Master Saakhi/Doha/Chhaand CRUD, Bhajan Saakhi linking & Trash restore', async () => {
    const initialSaakhis = await saakhiRepo.list();
    expect(initialSaakhis.length).toBeGreaterThanOrEqual(4);

    const createdSaakhi = await saakhiRepo.create({
      verseType: 'chhaand',
      title: 'શ્રી ગુરુ વંદના છંદ',
      contentGujarati: 'વંદન કરું સદગુરુ ચરણમાં, સુખ શાંતિ દાતા...',
      poetWriter: 'Parampara',
      raagName: 'Yaman',
    });
    expect(createdSaakhi.verseType).toBe('chhaand');

    const linkedBhajan = await bhajanRepo.create({
      title: 'ગુરુ બિન જ્ઞાન ન હોય',
      entryType: 'santvani',
      saakhiDoha: createdSaakhi.contentGujarati,
      linkedSaakhiId: createdSaakhi.id,
      gujaratiLyrics: 'ગુરુ બિન જ્ઞાન ન હોય મનવા...',
    });

    const fetchedBhajan = await bhajanRepo.getById(linkedBhajan.id);
    expect(fetchedBhajan?.saakhiDoha).toBe(createdSaakhi.contentGujarati);
    expect(fetchedBhajan?.linkedSaakhiId).toBe(createdSaakhi.id);

    await trashRepo.moveToTrash('saakhi_item', createdSaakhi.id);
    expect((await saakhiRepo.list()).some((s) => s.id === createdSaakhi.id)).toBe(false);

    await trashRepo.restoreItem('saakhi_item', createdSaakhi.id);
    expect((await saakhiRepo.list()).some((s) => s.id === createdSaakhi.id)).toBe(true);
  });

  test('Harmonium Tuner adapts cleanly across base reference frequencies (432/440/444 Hz) and Just Shruti mode', async () => {
    await settingsRepo.updateSettings({ tunerReferenceHz: 432 });
    const updatedSettings = await settingsRepo.getSettings();
    expect(updatedSettings.tunerReferenceHz).toBe(432);

    expect(computeEqualTemperamentHz(69, 432)).toBeCloseTo(432, 2);
    expect(computeEqualTemperamentHz(69, 444)).toBeCloseTo(444, 2);

    const inTune432 = analyzeFrequencyAgainstHarmonium(432, 0, 432, 'equal_12tet');
    expect(inTune432?.westernNote).toBe('A');
    expect(inTune432?.centsOff).toBe(0);
    expect(inTune432?.status).toBe('in_tune');

    // Relative to 440 Hz, a 432 Hz tone is ~32 cents flat!
    const flatVs440 = analyzeFrequencyAgainstHarmonium(432, 0, 440, 'equal_12tet');
    expect(flatVs440?.status).toBe('flat');
    expect(flatVs440?.centsOff).toBeLessThan(-25);

    const reedTableShruti = computeHarmoniumReedTable(0, 4, 440, 'just_shruti');
    const pa = reedTableShruti.find((r) => r.swaraShort === 'Pa')!;
    const sa = reedTableShruti[0];
    expect(pa.targetHz / sa.targetHz).toBeCloseTo(1.5, 4);

    // PCM pitch detection verifies end-to-end signal frequency tracking at A4 = 432 Hz
    const sampleRate = 16000;
    const len = 4096;
    const buf = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      buf[i] = 0.6 * Math.sin((2 * Math.PI * 432 * i) / sampleRate);
    }
    const pcmReading = detectHarmoniumTunerFromPcm(buf, sampleRate, 9, 432, 'equal_12tet');
    expect(pcmReading).not.toBeNull();
    expect(pcmReading?.westernNote).toBe('A');
    expect(Math.abs(pcmReading?.centsOff ?? 99)).toBeLessThanOrEqual(3);
  });

  test('Audio player service supports queue, speed, loop, shuffle and skip controls', async () => {
    const tracks = [
      { id: 't1', title: 'Track 1', localPath: 'file:///a.mp3', mimeType: 'audio/mpeg', durationSeconds: 180 },
      { id: 't2', title: 'Track 2', localPath: 'file:///b.mp3', mimeType: 'audio/mpeg', durationSeconds: 200 },
    ] as never[];

    await audioPlayerService.playTrack(tracks[0], tracks);
    expect(audioPlayerService.getSnapshot().queue.length).toBe(2);
    expect(audioPlayerService.getSnapshot().currentIndex).toBe(0);

    audioPlayerService.setPlaybackRate(1.5);
    expect(audioPlayerService.getSnapshot().playbackRate).toBe(1.5);

    expect(audioPlayerService.toggleLoopMode()).toBe('one');
    expect(audioPlayerService.toggleLoopMode()).toBe('all');
    expect(audioPlayerService.toggleShuffle()).toBe(true);

    await audioPlayerService.skipBy(10);
    expect(audioPlayerService.getSnapshot().positionSeconds).toBe(10);

    await audioPlayerService.previousTrack();
    expect(audioPlayerService.getSnapshot().positionSeconds).toBe(0);

    await audioPlayerService.nextTrack();
    expect(audioPlayerService.getSnapshot().currentTrack?.id).toBe('t2');
    expect(audioPlayerService.getSnapshot().currentIndex).toBe(1);
  });
});

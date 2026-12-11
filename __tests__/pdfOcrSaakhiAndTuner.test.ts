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
    uri: string;
    exists = true;
    size = 1024;
    constructor(uri = '') {
      this.uri = String(uri);
    }
    delete() {}
    async text() {
      const fs = require('fs');
      const path = require('path');
      const clean = this.uri.replace(/^file:\/\//, '');
      return fs.readFileSync(path.resolve(clean), 'utf8');
    }
  },
}));
jest.mock('expo-asset', () => ({
  Asset: {
    fromModule: (modId: unknown) => {
      const path = require('path');
      const target =
        typeof modId === 'string' && modId.includes('worker')
          ? path.resolve(__dirname, '../assets/pdfjs/pdf.worker.min.txt')
          : path.resolve(__dirname, '../assets/pdfjs/pdf.min.txt');
      return {
        uri: target,
        localUri: target,
        downloadAsync: async () => undefined,
      };
    },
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

  test('PDF Book Reader HTML runs cleanly in WebView VM without structuredClone and validates PDF bytes', async () => {
    const fs = require('fs');
    const path = require('path');
    const vm = require('vm');
    jest.doMock('../../../assets/pdfjs/pdf.worker.min.txt', () => 'pdf-worker-mock', { virtual: true });
    jest.doMock('../../../assets/pdfjs/pdf.min.txt', () => 'pdf-main-mock', { virtual: true });

    const workerSrc = fs.readFileSync(path.resolve(__dirname, '../assets/pdfjs/pdf.worker.min.txt'), 'utf8');
    const mainSrc = fs.readFileSync(path.resolve(__dirname, '../assets/pdfjs/pdf.min.txt'), 'utf8');

    const { getPdfBookViewerHtml } = require('@/components/pdf/pdfBookHtml') as typeof import('@/components/pdf/pdfBookHtml');
    // Load via real file paths (Asset mock selects worker vs main by module path/mock)
    expect(workerSrc.length).toBeGreaterThan(100000);
    expect(mainSrc.length).toBeGreaterThan(100000);

    const emitted: Record<string, unknown>[] = [];
    const makeEl = () => ({
      classList: {
        _set: new Set<string>(),
        add(c: string) { this._set.add(c); },
        remove(c: string) { this._set.delete(c); },
        toggle(c: string, force?: boolean) {
          if (force) this._set.add(c);
          else this._set.delete(c);
        },
      },
      style: {} as Record<string, string>,
      textContent: '',
      width: 0,
      height: 0,
      offsetWidth: 100,
      getContext: () => ({
        drawImage: () => undefined,
        save: () => undefined,
        restore: () => undefined,
        scale: () => undefined,
        translate: () => undefined,
        transform: () => undefined,
        setTransform: () => undefined,
        clearRect: () => undefined,
        fillRect: () => undefined,
      }),
      addEventListener: () => undefined,
      closest: () => null,
    });

    const elements = new Map<string, ReturnType<typeof makeEl>>();
    const getEl = (id: string) => {
      if (!elements.has(id)) elements.set(id, makeEl());
      return elements.get(id)!;
    };

    const listeners: Record<string, ((...a: unknown[]) => void)[]> = {};
    const ctx: Record<string, unknown> = {
      ReactNativeWebView: {
        postMessage: (raw: string) => {
          emitted.push(JSON.parse(raw) as Record<string, unknown>);
        },
      },
      document: {
        currentScript: null,
        body: { classList: makeEl().classList },
        head: { appendChild: () => undefined },
        getElementById: getEl,
        createElement: makeEl,
        addEventListener: (k: string, fn: (...a: unknown[]) => void) => {
          listeners[k] = listeners[k] || [];
          listeners[k].push(fn);
        },
      },
      navigator: { userAgent: 'AndroidWebView' },
      innerWidth: 412,
      innerHeight: 892,
      devicePixelRatio: 2,
      atob: (b64: string) => Buffer.from(b64, 'base64').toString('binary'),
      btoa: (bin: string) => Buffer.from(bin, 'binary').toString('base64'),
      addEventListener: () => undefined,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      URL,
      TextDecoder,
      TextEncoder,
      Uint8Array,
      ArrayBuffer,
      Promise,
      Blob,
      MessageChannel,
      console,
      // Deliberately omit structuredClone to test polyfill on older iOS/Android WebViews
      Worker: function () {
        throw new Error('Fake worker fallback must be used instead of Web Worker');
      },
    };
    ctx.window = ctx;
    ctx.self = ctx;
    ctx.globalThis = ctx;

    // Extract inline scripts from HTML (using real worker + main scripts)
    const html = await getPdfBookViewerHtml(1, 1.0, false);
    expect(html).toContain('window.structuredClone');
    expect(html).toContain('hasPdfMagicHeader');
    expect(html).toContain('window.__pingReady');
    expect(html).toContain('window.__loadPdfFileUrl');

    // Run scripts in VM cleanly
    vm.createContext(ctx);
    const scriptMatches = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g));
    expect(scriptMatches.length).toBeGreaterThanOrEqual(4);

    vm.runInContext(scriptMatches[0][1], ctx); // structuredClone polyfill
    expect(typeof ctx.structuredClone).toBe('function');

    vm.runInContext(workerSrc, ctx);
    vm.runInContext(mainSrc, ctx);
    vm.runInContext(scriptMatches[3][1], ctx);

    expect(emitted.some((m) => m.type === 'ready')).toBe(true);

    // Invalid empty payload reports error cleanly instead of hanging at Opening PDF Book
    (ctx.__startPdfChunks as () => void)();
    (ctx.__finishPdfLoad as (p: number) => void)(1);
    expect(emitted.some((m) => m.type === 'error' && String(m.message).includes('empty'))).toBe(true);

    // Non-PDF bytes report invalid PDF instead of hanging
    (ctx.__startPdfChunks as () => void)();
    (ctx.__pushPdfChunk as (s: string) => void)(Buffer.from('<html>not pdf</html>').toString('base64'));
    (ctx.__finishPdfLoad as (p: number) => void)(1);
    expect(emitted.some((m) => m.type === 'error' && String(m.message).includes('not a valid PDF'))).toBe(true);

    // Valid minimal PDF loads & reports numPages=1
    const minimalPdf = Buffer.from(
      '%PDF-1.0\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 100 100]>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000009 00000 n\n0000000052 00000 n\n0000000101 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n153\n%%EOF'
    );
    (ctx.__startPdfChunks as () => void)();
    (ctx.__pushPdfChunk as (s: string) => void)(minimalPdf.toString('base64'));
    (ctx.__finishPdfLoad as (p: number) => void)(1);

    await new Promise((r) => setTimeout(r, 150));
    expect(emitted.some((m) => m.type === 'loaded' && m.numPages === 1)).toBe(true);
  }, 30000);
});

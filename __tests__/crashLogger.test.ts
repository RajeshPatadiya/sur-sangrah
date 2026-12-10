jest.mock('react-native', () => ({
  Platform: { OS: 'android', Version: 34 },
  Dimensions: { get: () => ({ width: 800, height: 1280, scale: 2 }) },
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: { version: '1.0.0' },
    executionEnvironment: 'standalone',
  },
}));

jest.mock('expo-splash-screen', () => ({
  hideAsync: jest.fn(async () => undefined),
  preventAutoHideAsync: jest.fn(async () => undefined),
}));

const mockDiskStore: Record<string, string> = {};
jest.mock('expo-file-system', () => ({
  Paths: { document: '/mock/docs' },
  File: class {
    private key: string;
    constructor(dir: string, name: string) {
      this.key = `${dir}/${name}`;
    }
    get exists() {
      return Boolean(mockDiskStore[this.key]);
    }
    create() {}
    writeSync(bytes: Uint8Array) {
      mockDiskStore[this.key] = new TextDecoder().decode(bytes);
    }
    async text() {
      return mockDiskStore[this.key] || '[]';
    }
  },
}));

import {
  addCrashBreadcrumb,
  clearCrashReports,
  formatCrashReportText,
  installGlobalCrashHandlers,
  listCrashReports,
  recordCrashReport,
  resetCrashLoggerForTests,
  subscribeFatalCrash,
} from '@/services/crashLogger';

describe('crashLogger global stack trace & tablet reporting', () => {
  beforeEach(async () => {
    resetCrashLoggerForTests();
    await clearCrashReports();
  });

  it('captures stack trace, component stack, tablet metrics, and breadcrumbs to disk', async () => {
    addCrashBreadcrumb('DB Ready');
    addCrashBreadcrumb('Opened Poster Studio');

    const err = new TypeError('Cannot read properties of undefined (reading height)');
    const receivedFatal: string[] = [];
    const unsub = subscribeFatalCrash((e) => receivedFatal.push(e.id));

    const recorded = recordCrashReport({
      error: err,
      source: 'react_render',
      isFatal: true,
      componentStack: '\n    at PosterEditorScreen\n    at RootLayout',
    });
    unsub();

    expect(recorded.name).toBe('TypeError');
    expect(recorded.message).toContain('Cannot read properties of undefined');
    expect(recorded.stack).toContain('TypeError');
    expect(recorded.componentStack).toContain('PosterEditorScreen');
    expect(recorded.device.os).toBe('android');
    expect(recorded.device.isTablet).toBe(true);
    expect(recorded.breadcrumbs.length).toBeGreaterThanOrEqual(2);
    expect(receivedFatal).toEqual([recorded.id]);

    const reportText = formatCrashReportText(recorded);
    expect(reportText).toContain('=== Sur Sangrah Crash Report ===');
    expect(reportText).toContain('Form: Tablet');
    expect(reportText).toContain('--- Stack Trace ---');
    expect(reportText).toContain('--- Component Stack ---');
    expect(reportText).toContain('--- Startup Breadcrumbs ---');

    const listed = await listCrashReports();
    expect(listed.length).toBe(1);
    expect(listed[0].id).toBe(recorded.id);
  });

  it('hooks ErrorUtils global handler when available', async () => {
    let registered: ((err: unknown, isFatal?: boolean) => void) | null = null;
    const g = globalThis as typeof globalThis & {
      ErrorUtils?: {
        getGlobalHandler?: () => ((error: unknown, isFatal?: boolean) => void) | undefined;
        setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
      };
    };
    const prevUtils = g.ErrorUtils;
    g.ErrorUtils = {
      getGlobalHandler: () => undefined,
      setGlobalHandler: (fn) => {
        registered = fn;
      },
    };

    try {
      installGlobalCrashHandlers();
      if (registered) {
        (registered as (err: unknown, isFatal?: boolean) => void)(new Error('Native launch boom'), true);
      }
      const list = await listCrashReports();
      expect(list.some((x) => x.message === 'Native launch boom' && x.source === 'global_js')).toBe(true);
    } finally {
      g.ErrorUtils = prevUtils;
    }
  });

  test('Unwraps chained Error.cause details (e.g. React #520 concurrent error wrapper)', () => {
    const inner = new TypeError("Cannot read properties of undefined (reading 'bhajans')");
    const wrapped = new Error('Minified React error #520', { cause: inner });
    const logged = recordCrashReport({ error: wrapped, source: 'global_js', isFatal: false });
    expect(logged.message).toContain('Caused by: TypeError');
    expect(logged.stack).toContain('Caused By');
  });
});

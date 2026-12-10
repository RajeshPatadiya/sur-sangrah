import { Dimensions, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SplashScreen from 'expo-splash-screen';

export type CrashSource =
  | 'global_js'
  | 'unhandled_rejection'
  | 'react_render'
  | 'startup'
  | 'manual';

export interface CrashDeviceInfo {
  os: string;
  osVersion: string;
  screen: string;
  scale: number;
  isTablet: boolean;
  formFactor: 'desktop' | 'tablet' | 'phone';
  appVersion: string;
  executionEnv: string;
}

export interface CrashReportEntry {
  id: string;
  timestamp: string;
  source: CrashSource;
  isFatal: boolean;
  name: string;
  message: string;
  stack: string;
  componentStack?: string;
  breadcrumbs: string[];
  device: CrashDeviceInfo;
}

const CRASH_STORAGE_KEY = 'sur_sangrah_crash_logs_v1';
const CRASH_FILE_NAME = 'sur_sangrah_crash_logs.json';
const MAX_CRASH_ENTRIES = 30;
const MAX_BREADCRUMBS = 25;

let crashEntriesCache: CrashReportEntry[] = [];
let breadcrumbsBuffer: string[] = [];
let handlersInstalled = false;
let cacheHydrated = false;
const fatalListeners = new Set<(entry: CrashReportEntry) => void>();

export function getCrashDeviceInfo(): CrashDeviceInfo {
  let width = 0;
  let height = 0;
  let scale = 1;
  try {
    const win = Dimensions.get('window');
    width = Math.round(win.width || 0);
    height = Math.round(win.height || 0);
    scale = Number((win.scale || 1).toFixed(2));
  } catch {
    // Ignore early Dimensions read failures
  }
  const minSide = Math.min(width, height);
  const isDesktopWeb = Platform.OS === 'web' && width >= 1024;
  const isTablet = !isDesktopWeb && minSide >= 600;
  const formFactor: CrashDeviceInfo['formFactor'] = isDesktopWeb
    ? 'desktop'
    : isTablet
      ? 'tablet'
      : 'phone';
  return {
    os: Platform.OS,
    osVersion: String(Platform.Version ?? 'unknown'),
    screen: `${width}x${height}`,
    scale,
    isTablet,
    formFactor,
    appVersion: String(Constants.expoConfig?.version || '1.0.0'),
    executionEnv: String(Constants.executionEnvironment || 'standalone'),
  };
}

export function addCrashBreadcrumb(label: string): void {
  const entry = `[${new Date().toISOString().slice(11, 23)}] ${label}`;
  breadcrumbsBuffer = [...breadcrumbsBuffer.slice(-(MAX_BREADCRUMBS - 1)), entry];
}

export function getCrashBreadcrumbs(): string[] {
  return [...breadcrumbsBuffer];
}

function normalizeError(err: unknown): { name: string; message: string; stack: string } {
  if (err instanceof Error) {
    const baseName = err.name || 'Error';
    const baseMsg = err.message || 'Unknown error';
    let stack = err.stack || `${baseName}: ${baseMsg}`;
    const withCause = err as Error & { cause?: unknown };
    let msg = baseMsg;
    if (withCause.cause !== undefined && withCause.cause !== err) {
      const inner = normalizeError(withCause.cause);
      msg = `${baseMsg} | Caused by: ${inner.name}: ${inner.message}`;
      stack = `${stack}\n\n--- Caused By (${inner.name}: ${inner.message}) ---\n${inner.stack}`;
    }
    return {
      name: baseName,
      message: msg,
      stack: stack.slice(0, 8000),
    };
  }
  if (typeof err === 'string') {
    return { name: 'Error', message: err, stack: err.slice(0, 8000) };
  }
  try {
    const serialized = JSON.stringify(err);
    return { name: 'UnknownError', message: serialized, stack: serialized.slice(0, 8000) };
  } catch {
    return { name: 'UnknownError', message: String(err), stack: String(err) };
  }
}

function persistCrashEntriesSync(entries: CrashReportEntry[]): void {
  const payload = JSON.stringify(entries.slice(0, MAX_CRASH_ENTRIES));

  if (Platform.OS === 'web') {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CRASH_STORAGE_KEY, payload);
      }
    } catch {
      // Ignore Web Storage quota errors
    }
    return;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    if (Paths?.document) {
      const file = new File(Paths.document, CRASH_FILE_NAME);
      file.create({ intermediates: true, overwrite: true });
      file.writeSync(new TextEncoder().encode(payload));
    }
  } catch {
    // Fallback gracefully if native FS isn't mounted yet
  }
}

async function readCrashEntriesFromDisk(): Promise<CrashReportEntry[]> {
  if (Platform.OS === 'web') {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(CRASH_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as CrashReportEntry[];
          if (Array.isArray(parsed)) return parsed;
        }
      }
    } catch {
      // Ignore parse errors
    }
    return [];
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    if (Paths?.document) {
      const file = new File(Paths.document, CRASH_FILE_NAME);
      if (file.exists) {
        const raw = await file.text();
        const parsed = JSON.parse(raw) as CrashReportEntry[];
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch {
    // Ignore disk read errors
  }
  return [];
}

export function recordCrashReport(params: {
  error: unknown;
  source: CrashSource;
  isFatal?: boolean;
  componentStack?: string;
}): CrashReportEntry {
  const norm = normalizeError(params.error);
  const entry: CrashReportEntry = {
    id: `crash_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    source: params.source,
    isFatal: Boolean(params.isFatal),
    name: norm.name,
    message: norm.message,
    stack: norm.stack,
    componentStack: params.componentStack ? params.componentStack.slice(0, 4000) : undefined,
    breadcrumbs: getCrashBreadcrumbs(),
    device: getCrashDeviceInfo(),
  };

  crashEntriesCache = [entry, ...crashEntriesCache].slice(0, MAX_CRASH_ENTRIES);
  persistCrashEntriesSync(crashEntriesCache);

  if (entry.isFatal) {
    SplashScreen.hideAsync().catch(() => undefined);
    fatalListeners.forEach((cb) => {
      try {
        cb(entry);
      } catch {
        // Never allow listener errors to mask crash reporting
      }
    });
  }

  return entry;
}

export async function listCrashReports(): Promise<CrashReportEntry[]> {
  if (!cacheHydrated) {
    cacheHydrated = true;
    const onDisk = await readCrashEntriesFromDisk();
    if (onDisk.length > 0) {
      const seen = new Set(crashEntriesCache.map((c) => c.id));
      crashEntriesCache = [
        ...crashEntriesCache,
        ...onDisk.filter((d) => !seen.has(d.id)),
      ]
        .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
        .slice(0, MAX_CRASH_ENTRIES);
    }
  }
  return [...crashEntriesCache];
}

export async function clearCrashReports(): Promise<void> {
  crashEntriesCache = [];
  cacheHydrated = true;
  persistCrashEntriesSync([]);
}

export function formatCrashReportText(entry: CrashReportEntry): string {
  const formLabel =
    entry.device.formFactor === 'desktop'
      ? 'Desktop / Laptop'
      : entry.device.isTablet
        ? 'Tablet'
        : 'Phone';
  const lines = [
    `=== Sur Sangrah Crash Report ===`,
    `Time: ${entry.timestamp}`,
    `Source: ${entry.source} (fatal=${entry.isFatal})`,
    `Device: ${entry.device.os} ${entry.device.osVersion} | Screen: ${entry.device.screen} (${entry.device.scale}x) | Form: ${formLabel}`,
    `App Version: ${entry.device.appVersion} | Env: ${entry.device.executionEnv}`,
    `Error: ${entry.name}: ${entry.message}`,
    ``,
    `--- Stack Trace ---`,
    entry.stack || '(no stack trace)',
  ];
  if (entry.componentStack) {
    lines.push('', '--- Component Stack ---', entry.componentStack);
  }
  if (entry.breadcrumbs.length > 0) {
    lines.push('', '--- Startup Breadcrumbs ---', ...entry.breadcrumbs);
  }
  return lines.join('\n');
}

export function subscribeFatalCrash(listener: (entry: CrashReportEntry) => void): () => void {
  fatalListeners.add(listener);
  return () => {
    fatalListeners.delete(listener);
  };
}

/**
 * Registers global JS error + unhandled Promise rejection handlers before route mounting
 * so Android phone & tablet release APKs record full stack traces instead of closing silently.
 */
export function installGlobalCrashHandlers(): void {
  if (handlersInstalled) return;
  handlersInstalled = true;
  addCrashBreadcrumb('Global crash handler installed');

  const g = globalThis as typeof globalThis & {
    ErrorUtils?: {
      getGlobalHandler?: () => ((error: unknown, isFatal?: boolean) => void) | undefined;
      setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
    };
    addEventListener?: (type: string, listener: (event: unknown) => void) => void;
    onunhandledrejection?: ((event: { reason?: unknown }) => void) | null;
  };

  if (Platform.OS !== 'web' && g.ErrorUtils?.setGlobalHandler) {
    const prevHandler = g.ErrorUtils.getGlobalHandler?.();
    g.ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
      // Metro's lazy asyncRequire throws 'Requiring unknown module "..."' internally inside try/catch; never swallow it
      const msg = error instanceof Error ? error.message : String(error ?? '');
      if (msg.includes('Requiring unknown module')) {
        throw error;
      }
      recordCrashReport({
        error,
        source: 'global_js',
        isFatal: isFatal ?? true,
      });
      if (!isFatal && prevHandler) {
        try {
          prevHandler(error, isFatal);
        } catch {
          // Ignore
        }
      }
    });
  }

  if (typeof g.addEventListener === 'function') {
    if (Platform.OS === 'web') {
      try {
        g.addEventListener('error', (event: unknown) => {
          const ev = event as { error?: unknown; message?: string };
          const err = ev?.error ?? ev?.message;
          const msg = err instanceof Error ? err.message : String(err ?? '');
          if (!msg || msg.includes('Requiring unknown module')) return;
          recordCrashReport({
            error: err,
            source: 'global_js',
            isFatal: true,
          });
        });
      } catch {
        // Ignore
      }
    }
    try {
      g.addEventListener('unhandledrejection', (event: unknown) => {
        const reason =
          event && typeof event === 'object' && 'reason' in event
            ? (event as { reason: unknown }).reason
            : event;
        recordCrashReport({
          error: reason,
          source: 'unhandled_rejection',
          isFatal: false,
        });
      });
    } catch {
      // Ignore in runtimes without DOM event target
    }
  } else if ('onunhandledrejection' in g && !g.onunhandledrejection) {
    g.onunhandledrejection = (ev) => {
      recordCrashReport({
        error: ev?.reason,
        source: 'unhandled_rejection',
        isFatal: false,
      });
    };
  }
}

export function resetCrashLoggerForTests(): void {
  crashEntriesCache = [];
  breadcrumbsBuffer = [];
  cacheHydrated = false;
  fatalListeners.clear();
}

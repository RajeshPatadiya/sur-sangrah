jest.mock('react-native', () => {
  const React = require('react');
  const flattenStyle = (s: unknown): Record<string, unknown> | undefined => {
    if (!s) return undefined;
    if (Array.isArray(s)) {
      const merged: Record<string, unknown> = {};
      for (const item of s) {
        const sub = flattenStyle(item);
        if (sub) Object.assign(merged, sub);
      }
      return merged;
    }
    return typeof s === 'object' ? (s as Record<string, unknown>) : undefined;
  };
  const makeComp =
    (tag: string) =>
    ({
      children,
      style,
      contentContainerStyle: _ccs,
      placeholderTextColor: _ptc,
      secureTextEntry: _ste,
      showsHorizontalScrollIndicator: _sh,
      showsVerticalScrollIndicator: _sv,
      numberOfLines: _nol,
      onChangeText: _oct,
      onPress: _op,
      onValueChange: _ovc,
      autoCapitalize: _ac,
      keyboardType: _kt,
      behavior: _bh,
      accessibilityLabel: _al,
      value,
      ...rest
    }: {
      children?: React.ReactNode;
      style?: unknown;
      [k: string]: unknown;
    }) =>
      React.createElement(
        tag,
        {
          ...rest,
          ...(value !== undefined ? { defaultValue: String(value) } : {}),
          style: flattenStyle(style),
        },
        children
      );
  return {
    Platform: { OS: 'web', select: (obj: Record<string, unknown>) => obj.web ?? obj.default },
    StyleSheet: {
      create: <T extends Record<string, unknown>>(s: T) => s,
      flatten: flattenStyle,
      hairlineWidth: 1,
    },
    useWindowDimensions: () => ({ width: 1280, height: 800, scale: 1, fontScale: 1 }),
    View: makeComp('div'),
    Text: makeComp('span'),
    ScrollView: makeComp('div'),
    KeyboardAvoidingView: makeComp('div'),
    Pressable: makeComp('button'),
    TextInput: makeComp('input'),
    Modal: ({ visible, children }: { visible?: boolean; children?: React.ReactNode }) =>
      visible ? React.createElement('div', null, children) : null,
    Switch: makeComp('input'),
    ActivityIndicator: makeComp('span'),
    Alert: { alert: jest.fn() },
  };
});
jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  return {
    SafeAreaView: ({ children }: { children?: React.ReactNode }) => React.createElement('div', null, children),
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});
jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  return {
    Ionicons: ({ name }: { name?: string }) => React.createElement('span', null, name || 'icon'),
  };
});
let mockPathname = '/';
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => mockPathname,
  useLocalSearchParams: () => ({}),
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    executionEnvironment: 'bare',
    appOwnership: null,
    expoConfig: { version: '1.1.0', ios: { buildNumber: '2' }, android: { versionCode: 2 } },
  },
  ExecutionEnvironment: { Bare: 'bare', Standalone: 'standalone', StoreClient: 'storeClient' },
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => require('crypto').randomUUID(),
  digestStringAsync: async (_alg: string, input: string) =>
    require('crypto').createHash('sha256').update(input).digest('hex'),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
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
jest.mock('expo-auth-session', () => ({
  makeRedirectUri: () => 'sursangrah://redirect',
  exchangeCodeAsync: jest.fn(),
}));
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openBrowserAsync: jest.fn(),
}));
jest.mock('expo-file-system', () => ({
  Paths: { document: '/tmp/docs', cache: '/tmp/cache' },
  Directory: class {},
  File: class {
    exists = false;
    delete() {}
  },
}));
jest.mock('react-native-svg', () => {
  const React = require('react');
  const makeSvgComp = (tag: string) => (props: Record<string, unknown>) =>
    React.createElement(tag, props, props.children as React.ReactNode);
  return {
    __esModule: true,
    default: makeSvgComp('svg'),
    Svg: makeSvgComp('svg'),
    Rect: makeSvgComp('rect'),
    Path: makeSvgComp('path'),
  };
});

import React from 'react';
import { AboutDeveloperRevealCard } from '@/components/AboutDeveloperRevealCard';
import { CloudAuthGate } from '@/components/CloudAuthGate';
import AdminPanelBuildsScreen from '@/app/admin-panel/builds';
import PublicAppDownloadScreen from '@/app/download';
import { QrCodeSvg } from '@/components/QrCodeSvg';
import { BuildActionModal } from '@/components/BuildActionModal';
import {
  buildPublicSafeAboutPayload,
  buildUpiPaymentUri,
  DEFAULT_ABOUT_DEVELOPER_CONFIG,
  DEFAULT_IOS_DISTRIBUTION_CONFIG,
} from '@/config/aboutDeveloperConfig';
import { useAuthStore } from '@/stores/useAuthStore';
import { buildReleaseActionUrls, isUnsignedIpaUrl } from '@/utils/appReleaseLinks';
import { handleApiRequest } from '../worker/router';
import { resetWorkerSchemaFlag } from '../worker/schema';
import type { D1DatabaseLike, D1PreparedStatementLike, WorkerEnv } from '../worker/types';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

const { renderToString } = require('react-dom/server') as {
  renderToString: (el: React.ReactElement) => string;
};

async function createD1TestDatabase(): Promise<D1DatabaseLike> {
  const adapter = await createSqlJsTestAdapter();
  const makeStmt = (sql: string, bound: unknown[] = []): D1PreparedStatementLike => ({
    bind: (...values: unknown[]) => makeStmt(sql, values),
    first: async <T = Record<string, unknown>>() => {
      const clean = bound.map((v) => (v === undefined ? null : (v as string | number | null)));
      return adapter.getFirstAsync<T>(sql, clean);
    },
    all: async <T = Record<string, unknown>>() => {
      const clean = bound.map((v) => (v === undefined ? null : (v as string | number | null)));
      const results = await adapter.getAllAsync<T>(sql, clean);
      return { results };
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
    prepare: (query: string) => makeStmt(query, []),
    batch: async (stmts: D1PreparedStatementLike[]) => Promise.all(stmts.map((s) => s.run())),
  };
}

describe('Login Screen Offline Mode Removed, Release Registry & Public /download Page', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    resetWorkerSchemaFlag();
    mockPathname = '/';
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  test('CloudAuthGate removes Offline Local Mode button and allows public /download route', () => {
    const init = useAuthStore.getInitialState();
    const prevInitialized = init.initialized;
    const prevConfigured = init.cloudConfigured;
    const prevUser = init.user;
    init.initialized = true;
    init.cloudConfigured = true;
    init.user = null;
    useAuthStore.setState({ initialized: true, cloudConfigured: true, user: null });

    try {
      mockPathname = '/';
      const loginHtml = renderToString(
        React.createElement(CloudAuthGate, null, React.createElement('span', null, 'Protected App'))
      );
      expect(loginHtml).toContain('Sign In to Central Cloud');
      expect(loginHtml).toContain('Download Android / iOS App');
      expect(loginHtml).not.toContain('Offline Local Mode');

      mockPathname = '/download';
      const downloadBypassHtml = renderToString(
        React.createElement(CloudAuthGate, null, React.createElement(PublicAppDownloadScreen))
      );
      expect(downloadBypassHtml).toContain('Download Sur Sangrah App');
      expect(downloadBypassHtml).not.toContain('Sign In to Central Cloud');
    } finally {
      init.initialized = prevInitialized;
      init.cloudConfigured = prevConfigured;
      init.user = prevUser;
      useAuthStore.setState({ initialized: prevInitialized, cloudConfigured: prevConfigured, user: prevUser });
    }
  });

  test('AdminPanelBuildsScreen renders release hub safely', () => {
    const html = renderToString(React.createElement(AdminPanelBuildsScreen));
    expect(html).toContain('Sur Sangrah Admin Panel');
  });

  test('Worker manages app releases, GitHub release sync, and public APK/IPA redirects', async () => {
    const db = await createD1TestDatabase();
    const env: WorkerEnv = {
      DB: db,
      ADMIN_BOOTSTRAP_EMAIL: 'admin@rel.test',
      ADMIN_BOOTSTRAP_USERNAME: 'adminrel',
      ADMIN_BOOTSTRAP_PASSWORD: 'AdminPassword123',
      AUTH_TOKEN_SECRET: 'release-registry-test-secret-32-chars',
    };

    const callWorker = async (path: string, method = 'GET', token?: string, body?: unknown) => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      return handleApiRequest(
        new Request(`https://sur-sangrah.example${path}`, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        }),
        env
      );
    };

    const loginRes = await callWorker('/api/auth/login', 'POST', undefined, {
      identifier: 'adminrel',
      password: 'AdminPassword123',
    });
    const adminToken = String(((await loginRes.json()) as { token: string }).token);

    // Mock GitHub Releases API response
    globalThis.fetch = jest.fn(async () => {
      return new Response(
        JSON.stringify([
          {
            id: 991,
            tag_name: 'v1.1.0',
            name: 'Sur Sangrah v1.1.0 (Build #2)',
            body: 'Commit: 699721b\n- Cloud Master Drive\n- Admin App Builds hub',
            draft: false,
            html_url: 'https://github.com/RajeshPatadiya/sur-sangrah/releases/tag/v1.1.0',
            published_at: '2026-12-11T08:00:00Z',
            assets: [
              {
                name: 'SurSangrah-v1.1.0-b2-Android.apk',
                browser_download_url: 'https://github.com/RajeshPatadiya/sur-sangrah/releases/download/v1.1.0/SurSangrah-v1.1.0-b2-Android.apk',
              },
              {
                name: 'SurSangrah-v1.1.0-b2-iOS-Signed.ipa',
                browser_download_url: 'https://github.com/RajeshPatadiya/sur-sangrah/releases/download/v1.1.0/SurSangrah-v1.1.0-b2-iOS-Signed.ipa',
              },
            ],
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const syncRes = await callWorker('/api/admin/releases/sync-github', 'POST', adminToken);
    expect(syncRes.status).toBe(200);
    const syncJson = (await syncRes.json()) as {
      syncedCount: number;
      releases: { version: string; buildNumber: number; androidUrl: string; iosUrl: string; isLatest: boolean }[];
    };
    expect(syncJson.syncedCount).toBe(1);
    expect(syncJson.releases[0].version).toBe('1.1.0');
    expect(syncJson.releases[0].buildNumber).toBe(2);
    expect(syncJson.releases[0].isLatest).toBe(true);
    expect(syncJson.releases[0].androidUrl).toContain('SurSangrah-v1.1.0-b2-Android.apk');
    expect(syncJson.releases[0].iosUrl).toContain('SurSangrah-v1.1.0-b2-iOS-Signed.ipa');

    // Public endpoints work without authentication
    const pubList = await callWorker('/api/releases', 'GET');
    expect(pubList.status).toBe(200);
    const pubJson = (await pubList.json()) as {
      latest: { version: string };
      downloadPageUrl: string;
    };
    expect(pubJson.latest.version).toBe('1.1.0');
    expect(pubJson.downloadPageUrl).toBe('https://sur-sangrah.example/download');

    const androidRedirect = await callWorker('/api/releases/latest/android', 'GET');
    expect(androidRedirect.status).toBe(302);
    expect(androidRedirect.headers.get('location')).toContain('SurSangrah-v1.1.0-b2-Android.apk');

    const iosRedirect = await callWorker('/api/releases/latest/ios', 'GET');
    expect(iosRedirect.status).toBe(302);
    expect(iosRedirect.headers.get('location')).toContain('SurSangrah-v1.1.0-b2-iOS-Signed.ipa');

    // Apple OTA manifest.plist for direct Ad-Hoc installation
    const plistRes = await callWorker('/api/releases/latest/ios-manifest.plist', 'GET');
    expect(plistRes.status).toBe(200);
    expect(plistRes.headers.get('content-type')).toContain('application/xml');
    const plistXml = await plistRes.text();
    expect(plistXml).toContain('<string>software-package</string>');
    expect(plistXml).toContain('https://sur-sangrah.example/api/releases/gh_rel_991/ios.ipa');
    expect(plistXml).toContain('<string>com.sursangrah.app</string>');
    expect(plistXml).toContain('<string>1.1.0</string>');

    // Proxied binary streaming for IPA & APK
    globalThis.fetch = jest.fn(async () => {
      return new Response('MOCK_BINARY_PAYLOAD', {
        status: 200,
        headers: { 'Content-Length': '19' },
      });
    }) as typeof fetch;

    const ipaStreamRes = await callWorker('/api/releases/gh_rel_991/ios.ipa', 'GET');
    expect(ipaStreamRes.status).toBe(200);
    expect(ipaStreamRes.headers.get('content-type')).toContain('application/octet-stream');
    expect(await ipaStreamRes.text()).toBe('MOCK_BINARY_PAYLOAD');

    const apkStreamRes = await callWorker('/api/releases/gh_rel_991/android.apk', 'GET');
    expect(apkStreamRes.status).toBe(200);
    expect(apkStreamRes.headers.get('content-type')).toContain('application/vnd.android.package-archive');
    expect(await apkStreamRes.text()).toBe('MOCK_BINARY_PAYLOAD');

    // Public AltStore / SideStore Repo JSON with Admin Developer Info
    const altSrcRes = await callWorker('/api/releases/altstore-source.json', 'GET');
    expect(altSrcRes.status).toBe(200);
    const altSrcJson = (await altSrcRes.json()) as {
      name: string;
      apps: { developerName: string; bundleIdentifier: string; versions: { version: string; downloadURL: string }[] }[];
    };
    expect(altSrcJson.apps[0].developerName).toBe('RAJESH PATADIYA');
    expect(altSrcJson.apps[0].bundleIdentifier).toBe('com.sursangrah.app');
    expect(altSrcJson.apps[0].versions[0].downloadURL).toBe(
      'https://sur-sangrah.example/api/releases/gh_rel_991/ios.ipa'
    );

    // Admin updates Anisette & hides Developer Email -> reflected immediately on /api/releases
    await callWorker('/api/admin/settings', 'PUT', adminToken, {
      developerConfigJson: JSON.stringify({
        aboutApp: {
          ...DEFAULT_ABOUT_DEVELOPER_CONFIG,
          developerName: 'RAJESH PATADIYA STUDIO',
          showDeveloperEmail: false,
        },
        iosDistribution: {
          ...DEFAULT_IOS_DISTRIBUTION_CONFIG,
          anisetteServerUrl: 'https://custom-anisette.example.com',
        },
      }),
    });
    const pubAfter = await callWorker('/api/releases', 'GET');
    const pubAfterJson = (await pubAfter.json()) as {
      aboutApp: { developerName: string; developerEmail: string; donateUpiId: string };
      iosDistribution: { anisetteServerUrl: string };
      altStoreSourceUrl: string;
    };
    expect(pubAfterJson.aboutApp.developerName).toBe('RAJESH PATADIYA STUDIO');
    expect(pubAfterJson.aboutApp.developerEmail).toBe('');
    expect(pubAfterJson.aboutApp.donateUpiId).toBe('7359061343@apl');
    expect(pubAfterJson.iosDistribution.anisetteServerUrl).toBe('https://custom-anisette.example.com');
    expect(pubAfterJson.altStoreSourceUrl).toBe('https://sur-sangrah.example/api/releases/altstore-source.json');

    // Anisette health check blocks private SSRF IPs and probes public HTTPS Anisette servers
    const ssrfRes = await callWorker('/api/releases/anisette-check?url=https%3A%2F%2F192.168.1.10', 'GET');
    expect(ssrfRes.status).toBe(400);

    globalThis.fetch = jest.fn(async () => {
      return new Response('{"X-Apple-I-MD":"abc"}', { status: 200 });
    }) as typeof fetch;
    const aniRes = await callWorker('/api/releases/anisette-check?url=https%3A%2F%2Fani.sidestore.io', 'GET');
    expect(aniRes.status).toBe(200);
    const aniJson = (await aniRes.json()) as { reachable: boolean; status: number };
    expect(aniJson.reachable).toBe(true);
    expect(aniJson.status).toBe(200);
  }, 30000);

  test('BuildActionModal prompts Install or Download with Anisette SideStore, TrollStore & Ad-Hoc OTA options', () => {
    const urls = buildReleaseActionUrls('https://sur-sangrah.patadiya-rajesh2013.workers.dev', {
      id: 'rel_110',
      iosUrl: 'https://github.com/RajeshPatadiya/sur-sangrah/releases/download/v1.1.0/SurSangrah-v1.1.0-b2-iOS-Unsigned.ipa',
      androidUrl: 'https://github.com/RajeshPatadiya/sur-sangrah/releases/download/v1.1.0/SurSangrah-v1.1.0-b2-Android.apk',
    });
    expect(urls.iosManifestUrl).toBe(
      'https://sur-sangrah.patadiya-rajesh2013.workers.dev/api/releases/rel_110/ios-manifest.plist'
    );
    expect(urls.iosItmsInstallUrl).toBe(
      'itms-services://?action=download-manifest&url=https%3A%2F%2Fsur-sangrah.patadiya-rajesh2013.workers.dev%2Fapi%2Freleases%2Frel_110%2Fios-manifest.plist'
    );
    expect(urls.sideStoreInstallUrl).toBe(
      'sidestore://install?url=https%3A%2F%2Fsur-sangrah.patadiya-rajesh2013.workers.dev%2Fapi%2Freleases%2Frel_110%2Fios.ipa'
    );
    expect(urls.trollStoreInstallUrl).toBe(
      'apple-magnifier://install?url=https%3A%2F%2Fsur-sangrah.patadiya-rajesh2013.workers.dev%2Fapi%2Freleases%2Frel_110%2Fios.ipa'
    );
    expect(urls.scarletInstallUrl).toBe(
      'scarlet://install=https%3A%2F%2Fsur-sangrah.patadiya-rajesh2013.workers.dev%2Fapi%2Freleases%2Frel_110%2Fios.ipa'
    );
    expect(isUnsignedIpaUrl(urls.iosRawUrl)).toBe(true);

    const iosModalHtml = renderToString(
      React.createElement(BuildActionModal, {
        visible: true,
        platform: 'ios',
        baseUrl: 'https://sur-sangrah.patadiya-rajesh2013.workers.dev',
        iosDistribution: {
          ...DEFAULT_IOS_DISTRIBUTION_CONFIG,
          anisetteServerUrl: 'https://ani.sidestore.io',
        },
        aboutApp: DEFAULT_ABOUT_DEVELOPER_CONFIG,
        release: {
          id: 'rel_110',
          version: '1.1.0',
          buildNumber: 2,
          tagName: 'v1.1.0',
          commitSha: 'da979a7',
          commitMessage: 'Test release',
          changelog: '',
          androidUrl: 'https://example.com/app.apk',
          iosUrl: 'https://example.com/app-Unsigned.ipa',
          releasePageUrl: 'https://example.com/rel',
          isLatest: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          createdBy: null,
        },
        onClose: () => undefined,
      })
    );
    expect(iosModalHtml).toContain('iOS Build — Install or Download?');
    expect(iosModalHtml).toContain('Install via SideStore (Anisette v3)');
    expect(iosModalHtml).toContain('Install Permanently via TrollStore');
    expect(iosModalHtml).toContain('Permanent iPhone Home Screen App');
    expect(iosModalHtml).toContain('Direct Ad-Hoc / Enterprise OTA');
    expect(iosModalHtml).toContain('Download Raw .ipa File');
    expect(iosModalHtml).toContain('ani.sidestore.io');
    expect(iosModalHtml).toContain('RAJESH PATADIYA');

    const androidModalHtml = renderToString(
      React.createElement(BuildActionModal, {
        visible: true,
        platform: 'android',
        baseUrl: 'https://sur-sangrah.patadiya-rajesh2013.workers.dev',
        release: null,
        onClose: () => undefined,
      })
    );
    expect(androidModalHtml).toContain('Android Build — Install or Download?');
    expect(androidModalHtml).toContain('Install Directly on Android');
    expect(androidModalHtml).toContain('Download .apk File');
  });

  test('About Us screen hides developer info until unlocked and builds valid UPI QR code', () => {
    const aboutHtml = renderToString(
      React.createElement(AboutDeveloperRevealCard, {
        aboutConfigOverride: DEFAULT_ABOUT_DEVELOPER_CONFIG,
        appNameOverride: 'Sur Sangrah',
      })
    );
    expect(aboutHtml).toContain('INSTALLED BUILD');
    expect(aboutHtml).toContain('ABOUT THIS APPLICATION');
    // Hidden until multiple taps on build version
    expect(aboutHtml).not.toContain('7359061343@apl');

    const upi = buildUpiPaymentUri({
      upiId: '7359061343@apl',
      payeeName: 'RAJESH PATADIYA',
      note: 'Support Sur Sangrah',
    });
    expect(upi).toContain('upi://pay?');
    expect(upi).toContain('pa=7359061343%40apl');
    const qrHtml = renderToString(React.createElement(QrCodeSvg, { value: upi, size: 160 }));
    expect(qrHtml).toContain('<svg');
    expect(qrHtml).toContain('<path');

    const redacted = buildPublicSafeAboutPayload(
      JSON.stringify({
        aboutApp: {
          ...DEFAULT_ABOUT_DEVELOPER_CONFIG,
          allowDeveloperInfoReveal: false,
        },
      })
    );
    expect(redacted.aboutApp.developerName).toBe('');
    expect(redacted.aboutApp.developerEmail).toBe('');
    expect(redacted.aboutApp.donateUpiId).toBe('');
  });

  test('+html.tsx preserves Expo SDK 58 headNodes, bodyNodes & ScrollViewStyleReset alongside iOS PWA tags', () => {
    const fs = require('fs');
    const path = require('path');
    const htmlSource = fs.readFileSync(path.resolve(__dirname, '../src/app/+html.tsx'), 'utf8');
    expect(htmlSource).toContain('useServerDocumentContext');
    expect(htmlSource).toContain('{headNodes}');
    expect(htmlSource).toContain('{bodyNodes}');
    expect(htmlSource).toContain('ScrollViewStyleReset');
    expect(htmlSource).toContain('apple-touch-icon');
    expect(htmlSource).toContain('manifest.json');
  });
});

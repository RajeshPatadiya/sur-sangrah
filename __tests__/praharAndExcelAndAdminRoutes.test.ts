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
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/admin-panel/prahar',
  useLocalSearchParams: () => ({}),
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'bare', appOwnership: null },
  ExecutionEnvironment: { Bare: 'bare', Standalone: 'standalone', StoreClient: 'storeClient' },
}));
jest.mock('expo-auth-session', () => ({
  makeRedirectUri: () => 'https://sur-sangrah.example/drive',
  exchangeCodeAsync: jest.fn(),
}));
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openBrowserAsync: jest.fn(),
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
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

import React from 'react';
import { setDatabaseAdapter } from '@/db/client';
import { initializeDatabase, resetDatabaseInitFlag } from '@/db/migrations';
import { raagRepo } from '@/db/repositories/raagRepo';
import { getPraharDetailMeta } from '@/services/praharEngine';
import { seedInitialData } from '@/db/seed';
import { useAuthStore } from '@/stores/useAuthStore';
import { setActiveUserContext } from '@/utils/activeUserContext';
import {
  buildSampleRaagsCsv,
  buildSampleRaagsXlsxBytes,
  parseRaagSpreadsheet,
} from '@/utils/raagSpreadsheet';
import AdminPraharTimetableScreen from '@/app/admin-panel/prahar';
import { handleApiRequest } from '../worker/router';
import { resetWorkerSchemaFlag } from '../worker/schema';
import type { D1DatabaseLike, D1PreparedStatementLike, WorkerEnv } from '../worker/types';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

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

const { renderToString } = require('react-dom/server') as {
  renderToString: (el: React.ReactElement) => string;
};

describe('Admin Prahar Crash Fix, Detailed Prahar Windows, Excel Raag Import & Master Notion Isolation', () => {
  beforeEach(async () => {
    resetDatabaseInitFlag();
    const adapter = await createSqlJsTestAdapter();
    setDatabaseAdapter(adapter);
    await initializeDatabase();
    await seedInitialData(adapter);
    setActiveUserContext({ user: null });
  });

  test('AdminPraharTimetableScreen renders cleanly on mount without SSR/React crash', () => {
    const adminUser = {
      id: 'admin-1',
      email: 'patadiya.rajesh2013@gmail.com',
      username: 'rajeshpatadiya',
      displayName: 'Rajesh Patadiya',
      role: 'admin' as const,
      status: 'approved' as const,
      packageId: 'pkg_lifetime',
      packageName: 'Lifetime',
      planDuration: 'lifetime' as const,
      planExpiresAt: null,
      allowCustomStorage: true,
      customPermissionsJson: null,
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      approvedAt: new Date().toISOString(),
      approvedBy: 'admin-1',
      lastLoginAt: null,
    };
    const initState = useAuthStore.getInitialState();
    const prevInitUser = initState.user;
    initState.user = adminUser;
    useAuthStore.setState({ user: adminUser });

    try {
      const html = renderToString(React.createElement(AdminPraharTimetableScreen));
      expect(html).toContain('8-Prahar Timetable');
      expect(html).toContain('Preview App View');
      expect(html).toContain('Timezone &amp; App Clock Display');
      expect(html).toContain('Drive &amp; Sync');
      expect(html).toContain('SUR ADMIN');
    } finally {
      initState.user = prevInitUser;
      useAuthStore.setState({ user: null });
    }
  });

  test('getPraharDetailMeta classifies Day vs Night Prahars and calculates midnight-wrapping duration', () => {
    const dayMeta = getPraharDetailMeta(
      { startTime24: '06:00', endTime24: '09:00', indexNumber: 1 },
      '12h'
    );
    expect(dayMeta.periodType).toBe('day');
    expect(dayMeta.periodShortLabel).toContain('Day Prahar');
    expect(dayMeta.durationMinutes).toBe(180);
    expect(dayMeta.durationLabel).toBe('3 hrs');
    expect(dayMeta.formattedWindow).toContain('AM');

    const midnightWrap = getPraharDetailMeta(
      { startTime24: '21:00', endTime24: '00:00', indexNumber: 6 },
      '24h'
    );
    expect(midnightWrap.periodType).toBe('night');
    expect(midnightWrap.periodShortLabel).toContain('Night Prahar');
    expect(midnightWrap.durationMinutes).toBe(180);
    expect(midnightWrap.durationLabel).toBe('3 hrs');
    expect(midnightWrap.formattedWindow).toBe('21:00–00:00');
  });

  test('Sample .xlsx and .csv templates round-trip with Unicode & bulk upsert Raags without duplicates', async () => {
    const prahars = await raagRepo.listPrahars();

    const xlsxBytes = await buildSampleRaagsXlsxBytes();
    const parsedXlsx = await parseRaagSpreadsheet(xlsxBytes, 'sample.xlsx', prahars);
    expect(parsedXlsx.format).toBe('xlsx');
    expect(parsedXlsx.errors).toEqual([]);
    expect(parsedXlsx.rows.length).toBe(3);
    expect(parsedXlsx.rows[0].name).toBe('Yaman (Kalyan)');
    expect(parsedXlsx.rows[0].gujaratiName).toBe('યમન (કલ્યાણ)');
    expect(parsedXlsx.rows[0].praharId).toBe('prahar-5');

    const csvBytes = new TextEncoder().encode(buildSampleRaagsCsv());
    const parsedCsv = await parseRaagSpreadsheet(csvBytes, 'sample.csv', prahars);
    expect(parsedCsv.format).toBe('csv');
    expect(parsedCsv.errors).toEqual([]);
    expect(parsedCsv.rows.length).toBe(3);
    expect(parsedCsv.rows[1].name).toBe('Bhairav');
    expect(parsedCsv.rows[1].praharId).toBe('prahar-1');

    // Custom sheet with invalid blank row + new Raag
    const customCsv = new TextEncoder().encode(
      'name,gujaratiName,thaat,praharName\nDarbari Kanada,દરબારી કાનડા,Asavari,Dwitiya Prahar (Night)\n,Missing Name,Bilawal,prahar-1'
    );
    const customParsed = await parseRaagSpreadsheet(customCsv, 'custom.csv', prahars);
    expect(customParsed.rows.length).toBe(1);
    expect(customParsed.rows[0].praharId).toBe('prahar-6');
    expect(customParsed.errors.length).toBe(1);

    const created = await raagRepo.createOrUpdateRaag(customParsed.rows[0]);
    expect(created.name).toBe('Darbari Kanada');
    expect(created.praharId).toBe('prahar-6');
  });

  test('Worker Notion endpoint enforces ?scope=master vs ?scope=personal separation', async () => {
    resetWorkerSchemaFlag();
    const db = await createD1TestDatabase();
    const env: WorkerEnv = {
      DB: db,
      ADMIN_BOOTSTRAP_EMAIL: 'admin@notion-test.local',
      ADMIN_BOOTSTRAP_USERNAME: 'adminnotion',
      ADMIN_BOOTSTRAP_PASSWORD: 'AdminPassword123',
      AUTH_TOKEN_SECRET: 'test-secret-key-for-notion-isolation',
    };

    const callWorker = async (path: string, method = 'GET', token?: string, body?: unknown) => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await handleApiRequest(
        new Request(`https://sur-sangrah.example${path}`, {
          method,
          headers,
          body: body ? JSON.stringify(body) : undefined,
        }),
        env
      );
      return { status: res.status, data: (await res.json()) as Record<string, unknown> };
    };

    // Admin login & seed Master + Personal Notion connection directly in D1
    const adminLogin = await callWorker('/api/auth/login', 'POST', undefined, {
      identifier: 'adminnotion',
      password: 'AdminPassword123',
    });
    expect(adminLogin.status).toBe(200);
    const adminToken = String(adminLogin.data.token);
    const adminUser = adminLogin.data.user as { id: string };

    // Register normal user & approve them
    const regUser = await callWorker('/api/auth/register', 'POST', undefined, {
      email: 'kirtankar@example.com',
      username: 'kirtankar1',
      displayName: 'Kirtan User',
      password: 'User@12345',
    });
    expect(regUser.status).toBe(200);
    const userId = String((regUser.data.user as { id: string }).id);
    await callWorker(`/api/admin/users/${userId}`, 'PATCH', adminToken, { status: 'approved' });
    const userLogin = await callWorker('/api/auth/login', 'POST', undefined, {
      identifier: 'kirtankar1',
      password: 'User@12345',
    });
    const userToken = String(userLogin.data.token);

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO cloud_notion_connections (
          id, user_id, auth_type, workspace_id, workspace_name, owner_label,
          scopes_json, encrypted_token, status, created_at, updated_at
        ) VALUES (?, ?, 'internal', ?, ?, ?, '["read"]', 'enc', 'active', ?, ?)`
      )
      .bind('ncon_master_1', adminUser.id, 'ws_m', 'Master Notion Studio', 'Master Admin • Studio', now, now)
      .run();

    await db
      .prepare(
        `INSERT INTO cloud_notion_connections (
          id, user_id, auth_type, workspace_id, workspace_name, owner_label,
          scopes_json, encrypted_token, status, created_at, updated_at
        ) VALUES (?, ?, 'internal', ?, ?, ?, '["read"]', 'enc', 'active', ?, ?)`
      )
      .bind('ncon_user_1', userId, 'ws_u', 'My Personal Notion', 'Kirtan User', now, now)
      .run();

    // Admin querying scope=master sees ONLY Master Notion
    const masterResp = await callWorker('/api/notion/connections?scope=master', 'GET', adminToken);
    expect(masterResp.status).toBe(200);
    const masterConns = masterResp.data.connections as { id: string }[];
    expect(masterConns.map((c) => c.id)).toEqual(['ncon_master_1']);

    // End user querying scope=master gets 403 Forbidden
    const userMasterDenied = await callWorker('/api/notion/connections?scope=master', 'GET', userToken);
    expect(userMasterDenied.status).toBe(403);

    // End user querying scope=personal sees ONLY their own Personal Notion
    const userPersonal = await callWorker('/api/notion/connections?scope=personal', 'GET', userToken);
    expect(userPersonal.status).toBe(200);
    const userConns = userPersonal.data.connections as { id: string }[];
    expect(userConns.map((c) => c.id)).toEqual(['ncon_user_1']);
  });
});

import type { Client } from '@notionhq/client';
import { signWebhookPayload } from '@notionhq/client';

jest.setTimeout(30000);

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => require('crypto').randomUUID(),
  digestStringAsync: async (_alg: string, input: string) =>
    require('crypto').createHash('sha256').update(input).digest('hex'),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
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
import { notionRepo } from '@/db/repositories/notionRepo';
import { SCHEMA_V1_SQL } from '@/db/schema';
import { notionApiClient, setNotionTransportForTesting } from '@/services/notion/notionApiClient';
import {
  blocksToPlainLyrics,
  extractAttachmentsFromPageAndBlocks,
  notionPageToBhajanInput,
} from '@/services/notion/notionMapper';
import { SECURE_KEY_CLOUD_AUTH_TOKEN } from '@/services/storageBackends/centralCloudAdapter';
import { setSecureItem } from '@/utils/secureStorage';
import { decryptSecret, encryptSecret, signAuthToken } from '../worker/crypto';
import { setNotionClientFactoryForTesting } from '../worker/notion';
import { handleApiRequest } from '../worker/router';
import { resetWorkerSchemaFlag } from '../worker/schema';
import type { NotionBlockNode, NotionPageSummary } from '@/types/notion';
import type { D1DatabaseLike, D1PreparedStatementLike, WorkerEnv } from '../worker/types';
import { createSqlJsTestAdapter } from './helpers/sqlJsAdapter';

function createWorkerD1Adapter(sqlAdapter: Awaited<ReturnType<typeof createSqlJsTestAdapter>>): D1DatabaseLike {
  return {
    prepare(query: string): D1PreparedStatementLike {
      let bound: (string | number | null)[] = [];
      const stmt: D1PreparedStatementLike = {
        bind(...values: unknown[]) {
          bound = values.map((v) => (v === undefined ? null : (v as string | number | null)));
          return stmt;
        },
        async first<T = Record<string, unknown>>() {
          return sqlAdapter.getFirstAsync<T>(query, bound);
        },
        async all<T = Record<string, unknown>>() {
          const results = await sqlAdapter.getAllAsync<T>(query, bound);
          return { results };
        },
        async run() {
          const res = await sqlAdapter.runAsync(query, bound);
          return { success: true, meta: { changes: res.changes } };
        },
      };
      return stmt;
    },
    async batch(statements) {
      const out = [];
      for (const s of statements) {
        out.push(await s.run());
      }
      return out;
    },
  };
}

describe('Notion Official Backend SDK, OAuth, Encryption, Pagination & Recursive Blocks', () => {
  let env: WorkerEnv;
  let ownerToken = '';
  let otherUserToken = '';

  beforeEach(async () => {
    resetDatabaseInitFlag();
    resetWorkerSchemaFlag();
    const sql = await createSqlJsTestAdapter();
    await sql.execAsync(SCHEMA_V1_SQL);
    setDatabaseAdapter(sql);
    await initializeDatabase();

    const db = createWorkerD1Adapter(sql);
    env = {
      DB: db,
      AUTH_TOKEN_SECRET: 'test-super-secret-signing-key-2026',
      ADMIN_BOOTSTRAP_EMAIL: 'patadiya.rajesh2013@gmail.com',
      ADMIN_BOOTSTRAP_USERNAME: 'rajeshpatadiya',
      ADMIN_BOOTSTRAP_PASSWORD: 'TestPassword!123',
      NOTION_CLIENT_ID: 'notion-client-id-123',
      NOTION_CLIENT_SECRET: 'notion-client-secret-xyz',
      NOTION_WEBHOOK_SECRET: 'notion-webhook-secret-999',
    };

    // Bootstrap worker schema + seed two users
    await handleApiRequest(new Request('https://sur.test/api/bootstrap'), env);
    const now = new Date().toISOString();
    await sql.runAsync(
      `INSERT OR IGNORE INTO cloud_users (id, username, email, display_name, password_hash, role, status, package_id, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'hash', 'user', 'approved', 'pkg_full', '', ?, ?)`,
      ['user_owner', 'artist1', 'artist1@test.com', 'Artist One', now, now]
    );
    await sql.runAsync(
      `INSERT OR IGNORE INTO cloud_users (id, username, email, display_name, password_hash, role, status, package_id, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'hash', 'user', 'approved', 'pkg_reader', '', ?, ?)`,
      ['user_other', 'artist2', 'artist2@test.com', 'Artist Two', now, now]
    );

    ownerToken = await signAuthToken({ sub: 'user_owner', role: 'user' }, env.AUTH_TOKEN_SECRET!, 3600);
    otherUserToken = await signAuthToken({ sub: 'user_other', role: 'user' }, env.AUTH_TOKEN_SECRET!, 3600);
    await setSecureItem(SECURE_KEY_CLOUD_AUTH_TOKEN, ownerToken, 'session');

    // Wire notionApiClient transport straight through Worker router
    setNotionTransportForTesting(async ({ path, method, body, headers }) => {
      const req = new Request(`https://sur.test${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const res = await handleApiRequest(req, env);
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    });

    // Inject mocked @notionhq/client covering pagination, multi-source DS, recursive blocks, OAuth
    const mockPages: Record<string, unknown> = {
      pg_santvani_1: {
        object: 'page',
        id: 'pg_santvani_1',
        url: 'https://www.notion.so/pg_santvani_1',
        archived: false,
        created_time: '2026-12-01T08:00:00.000Z',
        last_edited_time: '2026-12-09T10:00:00.000Z',
        icon: { type: 'emoji', emoji: '🪔' },
        parent: { type: 'data_source_id', data_source_id: 'ds_bhajans_1', database_id: 'db_bhajans_1' },
        properties: {
          Name: { type: 'title', title: [{ plain_text: 'રંગ રે પ્રભુજી (Santvani)' }] },
          Raag: { type: 'rich_text', rich_text: [{ plain_text: 'Bhairavi' }] },
          Tags: { type: 'multi_select', multi_select: [{ name: 'Santvani' }, { name: 'Prabhatiya' }] },
        },
      },
      pg_subpage_2: {
        object: 'page',
        id: 'pg_subpage_2',
        url: 'https://www.notion.so/pg_subpage_2',
        archived: false,
        created_time: '2026-12-02T08:00:00.000Z',
        last_edited_time: '2026-12-09T11:00:00.000Z',
        icon: { type: 'emoji', emoji: '📜' },
        parent: { type: 'page_id', page_id: 'pg_santvani_1' },
        properties: {
          title: { type: 'title', title: [{ plain_text: 'Ramapir Aarti Notes' }] },
        },
      },
    };

    const mockDataSource = {
      object: 'data_source',
      id: 'ds_bhajans_1',
      url: 'https://www.notion.so/ds_bhajans_1',
      title: [{ plain_text: 'Santvani & Gujarati Bhajan Master' }],
      icon: { type: 'emoji', emoji: '🎵' },
      parent: { type: 'database_id', database_id: 'db_bhajans_1' },
      last_edited_time: '2026-12-09T12:00:00.000Z',
      properties: {
        Name: { id: 'title', name: 'Name', type: 'title' },
        Raag: { id: 'p_raag', name: 'Raag', type: 'rich_text' },
        Status: { id: 'p_status', name: 'Status', type: 'select', select: { options: [{ name: 'Ready' }] } },
        Date: { id: 'p_date', name: 'Date', type: 'date' },
      },
    };

    const mockClient = {
      users: {
        me: jest.fn(async () => ({
          object: 'user',
          id: 'bot_1',
          name: 'Sur Sangrah Test Bot',
          type: 'bot',
          bot: {
            workspace_id: 'ws_sur_1',
            workspace_name: 'Rajesh Satsang Studio',
            owner: { type: 'user', user: { name: 'Rajesh' } },
          },
        })),
      },
      oauth: {
        token: jest.fn(async ({ code }: { code: string }) => {
          if (code === 'bad_code') throw new Error('Invalid grant');
          return {
            access_token: 'secret_notion_oauth_access_token_xyz',
            refresh_token: 'secret_notion_refresh_token_abc',
            workspace_id: 'ws_oauth_1',
            workspace_name: 'OAuth Studio Workspace',
            workspace_icon: '🎶',
            bot_id: 'bot_oauth_1',
            owner: { type: 'user', user: { name: 'Rajesh Patadiya' } },
          };
        }),
        revoke: jest.fn(async () => ({})),
      },
      search: jest.fn(async ({ start_cursor }: { start_cursor?: string }) => {
        if (!start_cursor) {
          return {
            object: 'list',
            results: [mockDataSource, mockPages.pg_santvani_1],
            has_more: true,
            next_cursor: 'cursor_page_2',
          };
        }
        return {
          object: 'list',
          results: [mockPages.pg_subpage_2],
          has_more: false,
          next_cursor: null,
        };
      }),
      dataSources: {
        retrieve: jest.fn(async () => mockDataSource),
        query: jest.fn(async () => ({
          object: 'list',
          results: [mockPages.pg_santvani_1],
          has_more: false,
          next_cursor: null,
        })),
      },
      pages: {
        retrieve: jest.fn(async ({ page_id }: { page_id: string }) => mockPages[page_id] ?? mockPages.pg_santvani_1),
        create: jest.fn(async ({ parent }: { parent: { data_source_id?: string; page_id?: string } }) => ({
          object: 'page',
          id: 'pg_created_99',
          url: 'https://www.notion.so/pg_created_99',
          archived: false,
          created_time: '2026-12-10T06:00:00.000Z',
          last_edited_time: '2026-12-10T06:00:00.000Z',
          parent: parent.data_source_id
            ? { type: 'data_source_id', data_source_id: parent.data_source_id }
            : { type: 'page_id', page_id: parent.page_id },
          properties: {
            Name: { type: 'title', title: [{ plain_text: 'Created Bhajan Page' }] },
          },
        })),
        update: jest.fn(async ({ page_id, in_trash }: { page_id: string; in_trash?: boolean }) => ({
          ...(mockPages[page_id] as object),
          archived: Boolean(in_trash),
          last_edited_time: '2026-12-10T07:00:00.000Z',
        })),
      },
      blocks: {
        children: {
          list: jest.fn(async ({ block_id }: { block_id: string }) => {
            if (block_id === 'pg_santvani_1') {
              return {
                object: 'list',
                results: [
                  {
                    object: 'block',
                    id: 'blk_h1',
                    type: 'heading_1',
                    has_children: false,
                    heading_1: { rich_text: [{ plain_text: 'પ્રાતઃ સ્મરણ' }] },
                  },
                  {
                    object: 'block',
                    id: 'blk_toggle',
                    type: 'toggle',
                    has_children: true,
                    toggle: { rich_text: [{ plain_text: 'Antara Verses' }] },
                  },
                  {
                    object: 'block',
                    id: 'blk_pdf',
                    type: 'pdf',
                    has_children: false,
                    pdf: {
                      type: 'external',
                      external: { url: 'https://example.com/santvani.pdf' },
                      name: 'santvani.pdf',
                      caption: [],
                    },
                  },
                  {
                    object: 'block',
                    id: 'blk_unsup',
                    type: 'unsupported',
                    has_children: false,
                    unsupported: {},
                  },
                ],
                has_more: false,
                next_cursor: null,
              };
            }
            if (block_id === 'blk_toggle') {
              return {
                object: 'list',
                results: [
                  {
                    object: 'block',
                    id: 'blk_nested_p',
                    type: 'paragraph',
                    has_children: false,
                    paragraph: { rich_text: [{ plain_text: 'રંગ રે પ્રભુજી તારા નામનો...' }] },
                  },
                ],
                has_more: false,
                next_cursor: null,
              };
            }
            return { object: 'list', results: [], has_more: false, next_cursor: null };
          }),
          append: jest.fn(async () => ({ object: 'list', results: [] })),
        },
        update: jest.fn(async ({ block_id }: { block_id: string }) => ({
          object: 'block',
          id: block_id,
          type: 'paragraph',
          has_children: false,
          paragraph: { rich_text: [{ plain_text: 'Edited block text' }] },
        })),
        delete: jest.fn(async () => ({})),
      },
    } as unknown as Client;

    setNotionClientFactoryForTesting(() => mockClient);
  });

  afterEach(() => {
    setNotionClientFactoryForTesting(null);
    setNotionTransportForTesting(null);
  });

  test('encrypts tokens with AES-GCM, connects internal workspace without leaking tokens, and enforces RBAC ownership', async () => {
    const cipher = await encryptSecret('ntn_private_secret_value_12345', env.AUTH_TOKEN_SECRET!);
    expect(cipher).not.toContain('ntn_private_secret_value_12345');
    expect(await decryptSecret(cipher, env.AUTH_TOKEN_SECRET!)).toBe('ntn_private_secret_value_12345');

    const { connection, workspace } = await notionApiClient.connectInternalToken('ntn_secret_demo_token_abc');
    expect(connection.workspaceName).toBe('Rajesh Satsang Studio');
    expect(workspace.apiVersion).toBe('2025-09-03');
    // Connection objects exposed to client must never include encrypted/raw tokens
    expect(JSON.stringify(connection)).not.toContain('ntn_secret_demo_token_abc');

    const listed = await notionApiClient.listConnections(true);
    expect(listed.connections).toHaveLength(1);
    const localConns = await notionRepo.listConnections();
    expect(localConns).toHaveLength(1);

    // Other user cannot access or test user_owner's private connection (403 Forbidden)
    await setSecureItem(SECURE_KEY_CLOUD_AUTH_TOKEN, otherUserToken, 'session');
    await expect(notionApiClient.testConnection(connection.id)).rejects.toThrow(/permission/i);

    // Owner can test & disconnect cleanly without deleting Sur Sangrah data
    await setSecureItem(SECURE_KEY_CLOUD_AUTH_TOKEN, ownerToken, 'session');
    const health = await notionApiClient.testConnection(connection.id);
    expect(health.status).toBe('active');
  });

  test('handles OAuth start + callback token exchange cleanly without putting token in redirect URL', async () => {
    const oauthStart = await notionApiClient.getOAuthStartUrl('https://sur-sangrah.app/settings/integrations/notion');
    expect(oauthStart.authUrl).toContain('https://api.notion.com/v1/oauth/authorize');
    const urlObj = new URL(oauthStart.authUrl);
    const state = urlObj.searchParams.get('state')!;
    expect(state).toBeTruthy();

    const callbackReq = new Request(
      `https://sur.test/api/notion/oauth/callback?code=valid_code_123&state=${encodeURIComponent(state)}`
    );
    const callbackRes = await handleApiRequest(callbackReq, env);
    expect(callbackRes.status).toBe(302);
    const location = callbackRes.headers.get('Location')!;
    expect(location).toContain('notion_connected=1');
    expect(location).toContain('OAuth+Studio+Workspace');
    expect(location).not.toContain('secret_notion_oauth_access_token_xyz');
  });

  test('discovers all pages and data sources across pagination and resolves recursive blocks & attachments', async () => {
    const { connection } = await notionApiClient.connectInternalToken('ntn_token_pagination');
    const disc = await notionApiClient.discover(connection.id);

    expect(disc.dataSources).toHaveLength(1);
    expect(disc.pages).toHaveLength(2);
    expect(disc.totalDiscovered).toBe(3);

    const dsRes = await notionApiClient.queryDataSource({
      connectionId: connection.id,
      dataSourceId: 'ds_bhajans_1',
      fetchAll: true,
    });
    expect(dsRes.rows).toHaveLength(1);
    expect(dsRes.dataSource.supportedViews).toEqual(
      expect.arrayContaining(['table', 'board', 'list', 'gallery', 'calendar', 'timeline'])
    );

    const pageRes = await notionApiClient.getPageWithBlocks(connection.id, 'pg_santvani_1');
    expect(pageRes.blocks).toHaveLength(4);
    expect(pageRes.blocks[1].children?.[0].richText?.[0].plain_text).toBe('રંગ રે પ્રભુજી તારા નામનો...');

    const plainLyrics = blocksToPlainLyrics(pageRes.blocks);
    expect(plainLyrics).toContain('# પ્રાતઃ સ્મરણ');
    expect(plainLyrics).toContain('રંગ રે પ્રભુજી તારા નામનો...');

    const attachments = extractAttachmentsFromPageAndBlocks(pageRes.page, pageRes.blocks);
    expect(attachments).toHaveLength(1);
    expect(attachments[0].kind).toBe('pdf');
    expect(attachments[0].fileName).toBe('santvani.pdf');
  });

  test('verifies Notion webhook signatures with official SDK helper and rejects invalid signatures', async () => {
    const body = JSON.stringify({
      type: 'page.content_updated',
      workspace_id: 'ws_sur_1',
      entity: { id: 'pg_santvani_1', type: 'page' },
      api_version: '2025-09-03',
    });
    const sig = await signWebhookPayload({ body, verificationToken: env.NOTION_WEBHOOK_SECRET! });

    const validRes = await handleApiRequest(
      new Request('https://sur.test/api/notion/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Notion-Signature': sig },
        body,
      }),
      env
    );
    expect(validRes.status).toBe(200);
    const validData = (await validRes.json()) as { verified: boolean };
    expect(validData.verified).toBe(true);

    const invalidRes = await handleApiRequest(
      new Request('https://sur.test/api/notion/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Notion-Signature': 'sha256=deadbeef' },
        body,
      }),
      env
    );
    expect(invalidRes.status).toBe(401);
  });

  test('maps Notion page blocks and properties into Sur Sangrah Bhajan format (Gujarati, Hindi, Saakhi & metadata)', () => {
    const samplePage: NotionPageSummary = {
      id: 'pg_bhajan_fmt_1',
      title: 'મારો હેલો સાંભળો રામાપીર',
      url: 'https://www.notion.so/pg_bhajan_fmt_1',
      parentType: 'workspace' as const,
      parentId: null,
      icon: null,
      coverUrl: null,
      archived: false,
      createdTime: '2026-12-10T09:00:00.000Z',
      lastEditedTime: '2026-12-10T10:00:00.000Z',
      properties: {
        Tags: { type: 'multi_select', multi_select: [{ name: 'Ramapir' }, { name: 'Santvani' }] },
      },
    };
    const sampleBlocks: NotionBlockNode[] = [
      {
        id: 'b1',
        type: 'callout',
        hasChildren: false,
        iconEmoji: '🎵',
        richText: [
          {
            type: 'text',
            plain_text: 'Raag: Bhairavi • Poet: Paramparagat Santvani • Scale: D# / કાળી 2 • Taal: Bhajani',
          },
        ],
      },
      {
        id: 'b2',
        type: 'heading_2',
        hasChildren: false,
        richText: [{ type: 'text', plain_text: 'Saakhi / Doha' }],
      },
      {
        id: 'b3',
        type: 'paragraph',
        hasChildren: false,
        richText: [{ type: 'text', plain_text: 'સમરણ કરું શ્રી રામદેવનું, રણુજાના રાય;' }],
      },
      {
        id: 'b4',
        type: 'heading_2',
        hasChildren: false,
        richText: [{ type: 'text', plain_text: 'Gujarati Lyrics' }],
      },
      {
        id: 'b5',
        type: 'paragraph',
        hasChildren: false,
        richText: [{ type: 'text', plain_text: 'મારો હેલો સાંભળો રામાપીર,' }],
      },
      {
        id: 'b6',
        type: 'paragraph',
        hasChildren: false,
        richText: [{ type: 'text', plain_text: 'હે જી મેં તો અરજ કરી છે અપાર.' }],
      },
      {
        id: 'b7',
        type: 'heading_2',
        hasChildren: false,
        richText: [{ type: 'text', plain_text: 'Hindi Lyrics' }],
      },
      {
        id: 'b8',
        type: 'paragraph',
        hasChildren: false,
        richText: [{ type: 'text', plain_text: 'म्हारो हेलो सांभलो रामापीर।' }],
      },
    ];

    const mapped = notionPageToBhajanInput(samplePage, sampleBlocks, 'cat-santvani');
    expect(mapped.categoryId).toBe('cat-santvani');
    expect(mapped.saakhiDoha).toBe('સમરણ કરું શ્રી રામદેવનું, રણુજાના રાય;');
    expect(mapped.gujaratiLyrics).toBe('મારો હેલો સાંભળો રામાપીર,\nહે જી મેં તો અરજ કરી છે અપાર.');
    expect(mapped.hindiLyrics).toBe('म्हारो हेलो सांभलो रामापीर।');
    expect(mapped.gujaratiLyrics).not.toContain('#');
    expect(mapped.gujaratiLyrics).not.toContain('🎵');
    expect(mapped.raagName).toBe('Bhairavi');
    expect(mapped.poetWriter).toBe('Paramparagat Santvani');
    expect(mapped.scaleSur).toBe('D# / કાળી 2');
    expect(mapped.taal).toBe('Bhajani');
    expect(mapped.tags).toEqual(['Ramapir', 'Santvani']);
  });
});

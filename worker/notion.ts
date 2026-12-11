import {
  Client,
  collectPaginatedAPI,
  isFullBlock,
  isFullDataSource,
  isFullPage,
  verifyWebhookSignature,
} from '@notionhq/client';
import type {
  NotionBlockNode,
  NotionConnection,
  NotionDatabaseViewMode,
  NotionDataSourceSummary,
  NotionPageSummary,
  NotionPropertySchema,
  NotionRichText,
  NotionWorkspace,
} from '../src/types/notion';
import type { CloudUser } from '../src/types/models';
import { decryptSecret, encryptSecret, generateId, signAuthToken, verifyAuthToken } from './crypto';
import type { D1DatabaseLike, WorkerEnv } from './types';

export const NOTION_API_VERSION = '2025-09-03';

export type NotionClientFactory = (accessToken: string) => Client;
let customClientFactory: NotionClientFactory | null = null;

export function setNotionClientFactoryForTesting(factory: NotionClientFactory | null): void {
  customClientFactory = factory;
}

export function createNotionClientForToken(accessToken: string): Client {
  if (customClientFactory) {
    return customClientFactory(accessToken);
  }
  return new Client({
    auth: accessToken,
    notionVersion: NOTION_API_VERSION,
    timeoutMs: 25_000,
    retry: {
      maxRetries: 3,
      initialRetryDelayMs: 600,
      maxRetryDelayMs: 15_000,
    },
  });
}

interface RawNotionConnectionRow {
  id: string;
  user_id: string;
  auth_type: NotionConnection['authType'];
  workspace_id: string;
  workspace_name: string;
  workspace_icon: string | null;
  bot_id: string | null;
  owner_label: string;
  scopes_json: string;
  encrypted_token: string;
  encrypted_refresh_token: string | null;
  status: NotionConnection['status'];
  last_validated_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RawNotionWorkspaceRow {
  id: string;
  connection_id: string;
  workspace_id: string;
  name: string;
  icon: string | null;
  api_version: string;
  page_count: number;
  database_count: number;
  last_discovered_at: string | null;
  updated_at: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Notion-Signature',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sanitizeConnection(row: RawNotionConnectionRow): NotionConnection {
  return {
    id: row.id,
    userId: row.user_id,
    authType: row.auth_type,
    workspaceId: row.workspace_id,
    workspaceName: row.workspace_name,
    workspaceIcon: row.workspace_icon,
    botId: row.bot_id,
    ownerLabel: row.owner_label || '',
    scopes: parseJsonSafe<string[]>(row.scopes_json, []),
    status: row.status,
    lastValidatedAt: row.last_validated_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapWorkspace(row: RawNotionWorkspaceRow): NotionWorkspace {
  return {
    id: row.id,
    connectionId: row.connection_id,
    workspaceId: row.workspace_id,
    name: row.name,
    icon: row.icon,
    apiVersion: row.api_version,
    pageCount: row.page_count,
    databaseCount: row.database_count,
    lastDiscoveredAt: row.last_discovered_at,
    updatedAt: row.updated_at,
  };
}

function normalizeRichText(items: unknown): NotionRichText[] {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    const r = item as {
      plain_text?: string;
      href?: string | null;
      type?: 'text' | 'mention' | 'equation';
      annotations?: NotionRichText['annotations'];
      equation?: { expression: string };
    };
    return {
      plain_text: String(r.plain_text ?? ''),
      href: r.href ?? null,
      type: r.type,
      annotations: r.annotations,
      equation: r.equation,
    };
  });
}

export function extractTitleFromPageProperties(properties: Record<string, unknown> | undefined): string {
  if (!properties) return 'Untitled';
  for (const val of Object.values(properties)) {
    const prop = val as { type?: string; title?: { plain_text?: string }[] } | null;
    if (prop?.type === 'title' && Array.isArray(prop.title)) {
      const joined = prop.title.map((t) => t.plain_text || '').join('').trim();
      if (joined) return joined;
    }
  }
  return 'Untitled';
}

function extractIcon(icon: unknown): string | null {
  const ic = icon as { type?: string; emoji?: string; external?: { url?: string }; file?: { url?: string } } | null;
  if (!ic) return null;
  if (ic.type === 'emoji' && ic.emoji) return ic.emoji;
  if (ic.type === 'external' && ic.external?.url) return ic.external.url;
  if (ic.type === 'file' && ic.file?.url) return ic.file.url;
  return null;
}

function extractCover(cover: unknown): string | null {
  const cv = cover as { type?: string; external?: { url?: string }; file?: { url?: string } } | null;
  if (!cv) return null;
  if (cv.type === 'external' && cv.external?.url) return cv.external.url;
  if (cv.type === 'file' && cv.file?.url) return cv.file.url;
  return null;
}

export function normalizePageObject(raw: unknown): NotionPageSummary {
  const p = raw as Record<string, unknown>;
  const parent = (p.parent || {}) as {
    type?: NotionPageSummary['parentType'];
    page_id?: string;
    database_id?: string;
    data_source_id?: string;
    block_id?: string;
  };
  const props = (p.properties || {}) as Record<string, unknown>;
  const title = extractTitleFromPageProperties(props);

  return {
    id: String(p.id || ''),
    title,
    icon: extractIcon(p.icon),
    coverUrl: extractCover(p.cover),
    url: String(p.url || ''),
    parentType: parent.type || 'workspace',
    parentId:
      parent.page_id ||
      parent.data_source_id ||
      parent.database_id ||
      parent.block_id ||
      null,
    databaseId: parent.database_id ?? null,
    dataSourceId: parent.data_source_id ?? null,
    archived: Boolean(p.archived || p.in_trash),
    createdTime: String(p.created_time || ''),
    lastEditedTime: String(p.last_edited_time || ''),
    properties: props,
  };
}

const READONLY_NOTION_PROP_TYPES = new Set([
  'formula',
  'rollup',
  'created_by',
  'created_time',
  'last_edited_by',
  'last_edited_time',
  'unique_id',
  'verification',
  'button',
]);

export function normalizeDataSourceObject(raw: unknown): NotionDataSourceSummary {
  const ds = raw as Record<string, unknown>;
  const titleArr = normalizeRichText(ds.title);
  const title = titleArr.map((t) => t.plain_text).join('').trim() || 'Untitled Database';
  const parent = (ds.parent || {}) as {
    type?: string;
    database_id?: string;
    page_id?: string;
    block_id?: string;
  };
  const dsParentDb = (ds.database_parent || {}) as { page_id?: string; type?: string };

  const rawProps = (ds.properties || {}) as Record<string, Record<string, unknown>>;
  const properties: Record<string, NotionPropertySchema> = {};
  let hasSelectOrStatus = false;
  let hasDate = false;
  let hasFilesOrMedia = false;

  for (const [propName, propVal] of Object.entries(rawProps)) {
    const pType = String(propVal.type || 'rich_text');
    if (pType === 'select' || pType === 'status' || pType === 'multi_select') hasSelectOrStatus = true;
    if (pType === 'date') hasDate = true;
    if (pType === 'files') hasFilesOrMedia = true;

    const typedCfg = (propVal[pType] || {}) as {
      options?: { id?: string; name: string; color?: string }[];
    };
    properties[propName] = {
      id: String(propVal.id || propName),
      name: String(propVal.name || propName),
      type: pType,
      options: Array.isArray(typedCfg.options) ? typedCfg.options : undefined,
      readOnlyApi: READONLY_NOTION_PROP_TYPES.has(pType),
    };
  }

  const supportedViews: NotionDatabaseViewMode[] = ['table', 'list', 'gallery'];
  if (hasSelectOrStatus) supportedViews.push('board');
  if (hasDate) {
    supportedViews.push('calendar', 'timeline');
  }
  const limitations: string[] = [
    'Formula, rollup, button, and verification properties are read-only via the Notion API.',
    'Database view layouts (filters/sorts saved in Notion UI tabs) are approximated locally in Sur Sangrah because Notion view layouts are workspace-UI state.',
  ];
  if (hasFilesOrMedia) {
    limitations.push('Notion-hosted file URLs expire after ~1 hour and are refreshed when synced or opened.');
  }

  return {
    id: String(ds.id || ''),
    databaseId: String(parent.database_id || ds.id || ''),
    title,
    icon: extractIcon(ds.icon),
    url: String(ds.url || ''),
    parentType: String(dsParentDb.type || parent.type || 'workspace'),
    parentId: dsParentDb.page_id || parent.page_id || parent.database_id || null,
    lastEditedTime: String(ds.last_edited_time || ''),
    properties,
    supportedViews,
    apiLimitations: limitations,
  };
}

export function normalizeBlockObject(raw: unknown): NotionBlockNode {
  const b = raw as Record<string, unknown>;
  const type = String(b.type || 'unsupported');
  const content = (b[type] || {}) as Record<string, unknown>;

  const base: NotionBlockNode = {
    id: String(b.id || ''),
    type,
    hasChildren: Boolean(b.has_children),
    lastEditedTime: b.last_edited_time ? String(b.last_edited_time) : undefined,
  };

  if (Array.isArray(content.rich_text)) {
    base.richText = normalizeRichText(content.rich_text);
  }
  if (typeof content.color === 'string') {
    base.color = content.color;
  }

  switch (type) {
    case 'to_do':
      base.checked = Boolean(content.checked);
      break;
    case 'code':
      base.language = typeof content.language === 'string' ? content.language : 'plain text';
      base.caption = normalizeRichText(content.caption);
      break;
    case 'callout':
      base.iconEmoji = extractIcon(content.icon);
      break;
    case 'table':
      base.tableWidth = Number(content.table_width || 0);
      base.hasColumnHeader = Boolean(content.has_column_header);
      base.hasRowHeader = Boolean(content.has_row_header);
      break;
    case 'table_row':
      base.cells = Array.isArray(content.cells)
        ? content.cells.map((cell) => normalizeRichText(cell))
        : [];
      break;
    case 'image':
    case 'file':
    case 'pdf':
    case 'audio':
    case 'video': {
      const fType = String(content.type || '');
      const fUrl =
        fType === 'external'
          ? (content.external as { url?: string } | undefined)?.url
          : (content.file as { url?: string } | undefined)?.url;
      base.url = fUrl || null;
      base.fileName = typeof content.name === 'string' ? content.name : null;
      base.caption = normalizeRichText(content.caption);
      break;
    }
    case 'bookmark':
    case 'embed':
      base.url = typeof content.url === 'string' ? content.url : null;
      base.caption = normalizeRichText(content.caption);
      break;
    case 'equation':
      base.expression = typeof content.expression === 'string' ? content.expression : '';
      break;
    case 'child_page':
    case 'child_database':
      base.title = typeof content.title === 'string' ? content.title : 'Untitled';
      break;
    case 'unsupported':
      base.rawUnsupportedType = 'unsupported';
      break;
    default:
      break;
  }

  return base;
}

export async function fetchBlocksRecursive(
  client: Client,
  blockId: string,
  depth = 0,
  maxDepth = 5,
  visited = new Set<string>()
): Promise<NotionBlockNode[]> {
  if (depth > maxDepth || visited.has(blockId)) return [];
  visited.add(blockId);

  const rawBlocks = await collectPaginatedAPI(client.blocks.children.list, {
    block_id: blockId,
    page_size: 100,
  });

  const nodes: NotionBlockNode[] = [];
  for (const rb of rawBlocks) {
    if (!isFullBlock(rb)) continue;
    const node = normalizeBlockObject(rb);
    if (rb.has_children && rb.type !== 'child_page' && rb.type !== 'child_database' && depth < maxDepth) {
      node.children = await fetchBlocksRecursive(client, rb.id, depth + 1, maxDepth, visited);
    }
    nodes.push(node);
  }
  return nodes;
}

async function resolveConnectionAndClient(
  db: D1DatabaseLike,
  secret: string,
  user: CloudUser,
  connectionId: string
): Promise<{ row: RawNotionConnectionRow; client: Client } | { error: Response }> {
  const row = await db
    .prepare('SELECT * FROM cloud_notion_connections WHERE id = ? LIMIT 1')
    .bind(connectionId)
    .first<RawNotionConnectionRow>();
  if (!row) {
    return { error: json({ error: 'Notion connection not found.' }, 404) };
  }
  if (row.user_id !== user.id && user.role !== 'admin') {
    return { error: json({ error: 'You do not have permission to use this Notion connection.' }, 403) };
  }
  if (row.status === 'disconnected') {
    return { error: json({ error: 'Notion connection is disconnected. Reconnect workspace first.' }, 400) };
  }
  const token = await decryptSecret(row.encrypted_token, secret);
  return { row, client: createNotionClientForToken(token) };
}

function getOAuthRedirectUri(requestUrl: URL, env: WorkerEnv): string {
  const explicit = (env.NOTION_REDIRECT_URI || '').trim();
  if (explicit) return explicit;
  return `${requestUrl.origin}/api/notion/oauth/callback`;
}

export async function handleNotionRequest(args: {
  request: Request;
  env: WorkerEnv;
  db: D1DatabaseLike;
  path: string;
  signingSecret: string | null;
  authenticate: () => Promise<{ ctx: { user: CloudUser } } | { error: Response }>;
}): Promise<Response | null> {
  const { request, env, db, path, signingSecret, authenticate } = args;
  if (!path.startsWith('/api/notion')) return null;

  const reqUrl = new URL(request.url);

  // 1. Capabilities check
  if (request.method === 'GET' && path === '/api/notion/capabilities') {
    return json({
      ok: true,
      apiVersion: NOTION_API_VERSION,
      oauthConfigured: Boolean(env.NOTION_CLIENT_ID && env.NOTION_CLIENT_SECRET),
      webhookConfigured: Boolean(env.NOTION_WEBHOOK_SECRET),
      redirectUri: getOAuthRedirectUri(reqUrl, env),
    });
  }

  // 2. Webhook Receiver (public Notion webhook endpoint with signature verification)
  if (request.method === 'POST' && path === '/api/notion/webhooks') {
    const rawBody = await request.text();
    const parsed = parseJsonSafe<Record<string, unknown>>(rawBody, {});

    // Handle Notion webhook subscription challenge
    if (typeof parsed.verification_token === 'string' && !parsed.type) {
      return json({ ok: true, verification_token: parsed.verification_token });
    }

    const sig = request.headers.get('X-Notion-Signature') || '';
    const webhookSecret = (env.NOTION_WEBHOOK_SECRET || '').trim();
    const verified = webhookSecret
      ? await verifyWebhookSignature({
          body: rawBody,
          signature: sig,
          verificationToken: webhookSecret,
        }).catch(() => false)
      : false;

    if (webhookSecret && !verified) {
      return json({ error: 'Invalid Notion webhook signature.' }, 401);
    }

    const evtId = generateId('nwh');
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO cloud_notion_webhook_events (id, workspace_id, event_type, entity_id, api_version, payload_json, verified, processed, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .bind(
        evtId,
        String(parsed.workspace_id || 'unknown'),
        String(parsed.type || 'unknown'),
        (parsed.entity as { id?: string } | undefined)?.id || null,
        String(parsed.api_version || NOTION_API_VERSION),
        rawBody,
        verified ? 1 : 0,
        now
      )
      .run();

    return json({ ok: true, id: evtId, verified });
  }

  // 3. OAuth Start (accepts Bearer header OR ?auth_token=...)
  if (request.method === 'GET' && path === '/api/notion/oauth/start') {
    if (!signingSecret) {
      return json({ error: 'AUTH_TOKEN_SECRET is not configured on Worker.' }, 503);
    }
    const clientId = (env.NOTION_CLIENT_ID || '').trim();
    const clientSecret = (env.NOTION_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      return json(
        {
          error:
            'Notion Public OAuth is not configured on Worker yet (set NOTION_CLIENT_ID and NOTION_CLIENT_SECRET in Cloudflare Dashboard), OR connect via Internal Integration Token.',
          oauthConfigured: false,
        },
        501
      );
    }

    const queryAuthToken = reqUrl.searchParams.get('auth_token') || '';
    let userId = '';
    let role: 'admin' | 'user' = 'user';

    if (queryAuthToken) {
      const verified = await verifyAuthToken(queryAuthToken, signingSecret);
      if (!verified) return json({ error: 'Invalid or expired auth_token.' }, 401);
      userId = verified.sub;
      role = verified.role;
    } else {
      const auth = await authenticate();
      if ('error' in auth) return auth.error;
      userId = auth.ctx.user.id;
      role = auth.ctx.user.role;
    }

    const returnUrl =
      reqUrl.searchParams.get('return_url') || `${reqUrl.origin}/settings/integrations/notion`;
    const reqScope = reqUrl.searchParams.get('scope') === 'master' && role === 'admin' ? 'master' : 'personal';
    const redirectUri = getOAuthRedirectUri(reqUrl, env);
    const stateJwt = await signAuthToken({ sub: userId, role }, signingSecret, 600);
    const stateEnvelope = btoa(JSON.stringify({ s: stateJwt, r: returnUrl, m: reqScope }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');

    const authorizeParams = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      owner: 'user',
      redirect_uri: redirectUri,
      state: stateEnvelope,
    });
    const authUrl = `https://api.notion.com/v1/oauth/authorize?${authorizeParams.toString()}`;

    if (reqUrl.searchParams.get('mode') === 'redirect') {
      return Response.redirect(authUrl, 302);
    }
    return json({ ok: true, authUrl, redirectUri });
  }

  // 4. OAuth Callback (redirects from Notion servers)
  if (request.method === 'GET' && path === '/api/notion/oauth/callback') {
    if (!signingSecret) {
      return json({ error: 'AUTH_TOKEN_SECRET is not configured on Worker.' }, 503);
    }
    const clientId = (env.NOTION_CLIENT_ID || '').trim();
    const clientSecret = (env.NOTION_CLIENT_SECRET || '').trim();
    const code = reqUrl.searchParams.get('code') || '';
    const oauthErr = reqUrl.searchParams.get('error') || '';
    const stateRaw = reqUrl.searchParams.get('state') || '';

    let returnUrl = `${reqUrl.origin}/settings/integrations/notion`;
    let userId = '';
    let oauthScope: 'master' | 'personal' = 'personal';

    try {
      const padded = stateRaw.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((stateRaw.length + 3) % 4);
      const decoded = JSON.parse(atob(padded)) as { s?: string; r?: string; m?: string };
      if (decoded.r) returnUrl = decoded.r;
      const verified = decoded.s ? await verifyAuthToken(decoded.s, signingSecret) : null;
      if (!verified) {
        return json({ error: 'Invalid or expired Notion OAuth state.' }, 400);
      }
      userId = verified.sub;
      oauthScope = decoded.m === 'master' && verified.role === 'admin' ? 'master' : 'personal';
    } catch {
      return json({ error: 'Malformed Notion OAuth state parameter.' }, 400);
    }

    const appendResultParam = (target: string, params: Record<string, string>) => {
      const u = new URL(target);
      for (const [k, v] of Object.entries(params)) {
        u.searchParams.set(k, v);
      }
      return u.toString();
    };

    if (oauthErr || !code) {
      return Response.redirect(
        appendResultParam(returnUrl, { notion_error: oauthErr || 'Authorization cancelled' }),
        302
      );
    }
    if (!clientId || !clientSecret) {
      return Response.redirect(
        appendResultParam(returnUrl, { notion_error: 'NOTION_CLIENT_ID or NOTION_CLIENT_SECRET not set on Worker.' }),
        302
      );
    }

    try {
      const redirectUri = getOAuthRedirectUri(reqUrl, env);
      const oauthClient = createNotionClientForToken('');
      const tokenResp = await oauthClient.oauth.token({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      });

      const encryptedToken = await encryptSecret(tokenResp.access_token, signingSecret);
      const encryptedRefresh =
        'refresh_token' in tokenResp && typeof tokenResp.refresh_token === 'string' && tokenResp.refresh_token
          ? await encryptSecret(tokenResp.refresh_token, signingSecret)
          : null;

      const wsId = String(tokenResp.workspace_id || generateId('ws'));
      const wsName = String(tokenResp.workspace_name || 'Notion Workspace');
      const wsIcon = tokenResp.workspace_icon ?? null;
      const botId = tokenResp.bot_id ?? null;
      const rawOwnerLabel =
        (tokenResp.owner as { user?: { name?: string }; type?: string } | undefined)?.user?.name ||
        (tokenResp.owner as { type?: string } | undefined)?.type ||
        'Notion User';
      const ownerLabel =
        oauthScope === 'master' ? `Master Admin • ${rawOwnerLabel}` : rawOwnerLabel;

      const connId = generateId('ncon');
      const now = new Date().toISOString();
      await db
        .prepare(
          `INSERT INTO cloud_notion_connections (
            id, user_id, auth_type, workspace_id, workspace_name, workspace_icon,
            bot_id, owner_label, scopes_json, encrypted_token, encrypted_refresh_token,
            status, last_validated_at, created_at, updated_at
          ) VALUES (?, ?, 'oauth', ?, ?, ?, ?, ?, '["read","insert","update"]', ?, ?, 'active', ?, ?, ?)`
        )
        .bind(connId, userId, wsId, wsName, wsIcon, botId, ownerLabel, encryptedToken, encryptedRefresh, now, now, now)
        .run();

      await db
        .prepare(
          `INSERT INTO cloud_notion_workspaces (id, connection_id, workspace_id, name, icon, api_version, page_count, database_count, last_discovered_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, 0, NULL, ?)`
        )
        .bind(generateId('nws'), connId, wsId, wsName, wsIcon, NOTION_API_VERSION, now)
        .run();

      const dest = appendResultParam(returnUrl, {
        notion_connected: '1',
        workspace_name: wsName,
        connection_id: connId,
      });
      return Response.redirect(dest, 302);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Notion token exchange failed';
      return Response.redirect(appendResultParam(returnUrl, { notion_error: msg }), 302);
    }
  }

  // All remaining /api/notion/* routes require Sur Sangrah user authentication
  const auth = await authenticate();
  if ('error' in auth) return auth.error;
  if (!signingSecret) {
    return json({ error: 'AUTH_TOKEN_SECRET is not configured on Worker.' }, 503);
  }
  const user = auth.ctx.user;

  // 5. Connect via Internal Integration Token (encrypted immediately on backend)
  if (request.method === 'POST' && path === '/api/notion/connections/internal') {
    const body = (await request.json().catch(() => ({}))) as {
      token?: string;
      workspaceName?: string;
      scope?: 'master' | 'personal';
    };
    const scope = body.scope === 'master' ? 'master' : 'personal';
    if (scope === 'master' && user.role !== 'admin') {
      return json({ error: 'Only Admin users can connect Master Notion Sync.' }, 403);
    }
    const rawToken = (body.token || '').trim();
    if (!rawToken) {
      return json({ error: 'Internal integration token is required.' }, 400);
    }

    const client = createNotionClientForToken(rawToken);
    try {
      const me = await client.users.me({});
      const botObj = (me as unknown as {
        id: string;
        name?: string | null;
        avatar_url?: string | null;
        bot?: {
          workspace_id?: string;
          workspace_name?: string;
          workspace_limits?: unknown;
          owner?: { type?: string; user?: { name?: string } };
        };
      });

      const wsId = botObj.bot?.workspace_id || `internal_${botObj.id || generateId('ws')}`;
      const wsName =
        (body.workspaceName || '').trim() ||
        botObj.bot?.workspace_name ||
        botObj.name ||
        'Private Notion Workspace';
      const rawOwnerLabel = botObj.bot?.owner?.user?.name || botObj.bot?.owner?.type || 'Internal Integration';
      const ownerLabel = scope === 'master' ? `Master Admin • ${rawOwnerLabel}` : rawOwnerLabel;
      const encryptedToken = await encryptSecret(rawToken, signingSecret);
      const now = new Date().toISOString();
      const connId = generateId('ncon');

      await db
        .prepare(
          `INSERT INTO cloud_notion_connections (
            id, user_id, auth_type, workspace_id, workspace_name, workspace_icon,
            bot_id, owner_label, scopes_json, encrypted_token, encrypted_refresh_token,
            status, last_validated_at, created_at, updated_at
          ) VALUES (?, ?, 'internal', ?, ?, ?, ?, ?, '["read","insert","update"]', ?, NULL, 'active', ?, ?, ?)`
        )
        .bind(connId, user.id, wsId, wsName, botObj.avatar_url ?? null, botObj.id ?? null, ownerLabel, encryptedToken, now, now, now)
        .run();

      const wsRowId = generateId('nws');
      await db
        .prepare(
          `INSERT INTO cloud_notion_workspaces (id, connection_id, workspace_id, name, icon, api_version, page_count, database_count, last_discovered_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, 0, NULL, ?)`
        )
        .bind(wsRowId, connId, wsId, wsName, botObj.avatar_url ?? null, NOTION_API_VERSION, now)
        .run();

      const savedConn = await db
        .prepare('SELECT * FROM cloud_notion_connections WHERE id = ?')
        .bind(connId)
        .first<RawNotionConnectionRow>();
      const savedWs = await db
        .prepare('SELECT * FROM cloud_notion_workspaces WHERE id = ?')
        .bind(wsRowId)
        .first<RawNotionWorkspaceRow>();

      return json({
        ok: true,
        connection: savedConn ? sanitizeConnection(savedConn) : null,
        workspace: savedWs ? mapWorkspace(savedWs) : null,
      }, 201);
    } catch (err) {
      return json(
        { error: err instanceof Error ? err.message : 'Invalid Notion internal integration token.' },
        401
      );
    }
  }

  // 6. List connections & workspaces (never leaks encrypted tokens)
  if (request.method === 'GET' && path === '/api/notion/connections') {
    const scopeParam = reqUrl.searchParams.get('scope') || 'all';
    if (scopeParam === 'master' && user.role !== 'admin') {
      return json({ error: 'Forbidden: Master Notion connections require Admin access.' }, 403);
    }

    let connRows: RawNotionConnectionRow[];
    if (scopeParam === 'master') {
      connRows = (
        await db
          .prepare(`SELECT * FROM cloud_notion_connections WHERE owner_label LIKE 'Master Admin%' ORDER BY updated_at DESC`)
          .all<RawNotionConnectionRow>()
      ).results;
    } else if (scopeParam === 'personal') {
      connRows = (
        await db
          .prepare(`SELECT * FROM cloud_notion_connections WHERE user_id = ? AND owner_label NOT LIKE 'Master Admin%' ORDER BY updated_at DESC`)
          .bind(user.id)
          .all<RawNotionConnectionRow>()
      ).results;
    } else {
      connRows =
        user.role === 'admin'
          ? (await db.prepare('SELECT * FROM cloud_notion_connections ORDER BY updated_at DESC').all<RawNotionConnectionRow>()).results
          : (
              await db
                .prepare(`SELECT * FROM cloud_notion_connections WHERE user_id = ? AND owner_label NOT LIKE 'Master Admin%' ORDER BY updated_at DESC`)
                .bind(user.id)
                .all<RawNotionConnectionRow>()
            ).results;
    }

    const wsRows = (await db.prepare('SELECT * FROM cloud_notion_workspaces ORDER BY updated_at DESC').all<RawNotionWorkspaceRow>()).results;
    const allowedConnIds = new Set(connRows.map((c) => c.id));

    return json({
      ok: true,
      connections: connRows.map(sanitizeConnection),
      workspaces: wsRows.filter((w) => allowedConnIds.has(w.connection_id)).map(mapWorkspace),
    });
  }

  // 7. Test connection
  const testMatch = path.match(/^\/api\/notion\/connections\/([^/]+)\/test$/);
  if (request.method === 'POST' && testMatch) {
    const connId = decodeURIComponent(testMatch[1]);
    const resolved = await resolveConnectionAndClient(db, signingSecret, user, connId);
    if ('error' in resolved) return resolved.error;
    const now = new Date().toISOString();
    try {
      await resolved.client.users.me({});
      await db
        .prepare(`UPDATE cloud_notion_connections SET status = 'active', last_validated_at = ?, updated_at = ? WHERE id = ?`)
        .bind(now, now, connId)
        .run();
      return json({ ok: true, status: 'active', lastValidatedAt: now });
    } catch (err) {
      await db
        .prepare(`UPDATE cloud_notion_connections SET status = 'error', updated_at = ? WHERE id = ?`)
        .bind(now, connId)
        .run();
      return json({ error: err instanceof Error ? err.message : 'Notion connection check failed' }, 502);
    }
  }

  // 8. Disconnect connection cleanly (never deletes Notion content)
  const delConnMatch = path.match(/^\/api\/notion\/connections\/([^/]+)$/);
  if (request.method === 'DELETE' && delConnMatch) {
    const connId = decodeURIComponent(delConnMatch[1]);
    const row = await db
      .prepare('SELECT * FROM cloud_notion_connections WHERE id = ? LIMIT 1')
      .bind(connId)
      .first<RawNotionConnectionRow>();
    if (!row) return json({ error: 'Connection not found.' }, 404);
    if (row.user_id !== user.id && user.role !== 'admin') return json({ error: 'Forbidden.' }, 403);

    if (row.auth_type === 'oauth' && env.NOTION_CLIENT_ID && env.NOTION_CLIENT_SECRET) {
      try {
        const token = await decryptSecret(row.encrypted_token, signingSecret);
        const client = createNotionClientForToken(token);
        await client.oauth.revoke({
          client_id: env.NOTION_CLIENT_ID,
          client_secret: env.NOTION_CLIENT_SECRET,
          token,
        });
      } catch {
        // Best-effort revocation
      }
    }

    await db.prepare('DELETE FROM cloud_notion_workspaces WHERE connection_id = ?').bind(connId).run();
    await db.prepare('DELETE FROM cloud_notion_connections WHERE id = ?').bind(connId).run();
    return json({ ok: true });
  }

  // 9. Discover accessible pages & data sources (2025-09-03 full pagination)
  if (request.method === 'POST' && path === '/api/notion/discover') {
    const body = (await request.json().catch(() => ({}))) as {
      connectionId?: string;
      query?: string;
    };
    if (!body.connectionId) return json({ error: 'connectionId is required.' }, 400);

    const resolved = await resolveConnectionAndClient(db, signingSecret, user, body.connectionId);
    if ('error' in resolved) return resolved.error;

    const searchArgs = {
      ...(body.query ? { query: body.query } : {}),
      sort: { direction: 'descending' as const, timestamp: 'last_edited_time' as const },
      page_size: 100,
    };
    const searchResults = await collectPaginatedAPI(
      resolved.client.search,
      searchArgs as NonNullable<Parameters<typeof resolved.client.search>[0]>
    );

    const pages: NotionPageSummary[] = [];
    const dataSources: NotionDataSourceSummary[] = [];

    for (const item of searchResults) {
      if (isFullPage(item)) {
        pages.push(normalizePageObject(item));
      } else if (isFullDataSource(item)) {
        dataSources.push(normalizeDataSourceObject(item));
      } else if ((item as { object?: string }).object === 'database') {
        dataSources.push(normalizeDataSourceObject(item));
      }
    }

    const now = new Date().toISOString();
    await db
      .prepare(
        `UPDATE cloud_notion_workspaces SET page_count = ?, database_count = ?, last_discovered_at = ?, updated_at = ? WHERE connection_id = ?`
      )
      .bind(pages.length, dataSources.length, now, now, body.connectionId)
      .run();

    const wsRow = await db
      .prepare('SELECT * FROM cloud_notion_workspaces WHERE connection_id = ? LIMIT 1')
      .bind(body.connectionId)
      .first<RawNotionWorkspaceRow>();

    return json({
      ok: true,
      workspace: wsRow ? mapWorkspace(wsRow) : null,
      pages,
      dataSources,
      totalDiscovered: pages.length + dataSources.length,
      hasMore: false,
      nextCursor: null,
    });
  }

  // 10. Quick workspace search
  if (request.method === 'POST' && path === '/api/notion/search') {
    const body = (await request.json().catch(() => ({}))) as {
      connectionId?: string;
      query?: string;
      filterObject?: 'page' | 'data_source';
      startCursor?: string;
      pageSize?: number;
    };
    if (!body.connectionId) return json({ error: 'connectionId is required.' }, 400);
    const resolved = await resolveConnectionAndClient(db, signingSecret, user, body.connectionId);
    if ('error' in resolved) return resolved.error;

    const resp = await resolved.client.search({
      ...(body.query ? { query: body.query } : {}),
      ...(body.filterObject ? { filter: { property: 'object', value: body.filterObject } } : {}),
      ...(body.startCursor ? { start_cursor: body.startCursor } : {}),
      page_size: Math.min(100, Math.max(1, body.pageSize ?? 40)),
    });

    const pages: NotionPageSummary[] = [];
    const dataSources: NotionDataSourceSummary[] = [];
    for (const item of resp.results) {
      if (isFullPage(item)) pages.push(normalizePageObject(item));
      else if (isFullDataSource(item)) dataSources.push(normalizeDataSourceObject(item));
    }

    return json({ ok: true, pages, dataSources, hasMore: resp.has_more, nextCursor: resp.next_cursor });
  }

  // 11. Page + recursive blocks viewer
  const pageBlocksMatch = path.match(/^\/api\/notion\/pages\/([^/]+)\/blocks$/);
  if (request.method === 'GET' && pageBlocksMatch) {
    const pageId = decodeURIComponent(pageBlocksMatch[1]);
    const connectionId = reqUrl.searchParams.get('connectionId') || '';
    if (!connectionId) return json({ error: 'connectionId query param required.' }, 400);
    const resolved = await resolveConnectionAndClient(db, signingSecret, user, connectionId);
    if ('error' in resolved) return resolved.error;

    const [pageRaw, blocks] = await Promise.all([
      resolved.client.pages.retrieve({ page_id: pageId }),
      fetchBlocksRecursive(resolved.client, pageId),
    ]);

    return json({
      ok: true,
      page: isFullPage(pageRaw) ? normalizePageObject(pageRaw) : pageRaw,
      blocks,
    });
  }

  // Append children blocks to page
  if (request.method === 'PATCH' && pageBlocksMatch) {
    const pageId = decodeURIComponent(pageBlocksMatch[1]);
    const body = (await request.json().catch(() => ({}))) as {
      connectionId?: string;
      children?: unknown[];
    };
    if (!body.connectionId || !Array.isArray(body.children)) {
      return json({ error: 'connectionId and children[] required.' }, 400);
    }
    const resolved = await resolveConnectionAndClient(db, signingSecret, user, body.connectionId);
    if ('error' in resolved) return resolved.error;

    const res = await resolved.client.blocks.children.append({
      block_id: pageId,
      children: body.children as never,
    });
    return json({
      ok: true,
      results: res.results.filter(isFullBlock).map(normalizeBlockObject),
    });
  }

  // Retrieve single page
  const pageMatch = path.match(/^\/api\/notion\/pages\/([^/]+)$/);
  if (request.method === 'GET' && pageMatch) {
    const pageId = decodeURIComponent(pageMatch[1]);
    const connectionId = reqUrl.searchParams.get('connectionId') || '';
    if (!connectionId) return json({ error: 'connectionId query param required.' }, 400);
    const resolved = await resolveConnectionAndClient(db, signingSecret, user, connectionId);
    if ('error' in resolved) return resolved.error;
    const raw = await resolved.client.pages.retrieve({ page_id: pageId });
    return json({ ok: true, page: normalizePageObject(raw) });
  }

  // Update / Archive page
  if (request.method === 'PATCH' && pageMatch) {
    const pageId = decodeURIComponent(pageMatch[1]);
    const body = (await request.json().catch(() => ({}))) as {
      connectionId?: string;
      properties?: Record<string, unknown>;
      inTrash?: boolean;
      archived?: boolean;
      iconEmoji?: string;
    };
    if (!body.connectionId) return json({ error: 'connectionId required.' }, 400);
    const resolved = await resolveConnectionAndClient(db, signingSecret, user, body.connectionId);
    if ('error' in resolved) return resolved.error;

    const updated = await resolved.client.pages.update({
      page_id: pageId,
      ...(body.properties ? { properties: body.properties as never } : {}),
      ...(body.inTrash !== undefined || body.archived !== undefined
        ? { in_trash: Boolean(body.inTrash ?? body.archived) }
        : {}),
      ...(body.iconEmoji ? { icon: { type: 'emoji', emoji: body.iconEmoji as never } } : {}),
    });
    return json({ ok: true, page: normalizePageObject(updated) });
  }

  // Create page (under data_source_id or page_id)
  if (request.method === 'POST' && path === '/api/notion/pages') {
    const body = (await request.json().catch(() => ({}))) as {
      connectionId?: string;
      parentType?: 'data_source_id' | 'database_id' | 'page_id';
      parentId?: string;
      properties?: Record<string, unknown>;
      title?: string;
      iconEmoji?: string;
      children?: unknown[];
    };
    if (!body.connectionId || !body.parentId || !body.parentType) {
      return json({ error: 'connectionId, parentType, and parentId are required.' }, 400);
    }
    const resolved = await resolveConnectionAndClient(db, signingSecret, user, body.connectionId);
    if ('error' in resolved) return resolved.error;

    const parent =
      body.parentType === 'data_source_id'
        ? { type: 'data_source_id' as const, data_source_id: body.parentId }
        : body.parentType === 'database_id'
          ? { type: 'database_id' as const, database_id: body.parentId }
          : { type: 'page_id' as const, page_id: body.parentId };

    const props: Record<string, unknown> = body.properties ? { ...body.properties } : {};
    if (body.title && !props.title && !props.Name && !props.Title) {
      props.title = { title: [{ type: 'text', text: { content: body.title } }] };
    }

    const created = await resolved.client.pages.create({
      parent: parent as never,
      properties: props as never,
      ...(body.iconEmoji ? { icon: { type: 'emoji', emoji: body.iconEmoji as never } } : {}),
      ...(Array.isArray(body.children) && body.children.length > 0
        ? { children: body.children as never }
        : {}),
    });
    return json({ ok: true, page: normalizePageObject(created) }, 201);
  }

  // 12. Update / Delete individual block
  const blockMatch = path.match(/^\/api\/notion\/blocks\/([^/]+)$/);
  if (request.method === 'PATCH' && blockMatch) {
    const blockId = decodeURIComponent(blockMatch[1]);
    const body = (await request.json().catch(() => ({}))) as {
      connectionId?: string;
      blockPayload?: Record<string, unknown>;
    };
    if (!body.connectionId || !body.blockPayload) {
      return json({ error: 'connectionId and blockPayload required.' }, 400);
    }
    const resolved = await resolveConnectionAndClient(db, signingSecret, user, body.connectionId);
    if ('error' in resolved) return resolved.error;
    const updatePayload = {
      ...body.blockPayload,
      block_id: blockId,
    } as unknown as Parameters<typeof resolved.client.blocks.update>[0];
    const updated = await resolved.client.blocks.update(updatePayload);
    return json({ ok: true, block: normalizeBlockObject(updated) });
  }

  if (request.method === 'DELETE' && blockMatch) {
    const blockId = decodeURIComponent(blockMatch[1]);
    const connectionId = reqUrl.searchParams.get('connectionId') || '';
    if (!connectionId) return json({ error: 'connectionId required.' }, 400);
    const resolved = await resolveConnectionAndClient(db, signingSecret, user, connectionId);
    if ('error' in resolved) return resolved.error;
    await resolved.client.blocks.delete({ block_id: blockId });
    return json({ ok: true });
  }

  // 13. Query data source (multi-source 2025-09-03) with full pagination support
  const dsQueryMatch = path.match(/^\/api\/notion\/data-sources\/([^/]+)\/query$/);
  if (request.method === 'POST' && dsQueryMatch) {
    const dataSourceId = decodeURIComponent(dsQueryMatch[1]);
    const body = (await request.json().catch(() => ({}))) as {
      connectionId?: string;
      filter?: unknown;
      sorts?: unknown[];
      startCursor?: string;
      pageSize?: number;
      fetchAll?: boolean;
    };
    if (!body.connectionId) return json({ error: 'connectionId required.' }, 400);
    const resolved = await resolveConnectionAndClient(db, signingSecret, user, body.connectionId);
    if ('error' in resolved) return resolved.error;

    const dsMeta = await resolved.client.dataSources.retrieve({ data_source_id: dataSourceId });

    if (body.fetchAll) {
      const allRows = await collectPaginatedAPI(resolved.client.dataSources.query, {
        data_source_id: dataSourceId,
        ...(body.filter ? { filter: body.filter as never } : {}),
        ...(body.sorts ? { sorts: body.sorts as never } : {}),
        page_size: 100,
      });
      return json({
        ok: true,
        dataSource: normalizeDataSourceObject(dsMeta),
        rows: allRows.filter(isFullPage).map(normalizePageObject),
        hasMore: false,
        nextCursor: null,
      });
    }

    const res = await resolved.client.dataSources.query({
      data_source_id: dataSourceId,
      ...(body.filter ? { filter: body.filter as never } : {}),
      ...(body.sorts ? { sorts: body.sorts as never } : {}),
      ...(body.startCursor ? { start_cursor: body.startCursor } : {}),
      page_size: Math.min(100, Math.max(1, body.pageSize ?? 50)),
    });

    return json({
      ok: true,
      dataSource: normalizeDataSourceObject(dsMeta),
      rows: res.results.filter(isFullPage).map(normalizePageObject),
      hasMore: res.has_more,
      nextCursor: res.next_cursor,
    });
  }

  // 14. Webhook event reconciliation feed for authenticated clients
  if (request.method === 'GET' && path === '/api/notion/webhooks/events') {
    const workspaceId = reqUrl.searchParams.get('workspaceId') || '';
    const rows = workspaceId
      ? (
          await db
            .prepare('SELECT * FROM cloud_notion_webhook_events WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 50')
            .bind(workspaceId)
            .all<Record<string, unknown>>()
        ).results
      : (
          await db
            .prepare('SELECT * FROM cloud_notion_webhook_events ORDER BY created_at DESC LIMIT 50')
            .all<Record<string, unknown>>()
        ).results;
    return json({ ok: true, events: rows });
  }

  return json({ error: `Unknown Notion API route: ${path}` }, 404);
}

import { notionRepo } from '@/db/repositories/notionRepo';
import { resolveCloudApiBaseUrl } from '@/services/cloudApi';
import { SECURE_KEY_CLOUD_AUTH_TOKEN } from '@/services/storageBackends/centralCloudAdapter';
import type {
  NotionBlockNode,
  NotionConnection,
  NotionDataSourceSummary,
  NotionDiscoveryResult,
  NotionPageSummary,
  NotionWorkspace,
} from '@/types/notion';
import { getSecureItem } from '@/utils/secureStorage';

export interface NotionCapabilities {
  ok: boolean;
  apiVersion: string;
  oauthConfigured: boolean;
  webhookConfigured: boolean;
  redirectUri: string;
}

export interface NotionTransportResponse {
  ok: boolean;
  status: number;
  data: unknown;
}

export type NotionTransport = (args: {
  path: string;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers: Record<string, string>;
}) => Promise<NotionTransportResponse>;

let customTransport: NotionTransport | null = null;

export function setNotionTransportForTesting(transport: NotionTransport | null): void {
  customTransport = transport;
}

async function notionFetch<T>(
  path: string,
  options?: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown }
): Promise<T> {
  const method = options?.method || 'GET';
  const token = await getSecureItem(SECURE_KEY_CLOUD_AUTH_TOKEN, 'session');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (customTransport) {
    const res = await customTransport({ path, method, body: options?.body, headers });
    const d = res.data as T & { error?: string };
    if (!res.ok) {
      throw new Error(d?.error || `Notion API request failed (HTTP ${res.status})`);
    }
    return d;
  }

  const baseUrl = await resolveCloudApiBaseUrl();
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Notion API request failed (HTTP ${res.status})`);
  }
  return data;
}

export const notionApiClient = {
  getCapabilities(): Promise<NotionCapabilities> {
    return notionFetch<NotionCapabilities>('/api/notion/capabilities');
  },

  getOAuthStartUrl(
    returnUrl: string,
    scope: 'master' | 'personal' = 'personal'
  ): Promise<{ ok: boolean; authUrl: string; redirectUri: string }> {
    const params = new URLSearchParams({ return_url: returnUrl, scope });
    return notionFetch<{ ok: boolean; authUrl: string; redirectUri: string }>(
      `/api/notion/oauth/start?${params.toString()}`
    );
  },

  async connectInternalToken(
    token: string,
    workspaceName?: string,
    scope: 'master' | 'personal' = 'personal'
  ): Promise<{ connection: NotionConnection; workspace: NotionWorkspace }> {
    const res = await notionFetch<{
      ok: boolean;
      connection: NotionConnection;
      workspace: NotionWorkspace;
    }>('/api/notion/connections/internal', {
      method: 'POST',
      body: { token, workspaceName, scope },
    });
    if (res.connection) await notionRepo.upsertConnection(res.connection);
    if (res.workspace) await notionRepo.upsertWorkspace(res.workspace);
    return { connection: res.connection, workspace: res.workspace };
  },

  async listConnections(
    syncToLocalDb = true,
    scope: 'all' | 'master' | 'personal' = 'all'
  ): Promise<{
    connections: NotionConnection[];
    workspaces: NotionWorkspace[];
  }> {
    const query = scope === 'all' ? '' : `?scope=${encodeURIComponent(scope)}`;
    const res = await notionFetch<{
      ok: boolean;
      connections: NotionConnection[];
      workspaces: NotionWorkspace[];
    }>(`/api/notion/connections${query}`);
    if (syncToLocalDb) {
      for (const c of res.connections) await notionRepo.upsertConnection(c);
      for (const w of res.workspaces) await notionRepo.upsertWorkspace(w);
    }
    return { connections: res.connections, workspaces: res.workspaces };
  },

  testConnection(connectionId: string): Promise<{ ok: boolean; status: string; lastValidatedAt: string }> {
    return notionFetch(`/api/notion/connections/${encodeURIComponent(connectionId)}/test`, {
      method: 'POST',
    });
  },

  async disconnectConnection(connectionId: string): Promise<void> {
    await notionFetch(`/api/notion/connections/${encodeURIComponent(connectionId)}`, {
      method: 'DELETE',
    });
    await notionRepo.removeConnection(connectionId);
  },

  async discover(connectionId: string, query?: string): Promise<NotionDiscoveryResult> {
    const res = await notionFetch<{ ok: boolean } & NotionDiscoveryResult>('/api/notion/discover', {
      method: 'POST',
      body: { connectionId, query },
    });
    if (res.workspace) {
      await notionRepo.upsertWorkspace(res.workspace);
    }
    return res;
  },

  search(
    connectionId: string,
    opts?: {
      query?: string;
      filterObject?: 'page' | 'data_source';
      startCursor?: string;
      pageSize?: number;
    }
  ): Promise<{
    ok: boolean;
    pages: NotionPageSummary[];
    dataSources: NotionDataSourceSummary[];
    hasMore: boolean;
    nextCursor: string | null;
  }> {
    return notionFetch('/api/notion/search', {
      method: 'POST',
      body: { connectionId, ...opts },
    });
  },

  getPageWithBlocks(
    connectionId: string,
    pageId: string
  ): Promise<{ ok: boolean; page: NotionPageSummary; blocks: NotionBlockNode[] }> {
    const params = new URLSearchParams({ connectionId });
    return notionFetch(`/api/notion/pages/${encodeURIComponent(pageId)}/blocks?${params.toString()}`);
  },

  getPage(connectionId: string, pageId: string): Promise<{ ok: boolean; page: NotionPageSummary }> {
    const params = new URLSearchParams({ connectionId });
    return notionFetch(`/api/notion/pages/${encodeURIComponent(pageId)}?${params.toString()}`);
  },

  createPage(params: {
    connectionId: string;
    parentType: 'data_source_id' | 'database_id' | 'page_id';
    parentId: string;
    title?: string;
    properties?: Record<string, unknown>;
    iconEmoji?: string;
    children?: unknown[];
  }): Promise<{ ok: boolean; page: NotionPageSummary }> {
    return notionFetch('/api/notion/pages', {
      method: 'POST',
      body: params,
    });
  },

  updatePage(params: {
    connectionId: string;
    pageId: string;
    properties?: Record<string, unknown>;
    inTrash?: boolean;
    archived?: boolean;
    iconEmoji?: string;
  }): Promise<{ ok: boolean; page: NotionPageSummary }> {
    return notionFetch(`/api/notion/pages/${encodeURIComponent(params.pageId)}`, {
      method: 'PATCH',
      body: {
        connectionId: params.connectionId,
        properties: params.properties,
        inTrash: params.inTrash,
        archived: params.archived,
        iconEmoji: params.iconEmoji,
      },
    });
  },

  appendBlocks(
    connectionId: string,
    pageId: string,
    children: unknown[]
  ): Promise<{ ok: boolean; results: NotionBlockNode[] }> {
    return notionFetch(`/api/notion/pages/${encodeURIComponent(pageId)}/blocks`, {
      method: 'PATCH',
      body: { connectionId, children },
    });
  },

  updateBlock(
    connectionId: string,
    blockId: string,
    blockPayload: Record<string, unknown>
  ): Promise<{ ok: boolean; block: NotionBlockNode }> {
    return notionFetch(`/api/notion/blocks/${encodeURIComponent(blockId)}`, {
      method: 'PATCH',
      body: { connectionId, blockPayload },
    });
  },

  deleteBlock(connectionId: string, blockId: string): Promise<{ ok: boolean }> {
    const params = new URLSearchParams({ connectionId });
    return notionFetch(`/api/notion/blocks/${encodeURIComponent(blockId)}?${params.toString()}`, {
      method: 'DELETE',
    });
  },

  queryDataSource(params: {
    connectionId: string;
    dataSourceId: string;
    filter?: unknown;
    sorts?: unknown[];
    startCursor?: string;
    pageSize?: number;
    fetchAll?: boolean;
  }): Promise<{
    ok: boolean;
    dataSource: NotionDataSourceSummary;
    rows: NotionPageSummary[];
    hasMore: boolean;
    nextCursor: string | null;
  }> {
    return notionFetch(`/api/notion/data-sources/${encodeURIComponent(params.dataSourceId)}/query`, {
      method: 'POST',
      body: {
        connectionId: params.connectionId,
        filter: params.filter,
        sorts: params.sorts,
        startCursor: params.startCursor,
        pageSize: params.pageSize,
        fetchAll: params.fetchAll,
      },
    });
  },

  listWebhookEvents(workspaceId?: string): Promise<{
    ok: boolean;
    events: {
      id: string;
      workspace_id: string;
      event_type: string;
      entity_id: string | null;
      payload_json: string;
      verified: number;
      created_at: string;
    }[];
  }> {
    const qs = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
    return notionFetch(`/api/notion/webhooks/events${qs}`);
  },
};

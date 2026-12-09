import { DEFAULT_CLOUD_BASE_URL } from '@/config/appConfig';
import type { RecordEntityType, RemoteDatabaseConfig } from '@/types/models';
import { getSecureItem } from '@/utils/secureStorage';
import type { ConnectionTestResult, RemoteDatabaseAdapter, RemoteRecordEnvelope } from './types';

export const SECURE_KEY_CLOUD_AUTH_TOKEN = 'sur_sangrah_cloud_auth_token';

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/**
 * Central Cloud D1 database adapter backed by the shared Cloudflare Worker (/api/*)
 * so Android, iOS, and Web read and sync against one central database.
 */
export class CentralCloudAdapter implements RemoteDatabaseAdapter {
  readonly id = 'central_cloud' as const;
  readonly displayName = 'Central Cloud Database (Cloudflare D1)';

  constructor(
    private readonly config: RemoteDatabaseConfig,
    private readonly authTokenOverride?: string
  ) {}

  private get baseUrl(): string {
    return stripTrailingSlash(this.config.centralCloudUrl || DEFAULT_CLOUD_BASE_URL);
  }

  private async headers(): Promise<Record<string, string>> {
    const token =
      this.authTokenOverride || (await getSecureItem(SECURE_KEY_CLOUD_AUTH_TOKEN, 'session')) || '';
    const h: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      h.Authorization = `Bearer ${token}`;
    }
    return h;
  }

  async testConnection(): Promise<ConnectionTestResult> {
    const start = Date.now();
    try {
      const res = await fetch(`${this.baseUrl}/api/bootstrap`, { headers: await this.headers() });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        cloudConfigured?: boolean;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      return {
        ok: Boolean(data.cloudConfigured),
        latencyMs: Date.now() - start,
        message: data.cloudConfigured
          ? `Connected to Central Cloud (${this.baseUrl})`
          : 'Central Cloud API reached, but Cloudflare D1 database binding ("DB") is not configured yet.',
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Central Cloud connection failed',
      };
    }
  }

  async upsertRecord(envelope: RemoteRecordEnvelope): Promise<{ remoteId: string; remoteRevision: string }> {
    const res = await fetch(`${this.baseUrl}/api/sync/push`, {
      method: 'POST',
      headers: await this.headers(),
      body: JSON.stringify({ records: [envelope] }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; revision?: string };
    if (!res.ok) {
      throw new Error(data.error || `Central Cloud push failed (HTTP ${res.status})`);
    }
    const rev = data.revision || `d1_v${envelope.version}_${envelope.updatedAt}`;
    return {
      remoteId: `${envelope.entityType}:${envelope.entityId}`,
      remoteRevision: rev,
    };
  }

  async deleteRecord(entityType: RecordEntityType, entityId: string, deletedAt: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/api/sync/push`, {
      method: 'POST',
      headers: await this.headers(),
      body: JSON.stringify({
        records: [
          {
            entityType,
            entityId,
            version: 1,
            updatedAt: deletedAt,
            deletedAt,
            checksum: null,
            payload: { id: entityId, deletedAt },
          },
        ],
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || `Central Cloud delete failed (HTTP ${res.status})`);
    }
  }

  async getRecord(entityType: RecordEntityType, entityId: string): Promise<RemoteRecordEnvelope | null> {
    const res = await fetch(
      `${this.baseUrl}/api/sync/record?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`,
      { headers: await this.headers() }
    );
    if (res.status === 404) return null;
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || `Central Cloud fetch failed (HTTP ${res.status})`);
    }
    const data = (await res.json()) as { record: RemoteRecordEnvelope | null };
    return data.record ?? null;
  }

  async listRecords(entityType: RecordEntityType, sinceIso?: string): Promise<RemoteRecordEnvelope[]> {
    const qs = new URLSearchParams({ entityType });
    if (sinceIso) qs.set('since', sinceIso);
    const res = await fetch(`${this.baseUrl}/api/sync/pull?${qs.toString()}`, {
      headers: await this.headers(),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || `Central Cloud list failed (HTTP ${res.status})`);
    }
    const data = (await res.json()) as { records?: RemoteRecordEnvelope[] };
    return data.records ?? [];
  }
}

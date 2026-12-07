import type { RecordEntityType, RemoteDatabaseConfig } from '@/types/models';
import { nowIso } from '@/utils/id';
import type { ConnectionTestResult, RemoteDatabaseAdapter, RemoteRecordEnvelope } from './types';

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/**
 * MySQL REST / Bridge adapter.
 * Connects to a MySQL HTTP/REST bridge (e.g. included `server/bridge.mjs` or custom Node/PHP/Laravel API)
 * storing normalized JSON + indexed columns per entity table.
 */
export class MySqlAdapter implements RemoteDatabaseAdapter {
  readonly id = 'mysql' as const;
  readonly displayName = 'MySQL';

  constructor(
    private readonly config: RemoteDatabaseConfig,
    private readonly authToken: string
  ) {}

  private get baseUrl(): string {
    return stripTrailingSlash(this.config.mysqlEndpointUrl);
  }

  private tableFor(entityType: RecordEntityType): string {
    const prefix = this.config.mysqlTablePrefix || 'ss_';
    return `${prefix}${entityType}`;
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.authToken) {
      h.Authorization = `Bearer ${this.authToken}`;
      h['x-api-key'] = this.authToken;
    }
    return h;
  }

  private assertConfigured(): void {
    if (!this.baseUrl) {
      throw new Error('MySQL REST endpoint URL is not configured.');
    }
  }

  async testConnection(): Promise<ConnectionTestResult> {
    const start = Date.now();
    try {
      this.assertConfigured();
      const res = await fetch(
        `${this.baseUrl}/api/v1/health?db=mysql&database=${encodeURIComponent(this.config.mysqlDatabaseName || 'sur_sangrah')}`,
        { headers: this.headers() }
      );
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${await res.text()}`);
      }
      return {
        ok: true,
        latencyMs: Date.now() - start,
        message: `Connected to MySQL API (${this.config.mysqlDatabaseName || 'sur_sangrah'})`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'MySQL connection failed',
      };
    }
  }

  async upsertRecord(envelope: RemoteRecordEnvelope): Promise<{ remoteId: string; remoteRevision: string }> {
    this.assertConfigured();
    const table = this.tableFor(envelope.entityType);
    const rev = `mysql_v${envelope.version}_${envelope.updatedAt}`;
    const res = await fetch(
      `${this.baseUrl}/api/v1/records/${encodeURIComponent(table)}/${encodeURIComponent(envelope.entityId)}`,
      {
        method: 'PUT',
        headers: this.headers(),
        body: JSON.stringify({
          ...envelope,
          remoteRevision: rev,
          database: this.config.mysqlDatabaseName || 'sur_sangrah',
        }),
      }
    );
    if (!res.ok) {
      throw new Error(`MySQL upsert failed (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as { remoteId?: string; remoteRevision?: string };
    return {
      remoteId: data.remoteId || envelope.entityId,
      remoteRevision: data.remoteRevision || rev,
    };
  }

  async deleteRecord(entityType: RecordEntityType, entityId: string, deletedAt: string): Promise<void> {
    this.assertConfigured();
    await this.upsertRecord({
      entityType,
      entityId,
      version: 9999,
      updatedAt: deletedAt || nowIso(),
      deletedAt: deletedAt || nowIso(),
      checksum: null,
      payload: { id: entityId, deletedAt, tombstone: true },
    });
  }

  async getRecord(entityType: RecordEntityType, entityId: string): Promise<RemoteRecordEnvelope | null> {
    this.assertConfigured();
    const table = this.tableFor(entityType);
    const res = await fetch(
      `${this.baseUrl}/api/v1/records/${encodeURIComponent(table)}/${encodeURIComponent(entityId)}`,
      { headers: this.headers() }
    );
    if (res.status === 404 || !res.ok) return null;
    const data = (await res.json()) as { record?: RemoteRecordEnvelope | null };
    return data.record ?? (data as unknown as RemoteRecordEnvelope);
  }

  async listRecords(entityType: RecordEntityType, sinceIso?: string): Promise<RemoteRecordEnvelope[]> {
    this.assertConfigured();
    const table = this.tableFor(entityType);
    const qs = sinceIso ? `?since=${encodeURIComponent(sinceIso)}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/records/${encodeURIComponent(table)}${qs}`, {
      headers: this.headers(),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { records?: RemoteRecordEnvelope[] };
    return data.records ?? [];
  }
}

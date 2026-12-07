import type { RecordEntityType, RemoteDatabaseConfig } from '@/types/models';
import { nowIso } from '@/utils/id';
import type { ConnectionTestResult, RemoteDatabaseAdapter, RemoteRecordEnvelope } from './types';

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/**
 * PostgreSQL / PostgREST / Custom SQL REST adapter.
 * Supports both standard PostgREST (`Prefer: resolution=merge-duplicates`)
 * and the Sur Sangrah REST Bridge (`/api/v1/records/...`).
 */
export class PostgresRestAdapter implements RemoteDatabaseAdapter {
  readonly id = 'postgres_rest' as const;
  readonly displayName = 'PostgreSQL / Custom REST DB';

  constructor(
    private readonly config: RemoteDatabaseConfig,
    private readonly authToken: string
  ) {}

  private get baseUrl(): string {
    return stripTrailingSlash(this.config.postgresEndpointUrl);
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    const h: Record<string, string> = {
      'Content-Type': 'application/json',
      ...extra,
    };
    if (this.authToken) {
      h.Authorization = `Bearer ${this.authToken}`;
      h.apikey = this.authToken;
    }
    return h;
  }

  private assertConfigured(): void {
    if (!this.baseUrl) {
      throw new Error('PostgreSQL / Custom REST endpoint URL is not configured.');
    }
  }

  async testConnection(): Promise<ConnectionTestResult> {
    const start = Date.now();
    try {
      this.assertConfigured();
      const targetUrl =
        this.config.postgresDialect === 'postgrest'
          ? `${this.baseUrl}/ss_records?select=entity_id&limit=1`
          : `${this.baseUrl}/api/v1/health?db=postgres&schema=${encodeURIComponent(this.config.postgresSchema || 'public')}`;
      const res = await fetch(targetUrl, { headers: this.headers() });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${await res.text()}`);
      }
      return {
        ok: true,
        latencyMs: Date.now() - start,
        message: `Connected to PostgreSQL (${this.config.postgresDialect})`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'PostgreSQL connection failed',
      };
    }
  }

  async upsertRecord(envelope: RemoteRecordEnvelope): Promise<{ remoteId: string; remoteRevision: string }> {
    this.assertConfigured();
    const rev = `pg_v${envelope.version}_${envelope.updatedAt}`;

    if (this.config.postgresDialect === 'postgrest') {
      const res = await fetch(`${this.baseUrl}/ss_records?on_conflict=entity_type,entity_id`, {
        method: 'POST',
        headers: this.headers({ Prefer: 'resolution=merge-duplicates,return=representation' }),
        body: JSON.stringify({
          entity_type: envelope.entityType,
          entity_id: envelope.entityId,
          version: envelope.version,
          updated_at: envelope.updatedAt,
          deleted_at: envelope.deletedAt,
          checksum: envelope.checksum,
          payload: envelope.payload,
          remote_revision: rev,
        }),
      });
      if (!res.ok) {
        throw new Error(`PostgREST upsert failed (${res.status}): ${await res.text()}`);
      }
      return { remoteId: envelope.entityId, remoteRevision: rev };
    }

    const table = `ss_${envelope.entityType}`;
    const res = await fetch(
      `${this.baseUrl}/api/v1/records/${encodeURIComponent(table)}/${encodeURIComponent(envelope.entityId)}`,
      {
        method: 'PUT',
        headers: this.headers(),
        body: JSON.stringify({ ...envelope, remoteRevision: rev, schema: this.config.postgresSchema || 'public' }),
      }
    );
    if (!res.ok) {
      throw new Error(`PostgreSQL REST upsert failed (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as { remoteId?: string; remoteRevision?: string };
    return { remoteId: data.remoteId || envelope.entityId, remoteRevision: data.remoteRevision || rev };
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
    if (this.config.postgresDialect === 'postgrest') {
      const res = await fetch(
        `${this.baseUrl}/ss_records?entity_type=eq.${encodeURIComponent(entityType)}&entity_id=eq.${encodeURIComponent(entityId)}&limit=1`,
        { headers: this.headers() }
      );
      if (!res.ok) return null;
      const rows = (await res.json()) as {
        entity_type: RecordEntityType;
        entity_id: string;
        version: number;
        updated_at: string;
        deleted_at: string | null;
        checksum: string | null;
        payload: Record<string, unknown>;
        remote_revision?: string;
      }[];
      const r = rows[0];
      if (!r) return null;
      return {
        entityType: r.entity_type,
        entityId: r.entity_id,
        version: r.version,
        updatedAt: r.updated_at,
        deletedAt: r.deleted_at,
        checksum: r.checksum,
        payload: r.payload,
        remoteId: r.entity_id,
        remoteRevision: r.remote_revision,
      };
    }

    const table = `ss_${entityType}`;
    const res = await fetch(
      `${this.baseUrl}/api/v1/records/${encodeURIComponent(table)}/${encodeURIComponent(entityId)}`,
      { headers: this.headers() }
    );
    if (res.status === 404 || !res.ok) return null;
    const data = (await res.json()) as { record?: RemoteRecordEnvelope | null };
    return data.record ?? null;
  }

  async listRecords(entityType: RecordEntityType, sinceIso?: string): Promise<RemoteRecordEnvelope[]> {
    this.assertConfigured();
    if (this.config.postgresDialect === 'postgrest') {
      const sinceFilter = sinceIso ? `&updated_at=gte.${encodeURIComponent(sinceIso)}` : '';
      const res = await fetch(
        `${this.baseUrl}/ss_records?entity_type=eq.${encodeURIComponent(entityType)}${sinceFilter}&limit=500`,
        { headers: this.headers() }
      );
      if (!res.ok) return [];
      const rows = (await res.json()) as {
        entity_type: RecordEntityType;
        entity_id: string;
        version: number;
        updated_at: string;
        deleted_at: string | null;
        checksum: string | null;
        payload: Record<string, unknown>;
        remote_revision?: string;
      }[];
      return rows.map((r) => ({
        entityType: r.entity_type,
        entityId: r.entity_id,
        version: r.version,
        updatedAt: r.updated_at,
        deletedAt: r.deleted_at,
        checksum: r.checksum,
        payload: r.payload,
        remoteId: r.entity_id,
        remoteRevision: r.remote_revision,
      }));
    }

    const table = `ss_${entityType}`;
    const qs = sinceIso ? `?since=${encodeURIComponent(sinceIso)}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/records/${encodeURIComponent(table)}${qs}`, {
      headers: this.headers(),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { records?: RemoteRecordEnvelope[] };
    return data.records ?? [];
  }
}

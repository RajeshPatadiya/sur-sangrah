import type { RecordEntityType, RemoteDatabaseConfig } from '@/types/models';
import { nowIso } from '@/utils/id';
import type { ConnectionTestResult, RemoteDatabaseAdapter, RemoteRecordEnvelope } from './types';

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/**
 * MongoDB adapter supporting both:
 * 1) MongoDB Atlas Data API (`/action/findOne`, `/action/find`, `/action/updateOne`, `/action/deleteOne`)
 * 2) Custom REST / Sur Sangrah Bridge (`/api/v1/health`, `/api/v1/records/:collection/:id`)
 */
export class MongoDbAdapter implements RemoteDatabaseAdapter {
  readonly id = 'mongodb' as const;
  readonly displayName = 'MongoDB';

  constructor(
    private readonly config: RemoteDatabaseConfig,
    private readonly apiKey: string
  ) {}

  private get baseUrl(): string {
    return stripTrailingSlash(this.config.mongoEndpointUrl);
  }

  private collectionFor(entityType: RecordEntityType): string {
    const prefix = this.config.mongoCollectionPrefix || 'ss_';
    return `${prefix}${entityType}`;
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    const h: Record<string, string> = {
      'Content-Type': 'application/json',
      ...extra,
    };
    if (this.apiKey) {
      if (this.config.mongoMode === 'atlas_data_api') {
        h['api-key'] = this.apiKey;
      } else {
        h.Authorization = `Bearer ${this.apiKey}`;
        h['x-api-key'] = this.apiKey;
      }
    }
    return h;
  }

  private assertConfigured(): void {
    if (!this.baseUrl) {
      throw new Error('MongoDB endpoint URL is not configured.');
    }
  }

  async testConnection(): Promise<ConnectionTestResult> {
    const start = Date.now();
    try {
      this.assertConfigured();
      if (this.config.mongoMode === 'atlas_data_api') {
        const res = await fetch(`${this.baseUrl}/action/find`, {
          method: 'POST',
          headers: this.headers(),
          body: JSON.stringify({
            dataSource: this.config.mongoDataSource || 'Cluster0',
            database: this.config.mongoDatabaseName || 'sur_sangrah',
            collection: this.collectionFor('bhajan'),
            filter: {},
            limit: 1,
          }),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${await res.text()}`);
        }
        return {
          ok: true,
          latencyMs: Date.now() - start,
          message: `Connected to MongoDB Atlas Data API (${this.config.mongoDatabaseName})`,
        };
      }

      const res = await fetch(`${this.baseUrl}/api/v1/health?db=mongodb`, {
        headers: this.headers(),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${await res.text()}`);
      }
      return {
        ok: true,
        latencyMs: Date.now() - start,
        message: `Connected to MongoDB REST endpoint (${this.config.mongoDatabaseName})`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'MongoDB connection failed',
      };
    }
  }

  async upsertRecord(envelope: RemoteRecordEnvelope): Promise<{ remoteId: string; remoteRevision: string }> {
    this.assertConfigured();
    const collection = this.collectionFor(envelope.entityType);
    const rev = `mongo_v${envelope.version}_${envelope.updatedAt}`;

    if (this.config.mongoMode === 'atlas_data_api') {
      const res = await fetch(`${this.baseUrl}/action/updateOne`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          dataSource: this.config.mongoDataSource || 'Cluster0',
          database: this.config.mongoDatabaseName || 'sur_sangrah',
          collection,
          filter: { entityId: envelope.entityId },
          update: {
            $set: {
              entityType: envelope.entityType,
              entityId: envelope.entityId,
              version: envelope.version,
              updatedAt: envelope.updatedAt,
              deletedAt: envelope.deletedAt,
              checksum: envelope.checksum,
              payload: envelope.payload,
              remoteRevision: rev,
            },
          },
          upsert: true,
        }),
      });
      if (!res.ok) {
        throw new Error(`MongoDB Atlas upsert failed (${res.status}): ${await res.text()}`);
      }
      const data = (await res.json()) as { upsertedId?: string };
      return { remoteId: data.upsertedId || envelope.entityId, remoteRevision: rev };
    }

    const res = await fetch(`${this.baseUrl}/api/v1/records/${encodeURIComponent(collection)}/${encodeURIComponent(envelope.entityId)}`, {
      method: 'PUT',
      headers: this.headers(),
      body: JSON.stringify({ ...envelope, remoteRevision: rev, database: this.config.mongoDatabaseName }),
    });
    if (!res.ok) {
      throw new Error(`MongoDB REST upsert failed (${res.status}): ${await res.text()}`);
    }
    const json = (await res.json()) as { remoteId?: string; remoteRevision?: string };
    return {
      remoteId: json.remoteId || envelope.entityId,
      remoteRevision: json.remoteRevision || rev,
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
    const collection = this.collectionFor(entityType);

    if (this.config.mongoMode === 'atlas_data_api') {
      const res = await fetch(`${this.baseUrl}/action/findOne`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          dataSource: this.config.mongoDataSource || 'Cluster0',
          database: this.config.mongoDatabaseName || 'sur_sangrah',
          collection,
          filter: { entityId },
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { document?: RemoteRecordEnvelope | null };
      return data.document ?? null;
    }

    const res = await fetch(
      `${this.baseUrl}/api/v1/records/${encodeURIComponent(collection)}/${encodeURIComponent(entityId)}`,
      { headers: this.headers() }
    );
    if (res.status === 404 || !res.ok) return null;
    const data = (await res.json()) as { record?: RemoteRecordEnvelope | null };
    return data.record ?? (data as unknown as RemoteRecordEnvelope);
  }

  async listRecords(entityType: RecordEntityType, sinceIso?: string): Promise<RemoteRecordEnvelope[]> {
    this.assertConfigured();
    const collection = this.collectionFor(entityType);

    if (this.config.mongoMode === 'atlas_data_api') {
      const res = await fetch(`${this.baseUrl}/action/find`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          dataSource: this.config.mongoDataSource || 'Cluster0',
          database: this.config.mongoDatabaseName || 'sur_sangrah',
          collection,
          filter: sinceIso ? { updatedAt: { $gte: sinceIso } } : {},
          limit: 500,
        }),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { documents?: RemoteRecordEnvelope[] };
      return data.documents ?? [];
    }

    const qs = sinceIso ? `?since=${encodeURIComponent(sinceIso)}` : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/records/${encodeURIComponent(collection)}${qs}`,
      { headers: this.headers() }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { records?: RemoteRecordEnvelope[] };
    return data.records ?? [];
  }
}

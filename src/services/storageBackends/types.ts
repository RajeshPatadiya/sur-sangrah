import type { RecordEntityType, StructuredDatabaseBackend } from '@/types/models';

export interface RemoteRecordEnvelope {
  entityType: RecordEntityType;
  entityId: string;
  version: number;
  updatedAt: string;
  deletedAt: string | null;
  checksum: string | null;
  payload: Record<string, unknown>;
  remoteId?: string;
  remoteRevision?: string;
}

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
}

export interface RemoteDatabaseAdapter {
  readonly id: StructuredDatabaseBackend;
  readonly displayName: string;
  testConnection(): Promise<ConnectionTestResult>;
  upsertRecord(envelope: RemoteRecordEnvelope): Promise<{ remoteId: string; remoteRevision: string }>;
  deleteRecord(entityType: RecordEntityType, entityId: string, deletedAt: string): Promise<void>;
  getRecord(entityType: RecordEntityType, entityId: string): Promise<RemoteRecordEnvelope | null>;
  listRecords(entityType: RecordEntityType, sinceIso?: string): Promise<RemoteRecordEnvelope[]>;
}

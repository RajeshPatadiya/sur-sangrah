import { getDatabase } from '@/db/client';
import type { RecordEntityType, SyncOperationType } from '@/types/models';
import { computeChecksum, generateUUID, nowIso } from '@/utils/id';

export interface EnqueueSyncInput {
  entityType: RecordEntityType;
  entityId: string;
  operationType: SyncOperationType;
  payload: unknown;
  localFilePath?: string | null;
  targetFolderKey?: string | null;
  totalBytes?: number;
}

export async function enqueueSyncOperation(input: EnqueueSyncInput): Promise<string> {
  const db = await getDatabase();
  const id = generateUUID();
  const ts = nowIso();
  const payloadJson = JSON.stringify(input.payload);

  // Deduplicate queued metadata ops for the same entity when appropriate
  if (input.operationType === 'UPDATE' || input.operationType === 'CREATE') {
    await db.runAsync(
      `DELETE FROM sync_operations
       WHERE entity_type = ? AND entity_id = ? AND status = 'queued' AND operation_type IN ('CREATE', 'UPDATE')`,
      [input.entityType, input.entityId]
    );
  }

  await db.runAsync(
    `INSERT INTO sync_operations (
      id, entity_type, entity_id, operation_type, payload_json,
      local_file_path, target_folder_key, upload_session_uri,
      bytes_uploaded, total_bytes, status, retry_count, last_error,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, 'queued', 0, NULL, ?, ?)`,
    [
      id,
      input.entityType,
      input.entityId,
      input.operationType,
      payloadJson,
      input.localFilePath ?? null,
      input.targetFolderKey ?? null,
      input.totalBytes ?? 0,
      ts,
      ts,
    ]
  );

  return computeChecksum(payloadJson);
}

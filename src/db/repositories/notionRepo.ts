import { getDatabase } from '@/db/client';
import type {
  NotionBackupRecord,
  NotionCategoryMapping,
  NotionConflict,
  NotionConnection,
  NotionDatabaseMapping,
  NotionMigrationRecord,
  NotionPageMapping,
  NotionSyncConfig,
  NotionSyncLog,
  NotionSyncQueueItem,
  NotionWorkspace,
} from '@/types/notion';
import { safeJsonParse } from '@/utils/format';
import { generateUUID, nowIso } from '@/utils/id';

const DEFAULT_SYNC_CONFIG_ID = 'default-notion-sync';

export const notionRepo = {
  // Connections (sanitized metadata only — tokens stay exclusively on backend Worker)
  async listConnections(scope: 'all' | 'master' | 'personal' = 'all'): Promise<NotionConnection[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      user_id: string;
      auth_type: NotionConnection['authType'];
      workspace_id: string;
      workspace_name: string;
      workspace_icon: string | null;
      bot_id: string | null;
      owner_label: string;
      scopes_json: string;
      status: NotionConnection['status'];
      last_validated_at: string | null;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM notion_connections ORDER BY updated_at DESC');

    const mapped = rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      authType: r.auth_type,
      workspaceId: r.workspace_id,
      workspaceName: r.workspace_name,
      workspaceIcon: r.workspace_icon,
      botId: r.bot_id,
      ownerLabel: r.owner_label,
      scopes: safeJsonParse<string[]>(r.scopes_json, []),
      status: r.status,
      lastValidatedAt: r.last_validated_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
    if (scope === 'master') {
      return mapped.filter((c) => c.ownerLabel.startsWith('Master Admin'));
    }
    if (scope === 'personal') {
      return mapped.filter((c) => !c.ownerLabel.startsWith('Master Admin'));
    }
    return mapped;
  },

  async upsertConnection(conn: NotionConnection): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO notion_connections (
        id, user_id, auth_type, workspace_id, workspace_name, workspace_icon,
        bot_id, owner_label, scopes_json, status, last_validated_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        workspace_id = excluded.workspace_id,
        workspace_name = excluded.workspace_name,
        workspace_icon = excluded.workspace_icon,
        bot_id = excluded.bot_id,
        owner_label = excluded.owner_label,
        scopes_json = excluded.scopes_json,
        status = excluded.status,
        last_validated_at = excluded.last_validated_at,
        updated_at = excluded.updated_at`,
      [
        conn.id,
        conn.userId,
        conn.authType,
        conn.workspaceId,
        conn.workspaceName,
        conn.workspaceIcon,
        conn.botId,
        conn.ownerLabel,
        JSON.stringify(conn.scopes || []),
        conn.status,
        conn.lastValidatedAt,
        conn.createdAt,
        conn.updatedAt,
      ]
    );
  },

  async removeConnection(connectionId: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM notion_connections WHERE id = ?', [connectionId]);
    await db.runAsync('DELETE FROM notion_workspaces WHERE connection_id = ?', [connectionId]);
  },

  // Workspaces
  async listWorkspaces(): Promise<NotionWorkspace[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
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
    }>('SELECT * FROM notion_workspaces ORDER BY updated_at DESC');

    return rows.map((r) => ({
      id: r.id,
      connectionId: r.connection_id,
      workspaceId: r.workspace_id,
      name: r.name,
      icon: r.icon,
      apiVersion: r.api_version,
      pageCount: r.page_count,
      databaseCount: r.database_count,
      lastDiscoveredAt: r.last_discovered_at,
      updatedAt: r.updated_at,
    }));
  },

  async upsertWorkspace(ws: NotionWorkspace): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO notion_workspaces (
        id, connection_id, workspace_id, name, icon, api_version, page_count, database_count, last_discovered_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        icon = excluded.icon,
        api_version = excluded.api_version,
        page_count = excluded.page_count,
        database_count = excluded.database_count,
        last_discovered_at = excluded.last_discovered_at,
        updated_at = excluded.updated_at`,
      [
        ws.id,
        ws.connectionId,
        ws.workspaceId,
        ws.name,
        ws.icon,
        ws.apiVersion,
        ws.pageCount,
        ws.databaseCount,
        ws.lastDiscoveredAt,
        ws.updatedAt,
      ]
    );
  },

  // Page mappings
  async listPageMappings(filters?: {
    surEntityType?: string;
    categoryId?: string;
  }): Promise<NotionPageMapping[]> {
    const db = await getDatabase();
    const clauses: string[] = [];
    const params: string[] = [];
    if (filters?.surEntityType) {
      clauses.push('sur_entity_type = ?');
      params.push(filters.surEntityType);
    }
    if (filters?.categoryId) {
      clauses.push('category_id = ?');
      params.push(filters.categoryId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await db.getAllAsync<{
      id: string;
      connection_id: string;
      workspace_id: string;
      sur_entity_type: NotionPageMapping['surEntityType'];
      sur_record_id: string;
      notion_page_id: string;
      notion_database_id: string | null;
      notion_data_source_id: string | null;
      notion_url: string;
      parent_notion_page_id: string | null;
      parent_sur_record_id: string | null;
      category_id: string | null;
      source_provider: NotionPageMapping['sourceProvider'];
      title: string;
      local_updated_at: string | null;
      remote_updated_at: string | null;
      last_synced_at: string | null;
      checksum: string | null;
      sync_status: NotionPageMapping['syncStatus'];
      conflict_status: NotionPageMapping['conflictStatus'];
      last_error: string | null;
      metadata_json: string;
      created_at: string;
      updated_at: string;
    }>(`SELECT * FROM notion_page_mappings ${where} ORDER BY updated_at DESC`, params);

    return rows.map((r) => ({
      id: r.id,
      connectionId: r.connection_id,
      workspaceId: r.workspace_id,
      surEntityType: r.sur_entity_type,
      surRecordId: r.sur_record_id,
      notionPageId: r.notion_page_id,
      notionDatabaseId: r.notion_database_id,
      notionDataSourceId: r.notion_data_source_id,
      notionUrl: r.notion_url,
      parentNotionPageId: r.parent_notion_page_id,
      parentSurRecordId: r.parent_sur_record_id,
      categoryId: r.category_id,
      sourceProvider: r.source_provider,
      title: r.title,
      localUpdatedAt: r.local_updated_at,
      remoteUpdatedAt: r.remote_updated_at,
      lastSyncedAt: r.last_synced_at,
      checksum: r.checksum,
      syncStatus: r.sync_status,
      conflictStatus: r.conflict_status,
      lastError: r.last_error,
      metadataJson: r.metadata_json,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  },

  async findPageMappingByNotionId(notionPageId: string): Promise<NotionPageMapping | null> {
    const all = await this.listPageMappings();
    return all.find((m) => m.notionPageId === notionPageId) ?? null;
  },

  async findPageMappingBySurRecord(
    surEntityType: string,
    surRecordId: string
  ): Promise<NotionPageMapping | null> {
    const list = await this.listPageMappings({ surEntityType });
    return list.find((m) => m.surRecordId === surRecordId) ?? null;
  },

  async upsertPageMapping(
    input: Omit<NotionPageMapping, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<NotionPageMapping> {
    const db = await getDatabase();
    const existing = await db.getFirstAsync<{ id: string; created_at: string }>(
      'SELECT id, created_at FROM notion_page_mappings WHERE notion_page_id = ? AND sur_entity_type = ?',
      [input.notionPageId, input.surEntityType]
    );
    const id = existing?.id || input.id || generateUUID();
    const ts = nowIso();
    const createdAt = existing?.created_at || ts;

    await db.runAsync(
      `INSERT INTO notion_page_mappings (
        id, connection_id, workspace_id, sur_entity_type, sur_record_id, notion_page_id,
        notion_database_id, notion_data_source_id, notion_url, parent_notion_page_id, parent_sur_record_id,
        category_id, source_provider, title, local_updated_at, remote_updated_at, last_synced_at,
        checksum, sync_status, conflict_status, last_error, metadata_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(notion_page_id, sur_entity_type) DO UPDATE SET
        connection_id = excluded.connection_id,
        workspace_id = excluded.workspace_id,
        sur_record_id = excluded.sur_record_id,
        notion_database_id = excluded.notion_database_id,
        notion_data_source_id = excluded.notion_data_source_id,
        notion_url = excluded.notion_url,
        parent_notion_page_id = excluded.parent_notion_page_id,
        parent_sur_record_id = excluded.parent_sur_record_id,
        category_id = excluded.category_id,
        source_provider = excluded.source_provider,
        title = excluded.title,
        local_updated_at = excluded.local_updated_at,
        remote_updated_at = excluded.remote_updated_at,
        last_synced_at = excluded.last_synced_at,
        checksum = excluded.checksum,
        sync_status = excluded.sync_status,
        conflict_status = excluded.conflict_status,
        last_error = excluded.last_error,
        metadata_json = excluded.metadata_json,
        updated_at = excluded.updated_at`,
      [
        id,
        input.connectionId,
        input.workspaceId,
        input.surEntityType,
        input.surRecordId,
        input.notionPageId,
        input.notionDatabaseId,
        input.notionDataSourceId,
        input.notionUrl,
        input.parentNotionPageId,
        input.parentSurRecordId,
        input.categoryId,
        input.sourceProvider,
        input.title,
        input.localUpdatedAt,
        input.remoteUpdatedAt,
        input.lastSyncedAt,
        input.checksum,
        input.syncStatus,
        input.conflictStatus,
        input.lastError,
        input.metadataJson,
        createdAt,
        ts,
      ]
    );

    return {
      ...input,
      id,
      createdAt,
      updatedAt: ts,
    };
  },

  async deletePageMapping(mappingId: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM notion_page_mappings WHERE id = ?', [mappingId]);
  },

  // Database mappings
  async listDatabaseMappings(): Promise<NotionDatabaseMapping[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      connection_id: string;
      workspace_id: string;
      notion_database_id: string;
      notion_data_source_id: string;
      title: string;
      notion_url: string;
      target_entity_type: NotionDatabaseMapping['targetEntityType'];
      target_category_id: string | null;
      property_map_json: string;
      enabled: number;
      last_synced_at: string | null;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM notion_database_mappings ORDER BY updated_at DESC');

    return rows.map((r) => ({
      id: r.id,
      connectionId: r.connection_id,
      workspaceId: r.workspace_id,
      notionDatabaseId: r.notion_database_id,
      notionDataSourceId: r.notion_data_source_id,
      title: r.title,
      notionUrl: r.notion_url,
      targetEntityType: r.target_entity_type,
      targetCategoryId: r.target_category_id,
      propertyMapJson: r.property_map_json,
      enabled: Boolean(r.enabled),
      lastSyncedAt: r.last_synced_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  },

  async upsertDatabaseMapping(
    input: Omit<NotionDatabaseMapping, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<NotionDatabaseMapping> {
    const db = await getDatabase();
    const existing = await db.getFirstAsync<{ id: string; created_at: string }>(
      'SELECT id, created_at FROM notion_database_mappings WHERE notion_data_source_id = ?',
      [input.notionDataSourceId]
    );
    const id = existing?.id || input.id || generateUUID();
    const ts = nowIso();
    const createdAt = existing?.created_at || ts;

    await db.runAsync(
      `INSERT INTO notion_database_mappings (
        id, connection_id, workspace_id, notion_database_id, notion_data_source_id, title,
        notion_url, target_entity_type, target_category_id, property_map_json, enabled,
        last_synced_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(notion_data_source_id) DO UPDATE SET
        connection_id = excluded.connection_id,
        workspace_id = excluded.workspace_id,
        notion_database_id = excluded.notion_database_id,
        title = excluded.title,
        notion_url = excluded.notion_url,
        target_entity_type = excluded.target_entity_type,
        target_category_id = excluded.target_category_id,
        property_map_json = excluded.property_map_json,
        enabled = excluded.enabled,
        last_synced_at = excluded.last_synced_at,
        updated_at = excluded.updated_at`,
      [
        id,
        input.connectionId,
        input.workspaceId,
        input.notionDatabaseId,
        input.notionDataSourceId,
        input.title,
        input.notionUrl,
        input.targetEntityType,
        input.targetCategoryId,
        input.propertyMapJson,
        input.enabled ? 1 : 0,
        input.lastSyncedAt,
        createdAt,
        ts,
      ]
    );

    return { ...input, id, createdAt, updatedAt: ts };
  },

  // Category mappings
  async listCategoryMappings(): Promise<NotionCategoryMapping[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      connection_id: string;
      workspace_id: string;
      notion_source_id: string;
      notion_source_type: NotionCategoryMapping['notionSourceType'];
      notion_source_name: string;
      sur_category_id: string;
      sur_category_name: string;
      target_entity_type: NotionCategoryMapping['targetEntityType'];
      auto_import_children: number;
      sync_enabled: number;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM notion_category_mappings ORDER BY updated_at DESC');

    return rows.map((r) => ({
      id: r.id,
      connectionId: r.connection_id,
      workspaceId: r.workspace_id,
      notionSourceId: r.notion_source_id,
      notionSourceType: r.notion_source_type,
      notionSourceName: r.notion_source_name,
      surCategoryId: r.sur_category_id,
      surCategoryName: r.sur_category_name,
      targetEntityType: r.target_entity_type,
      autoImportChildren: Boolean(r.auto_import_children),
      syncEnabled: Boolean(r.sync_enabled),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  },

  async upsertCategoryMapping(
    input: Omit<NotionCategoryMapping, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<NotionCategoryMapping> {
    const db = await getDatabase();
    const existing = await db.getFirstAsync<{ id: string; created_at: string }>(
      'SELECT id, created_at FROM notion_category_mappings WHERE notion_source_id = ?',
      [input.notionSourceId]
    );
    const id = existing?.id || input.id || generateUUID();
    const ts = nowIso();
    const createdAt = existing?.created_at || ts;

    await db.runAsync(
      `INSERT INTO notion_category_mappings (
        id, connection_id, workspace_id, notion_source_id, notion_source_type, notion_source_name,
        sur_category_id, sur_category_name, target_entity_type, auto_import_children, sync_enabled,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(notion_source_id) DO UPDATE SET
        connection_id = excluded.connection_id,
        workspace_id = excluded.workspace_id,
        notion_source_type = excluded.notion_source_type,
        notion_source_name = excluded.notion_source_name,
        sur_category_id = excluded.sur_category_id,
        sur_category_name = excluded.sur_category_name,
        target_entity_type = excluded.target_entity_type,
        auto_import_children = excluded.auto_import_children,
        sync_enabled = excluded.sync_enabled,
        updated_at = excluded.updated_at`,
      [
        id,
        input.connectionId,
        input.workspaceId,
        input.notionSourceId,
        input.notionSourceType,
        input.notionSourceName,
        input.surCategoryId,
        input.surCategoryName,
        input.targetEntityType,
        input.autoImportChildren ? 1 : 0,
        input.syncEnabled ? 1 : 0,
        createdAt,
        ts,
      ]
    );

    return { ...input, id, createdAt, updatedAt: ts };
  },

  async deleteCategoryMapping(id: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM notion_category_mappings WHERE id = ?', [id]);
  },

  // Sync configuration
  async getSyncConfig(): Promise<NotionSyncConfig> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{
      id: string;
      enabled: number;
      connection_id: string | null;
      workspace_id: string | null;
      selected_category_ids_json: string;
      selected_database_ids_json: string;
      direction: NotionSyncConfig['direction'];
      auto_sync_enabled: number;
      sync_frequency_minutes: number;
      sync_only_changed: number;
      conflict_policy: NotionSyncConfig['conflictPolicy'];
      delete_behavior: NotionSyncConfig['deleteBehavior'];
      sync_attachments: number;
      bridge_drive_and_notion: number;
      last_run_at: string | null;
      updated_at: string;
    }>('SELECT * FROM notion_sync_configs WHERE id = ?', [DEFAULT_SYNC_CONFIG_ID]);

    if (!row) {
      const ts = nowIso();
      const def: NotionSyncConfig = {
        id: DEFAULT_SYNC_CONFIG_ID,
        enabled: true,
        connectionId: null,
        workspaceId: null,
        selectedCategoryIds: [],
        selectedDatabaseIds: [],
        direction: 'two_way',
        autoSyncEnabled: false,
        syncFrequencyMinutes: 30,
        syncOnlyChanged: true,
        conflictPolicy: 'manual',
        deleteBehavior: 'preserve',
        syncAttachments: true,
        bridgeDriveAndNotion: true,
        lastRunAt: null,
        updatedAt: ts,
      };
      await this.updateSyncConfig(def);
      return def;
    }

    return {
      id: row.id,
      enabled: Boolean(row.enabled),
      connectionId: row.connection_id,
      workspaceId: row.workspace_id,
      selectedCategoryIds: safeJsonParse<string[]>(row.selected_category_ids_json, []),
      selectedDatabaseIds: safeJsonParse<string[]>(row.selected_database_ids_json, []),
      direction: row.direction,
      autoSyncEnabled: Boolean(row.auto_sync_enabled),
      syncFrequencyMinutes: row.sync_frequency_minutes,
      syncOnlyChanged: Boolean(row.sync_only_changed),
      conflictPolicy: row.conflict_policy,
      deleteBehavior: row.delete_behavior,
      syncAttachments: Boolean(row.sync_attachments),
      bridgeDriveAndNotion: Boolean(row.bridge_drive_and_notion),
      lastRunAt: row.last_run_at,
      updatedAt: row.updated_at,
    };
  },

  async updateSyncConfig(patch: Partial<NotionSyncConfig>): Promise<NotionSyncConfig> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM notion_sync_configs WHERE id = ?',
      [DEFAULT_SYNC_CONFIG_ID]
    );
    const current: NotionSyncConfig = row
      ? await this.getSyncConfig()
      : {
          id: DEFAULT_SYNC_CONFIG_ID,
          enabled: true,
          connectionId: null,
          workspaceId: null,
          selectedCategoryIds: [],
          selectedDatabaseIds: [],
          direction: 'two_way',
          autoSyncEnabled: false,
          syncFrequencyMinutes: 30,
          syncOnlyChanged: true,
          conflictPolicy: 'manual',
          deleteBehavior: 'preserve',
          syncAttachments: true,
          bridgeDriveAndNotion: true,
          lastRunAt: null,
          updatedAt: nowIso(),
        };
    const next: NotionSyncConfig = {
      ...current,
      ...patch,
      id: DEFAULT_SYNC_CONFIG_ID,
      updatedAt: nowIso(),
    };
    await db.runAsync(
      `INSERT INTO notion_sync_configs (
        id, enabled, connection_id, workspace_id, selected_category_ids_json, selected_database_ids_json,
        direction, auto_sync_enabled, sync_frequency_minutes, sync_only_changed, conflict_policy,
        delete_behavior, sync_attachments, bridge_drive_and_notion, last_run_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        enabled = excluded.enabled,
        connection_id = excluded.connection_id,
        workspace_id = excluded.workspace_id,
        selected_category_ids_json = excluded.selected_category_ids_json,
        selected_database_ids_json = excluded.selected_database_ids_json,
        direction = excluded.direction,
        auto_sync_enabled = excluded.auto_sync_enabled,
        sync_frequency_minutes = excluded.sync_frequency_minutes,
        sync_only_changed = excluded.sync_only_changed,
        conflict_policy = excluded.conflict_policy,
        delete_behavior = excluded.delete_behavior,
        sync_attachments = excluded.sync_attachments,
        bridge_drive_and_notion = excluded.bridge_drive_and_notion,
        last_run_at = excluded.last_run_at,
        updated_at = excluded.updated_at`,
      [
        next.id,
        next.enabled ? 1 : 0,
        next.connectionId,
        next.workspaceId,
        JSON.stringify(next.selectedCategoryIds),
        JSON.stringify(next.selectedDatabaseIds),
        next.direction,
        next.autoSyncEnabled ? 1 : 0,
        next.syncFrequencyMinutes,
        next.syncOnlyChanged ? 1 : 0,
        next.conflictPolicy,
        next.deleteBehavior,
        next.syncAttachments ? 1 : 0,
        next.bridgeDriveAndNotion ? 1 : 0,
        next.lastRunAt,
        next.updatedAt,
      ]
    );
    return next;
  },

  // Sync logs
  async logSync(entry: Omit<NotionSyncLog, 'id' | 'createdAt'>): Promise<NotionSyncLog> {
    const db = await getDatabase();
    const rec: NotionSyncLog = {
      ...entry,
      id: generateUUID(),
      createdAt: nowIso(),
    };
    await db.runAsync(
      `INSERT INTO notion_sync_logs (
        id, connection_id, direction, entity_type, entity_id, notion_page_id, status, message, details_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        rec.id,
        rec.connectionId,
        rec.direction,
        rec.entityType,
        rec.entityId,
        rec.notionPageId,
        rec.status,
        rec.message,
        rec.detailsJson,
        rec.createdAt,
      ]
    );
    return rec;
  },

  async listSyncLogs(limit = 60): Promise<NotionSyncLog[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      connection_id: string | null;
      direction: NotionSyncLog['direction'];
      entity_type: string;
      entity_id: string | null;
      notion_page_id: string | null;
      status: NotionSyncLog['status'];
      message: string;
      details_json: string;
      created_at: string;
    }>('SELECT * FROM notion_sync_logs ORDER BY created_at DESC LIMIT ?', [limit]);

    return rows.map((r) => ({
      id: r.id,
      connectionId: r.connection_id,
      direction: r.direction,
      entityType: r.entity_type,
      entityId: r.entity_id,
      notionPageId: r.notion_page_id,
      status: r.status,
      message: r.message,
      detailsJson: r.details_json,
      createdAt: r.created_at,
    }));
  },

  // Offline queue
  async enqueueSyncItem(
    input: Omit<NotionSyncQueueItem, 'id' | 'status' | 'retryCount' | 'lastError' | 'createdAt' | 'updatedAt'> & {
      status?: NotionSyncQueueItem['status'];
    }
  ): Promise<NotionSyncQueueItem> {
    const db = await getDatabase();
    const ts = nowIso();
    const item: NotionSyncQueueItem = {
      ...input,
      id: generateUUID(),
      status: input.status ?? 'queued',
      retryCount: 0,
      lastError: null,
      createdAt: ts,
      updatedAt: ts,
    };
    await db.runAsync(
      `INSERT INTO notion_sync_queue (
        id, connection_id, operation_type, sur_entity_type, sur_record_id, notion_page_id,
        notion_data_source_id, payload_json, status, retry_count, last_error, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        item.connectionId,
        item.operationType,
        item.surEntityType,
        item.surRecordId,
        item.notionPageId,
        item.notionDataSourceId,
        item.payloadJson,
        item.status,
        item.retryCount,
        item.lastError,
        item.createdAt,
        item.updatedAt,
      ]
    );
    return item;
  },

  async listQueueItems(statuses?: NotionSyncQueueItem['status'][]): Promise<NotionSyncQueueItem[]> {
    const db = await getDatabase();
    const activeStatuses = statuses ?? ['queued', 'in_progress', 'failed', 'paused'];
    const placeholders = activeStatuses.map(() => '?').join(', ');
    const rows = await db.getAllAsync<{
      id: string;
      connection_id: string | null;
      operation_type: NotionSyncQueueItem['operationType'];
      sur_entity_type: string;
      sur_record_id: string;
      notion_page_id: string | null;
      notion_data_source_id: string | null;
      payload_json: string;
      status: NotionSyncQueueItem['status'];
      retry_count: number;
      last_error: string | null;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT * FROM notion_sync_queue WHERE status IN (${placeholders}) ORDER BY created_at ASC`,
      activeStatuses
    );

    return rows.map((r) => ({
      id: r.id,
      connectionId: r.connection_id,
      operationType: r.operation_type,
      surEntityType: r.sur_entity_type,
      surRecordId: r.sur_record_id,
      notionPageId: r.notion_page_id,
      notionDataSourceId: r.notion_data_source_id,
      payloadJson: r.payload_json,
      status: r.status,
      retryCount: r.retry_count,
      lastError: r.last_error,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  },

  async updateQueueItem(
    id: string,
    patch: { status?: NotionSyncQueueItem['status']; lastError?: string | null; incrementRetry?: boolean; retryCount?: number }
  ): Promise<void> {
    const db = await getDatabase();
    const cur = await db.getFirstAsync<{ status: string; retry_count: number; last_error: string | null }>(
      'SELECT status, retry_count, last_error FROM notion_sync_queue WHERE id = ?',
      [id]
    );
    if (!cur) return;
    await db.runAsync(
      `UPDATE notion_sync_queue SET status = ?, retry_count = ?, last_error = ?, updated_at = ? WHERE id = ?`,
      [
        patch.status ?? cur.status,
        patch.retryCount !== undefined
          ? patch.retryCount
          : patch.incrementRetry
            ? cur.retry_count + 1
            : cur.retry_count,
        patch.lastError !== undefined ? patch.lastError : cur.last_error,
        nowIso(),
        id,
      ]
    );
  },

  async retryFailedQueueItems(): Promise<number> {
    const db = await getDatabase();
    const res = await db.runAsync(
      `UPDATE notion_sync_queue SET status = 'queued', retry_count = 0, last_error = NULL, updated_at = ? WHERE status = 'failed'`,
      [nowIso()]
    );
    return res.changes ?? 0;
  },

  // Conflicts
  async createConflict(
    input: Omit<NotionConflict, 'id' | 'status' | 'resolution' | 'resolvedAt' | 'createdAt'>
  ): Promise<NotionConflict> {
    const db = await getDatabase();
    const rec: NotionConflict = {
      ...input,
      id: generateUUID(),
      status: 'open',
      resolution: null,
      resolvedAt: null,
      createdAt: nowIso(),
    };
    await db.runAsync(
      `INSERT INTO notion_conflicts (
        id, mapping_id, sur_entity_type, sur_record_id, notion_page_id, title,
        local_snapshot_json, notion_snapshot_json, local_updated_at, notion_updated_at,
        status, resolution, resolved_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        rec.id,
        rec.mappingId,
        rec.surEntityType,
        rec.surRecordId,
        rec.notionPageId,
        rec.title,
        rec.localSnapshotJson,
        rec.notionSnapshotJson,
        rec.localUpdatedAt,
        rec.notionUpdatedAt,
        rec.status,
        rec.resolution,
        rec.resolvedAt,
        rec.createdAt,
      ]
    );
    return rec;
  },

  async listConflicts(status: 'open' | 'resolved' | 'all' = 'open'): Promise<NotionConflict[]> {
    const db = await getDatabase();
    const rows =
      status === 'all'
        ? await db.getAllAsync<{
            id: string;
            mapping_id: string;
            sur_entity_type: string;
            sur_record_id: string;
            notion_page_id: string;
            title: string;
            local_snapshot_json: string;
            notion_snapshot_json: string;
            local_updated_at: string;
            notion_updated_at: string;
            status: NotionConflict['status'];
            resolution: NotionConflict['resolution'];
            resolved_at: string | null;
            created_at: string;
          }>('SELECT * FROM notion_conflicts ORDER BY created_at DESC')
        : await db.getAllAsync<{
            id: string;
            mapping_id: string;
            sur_entity_type: string;
            sur_record_id: string;
            notion_page_id: string;
            title: string;
            local_snapshot_json: string;
            notion_snapshot_json: string;
            local_updated_at: string;
            notion_updated_at: string;
            status: NotionConflict['status'];
            resolution: NotionConflict['resolution'];
            resolved_at: string | null;
            created_at: string;
          }>('SELECT * FROM notion_conflicts WHERE status = ? ORDER BY created_at DESC', [status]);

    return rows.map((r) => ({
      id: r.id,
      mappingId: r.mapping_id,
      surEntityType: r.sur_entity_type,
      surRecordId: r.sur_record_id,
      notionPageId: r.notion_page_id,
      title: r.title,
      localSnapshotJson: r.local_snapshot_json,
      notionSnapshotJson: r.notion_snapshot_json,
      localUpdatedAt: r.local_updated_at,
      notionUpdatedAt: r.notion_updated_at,
      status: r.status,
      resolution: r.resolution,
      resolvedAt: r.resolved_at,
      createdAt: r.created_at,
    }));
  },

  async resolveConflict(conflictId: string, resolution: NonNullable<NotionConflict['resolution']>): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `UPDATE notion_conflicts SET status = 'resolved', resolution = ?, resolved_at = ? WHERE id = ?`,
      [resolution, nowIso(), conflictId]
    );
  },

  // Migration & Seeder History
  async recordMigration(input: Omit<NotionMigrationRecord, 'id' | 'executedAt'>): Promise<NotionMigrationRecord> {
    const db = await getDatabase();
    const rec: NotionMigrationRecord = {
      ...input,
      id: generateUUID(),
      executedAt: nowIso(),
    };
    await db.runAsync(
      `INSERT INTO notion_migrations (
        id, migration_key, schema_version, migration_version, seeder_name, status,
        records_processed, records_created, records_updated, records_skipped, errors_json, executed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        rec.id,
        rec.migrationKey,
        rec.schemaVersion,
        rec.migrationVersion,
        rec.seederName,
        rec.status,
        rec.recordsProcessed,
        rec.recordsCreated,
        rec.recordsUpdated,
        rec.recordsSkipped,
        rec.errorsJson,
        rec.executedAt,
      ]
    );
    return rec;
  },

  async listMigrations(limit = 50): Promise<NotionMigrationRecord[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      migration_key: string;
      schema_version: number;
      migration_version: string;
      seeder_name: string;
      status: NotionMigrationRecord['status'];
      records_processed: number;
      records_created: number;
      records_updated: number;
      records_skipped: number;
      errors_json: string;
      executed_at: string;
    }>('SELECT * FROM notion_migrations ORDER BY executed_at DESC LIMIT ?', [limit]);

    return rows.map((r) => ({
      id: r.id,
      migrationKey: r.migration_key,
      schemaVersion: r.schema_version,
      migrationVersion: r.migration_version,
      seederName: r.seeder_name,
      status: r.status,
      recordsProcessed: r.records_processed,
      recordsCreated: r.records_created,
      recordsUpdated: r.records_updated,
      recordsSkipped: r.records_skipped,
      errorsJson: r.errors_json,
      executedAt: r.executed_at,
    }));
  },

  // Backups
  async saveBackupRecord(input: Omit<NotionBackupRecord, 'id' | 'createdAt'>): Promise<NotionBackupRecord> {
    const db = await getDatabase();
    const rec: NotionBackupRecord = {
      ...input,
      id: generateUUID(),
      createdAt: nowIso(),
    };
    await db.runAsync(
      `INSERT INTO notion_backups (
        id, file_name, backup_scope, schema_version, migration_version, size_bytes,
        record_count, attachment_count, local_path, checksum, manifest_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        rec.id,
        rec.fileName,
        rec.backupScope,
        rec.schemaVersion,
        rec.migrationVersion,
        rec.sizeBytes,
        rec.recordCount,
        rec.attachmentCount,
        rec.localPath,
        rec.checksum,
        rec.manifestJson,
        rec.createdAt,
      ]
    );
    return rec;
  },

  async listBackups(limit = 40): Promise<NotionBackupRecord[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      file_name: string;
      backup_scope: NotionBackupRecord['backupScope'];
      schema_version: number;
      migration_version: string;
      size_bytes: number;
      record_count: number;
      attachment_count: number;
      local_path: string | null;
      checksum: string;
      manifest_json: string;
      created_at: string;
    }>('SELECT * FROM notion_backups ORDER BY created_at DESC LIMIT ?', [limit]);

    return rows.map((r) => ({
      id: r.id,
      fileName: r.file_name,
      backupScope: r.backup_scope,
      schemaVersion: r.schema_version,
      migrationVersion: r.migration_version,
      sizeBytes: r.size_bytes,
      recordCount: r.record_count,
      attachmentCount: r.attachment_count,
      localPath: r.local_path,
      checksum: r.checksum,
      manifestJson: r.manifest_json,
      createdAt: r.created_at,
    }));
  },

  // User safety controls
  async clearLocalCacheAndMappings(opts: { removeMappings?: boolean }): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM notion_workspaces');
    await db.runAsync('DELETE FROM notion_sync_logs');
    await db.runAsync("DELETE FROM notion_sync_queue WHERE status IN ('completed', 'cancelled')");
    if (opts.removeMappings) {
      await db.runAsync('DELETE FROM notion_page_mappings');
      await db.runAsync('DELETE FROM notion_database_mappings');
      await db.runAsync('DELETE FROM notion_category_mappings');
      await db.runAsync('DELETE FROM notion_conflicts');
    }
  },
};

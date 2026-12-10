export type NotionAuthType = 'oauth' | 'internal';
export type NotionConnectionStatus = 'active' | 'expired' | 'disconnected' | 'error';

export type NotionSyncDirection =
  | 'notion_to_sur'
  | 'sur_to_notion'
  | 'two_way'
  | 'drive_to_notion'
  | 'local_to_notion';

export type NotionConflictPolicy = 'manual' | 'prefer_notion' | 'prefer_sur_sangrah' | 'keep_both';
export type NotionDeleteBehavior = 'archive_remote_and_trash_local' | 'preserve' | 'trash_local_only';
export type NotionDatabaseViewMode = 'table' | 'board' | 'list' | 'gallery' | 'calendar' | 'timeline';

export type NotionSyncEntityKind =
  | 'bhajan'
  | 'category'
  | 'pdf_book'
  | 'performance_list'
  | 'music_track'
  | 'event_booking'
  | 'raag';

export interface NotionRichTextAnnotations {
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  underline?: boolean;
  code?: boolean;
  color?: string;
}

export interface NotionRichText {
  plain_text: string;
  href?: string | null;
  type?: 'text' | 'mention' | 'equation';
  annotations?: NotionRichTextAnnotations;
  equation?: { expression: string };
}

export type NotionSupportedBlockType =
  | 'paragraph'
  | 'heading_1'
  | 'heading_2'
  | 'heading_3'
  | 'bulleted_list_item'
  | 'numbered_list_item'
  | 'to_do'
  | 'toggle'
  | 'quote'
  | 'callout'
  | 'code'
  | 'table'
  | 'table_row'
  | 'image'
  | 'file'
  | 'pdf'
  | 'audio'
  | 'video'
  | 'bookmark'
  | 'equation'
  | 'divider'
  | 'child_page'
  | 'child_database'
  | 'embed'
  | 'unsupported';

export interface NotionBlockNode {
  id: string;
  type: NotionSupportedBlockType | string;
  hasChildren: boolean;
  lastEditedTime?: string;
  richText?: NotionRichText[];
  checked?: boolean;
  language?: string;
  color?: string;
  iconEmoji?: string | null;
  url?: string | null;
  caption?: NotionRichText[];
  fileName?: string | null;
  expression?: string;
  title?: string;
  tableWidth?: number;
  hasColumnHeader?: boolean;
  hasRowHeader?: boolean;
  cells?: NotionRichText[][];
  children?: NotionBlockNode[];
  rawUnsupportedType?: string;
}

export interface NotionPropertySchema {
  id: string;
  name: string;
  type: string;
  options?: { id?: string; name: string; color?: string }[];
  readOnlyApi?: boolean;
}

export interface NotionPageSummary {
  id: string;
  title: string;
  icon: string | null;
  coverUrl: string | null;
  url: string;
  parentType: 'workspace' | 'page_id' | 'database_id' | 'data_source_id' | 'block_id';
  parentId: string | null;
  databaseId?: string | null;
  dataSourceId?: string | null;
  archived: boolean;
  createdTime: string;
  lastEditedTime: string;
  properties: Record<string, unknown>;
}

export interface NotionDataSourceSummary {
  id: string;
  databaseId: string;
  title: string;
  icon: string | null;
  url: string;
  parentType: string;
  parentId: string | null;
  lastEditedTime: string;
  properties: Record<string, NotionPropertySchema>;
  supportedViews: NotionDatabaseViewMode[];
  apiLimitations: string[];
}

export interface NotionConnection {
  id: string;
  userId: string;
  authType: NotionAuthType;
  workspaceId: string;
  workspaceName: string;
  workspaceIcon: string | null;
  botId: string | null;
  ownerLabel: string;
  scopes: string[];
  status: NotionConnectionStatus;
  lastValidatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotionWorkspace {
  id: string;
  connectionId: string;
  workspaceId: string;
  name: string;
  icon: string | null;
  apiVersion: string;
  pageCount: number;
  databaseCount: number;
  lastDiscoveredAt: string | null;
  updatedAt: string;
}

export interface NotionPageMapping {
  id: string;
  connectionId: string;
  workspaceId: string;
  surEntityType: NotionSyncEntityKind | 'generic_page';
  surRecordId: string;
  notionPageId: string;
  notionDatabaseId: string | null;
  notionDataSourceId: string | null;
  notionUrl: string;
  parentNotionPageId: string | null;
  parentSurRecordId: string | null;
  categoryId: string | null;
  sourceProvider: 'notion' | 'sur_sangrah' | 'google_drive' | 'local';
  title: string;
  localUpdatedAt: string | null;
  remoteUpdatedAt: string | null;
  lastSyncedAt: string | null;
  checksum: string | null;
  syncStatus: 'synced' | 'pending' | 'conflict' | 'error';
  conflictStatus: 'none' | 'detected' | 'resolved';
  lastError: string | null;
  metadataJson: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotionDatabaseMapping {
  id: string;
  connectionId: string;
  workspaceId: string;
  notionDatabaseId: string;
  notionDataSourceId: string;
  title: string;
  notionUrl: string;
  targetEntityType: NotionSyncEntityKind;
  targetCategoryId: string | null;
  propertyMapJson: string;
  enabled: boolean;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotionCategoryMapping {
  id: string;
  connectionId: string;
  workspaceId: string;
  notionSourceId: string;
  notionSourceType: 'page' | 'data_source' | 'database' | 'tag';
  notionSourceName: string;
  surCategoryId: string;
  surCategoryName: string;
  targetEntityType: NotionSyncEntityKind;
  autoImportChildren: boolean;
  syncEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotionSyncConfig {
  id: string;
  enabled: boolean;
  connectionId: string | null;
  workspaceId: string | null;
  selectedCategoryIds: string[];
  selectedDatabaseIds: string[];
  direction: NotionSyncDirection;
  autoSyncEnabled: boolean;
  syncFrequencyMinutes: number;
  syncOnlyChanged: boolean;
  conflictPolicy: NotionConflictPolicy;
  deleteBehavior: NotionDeleteBehavior;
  syncAttachments: boolean;
  bridgeDriveAndNotion: boolean;
  lastRunAt: string | null;
  updatedAt: string;
}

export interface NotionSyncLog {
  id: string;
  connectionId: string | null;
  direction: NotionSyncDirection | 'import' | 'backup' | 'webhook';
  entityType: string;
  entityId: string | null;
  notionPageId: string | null;
  status: 'success' | 'failed' | 'conflict' | 'skipped' | 'info';
  message: string;
  detailsJson: string;
  createdAt: string;
}

export interface NotionSyncQueueItem {
  id: string;
  connectionId: string | null;
  operationType: 'CREATE' | 'UPDATE' | 'ARCHIVE' | 'IMPORT' | 'ATTACHMENT_SYNC';
  surEntityType: string;
  surRecordId: string;
  notionPageId: string | null;
  notionDataSourceId: string | null;
  payloadJson: string;
  status: 'queued' | 'in_progress' | 'completed' | 'failed' | 'paused' | 'cancelled';
  retryCount: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotionConflict {
  id: string;
  mappingId: string;
  surEntityType: string;
  surRecordId: string;
  notionPageId: string;
  title: string;
  localSnapshotJson: string;
  notionSnapshotJson: string;
  localUpdatedAt: string;
  notionUpdatedAt: string;
  status: 'open' | 'resolved';
  resolution: 'keep_local' | 'keep_notion' | 'save_both' | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface NotionMigrationRecord {
  id: string;
  migrationKey: string;
  schemaVersion: number;
  migrationVersion: string;
  seederName: string;
  status: 'completed' | 'failed' | 'rolled_back';
  recordsProcessed: number;
  recordsCreated: number;
  recordsUpdated: number;
  recordsSkipped: number;
  errorsJson: string;
  executedAt: string;
}

export interface NotionBackupManifestAttachment {
  id: string;
  entityType: string;
  recordId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  localUri: string | null;
  driveFileId: string | null;
  notionFileUrl: string | null;
  sha256: string | null;
}

export interface NotionBackupRecord {
  id: string;
  fileName: string;
  backupScope: 'full_app' | 'notion_workspace' | 'category' | 'selected_pages' | 'incremental';
  schemaVersion: number;
  migrationVersion: string;
  sizeBytes: number;
  recordCount: number;
  attachmentCount: number;
  localPath: string | null;
  checksum: string;
  manifestJson: string;
  createdAt: string;
}

export interface NotionDiscoveryResult {
  workspace: NotionWorkspace;
  pages: NotionPageSummary[];
  dataSources: NotionDataSourceSummary[];
  totalDiscovered: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export interface NotionImportPreview {
  totalSelected: number;
  newRecordsCount: number;
  existingMappedCount: number;
  conflictCount: number;
  items: {
    notionId: string;
    kind: 'page' | 'data_source_row';
    title: string;
    targetEntityType: NotionSyncEntityKind;
    targetCategoryId: string | null;
    status: 'new' | 'already_mapped' | 'conflict';
    existingSurId?: string;
    notionUrl: string;
  }[];
}

# Database Schema

Sur Sangrah extends both **Local SQLite** (Migration v7 in [`src/db/migrations.ts`](../../src/db/migrations.ts)) and **Cloudflare D1** ([`worker/schema.ts`](../../worker/schema.ts)) without altering existing production tables.

## Entity Relationship Diagram

```mermaid
erDiagram
  notion_connections ||--o{ notion_workspaces : owns
  notion_connections ||--o{ notion_page_mappings : maps
  notion_connections ||--o{ notion_database_mappings : maps
  notion_connections ||--o{ notion_category_mappings : configures
  notion_page_mappings ||--o{ notion_conflicts : tracks
  notion_page_mappings }o--|| categories : belongs_to
  notion_database_mappings }o--|| categories : defaults_to
  notion_connections ||--o{ notion_sync_configs : configures
  notion_connections ||--o{ notion_sync_logs : logs
  notion_connections ||--o{ notion_sync_queue : queues
```

## Local SQLite Tables (Migration v7 — `NOTION_ECOSYSTEM_TABLES_SQL`)

| Table | Purpose | Key Columns |
| --- | --- | --- |
| `notion_connections` | Sanitized client metadata (zero secrets) | `id`, `user_id`, `auth_type`, `workspace_id`, `workspace_name`, `status`, `last_validated_at` |
| `notion_workspaces` | Cached workspace stats & API version | `id`, `connection_id`, `workspace_id`, `api_version`, `page_count`, `database_count` |
| `notion_page_mappings` | Link between Sur Sangrah & Notion IDs | `id`, `sur_entity_type`, `sur_record_id`, `notion_page_id`, `notion_database_id`, `notion_data_source_id`, `notion_url`, `parent_notion_page_id`, `category_id`, `checksum`, `sync_status`, `conflict_status` |
| `notion_database_mappings` | Mapped Notion data sources -> entities | `id`, `notion_database_id`, `notion_data_source_id`, `target_entity_type`, `target_category_id`, `property_map_json`, `enabled` |
| `notion_category_mappings` | Notion page/DB -> Sur Sangrah category rules | `id`, `notion_source_id`, `notion_source_type`, `sur_category_id`, `target_entity_type`, `auto_import_children`, `sync_enabled` |
| `notion_sync_configs` | User synchronization rules & schedule | `id`, `enabled`, `direction`, `auto_sync_enabled`, `sync_frequency_minutes`, `sync_only_changed`, `conflict_policy`, `delete_behavior`, `sync_attachments`, `bridge_drive_and_notion` |
| `notion_sync_logs` | Audit log & error diagnostics | `id`, `connection_id`, `direction`, `entity_type`, `entity_id`, `notion_page_id`, `status`, `message` |
| `notion_sync_queue` | Offline retry queue for pending Notion writes | `id`, `operation_type`, `sur_entity_type`, `sur_record_id`, `notion_page_id`, `notion_data_source_id`, `status`, `retry_count`, `last_error` |
| `notion_conflicts` | Concurrent edit snapshots & resolution state | `id`, `mapping_id`, `sur_record_id`, `notion_page_id`, `local_snapshot_json`, `notion_snapshot_json`, `status`, `resolution` |
| `notion_migrations` | Execution history of seeders & restores | `id`, `migration_key`, `schema_version`, `migration_version`, `seeder_name`, `status`, `records_processed` |
| `notion_backups` | Backup history, checksums & manifests | `id`, `file_name`, `backup_scope`, `schema_version`, `size_bytes`, `record_count`, `attachment_count`, `checksum` |

## Cloudflare D1 Server Tables (`worker/schema.ts`)

- `cloud_notion_connections`: Includes `encrypted_token` and `encrypted_refresh_token` encrypted using `AES-256-GCM`.
- `cloud_notion_workspaces`: Stores server-side discovery timestamps and counts.
- `cloud_notion_webhook_events`: Stores verified incoming Notion webhook payloads for client reconciliation.

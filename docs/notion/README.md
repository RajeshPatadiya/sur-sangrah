# Sur Sangrah — Complete Notion Ecosystem Integration

Sur Sangrah integrates **Notion** as a first-class workspace browser, data provider, import source, two-way synchronization partner, and backup/migration target alongside Local SQLite, Google Drive, Central Cloudflare D1, MongoDB, MySQL, and PostgreSQL/REST backends.

## Key Capabilities

- **Official SDK & Latest API**: Powered on the backend Cloudflare Worker by `@notionhq/client` targeting **`Notion-Version: 2025-09-03`** with multi-source databases (`dataSources`), paginated discovery, recursive block trees, file metadata, retries/rate-limit backoff, and webhook signature verification.
- **Zero Client-Side Secrets**: Notion OAuth Client Secret, webhook verification tokens, internal integration secrets, and OAuth tokens are stored exclusively on the backend in Cloudflare D1 encrypted with AES-256-GCM (`worker/crypto.ts`).
- **Notion Workspace Module** (`src/app/notion/index.tsx`): Cross-platform Notion workspace UI with responsive desktop split sidebar / mobile drawer, hierarchical page tree, search, favorites, recent pages, breadcrumb navigation, reusable Notion block renderer (`paragraph`, headings `1-3`, bullets, numbered lists, to-do checkboxes, toggles, quotes, callouts, code, tables, images, files/PDFs, bookmarks, equations, dividers, child pages/databases, embeds), 6 database views (`Table`, `Board`, `List`, `Gallery`, `Calendar`, `Timeline`), inline editing, page creation, archiving, and `Open in Notion` deep links.
- **Import Center & Category Mapping** (`src/app/settings/integrations/notion/import.tsx`): Discover accessible pages & data sources, inspect counts, dynamically map Notion folders/databases into existing Sur Sangrah categories (`categoryRepo`), preview imports, pause/resume/cancel jobs, and retry failed records.
- **Two-Way Sync Engine** (`src/services/notion/notionSyncEngine.ts`, `src/app/settings/integrations/notion/sync.tsx`): Supports `Notion -> Sur Sangrah`, `Sur Sangrah -> Notion`, `Two-Way`, `Google Drive <-> Notion`, and `Local Storage <-> Notion` with offline retry queueing, conflict detection & resolution UI, webhook reconciliation, and audit logs.
- **Backup, Migration & Idempotent Seeders** (`src/services/notion/notionBackupMigrationEngine.ts`, `src/app/settings/backup.tsx`): Schema-versioned backups (full, Notion workspace, category, selected pages, incremental), separate attachment manifests, non-destructive merge restore, and reusable idempotent seeders.

## Documentation Index

1. [Existing Architecture Audit](./EXISTING_ARCHITECTURE_AUDIT.md)
2. [Integration Architecture](./INTEGRATION_ARCHITECTURE.md)
3. [Notion Developer Setup](./NOTION_DEVELOPER_SETUP.md)
4. [OAuth Configuration](./OAUTH_CONFIGURATION.md)
5. [Database Schema](./DATABASE_SCHEMA.md)
6. [Data Mapping](./DATA_MAPPING.md)
7. [Import & Export](./IMPORT_EXPORT.md)
8. [Sync Engine](./SYNC_ENGINE.md)
9. [Backup & Restore](./BACKUP_RESTORE.md)
10. [Migration Seeders](./MIGRATION_SEEDERS.md)
11. [API Reference](./API_REFERENCE.md)
12. [Android Configuration](./ANDROID_CONFIGURATION.md)
13. [iOS Configuration](./IOS_CONFIGURATION.md)
14. [Web Configuration](./WEB_CONFIGURATION.md)
15. [Security](./SECURITY.md)
16. [Troubleshooting](./TROUBLESHOOTING.md)
17. [Maintenance](./MAINTENANCE.md)

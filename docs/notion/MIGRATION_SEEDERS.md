# Migration Seeders (`notionBackupMigrationEngine.ts`)

All migration seeders are designed to be **idempotent** (safe to run repeatedly without creating duplicates or truncating production data) and record execution metrics into `notion_migrations`.

## Available Seeders

| Seeder Key | Purpose | Idempotency Mechanism |
| --- | --- | --- |
| `initial_notion_import` | Validates initial Notion-to-Sur-Sangrah record bindings and queues missing targets. | Verifies target record existence via `bhajanRepo.getById` / `pdfRepo.getById` before flagging `pending`. |
| `reimport_idempotent` | Re-runs mapping verification across mapped Notion records. | Skips any mapping whose local target record exists cleanly (`recordsSkipped`). |
| `category_migration` | Repairs uncategorized or orphaned Bhajans created prior to category normalization. | Only updates records where `categoryId` is missing or invalid against active `categories`. |
| `relationship_restoration` | Restores `parentSurRecordId` foreign links from preserved `parentNotionPageId` hierarchy. | Only patches mappings where `parentSurRecordId IS NULL` and parent exists in `notion_page_mappings`. |
| `legacy_schema_upgrade` | Upgrades older Sur Sangrah v1–v6 records missing SHA-256 `checksum` digests for Notion 2-way diffing. | Filters `WHERE deleted_at IS NULL AND checksum IS NULL` so already-checksummed rows are untouched. |

## Execution Tracking

Each run saves a `NotionMigrationRecord` in SQLite `notion_migrations`:
- `migrationKey`, `schemaVersion`, `migrationVersion`, `seederName`, `status`
- `recordsProcessed`, `recordsCreated`, `recordsUpdated`, `recordsSkipped`
- `errorsJson`, `executedAt`

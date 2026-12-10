# Integration Architecture

Sur Sangrah embeds Notion as an independent, provider-based integration without altering or replacing Google Drive, Local SQLite, or existing backend adapters.

## System Topology

```mermaid
flowchart TB
  subgraph Clients["Sur Sangrah Clients (Android / iOS / Web)"]
    UI["Notion Workspace (/notion)\nImport Center\nSync Settings\nBackup & Migration"]
    ENG["Shared Business Logic (src/services/notion/)\nnotionImportEngine\nnotionSyncEngine\nnotionMapper\nnotionBackupMigrationEngine"]
    DB[("Local SQLite (v7)\n11 Notion Tables +\nCore Sur Sangrah Tables")]
    GDRIVE["Google Drive Sync\n(googleDriveApi + syncEngine)"]
  end

  subgraph Backend["Cloudflare Worker (/api/notion/*) + D1"]
    ROUTER["worker/router.ts -> worker/notion.ts"]
    CRYPTO["AES-256-GCM Token Vault\n(worker/crypto.ts)"]
    D1[("Cloudflare D1\ncloud_notion_connections\ncloud_notion_workspaces\ncloud_notion_webhook_events")]
    SDK["@notionhq/client (v5.35.0)\nNotion-Version: 2025-09-03"]
  end

  NOTION[("Notion Cloud Platform\nOAuth 2.0 / REST API / Webhooks")]

  UI --> ENG
  ENG --> DB
  ENG <--> GDRIVE
  ENG -->|HTTPS + Sur Sangrah Session JWT| ROUTER
  ROUTER --> CRYPTO
  CRYPTO <--> D1
  ROUTER --> SDK
  SDK <--> NOTION
  NOTION -->|Signed Webhooks| ROUTER
```

## Module Responsibilities

| Layer | File(s) | Purpose |
| --- | --- | --- |
| Backend Worker API | `worker/notion.ts`, `worker/router.ts`, `worker/crypto.ts`, `worker/schema.ts` | Executes all `@notionhq/client` API calls server-side, handles OAuth 2.0 exchange, encrypts tokens with AES-256-GCM, verifies webhooks. |
| Transport Client | `src/services/notion/notionApiClient.ts` | Platform-independent HTTP client using Sur Sangrah JWT (`Authorization: Bearer ...`). Zero Notion secrets stored in client apps. |
| Local Persistence | `src/db/schema.ts`, `src/db/migrations.ts`, `src/db/repositories/notionRepo.ts` | Stores sanitized connection metadata, workspace discovery stats, mappings, offline queue, conflicts, logs, migrations, backups. |
| Mapping Layer | `src/services/notion/notionMapper.ts` | Converts Notion pages, recursive blocks, properties & attachments to/from Bhajans, Books, Music, Raags, Events & Performance Lists. |
| Import & Sync | `src/services/notion/notionImportEngine.ts`, `notionSyncEngine.ts` | Pausable/resumable import jobs, preview diffs, two-way reconciliation, conflict detection, Drive & Local bridges. |
| Backup & Seeders | `src/services/notion/notionBackupMigrationEngine.ts` | Versioned JSON backups, attachment manifests, merge restore without truncation, and idempotent migration seeders. |
| Cross-Platform UI | `src/app/notion/index.tsx`, `src/app/settings/integrations/notion/*`, `src/components/notion/*` | Workspace sidebar/drawer, block renderer, 6 database views, import center, sync configuration & backup manager. |

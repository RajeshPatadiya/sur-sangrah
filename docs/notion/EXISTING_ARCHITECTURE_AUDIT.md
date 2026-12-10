# Sur Sangrah — Existing Architecture Audit (Phase 1)

## 1. Runtime & Framework Versions

Inspected directly from [`package.json`](../../package.json), [`app.json`](../../app.json), and [`tsconfig.json`](../../tsconfig.json):

| Component | Version / Configuration | Notes |
| --- | --- | --- |
| React | `19.3.0` (`react-dom` `19.3.0`) | React Compiler enabled (`experiments.reactCompiler: true`) |
| React Native | `0.88.2` (`react-native-web` `~0.21.0`) | Hybrid Android, iOS, and Web |
| Expo SDK | `~58.1.2` (`expo-router ~58.0.35`) | Managed CNG (`ios/` and `android/` generated via plugins) |
| TypeScript | `~6.0.3` (`strict: true`, `@/*` -> `./src/*`) | Checked via `npm run typecheck` (`tsc --noEmit`) |
| State & Data | `zustand ^5.1.0`, `@tanstack/react-query ^5.108.5` | Auth (`useAuthStore`), App (`useAppStore`) |
| Local DB | `expo-sqlite ~58.0.18`, `sql.js ^1.17.0` (tests) | Cross-platform `DatabaseAdapter` (`src/db/client.ts`) |
| Web Bundling & Hosting | `expo export --platform web`, `wrangler.jsonc` | Static SPA assets + Cloudflare Worker `/api/*` |
| Notion SDK | `@notionhq/client 5.35.0` | Official SDK defaulting to `Notion-Version: 2025-09-03` |

## 2. Navigation & UI System

- **Routing**: Expo Router v58 file-based routes inside `src/app/` with typed routes (`experiments.typedRoutes: true`).
- **Root Layout** ([`src/app/_layout.tsx`](../../src/app/_layout.tsx)): Wraps app with `GestureHandlerRootView`, `SafeAreaProvider`, `QueryClientProvider`, `ThemeProvider`, `PinLockGate`, `CloudAuthGate`, `Stack`, and global `MiniAudioPlayer`, plus global crash capture (`installGlobalCrashHandlers()`).
- **Bottom Tabs** ([`src/app/(tabs)/_layout.tsx`](../../src/app/(tabs)/_layout.tsx)): 5 RBAC-gated tabs (`Home`, `Library`, `Performance`, `Riyaz`, `More`). Non-tab modules launch from `Home` quick shortcuts and [`src/app/(tabs)/more.tsx`](../../src/app/(tabs)/more.tsx) (`Studio Modules`).
- **Design System**: Centralized light/dark palettes + accent presets (`saffron`, `indigo`, `crimson`, `teal`) + Noto Gujarati/Devanagari fonts in [`src/theme/ThemeProvider.tsx`](../../src/theme/ThemeProvider.tsx) and reusable primitives (`AppHeader`, `Card`, `Chip`, `PrimaryButton`, `SearchInput`, `SectionTitle`, `EmptyState`, `LoadingView`) in [`src/components/ui.tsx`](../../src/components/ui.tsx).

## 3. Existing Backend & Security Architecture

- **Cloudflare Worker + D1** ([`wrangler.jsonc`](../../wrangler.jsonc), [`worker/index.ts`](../../worker/index.ts), [`worker/router.ts`](../../worker/router.ts), [`worker/schema.ts`](../../worker/schema.ts)):
  - Handles `/api/*` ahead of static Web SPA assets (`run_worker_first: ["/api/*"]`).
  - Uses Cloudflare D1 (`env.DB`) for `cloud_access_packages`, `cloud_users`, `cloud_global_settings`, and `cloud_records`.
  - Authentication uses PBKDF2-SHA256 (`100_000` iterations) + HMAC-SHA256 JWT (`worker/crypto.ts` signed with `env.AUTH_TOKEN_SECRET`).
  - Admin bootstrap (`patadiya.rajesh2013@gmail.com` / environment-configured credentials) + RBAC capability & module checks in `src/config/accessControl.ts`.
- **Self-Hosted / Optional Relational Bridges** (`server/bridge.mjs`, `server/mysql_schema.sql`, `server/postgres_schema.sql`): Optional REST bridge schemas for MySQL/PostgreSQL deployments.
- **Mobile Credential Storage** (`src/utils/secureStorage.ts`): Abstracts `expo-secure-store` on Android/iOS (Keychain/Keystore) with browser storage fallback on Web. Private Notion integration tokens and OAuth client secrets **must NOT** use client storage and are hosted strictly in the Worker backend + encrypted D1 rows.

## 4. Database, Data Models & Migrations

- **Local SQLite Adapter** ([`src/db/client.ts`](../../src/db/client.ts)):
  - Uses synchronous `require('expo-sqlite')` so Metro Web builds include SQLite cleanly.
  - Serializes Web transactions via `webTxQueue` + uses `withExclusiveTransactionAsync` on Native.
  - Exposes `setDatabaseAdapter()` so Jest runs real SQL migrations against `sql.js`.
- **Schema & Migrations** ([`src/db/schema.ts`](../../src/db/schema.ts), [`src/db/migrations.ts`](../../src/db/migrations.ts)):
  - Current migrations: v1 (`initial_sur_sangrah_schema`), v2 (`add_configurable_storage_backends`), v3 (`add_event_bookings_table`), v4 (`add_taal_kit_and_drm_flags`), v5 (`expand_eight_prahar_raag_catalog`), v6 (`add_global_time_format_and_hidden_shortcuts`).
  - Core entity tables: `categories`, `subcategories`, `bhajans`, `pdf_books`, `pdf_bookmarks`, `pdf_page_references`, `performance_lists`, `performance_list_items`, `music_tracks`, `music_albums`, `playlists`, `raags`, `thaats`, `prahars`, `favorites`, `riyaz_routines`, `riyaz_sessions`, `posters`, `event_bookings`, `taal_kit_items`, `sync_operations`, `sync_conflicts`, `backup_history`, `activity_logs`.
- **Seeded Categories** ([`src/db/seed.ts`](../../src/db/seed.ts)):
  - Bhajan kinds: `Santvani`, `Bhajan`, `Lokgeet`, `Garba`, `Gazal`, `Aarti`, `Dhun`, `Prabhatiya`, `Paramparagat`, `Other Bhajans` (+ Performance & PDF categories, user-extensible via `/categories`).

## 5. Existing Storage, Sync, PDF, Backup & Platform Modules

- **Pluggable Backend Registry** ([`src/services/storageBackends/backendRegistry.ts`](../../src/services/storageBackends/backendRegistry.ts)): Supports `local_only` / `google_drive` media and `local_sqlite_only`, `google_drive_json`, `central_cloud`, `mongodb`, `mysql`, `postgres_rest` structured backends via `RemoteDatabaseAdapter`.
- **Google Drive Sync** (`src/services/googleDriveAuth.ts`, `src/services/googleDriveApi.ts`, `src/services/syncEngine.ts`):
  - Full OAuth 2.0 + Drive folder hierarchy (`Sur Sangrah` -> `Database`, `PDF Books`, `Music Library`, `Taal Kit`, `Posters`, `Backups`, etc.), offline `sync_operations` queue, conflict UI (`/drive`), and direct-upload discovery with `drive.readonly` + `drive.file`.
- **PDF Reader**: `src/app/pdf/index.tsx`, `src/app/pdf/[id].tsx`, `src/components/pdf/PdfViewer.tsx` / `PdfViewer.native.tsx` (inbuilt page-flip reader on Web via `pdfjs-dist` HTML canvas + Native fallback).
- **Backup & Restore** (`src/services/backupService.ts`, `src/app/settings/backup.tsx`): JSON/CSV/TXT/PDF/ZIP export (`jszip`, `expo-print`, `expo-sharing`) + diffed restore preview without truncation.

## 6. Strategic Integration Plan for Notion

1. **Preserve all existing modules**: Keep local SQLite, Google Drive, Central Cloud D1, MongoDB/MySQL/Postgres adapters, PDF reader, and Performance Lists completely intact.
2. **Backend Security Boundary**: Add [`worker/notion.ts`](../../worker/notion.ts) + D1 schema tables (`notion_connections`, `notion_workspaces`, `notion_webhook_events`) with AES-256-GCM encrypted token storage in `worker/crypto.ts`, powered by `@notionhq/client` (`2025-09-03` `dataSources` + `databases` + `pages` + `blocks` + `oauth`).
3. **Local Persistence**: Add Migration v7 (`add_notion_ecosystem_tables`) in `src/db/migrations.ts` creating the 11 logical Notion tables (`notion_connections`, `notion_workspaces`, `notion_page_mappings`, `notion_database_mappings`, `notion_category_mappings`, `notion_sync_configs`, `notion_sync_logs`, `notion_sync_queue`, `notion_conflicts`, `notion_migrations`, `notion_backups`) + `src/db/repositories/notionRepo.ts`.
4. **Provider & Sync Architecture**: Add `NotionWorkspaceProvider` & `notionSyncEngine.ts` + `notionImportEngine.ts` + `notionBackupMigrationEngine.ts`, orchestrating Local <-> Notion, Google Drive <-> Notion, and Two-Way conflict-safe sync alongside existing Google Drive sync.
5. **UI & Navigation**: Add `Notion Workspace` (`/notion`, linked in Studio Modules + RBAC `notion_workspace`), `Settings -> Integrations -> Notion` (`/settings/integrations/notion`, `/import`, `/sync`), and upgrade `/settings/backup` to unified **Backup & Migration** with schema versioning, attachment manifests, and idempotent seeders.

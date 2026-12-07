# SQLite Database & Synchronization Design

## 1. Local SQLite Schema (`src/db/schema.ts`)

All operational records use **UUID primary keys**, `created_at` and `updated_at` ISO timestamps, `version` integers, SHA-256 `checksum` values, soft-delete `deleted_at` tombstones, `sync_status` (`pending` | `synced` | `conflict` | `error`), `cloud_file_id`, and `cloud_revision`.

Key table groups:
- **Config & Auth Metadata**: `user_profiles`, `app_settings`, `drive_accounts`, `drive_folders`
- **Sync Engine**: `sync_operations`, `sync_manifests`, `sync_conflicts`
- **Music & Lyrics**: `categories`, `subcategories`, `bhajans`, `music_albums`, `music_tracks`, `playlists`, `playlist_items`
- **PDF & Stage Lists**: `pdf_books`, `pdf_bookmarks`, `pdf_page_references`, `performance_lists`, `performance_list_items`
- **Classical Knowledge**: `thaats`, `prahars`, `raags`, `raag_prahar_mappings`
- **Riyaz & Studio**: `riyaz_routines`, `riyaz_sessions`, `practice_recordings`, `tanpura_presets`, `metronome_presets`
- **Posters, Collections & Telemetry**: `poster_templates`, `posters`, `favorite_groups`, `favorites`, `activity_logs`, `backup_records`, `search_history`

---

## 2. Two-Way Synchronization Lifecycle

1. **Offline Mutation**: Writing or updating any record immediately commits to SQLite and enqueues an atomic row in `sync_operations`.
2. **Connectivity Detection**: `NetInfo` / `expo-network` listener and foreground/background task runner trigger `syncEngine.runSyncNow()`, respecting `syncPaused`, `syncWifiOnly`, `syncOnMobileData`, and per-module toggles.
3. **Resumable Binary Uploads**: Large PDFs and audio tracks upload via Google Drive `uploadType=resumable` in 512 KB chunks, persisting `upload_session_uri` and `bytes_uploaded` in `sync_operations`. Interrupted uploads probe `Content-Range: bytes */<total>` and resume from the last committed byte.
4. **Tombstones**: Soft-deleted items upload `<entity>_<id>.tombstone.json` so deletions propagate across devices without deleted items reappearing.
5. **Conflict Detection & Resolution**: Before updating a cloud record, `syncEngine` compares `headRevisionId` (Drive) or `remoteRevision` (MongoDB / MySQL / PostgreSQL) against local `cloud_revision`. Divergent edits create an entry in `sync_conflicts` for explicit user resolution:
   - **Keep Local**
   - **Keep Cloud**
   - **Save Both (Keep Local + Duplicate Cloud)**
   - **Restore Previous Revision**

---

## 3. Configurable Storage & Database Modes (`Settings -> Data Storage & Databases`)

All existing local SQLite and Google Drive features remain intact. Users can configure media storage and structured database storage independently or via presets:

| Mode | Media Files (PDF/Audio/Posters) | Structured Records DB |
|---|---|---|
| `google_drive_only` (Default) | Google Drive | Google Drive JSON |
| `google_drive_plus_mongodb` | Google Drive | MongoDB (Atlas Data API or REST Bridge) |
| `google_drive_plus_mysql` | Google Drive | MySQL (REST Bridge) |
| `google_drive_plus_postgres` | Google Drive | PostgreSQL (PostgREST or REST Bridge) |
| `mongodb_only` | Local Device Only | MongoDB |
| `mysql_only` | Local Device Only | MySQL |
| `postgres_only` | Local Device Only | PostgreSQL / Custom REST |
| `individual_local` | Local Device Only | Individual Local SQLite Only |

All database API keys and bearer tokens are stored exclusively in **`expo-secure-store`**, never in SQLite or Drive JSON.

# Sur Sangrah — System Architecture

## 1. Overview
**Sur Sangrah** is an offline-first, cross-platform mobile ecosystem built with **React Native (0.81)**, **TypeScript**, and **Expo SDK 54 (Development Build + Expo Router)**. It is designed for Bhajan singers, Santvani artists, harmonium/tabla players, music learners, and live stage performers on both phones and tablets (Android & iOS).

All operational data lives locally in **SQLite** (`expo-sqlite`) and device file storage (`expo-file-system`), while **Google Drive** serves as the user's personal cloud storage backend—requiring no mandatory third-party cloud database.

---

## 2. Layered Architecture

```
┌────────────────────────────────────────────────────────────────────┐
│  UI & Navigation Layer (src/app/, src/components/, src/theme/)     │
│  - Expo Router v6 (Tabs + Stack + Live Stage Modals)               │
│  - Reanimated & Gesture Handler (Poster Editor, Reorder, Swipes)   │
│  - Light/Dark Theme Tokens + Gujarati Unicode Fonts                │
└───────────────────────────────┬────────────────────────────────────┘
                                │
┌───────────────────────────────▼────────────────────────────────────┐
│  State & Query Layer (src/stores/, TanStack Query)                 │
│  - Zustand: Global Audio Mini-Player, Sync Progress, App Lock      │
│  - Reactive UI refresh triggers on DB mutations & sync updates     │
└───────────────────────────────┬────────────────────────────────────┘
                                │
┌───────────────────────────────▼────────────────────────────────────┐
│  Domain & Service Layer (src/services/)                            │
│  - syncEngine.ts: Offline queue, tombstones, checksums, conflicts  │
│  - googleDriveAuth.ts / googleDriveApi.ts: OAuth2 PKCE + Drive v3  │
│  - praharEngine.ts: Timezone-aware 8-Prahar & Raag recommendations │
│  - tanpuraSynth.ts / metronomeEngine.ts: PCM WAV synthesis + audio │
│  - audioPlayerService.ts: Singleton playback & offline caching     │
│  - backupService.ts: JSON/CSV/TXT/PDF/ZIP export & validated restore│
│  - activityLogger.ts / notificationService.ts                      │
└───────────────────────────────┬────────────────────────────────────┘
                                │
┌───────────────────────────────▼────────────────────────────────────┐
│  Repository & Persistence Layer (src/db/)                          │
│  - DatabaseAdapter interface (expo-sqlite on device / sql.js tests)│
│  - Versioned Migrations (schema.ts + migrations.ts)                │
│  - 12 Normalized Domain Repositories + Deletion Tombstones         │
│  - SecureStore (OAuth tokens, App PIN) + FileSystem (PDF/Audio)    │
└────────────────────────────────────────────────────────────────────┘
```

---

## 3. Offline-First & Google Drive Sync Design

1. **Immediate Local Persistence**: Every create, edit, soft-delete, reorder, link, or bookmark writes immediately to SQLite with a `UUID` primary key, `version` integer, `updated_at` ISO timestamp, `checksum` (SHA-256), and `sync_status` (`pending` | `synced` | `conflict` | `error`).
2. **Persistent Sync Queue (`sync_operations`)**: Mutations enqueue an atomic operation (`CREATE`, `UPDATE`, `DELETE`, `RESTORE`, `UPLOAD_MEDIA`, `MOVE`) stored in SQLite so pending work survives app restarts and OS kills.
3. **Tombstones (`deleted_at` + `sync_operations`)**: Soft-deleted records keep tombstones so deleted Bhajans, PDFs, or performance items do not reappear during two-way sync.
4. **Google Drive Folder Topology** (configurable root name, default `Sur Sangrah`):
   - `Database/` (`Categories/`, `Bhajans/`, `Songs/`, `Raags/`, `Prahars/`, `Playlists/`, `Performance Lists/`, `Favorites/`, `Settings/`)
   - `PDF Books/` (`Bhajan Books/`, `Santvani Books/`, `Raag Books/`, `Other Books/`)
   - `Music Library/` (`Audio/`, `Albums/`, `Instrumentals/`, `Tanpura/`, `Other Music/`)
   - `Posters/` (`Templates/`, `Drafts/`, `Exported Posters/`)
   - `Exports/`, `Backups/`, `Analytics/`, `Access Logs/`
5. **Large File Resumable Uploads**: PDFs and audio files use Google Drive's `uploadType=resumable` session URI persisted in SQLite (`upload_session_uri` & `bytes_uploaded`), enabling interrupted uploads to resume cleanly.
6. **Conflict Resolution**: When both local (`version`/`checksum`) and cloud (`modifiedTime`/`headRevisionId`/`checksum`) diverge, the record is flagged `conflict` and surfaced in the Conflict Resolution screen with 4 explicit choices: *Keep Local*, *Keep Cloud*, *Save Both (Duplicate)*, or *Restore Previous Revision*.
7. **Credential Hygiene**: OAuth access tokens, refresh tokens, and App Lock PIN hashes are stored exclusively in `expo-secure-store`, never in Drive JSON files or activity logs.

---

## 4. Reference Integrity (Zero Media Duplication)

- **Bhajan -> MusicTrack**: `bhajans.music_track_id` references `music_tracks.id`. Multiple Bhajans can share one master track. Clicking the gray music icon opens the Master Music selection flow and updates `music_track_id`.
- **PerformanceListItem -> PDFBook**: `performance_list_items` stores `pdf_book_id`, `cloud_file_id` (cached snapshot), and exact `page_number`. Opening the item routes directly to `/pdf/[id]?page=<page_number>`, opening the local cached PDF if available or prompting to download from Google Drive.

---

## 5. Audio Synthesis & Live Performance Reliability

- **Tanpura Drone**: `tanpuraSynth.ts` synthesizes phase-locked, click-free, multi-harmonic Jawari WAV loops locally for any chromatic Sa (C–B), fine cent/Hz offset, octave, pattern (`Sa-Pa`, `Sa-Ma`, `Sa-Ni`, `Pa-Sa-Sa-Sa`), and tonal preset (`Classical Warm`, `Deep Concert`, `Bright Harmonium`), stored in cache and looped seamlessly via `expo-audio` with background mode enabled.
- **Metronome**: Synthesizes accented and unaccented click buffers with drift-compensated scheduling, haptic beat-1 pulse, tap tempo, and preset persistence.
- **Stage Mode**: Keeps screen awake (`expo-keep-awake`), supports accidental-edit lock, large Gujarati/Hindi/English lyrics, 1-tap audio playback, and direct jump to linked PDF pages.

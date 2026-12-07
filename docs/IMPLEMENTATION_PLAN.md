# Sur Sangrah — Phased Implementation Plan

Each phase is built modularly, typechecked, linted, and tested before advancing.

| Phase | Scope | Key Deliverables |
|---|---|---|
| **Phase 1: Project Foundation** | Expo SDK 54 TypeScript setup, `src/app/` routing, design system (Light/Dark + Indigo/Saffron/Gold), SQLite schema & migrations, reusable UI library | `app.json`, `src/theme/`, `src/db/schema.ts`, `src/db/migrations.ts`, `src/db/seed.ts`, `src/components/` |
| **Phase 2: Google Drive & Sync** | Google OAuth 2.0 PKCE + SecureStore, Drive v3 API + folder tree, resumable upload/download, persistent sync queue, conflict resolution UI | `googleDriveAuth.ts`, `googleDriveApi.ts`, `syncEngine.ts`, `src/app/drive/index.tsx` |
| **Phase 3: Core Music Library** | Categories/Subcategories, Bhajan & Song CRUD, Gujarati/Hindi/English Lyrics Reader (auto-scroll, themes, export), Global Search, Favorites & Groups | `bhajanRepo.ts`, `src/app/bhajan/*`, `src/app/categories/`, `src/app/search/`, `src/app/favorites/` |
| **Phase 4: PDF & Performance Lists** | PDF import/Drive download/offline cache, PDF reader with exact page jump & bookmarks, "Add to Performance List" modal, Performance Lists + Live Stage Mode | `pdfRepo.ts`, `performanceRepo.ts`, `src/app/pdf/*`, `src/app/performance/*` |
| **Phase 5: Master Music Library** | Audio upload/import, albums/playlists, singleton `expo-audio` player + mini-player, offline cache, Bhajan gray-icon assignment flow | `musicRepo.ts`, `audioPlayerService.ts`, `src/app/music/` |
| **Phase 6: Raag & Prahar System** | Editable Raag master DB (Thaat, Vadi, Samvadi, Aaroh/Avaroh/Pakad), configurable 8-Prahar timetable (`Asia/Kolkata`), Home Dashboard Prahar widget | `raagRepo.ts`, `praharEngine.ts`, `src/app/raag/*`, `src/app/(tabs)/index.tsx` |
| **Phase 7: Riyaz Tools** | Synthesized Tanpura drone (12 pitches, cents/Hz), Metronome (Tap Tempo, time signatures, haptics), Riyaz Studio (planner, timer, voice recorder, estimated pitch monitor, stats) + Artist Toolkit | `tanpuraSynth.ts`, `metronomeEngine.ts`, `pitchEstimator.ts`, `src/app/riyaz/*`, `src/app/toolkit/` |
| **Phase 8: Master Poster Studio** | Editable templates (1080×1350, 1080×1920, 1080×1080, FB, A4), layer editor (drag/rotate/scale, Gujarati fonts, devotional SVGs, photo, event fields, watermark), PNG/JPEG export + Drive save | `posterRepo.ts`, `src/app/poster/*`, `src/components/poster/` |
| **Phase 9: Data, Logs & Settings** | Activity logger & analytics, Export (JSON/CSV/TXT/PDF/ZIP), Backup/Restore with diff preview, App Lock (PIN/Biometric), Reminders, Settings | `activityLogger.ts`, `backupService.ts`, `notificationService.ts`, `src/app/settings/*` |
| **Phase 10: Testing & Production** | Automated Jest tests against real SQLite (`sql.js`) for Scenarios A–F, Prahar math, Tanpura WAV synthesis, sync conflicts; Android/iOS CNG config; setup docs & checklist | `__tests__/*`, `README.md`, `docs/GOOGLE_CLOUD_SETUP.md`, `docs/DATABASE_AND_SYNC.md`, `.env.example` |

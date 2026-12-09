# Sur Sangrah — Complete Musician, Bhajan, Santvani, Riyaz & Live Performance Ecosystem

**Sur Sangrah** (name configurable in Settings or `EXPO_PUBLIC_APP_NAME`) is an offline-first, cross-platform mobile application built with **React Native (0.88)**, **TypeScript**, and **Expo SDK 58 (Expo Go + Development Build + Expo Router)** for Android, iOS, and Web.

---

## Core Capabilities

- **Offline-First SQLite Engine (`expo-sqlite`)**: 30+ normalized tables with UUID primary keys, version numbers, SHA-256 checksums, deletion tombstones, and a persistent offline sync queue.
- **Google Drive Master Storage (`drive.file` OAuth 2.0 PKCE)**: Automatic `Sur Sangrah/` folder hierarchy (`Database/`, `PDF Books/`, `Music Library/`, `Posters/`, `Exports/`, `Backups/`, `Analytics/`, `Access Logs/`), resumable chunked uploads (`uploadType=resumable`), quota inspection, and conflict resolution (*Keep Local*, *Keep Cloud*, *Save Both*, *Restore Revision*).
- **Bhajan, Santvani & Song Library**: Multilingual Gujarati, Hindi & English lyrics reader with Noto Sans/Serif Gujarati fonts, adjustable text/spacing, reading themes, auto-scroll, fullscreen & live stage view, and TXT/PDF export.
- **PDF Books & Exact Page-to-Performance Workflow**: Offline PDF reader (`react-native-pdf`) with zoom, thumbnails, bookmarks, last-page restoration, and **Add Page to Performance List** storing exact PDF source ID + page number without duplicating PDFs.
- **Performance Lists & Live Stage Mode**: Independent setlist manager with item reordering, stage cues/intermissions, screen keep-awake (`expo-keep-awake`), edit lock, one-tap linked audio playback, and direct PDF page jump.
- **Master Music / Audio Database**: Central audio library (`expo-audio`) with offline caching, lock-screen controls, mini-player, and one-to-many Bhajan-to-track linking (active vs gray music icon assignment flow).
- **Raag & Prahar Knowledge Engine**: Editable Raag database (Thaat, Jaati, Vadi, Samvadi, Aaroh/Avaroh/Pakad, Mood) + timezone-aware (`Asia/Kolkata` default) 8-Prahar timetable with live countdown and recommendations.
- **Synthesized Tanpura, Metronome & Riyaz Studio**: Pure-TypeScript multi-harmonic Jawari PCM WAV Tanpura synthesizer (`Sa = C / સફેદ 1` through `B`), precision Metronome with Tap Tempo & haptics, daily Riyaz planner, timer, and voice practice recording.
- **Master Poster Studio**: Layer-based editor (`1080×1350`, `1080×1920`, `1080×1080`, `1200×630`, `A4`) with Gujarati typography, devotional SVG motifs, artist photo crop, event details, and high-resolution PNG/JPEG export.
- **Export, Backup, Restore & Security**: JSON, CSV, TXT, PDF, and ZIP export; validated pre-restore diff preview; App Lock (PIN + Biometrics via `expo-secure-store` & `expo-local-authentication`).

---

## Prerequisites

- **Node.js >= 22 LTS** (verified with Node `v22.23.5`)
- **npm >= 10**
- **Expo Development Build** (required for native modules such as `react-native-pdf`, `expo-audio`, and `expo-sqlite`):
  - Local Android/iOS builds: Android Studio / Xcode (`npx expo run:android` / `npx expo run:ios`)
  - Or Cloud builds with EAS (`npx eas-cli@latest build --profile development`)

---

## Installation & Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure Environment Variables**:
   ```bash
   cp .env.example .env
   ```
   Fill in your Google Cloud Console OAuth 2.0 Client IDs (see [Google Cloud Setup Guide](docs/GOOGLE_CLOUD_SETUP.md)).

3. **Verify configuration & run checks**:
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npx expo-doctor
   ```

4. **Build & Run Development Build** (Continuous Native Generation via `app.json` + `eas.json`):
   ```bash
   # Android (local)
   npx expo run:android

   # iOS (macOS)
   npx expo run:ios

   # Or Cloud Build via EAS
   npx eas-cli@latest build --profile development --platform android
   npx eas-cli@latest build --profile development --platform ios
   ```

---

## Architecture & Documentation

- [System Architecture](docs/ARCHITECTURE.md)
- [Phased Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
- [Google Cloud & Drive Storage Setup](docs/GOOGLE_CLOUD_SETUP.md)
- [SQLite Schema & Synchronization Guide](docs/DATABASE_AND_SYNC.md)
- [Free Personal Mobile Builds & Device Installation (GitHub Actions)](docs/FREE_MOBILE_BUILD_AND_INSTALL.md)
- [Free Lifetime Web Hosting on Cloudflare Pages](docs/FREE_CLOUDFLARE_WEB_HOSTING.md)
- [Known Limitations & Future Roadmap](docs/KNOWN_LIMITATIONS_AND_ROADMAP.md)

### Free Personal Device Builds (GitHub Actions)

No Play Store or App Store publishing is needed for personal use. Public GitHub Actions runners build Android `.apk` (`ubuntu-latest`) and iOS `.ipa` (`macos-15`) artifacts for free:

- **Android APK**: `.github/workflows/build-android.yml` builds an offline standalone APK (signed with your GitHub Secret release keystore if configured, or standalone debug keystore fallback).
- **iOS IPA**: `.github/workflows/build-ios.yml` builds a `codesign`-verified signed IPA when Apple certificate secrets are configured, or an unsigned IPA ready for free sideloading via **SideStore / AltStore / Sideloadly**.
- **Web (Cloudflare Pages)**: `npm run build:web` exports a static bundle with `public/_headers` (`COOP`/`COEP` for `expo-sqlite` Web) and `public/_redirects` for permanently free hosting on Cloudflare Pages (see [Free Lifetime Web Hosting on Cloudflare Pages](docs/FREE_CLOUDFLARE_WEB_HOSTING.md)).

See [Free Personal Mobile Builds & Device Installation](docs/FREE_MOBILE_BUILD_AND_INSTALL.md) for step-by-step setup.

---

## Feature Implementation Checklist

| Module / Capability | Status | Notes |
|---|---|---|
| Offline-first SQLite schema, migrations & repositories | **Completed** | Verified against real SQLite (`sql.js`) in Jest |
| Home Dashboard + Live Prahar & Raag widget | **Completed** | Timezone-aware (`Asia/Kolkata`), customizable shortcuts |
| Bhajan/Santvani CRUD, Lyrics Reader, Auto-scroll, Export | **Completed** | Full Gujarati/Devanagari font support |
| Categories & Subcategories Manager | **Completed** | Unlimited custom categories |
| Favorites & Custom Favorite Groups | **Completed** | Cross-module grouping |
| Global Multilingual Search & History | **Completed** | Offline indexed search |
| PDF Books Manager & `react-native-pdf` Reader | **Completed (Requires Device Testing)** | Native PDFium/PDFKit rendering requires Dev Build |
| Add PDF Page to Performance List (Exact Page Ref) | **Completed** | Zero PDF duplication; verified in Scenario B test |
| Performance Lists & Live Stage Mode | **Completed** | Keep-awake, reorder, stage lock, PDF/audio launch |
| Master Music Library & Gray-Icon Bhajan Linking | **Completed (Requires Device Testing)** | Singleton `expo-audio` player + offline cache |
| Raag & Prahar Database + Configurable Timetable | **Completed** | Verified in Scenario D test |
| Synthesized Tanpura Drone (12 Pitches, Cents, Octave) | **Completed (Requires Device Testing)** | PCM WAV synth verified; audio playback requires device |
| Precision Metronome (Tap Tempo, 2/4–8/8, Haptics) | **Completed (Requires Device Testing)** | Click synth & tap tempo verified |
| Riyaz Studio (Planner, Timer, Recorder, Stats) | **Completed (Requires Device Testing)** | Recording requires microphone permission on device |
| Artist Live Toolkit | **Completed** | Scale chart, stage launcher, teleprompter |
| Master Poster Studio (Layers, Motifs, PNG/JPEG Export) | **Completed (Requires Device Testing)** | `react-native-view-shot` capture requires device |
| Google Drive OAuth PKCE + Resumable Sync + Conflicts | **Requires External Credentials** | Engine & conflict flows tested; live Drive requires `.env` OAuth Client IDs |
| Multi-Backend Storage Settings (Google Drive + MongoDB / MySQL / PostgreSQL / Individual Local SQLite) | **Completed** | Configurable in Settings (`storage.tsx`); tested end-to-end against local HTTP endpoints & SQLite |
| Export/Import/Backup/Restore (JSON/CSV/TXT/PDF/ZIP) | **Completed** | Pre-restore diff preview & FK order verified in Scenario F |
| Activity Logs, Analytics & Retention | **Completed** | Privacy-filtered metadata |
| App Lock (PIN / Biometrics) & Reminders | **Completed (Requires Device Testing)** | Uses `expo-secure-store`, `expo-local-authentication`, `expo-notifications` |

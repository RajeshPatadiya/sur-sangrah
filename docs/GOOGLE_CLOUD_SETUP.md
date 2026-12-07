# Google Cloud Console & Google Drive Storage Guide

Sur Sangrah uses the user's personal **Google Drive** as its cloud storage backend—never storing OAuth tokens inside Drive files or SQLite.

---

## 1. Google Cloud Console OAuth 2.0 Setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project (e.g., `Sur Sangrah`).
2. Navigate to **APIs & Services -> Library** and enable **Google Drive API**.
3. Navigate to **APIs & Services -> OAuth consent screen**:
   - Select **External** (or Internal for Workspace).
   - App name: `Sur Sangrah`.
   - Scopes to add:
     - `openid`
     - `profile`
     - `email`
     - `https://www.googleapis.com/auth/drive.file` (create and manage files/folders created by Sur Sangrah)
     - `https://www.googleapis.com/auth/drive.metadata.readonly` (search/browse existing PDFs & audio selected by the user)
4. Navigate to **APIs & Services -> Credentials -> Create Credentials -> OAuth client ID**:
   - **Android**: Package name `com.sursangrah.app`, plus your debug/release SHA-1 certificate fingerprint.
   - **iOS**: Bundle ID `com.sursangrah.app`.
   - **Web** (for Expo web / auth fallback): Add authorized redirect URI if testing on web.
5. Copy `.env.example` to `.env` and set:
   ```env
   EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=...
   EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=...
   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=...
   ```

---

## 2. Google Drive Master Folder Structure

On first connect/sync, `googleDriveApi.ensureFolderStructure()` creates and caches IDs for:

```text
Sur Sangrah/                     (Configurable root folder name)
├── Database/
│   ├── Categories/
│   ├── Bhajans/
│   ├── Songs/
│   ├── Raags/
│   ├── Prahars/
│   ├── Playlists/
│   ├── Performance Lists/
│   ├── Favorites/
│   └── Settings/
├── PDF Books/
│   ├── Bhajan Books/
│   ├── Santvani Books/
│   ├── Raag Books/
│   └── Other Books/
├── Music Library/
│   ├── Audio/
│   ├── Albums/
│   ├── Instrumentals/
│   ├── Tanpura/
│   └── Other Music/
├── Posters/
│   ├── Templates/
│   ├── Drafts/
│   └── Exported Posters/
├── Exports/
├── Backups/
├── Analytics/
└── Access Logs/
```

---

## 3. Security & Credential Storage

- Access tokens and refresh tokens are stored exclusively in **`expo-secure-store`** (`sur_sangrah_google_oauth_tokens`).
- Activity logs strip any sensitive keys (`token`, `password`, `pin`, `secret`, `authorization`) before persisting.
- Resumable upload session URIs (`upload_session_uri`) are stored temporarily in `sync_operations` only while an upload is in flight.

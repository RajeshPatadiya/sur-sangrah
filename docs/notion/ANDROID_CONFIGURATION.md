# Android Configuration

- **Expo CNG Configuration**: `app.json` defines `"package": "com.sursangrah.app"`, `"scheme": "sursangrah"`, and native plugins (`expo-secure-store`, `expo-sqlite`, `expo-background-task`). Never edit `android/` manually if absent; run `npx expo prebuild` / EAS Build.
- **Credential Handling**: Notion integration secrets never reside on Android. The Android app stores only Sur Sangrah's own session JWT via `expo-secure-store` (`src/utils/secureStorage.ts`) backed by Android Keystore.
- **OAuth & Deep Links**: `src/app/settings/integrations/notion/index.tsx` opens the Worker-signed OAuth URL via `WebBrowser.openAuthSessionAsync(res.authUrl, Linking.createURL('settings/integrations/notion'))`. The Cloudflare Worker exchanges the authorization code and redirects cleanly to `sursangrah://settings/integrations/notion?notion_connected=1`.
- **Offline Queue & Background Sync**: Changes made offline on Android queue cleanly in local SQLite `notion_sync_queue` and reconcile automatically when online via `notionSyncEngine`.
- **External Notion App Deep Links**: `openExternalUrl(page.url)` (`src/utils/externalLinks.ts`) opens unsupported blocks or full Notion pages in Android Chrome Custom Tabs / the installed Notion app.

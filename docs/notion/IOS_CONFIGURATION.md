# iOS Configuration

- **Expo CNG Configuration**: `app.json` configures `"bundleIdentifier": "com.sursangrah.app"`, `"supportsTablet": true`, `"scheme": "sursangrah"`, and `UIBackgroundModes: ["audio", "fetch"]`.
- **Keychain Credential Storage**: `src/utils/secureStorage.ts` stores Sur Sangrah's cloud session JWT in iOS Keychain via `expo-secure-store`. All Notion OAuth tokens remain server-side in Cloudflare D1 encrypted with AES-256-GCM.
- **OAuth Return & Deep Links**: `WebBrowser.openAuthSessionAsync` presents `ASWebAuthenticationSession` for Notion OAuth 2.0, catching the Worker callback redirect to `sursangrah://settings/integrations/notion` seamlessly without needing custom client secrets inside IPA binaries.
- **Background Fetch & Offline Queue**: Subject to iOS `BGAppRefreshTask` scheduling quotas; `notion_sync_queue` guarantees pending offline edits upload automatically on foreground resume or sync runs.
- **Responsive iPad & iPhone Layout**: `NotionWorkspaceScreen` switches automatically between split sidebar view (`width >= 840` on iPad) and compact toggleable drawer navigation on iPhone.

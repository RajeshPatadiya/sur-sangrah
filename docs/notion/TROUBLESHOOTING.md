# Troubleshooting Guide

## Common Issues & Resolutions

### 1. "Notion Public OAuth is not configured on Worker yet"
- **Cause**: `NOTION_CLIENT_ID` or `NOTION_CLIENT_SECRET` is missing in Cloudflare Worker environment variables.
- **Fix**: Either add both secrets in Cloudflare Dashboard (`Settings -> Variables and secrets`) and redeploy/save, OR connect immediately using **Option B: Internal Integration Token**.

### 2. Discovered 0 Pages / Databases After Connecting
- **Cause**: Pages in Notion were not explicitly shared with the Sur Sangrah integration.
- **Fix**: Open Notion -> select your root folder/database page -> `...` menu -> **Connections** -> attach your Sur Sangrah integration, then tap **Refresh** / **Discover Accessible Content**.

### 3. Rate Limit Errors (`429`) During Large Imports
- **Cause**: Rapid consecutive Notion API block reads across large songbooks.
- **Fix**: `worker/notion.ts` automatically configures `@notionhq/client` exponential backoff retries (`maxRetries: 3`, max 15s delay). If any individual page still errors, `notionImportEngine` logs the error per record so you can click **Retry Failed** without re-importing completed records.

### 4. "Unsupported block via Notion API" Inside Page Viewer
- **Cause**: Certain native Notion blocks (synced blocks, link previews, native databases/forms with specialized views, or AI blocks) are read-only or `unsupported` in the Notion Public API.
- **Fix**: Sur Sangrah displays a clear notice card. Tap the card or **Open in Notion** to view/edit that block in Notion directly.

### 5. Duplicate Prevention Triggered During Re-Import
- **Cause**: Records already mapped in `notion_page_mappings` are intentionally skipped (`existingMappedCount`) during Import Center runs so local edits are never overwritten automatically.
- **Fix**: Use **Settings -> Integrations -> Notion -> Sync Settings** (`two_way` or `notion_to_sur`) to reconcile updates with conflict detection, or clear mappings safely in **Settings -> Integrations -> Notion -> Remove Mappings Safely** if re-linking from scratch.

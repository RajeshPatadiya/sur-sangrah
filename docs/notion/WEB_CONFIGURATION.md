# Web Configuration

- **Static SPA + Edge Worker Deployment**: `wrangler.jsonc` pairs the exported Expo Web bundle (`./dist`) with `worker/index.ts` running `/api/*` first (`run_worker_first: ["/api/*"]`).
- **Same-Origin Secure OAuth**: On Web, clicking **Connect Workspace with Notion OAuth** navigates to `https://api.notion.com/v1/oauth/authorize` and returns to `/api/notion/oauth/callback`, which encrypts tokens in Cloudflare D1 and redirects back to `/settings/integrations/notion`. Zero Notion secrets exist in browser `localStorage` or JS bundles.
- **Responsive Desktop Workspace**: On browser widths `>= 840px`, `/notion` renders a full split layout with a persistent 300px Notion sidebar (Workspace selector, Search, Favorites, Recent, Databases, Page Tree) alongside the main Block Renderer or 6-view Database Explorer.
- **Local SQLite on Web**: `src/db/client.ts` uses `expo-sqlite` Web WASM (`wa-sqlite.wasm`) bundled synchronously with serialized `webTxQueue` transactions across all 11 local Notion tables.
- **File Downloads & Backups**: Verified JSON backup bundles and attachment manifests export directly via browser downloads cleanly (`saveDocumentFile` + `expo-sharing` Web fallback).

# API Reference (`/api/notion/*` Backend Worker + SDK `2025-09-03`)

All Notion REST/SDK calls run exclusively inside [`worker/notion.ts`](../../worker/notion.ts) using `@notionhq/client` (`Notion-Version: 2025-09-03`). Client apps invoke these routes via [`src/services/notion/notionApiClient.ts`](../../src/services/notion/notionApiClient.ts) authenticated with Sur Sangrah's session JWT (`Authorization: Bearer <token>`).

## Backend Worker Endpoints

| Method & Path | Auth | Description |
| --- | --- | --- |
| `GET /api/notion/capabilities` | Public | Reports active API version (`2025-09-03`), whether `NOTION_CLIENT_ID`/`SECRET` OAuth and webhooks are configured, and callback URL. |
| `GET /api/notion/oauth/start` | JWT (Header or `?auth_token=`) | Generates HMAC-signed `state` and Notion OAuth 2.0 consent URL (`?return_url=...`). |
| `GET /api/notion/oauth/callback` | Signed HMAC `state` | Exchanges authorization code via `client.oauth.token()`, encrypts tokens into D1, redirects cleanly without tokens in URL. |
| `POST /api/notion/connections/internal` | JWT | Validates private Internal Integration Token (`users.me`), encrypts with AES-256-GCM, stores sanitized connection. |
| `GET /api/notion/connections` | JWT | Lists user's sanitized `NotionConnection[]` & `NotionWorkspace[]` (encrypted tokens omitted). |
| `POST /api/notion/connections/:id/test` | JWT (Owner/Admin) | Decrypts token in memory, calls `users.me`, updates health status & `last_validated_at`. |
| `DELETE /api/notion/connections/:id` | JWT (Owner/Admin) | Revokes OAuth token (best-effort) & deletes local/D1 connection record without deleting Notion or Sur Sangrah data. |
| `POST /api/notion/discover` | JWT (Owner/Admin) | Full paginated search (`collectPaginatedAPI`) returning normalized `pages[]` and `dataSources[]`. |
| `POST /api/notion/search` | JWT (Owner/Admin) | Cursor-paginated search with `query` and `filterObject` (`'page' \| 'data_source'`). |
| `GET /api/notion/pages/:pageId` | JWT (Owner/Admin) | Retrieves normalized `NotionPageSummary`. |
| `GET /api/notion/pages/:pageId/blocks` | JWT (Owner/Admin) | Retrieves page + recursive paginated child blocks up to depth 5 (`fetchBlocksRecursive`). |
| `POST /api/notion/pages` | JWT (Owner/Admin) | Creates page under `data_source_id`, `database_id`, or `page_id` with optional children blocks. |
| `PATCH /api/notion/pages/:pageId` | JWT (Owner/Admin) | Updates page properties, icon, or `in_trash` (`archived`). |
| `PATCH /api/notion/pages/:pageId/blocks` | JWT (Owner/Admin) | Appends block children (`blocks.children.append`). |
| `PATCH /api/notion/blocks/:blockId` | JWT (Owner/Admin) | Updates text/checkbox properties of an editable block. |
| `DELETE /api/notion/blocks/:blockId` | JWT (Owner/Admin) | Archives/deletes block (`blocks.delete`). |
| `POST /api/notion/data-sources/:dataSourceId/query` | JWT (Owner/Admin) | Queries a multi-source database via `client.dataSources.query` (`filter`, `sorts`, `fetchAll` / cursor). |
| `POST /api/notion/webhooks` | `X-Notion-Signature` HMAC | Handles Notion verification token handshake & verifies webhook deliveries with `verifyWebhookSignature`. |
| `GET /api/notion/webhooks/events` | JWT | Returns logged webhook events for client sync reconciliation. |

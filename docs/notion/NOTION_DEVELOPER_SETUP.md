# Notion Developer Setup

## 1. Create a Notion Integration

1. Sign in to the [Notion Integrations Dashboard](https://www.notion.so/profile/integrations).
2. Click **+ New integration** and assign it to your target workspace.
3. Choose either:
   - **Internal integration** (best for private personal studio / single-owner deployment): Copy the **Internal Integration Secret** (`ntn_...`).
   - **Public OAuth integration** (for connecting multiple users' workspaces): Switch **Integration type** to **Public** and record your **OAuth client ID** and **OAuth client secret**.

## 2. Configure Capabilities

Enable the following capabilities under **Capabilities** in Notion's dashboard:

- **Read content**
- **Update content**
- **Insert content**
- **Read user information without email addresses** (or with email if desired)

## 3. Share Pages / Databases with Your Integration

For **Internal Integrations** (and OAuth scopes):
1. Open the target page or database in Notion.
2. Click `...` (top-right) -> **Connections** -> select your Sur Sangrah integration.
3. Child pages and nested databases inside that page inherit integration access automatically.

## 4. Target API Version (`2025-09-03`)

`worker/notion.ts` initializes the official `@notionhq/client` SDK pinned to:

```ts
export const NOTION_API_VERSION = '2025-09-03';
```

This supports Notion's multi-source databases architecture (`client.dataSources.query`, `client.dataSources.retrieve`, `parent: { data_source_id }`), full Search API pagination, recursive block trees, and webhook verification (`verifyWebhookSignature`).

## 5. Worker Environment Variables

Configure these in **Cloudflare Dashboard -> Workers & Pages -> sur-sangrah -> Settings -> Variables and secrets** (NEVER commit real secrets to `.env` or GitHub):

| Variable | Required For | Description |
| --- | --- | --- |
| `AUTH_TOKEN_SECRET` | All connections | Signs Sur Sangrah JWTs and derives the 256-bit AES-GCM key encrypting Notion tokens in D1. |
| `NOTION_CLIENT_ID` | Public OAuth 2.0 | Notion Public Integration OAuth Client ID. |
| `NOTION_CLIENT_SECRET` | Public OAuth 2.0 | Notion Public Integration OAuth Client Secret. |
| `NOTION_REDIRECT_URI` | Optional override | Custom OAuth callback URL (defaults to `<worker-origin>/api/notion/oauth/callback`). |
| `NOTION_WEBHOOK_SECRET` | Optional webhooks | Verification token surfaced during Notion webhook subscription handshake. |

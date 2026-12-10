# OAuth Configuration

Sur Sangrah supports **two secure backend connection paths**:

1. **Notion OAuth 2.0** (Multi-workspace user consent flow)
2. **Internal Integration Token** (Private owner connection validated & encrypted on backend)

## Server-Side OAuth Flow

```mermaid
sequenceDiagram
  participant App as Sur Sangrah (Web / Android / iOS)
  participant Worker as Cloudflare Worker (/api/notion/*)
  participant D1 as Cloudflare D1 (AES-256-GCM Vault)
  participant Notion as Notion OAuth 2.0

  App->>Worker: GET /api/notion/oauth/start?return_url=... (Bearer JWT)
  Worker->>App: Returns authorize URL with HMAC-signed state
  App->>Notion: User grants workspace & page permissions
  Notion->>Worker: GET /api/notion/oauth/callback?code=...&state=...
  Worker->>Notion: client.oauth.token(client_id, client_secret, code)
  Notion-->>Worker: access_token, workspace_id, workspace_name, bot_id
  Worker->>D1: Store encrypted_token (AES-256-GCM) + workspace metadata
  Worker-->>App: 302 Redirect to return_url?notion_connected=1 (NO token in URL)
```

## Redirect URI Setup in Notion Dashboard

Register the following Redirect URI(s) under **Notion Integration -> OAuth Domain & URIs**:

- Production Worker callback: `https://sur-sangrah.patadiya-rajesh2013.workers.dev/api/notion/oauth/callback`
- Local Wrangler dev callback (when developing locally): `http://127.0.0.1:8787/api/notion/oauth/callback`

Mobile apps (Android & iOS) do **not** expose `NOTION_CLIENT_SECRET` or receive Notion tokens in client storage: the Worker always receives Notion's OAuth callback directly, encrypts the token in D1, and redirects back to `sursangrah://settings/integrations/notion?notion_connected=1` (via `expo-web-browser` `openAuthSessionAsync`).

## Security Guarantees

- State parameters embed a short-lived HMAC-SHA256 JWT (`600s` TTL) tying the OAuth completion to the initiating authenticated Sur Sangrah user.
- Raw OAuth `access_token` and `refresh_token` values are encrypted immediately with `encryptSecret()` (`AES-256-GCM`, random 12-byte IV) before writing to `notion_connections` in D1.
- Client endpoints (`/api/notion/connections`) strip encrypted columns completely via `sanitizeConnection()`.

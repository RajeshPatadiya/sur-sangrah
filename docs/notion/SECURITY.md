# Security Architecture

## Strict Secret Isolation Rules

1. **Zero Client Secrets**:
   - `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET`, `NOTION_WEBHOOK_SECRET`, internal integration tokens (`ntn_*` / `secret_*`), and OAuth access/refresh tokens are **never** compiled into React Native bundles, browser `localStorage`, AsyncStorage, `expo-secure-store`, or GitHub source files.
2. **AES-256-GCM Encrypted Server Vault (`worker/crypto.ts`)**:
   - All tokens persisted in Cloudflare D1 `cloud_notion_connections` use `encryptSecret(token, signingSecret)` (`AES-256-GCM` with a SHA-256 derived 256-bit key and per-record random 12-byte IV).
   - Server list/read responses go through `sanitizeConnection()`, omitting `encrypted_token` and `encrypted_refresh_token` fields.
3. **Per-User Access Control**:
   - Every `/api/notion/*` endpoint verifies the caller's HMAC-SHA256 Sur Sangrah JWT.
   - `resolveConnectionAndClient()` enforces ownership (`row.user_id === user.id || user.role === 'admin'`).
   - UI module visibility obeys RBAC capability checks (`notion_workspace` in `src/config/accessControl.ts`).
4. **Backup Sanitization (`notionBackupMigrationEngine.ts`)**:
   - Backups include connection metadata only and actively scan serialized payloads via `containsSensitiveSecretPattern()` to block any leaked token patterns before saving or restoring.
5. **Webhook Verification**:
   - `POST /api/notion/webhooks` validates `X-Notion-Signature` using `@notionhq/client`'s official `verifyWebhookSignature` when `NOTION_WEBHOOK_SECRET` is configured.
6. **Non-Destructive Conflict & Disconnect Policies**:
   - Disconnecting Notion never deletes existing Sur Sangrah records or Notion pages.
   - Concurrent edits never overwrite silently when `conflictPolicy === 'manual'`.

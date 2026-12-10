# Maintenance & Operations Guide

## Keeping `@notionhq/client` & Notion API Version Current

- **Pinned Version**: `worker/notion.ts` currently pins `NOTION_API_VERSION = '2025-09-03'` matching `@notionhq/client` v5.35.0.
- Before upgrading `@notionhq/client`:
  1. Review changelog at `https://github.com/makenotion/notion-sdk-js/releases` and breaking changes at `https://developers.notion.com/reference/changes-by-version`.
  2. Run `npm run typecheck`, `npm run lint`, and `npm test` to verify mocked SDK + Worker tests pass cleanly.

## Database & Migration Stewardship

- Local SQLite migrations in `src/db/migrations.ts` are append-only (`MIGRATIONS` array). Always increment `version` (`8`, `9`, ...) instead of modifying `v7` (`add_notion_ecosystem_tables`).
- Periodically clear completed offline queue items or cache via **Settings -> Integrations -> Notion -> Clear Local Notion Cache**.
- Review `Settings -> Backup & Migration` migration history and create verified backups before schema upgrades.

## Rotating Backend Secrets Safely

- **Changing `NOTION_CLIENT_SECRET`**: Update the secret in Cloudflare Dashboard; active encrypted access tokens remain valid until users disconnect/re-consent.
- **Rotating `AUTH_TOKEN_SECRET`**: Because `notion_connections.encrypted_token` is encrypted using a key derived from `AUTH_TOKEN_SECRET`, rotating `AUTH_TOKEN_SECRET` requires existing users to reconnect their Notion workspace once via **Settings -> Integrations -> Notion**.
- **Rotating `NOTION_WEBHOOK_SECRET`**: Update the verification token in Notion Developer Dashboard and Cloudflare Dashboard simultaneously.

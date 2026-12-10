# Backup & Restore (`Settings -> Backup & Migration`)

Implemented in [`src/services/notion/notionBackupMigrationEngine.ts`](../../src/services/notion/notionBackupMigrationEngine.ts), [`src/services/backupService.ts`](../../src/services/backupService.ts), and [`src/app/settings/backup.tsx`](../../src/app/settings/backup.tsx).

## Backup Scopes

- **`full_app`**: Exports all Sur Sangrah modules (`bhajans`, `categories`, `pdfBooks`, `musicTracks`, `performanceLists`, `raags`, `prahars`, `favorites`, `riyaz`, `posters`, `settings`) plus all Notion workspaces, mappings, sync config, and separate attachment manifest.
- **`notion_workspace`**: Exports Notion workspace metadata, page/database/category mappings, sync config, and attachments manifest.
- **`category`**: Scopes both Sur Sangrah entities and Notion mappings to a single selected category ID.
- **`selected_pages`**: Scopes Notion backup to user-selected Notion page IDs.
- **`incremental`**: Captures records updated since `sinceIso` (last backup timestamp).

## Security & Integrity Guarantees

1. **Zero Authentication Secrets**: `containsSensitiveSecretPattern()` explicitly rejects/aborts any backup containing `encrypted_token`, `accessToken`, `access_token`, `ntn_*`, or `secret_*`.
2. **Attachment Manifest Separation**: Structured JSON stays compact while `attachmentManifest[]` records `fileName`, `mimeType`, `sizeBytes`, `localUri`, `driveFileId`, `notionFileUrl`, and `sha256`.
3. **SHA-256 Digest & Schema Versioning**: Every bundle records `schemaVersion` (`2`), `migrationVersion` (`7.0.0`), and a full JSON digest verified before restore via `verifyBackupPayload()`.
4. **Non-Destructive Restore**: `restoreBackup()` performs an idempotent merge (`mode: 'merge'`), skipping existing mapped IDs cleanly and **never** truncating production tables.

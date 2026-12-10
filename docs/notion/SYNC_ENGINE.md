# Two-Way Synchronization Engine (`notionSyncEngine.ts`)

`notionSyncEngine` coordinates bidirectional sync across Notion, Sur Sangrah Local SQLite, and Google Drive.

## Supported Sync Directions

1. **`notion_to_sur`**: Pulls modified mapped pages and newly added Notion Data Source rows into Sur Sangrah.
2. **`sur_to_notion`**: Pushes created or updated Sur Sangrah records into mapped Notion Data Sources.
3. **`two_way`**: Pulls remote Notion updates, pushes local changes, detects concurrent modifications, and bridges Google Drive if enabled.
4. **`drive_to_notion`**: Runs `syncEngine.runSyncNow()` with Google Drive first and pushes updates to Notion.
5. **`local_to_notion`**: Drains queued offline `notion_sync_queue` changes and pushes local SQLite updates to Notion.

## Synchronization & Conflict Flow

```mermaid
flowchart TD
  START["Run Sync (Manual / Auto / Webhook Trigger)"] --> QUEUE["Drain Offline notion_sync_queue"]
  QUEUE --> HOOK["Reconcile Worker notion_webhook_events"]
  HOOK --> CHECK{"Both Local & Notion\nmodified since lastSyncedAt?"}
  CHECK -->|No - Only Remote Newer| PULL["Pull Notion Update into Local DB"]
  CHECK -->|No - Only Local Newer| PUSH["Push Local Update to Notion API"]
  CHECK -->|No - Unchanged| SKIP["Skip Record (syncOnlyChanged)"]
  CHECK -->|Yes - Concurrent Edit| POLICY{"Configured Conflict Policy"}
  POLICY -->|manual| CONF["Create notion_conflicts Row for User UI"]
  POLICY -->|prefer_notion| PULL
  POLICY -->|prefer_sur_sangrah| PUSH
  POLICY -->|keep_both| COPY["Duplicate Notion Copy Alongside Local"]
```

## Offline Queue & Webhook Reconciliation

- Any network or rate-limit failure during `CREATE`, `UPDATE`, or `ARCHIVE` automatically inserts a retry item into `notion_sync_queue`.
- When connectivity returns, `processPendingQueue()` retries queued entries before running incremental pulls.
- Notion webhooks received at `POST /api/notion/webhooks` are cryptographically verified via `verifyWebhookSignature` and stored in D1 `notion_webhook_events` for client reconciliation.

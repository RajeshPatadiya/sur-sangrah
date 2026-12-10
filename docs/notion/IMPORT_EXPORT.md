# Import & Export (`notionImportEngine.ts`)

## Import Center Flow (`Settings -> Integrations -> Notion -> Import Center`)

1. **Discover Content**: `notionApiClient.discover(connectionId)` queries the Worker backend, which collects all paginated `page` and `data_source` results (`API 2025-09-03`).
2. **Auto-Suggest & Custom Category Mapping**: `notionImportEngine.autoSuggestCategoryMappings()` matches Notion databases and root pages to existing Sur Sangrah categories (`bhajan`, `pdf_book`, `music_track`, `raag`, `performance_list`, `event_booking`), letting users customize every mapping.
3. **Dry-Run Preview**: `notionImportEngine.buildPreview()` inspects `notion_page_mappings` before touching any records, reporting:
   - `newRecordsCount`
   - `existingMappedCount` (never overwritten silently)
   - `conflictCount`
4. **Controlled Execution**:
   - Supports **Start**, **Pause** (`pauseImport()`), **Resume** (`resumeImport()`), and **Cancel** (`cancelImport()`).
   - Emits live progress (`processed`, `total`, `created`, `skipped`, `failed`, `currentTitle`).
   - Collects per-record error entries and supports **Retry Failed** (`retryFailed()`).

## Export to Notion

From **Two-Way Sync Settings** (`sur_to_notion` / `two_way` / `local_to_notion`), Sur Sangrah Bhajans, Events, and Performance Lists export into mapped Notion Data Sources with full property mapping and chunked body blocks.

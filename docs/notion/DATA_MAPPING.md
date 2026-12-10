# Data Mapping (`src/services/notion/notionMapper.ts`)

`notionMapper.ts` transforms Notion `2025-09-03` objects (Pages, Data Sources, Recursive Blocks, Properties & Attachments) into Sur Sangrah domain entities and vice versa without hardcoding Notion IDs or category IDs.

## Bidirectional Mapping Matrix

| Sur Sangrah Entity | Notion Counterpart | Mapped Properties & Content | Preserved Lineage |
| --- | --- | --- | --- |
| `Bhajan` | Page / Data Source Row | `title`, `Raag`, `Poet`, `Singer`, `Scale`, `Taal`, `Tags` (`multi_select`), recursive block text -> Gujarati/Hindi/Other lyrics | `notionPageId`, `notionDatabaseId`, `notionDataSourceId`, `notionUrl`, `parentNotionPageId`, `checksum` |
| `PDFBook` | Page + `pdf` / `file` Block | `title`, `author`, `bookCategory`, extracted PDF attachment URL/name | `notionPageId`, `notionUrl`, attachment URL metadata |
| `MusicTrack` | Page + `audio` / `file` Block | `title`, `singer`, `raagName`, `scaleSur`, `mimeType`, extracted audio URL | `notionPageId`, `notionUrl`, notes URL metadata |
| `Raag` | Page / Raag Database Row | `name`, `thaat`, `aaroh`, `avaroh`, `pakad`, `vadi`, `samvadi`, `praharName`, description blocks | `notionPageId`, `notionDataSourceId` |
| `PerformanceList` | Page / Setlist Row | `title`, `eventDate`, `venue`, ordered setlist block lines | `notionPageId`, `notionDataSourceId` |
| `EventBooking` | Page / Calendar Row | `title`, `eventDate`, `eventTime`, `venue`, `status`, organizer notes | `notionPageId`, `notionDataSourceId` |

## Language Script Detection

`notionPageToBhajanInput()` inspects Unicode ranges automatically:
- Gujarati block (`\u0A80-\u0AFF`) -> `gujaratiLyrics`
- Devanagari block (`\u0900-\u097F`) -> `hindiLyrics`
- Otherwise -> `otherLyrics`

Long text pushed to Notion is chunked via `splitChunkText(input, 1900)` so blocks never exceed Notion's 2,000-character rich-text item limit.

## Dynamic Category Mapping

`suggestCategoryMapping(notionName, categories)` matches against live categories loaded from `categoryRepo.listCategories()` (never hardcoded IDs) and persists user-editable mappings in `notion_category_mappings`.

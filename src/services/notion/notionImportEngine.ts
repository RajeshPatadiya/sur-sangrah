import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { eventRepo } from '@/db/repositories/eventRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { notionRepo } from '@/db/repositories/notionRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import type {
  NotionCategoryMapping,
  NotionDataSourceSummary,
  NotionImportPreview,
  NotionPageSummary,
  NotionSyncEntityKind,
} from '@/types/notion';
import { computeChecksum } from '@/utils/id';
import { notionApiClient } from './notionApiClient';
import {
  blocksToPlainLyrics,
  detectNotionSourceEntityType,
  extractAttachmentsFromPageAndBlocks,
  notionPageToBhajanInput,
  notionPageToMusicTrackInput,
  notionPageToPdfBookInput,
  notionPageToRaagInput,
  suggestCategoryMapping,
} from './notionMapper';

export interface NotionImportSelectionItem {
  notionId: string;
  kind: 'page' | 'data_source';
  title: string;
  targetEntityType: NotionSyncEntityKind;
  targetCategoryId: string | null;
  url: string;
  databaseId?: string | null;
  dataSourceId?: string | null;
}

export interface NotionImportProgress {
  jobId: string;
  status: 'idle' | 'running' | 'paused' | 'cancelled' | 'completed' | 'completed_with_errors';
  processed: number;
  total: number;
  created: number;
  skipped: number;
  failed: number;
  currentTitle: string | null;
  errors: { notionId: string; title: string; error: string }[];
}

type ImportProgressListener = (p: NotionImportProgress) => void;

class NotionImportEngine {
  private listeners = new Set<ImportProgressListener>();
  private progress: NotionImportProgress = {
    jobId: '',
    status: 'idle',
    processed: 0,
    total: 0,
    created: 0,
    skipped: 0,
    failed: 0,
    currentTitle: null,
    errors: [],
  };
  private pauseRequested = false;
  private cancelRequested = false;
  private pendingItems: {
    page: NotionPageSummary;
    targetEntityType: NotionSyncEntityKind;
    targetCategoryId: string | null;
    notionDatabaseId: string | null;
    notionDataSourceId: string | null;
  }[] = [];
  private activeConnectionId = '';
  private activeWorkspaceId = '';
  private importAsMasterData = false;

  subscribe(fn: ImportProgressListener): () => void {
    this.listeners.add(fn);
    fn({ ...this.progress, errors: [...this.progress.errors] });
    return () => this.listeners.delete(fn);
  }

  getProgress(): NotionImportProgress {
    return { ...this.progress, errors: [...this.progress.errors] };
  }

  private emit(patch: Partial<NotionImportProgress>): void {
    this.progress = { ...this.progress, ...patch };
    const snap = this.getProgress();
    this.listeners.forEach((fn) => fn(snap));
  }

  pauseImport(): void {
    if (this.progress.status === 'running') {
      this.pauseRequested = true;
    }
  }

  cancelImport(): void {
    this.cancelRequested = true;
    if (this.progress.status === 'paused') {
      this.pendingItems = [];
      this.emit({ status: 'cancelled', currentTitle: null });
    }
  }

  async autoSuggestCategoryMappings(
    connectionId: string,
    workspaceId: string,
    pages: NotionPageSummary[],
    dataSources: NotionDataSourceSummary[]
  ): Promise<NotionCategoryMapping[]> {
    const categories = await categoryRepo.listCategories();
    const existing = await notionRepo.listCategoryMappings();
    const saved: NotionCategoryMapping[] = [...existing];

    for (const ds of dataSources) {
      if (existing.some((m) => m.notionSourceId === ds.id)) continue;
      const matched = suggestCategoryMapping(ds.title, categories);
      if (!matched) continue;
      const entityType = detectNotionSourceEntityType(ds.title, ds.properties);
      const created = await notionRepo.upsertCategoryMapping({
        connectionId,
        workspaceId,
        notionSourceId: ds.id,
        notionSourceType: 'data_source',
        notionSourceName: ds.title,
        surCategoryId: matched.id,
        surCategoryName: matched.name,
        targetEntityType: entityType,
        autoImportChildren: true,
        syncEnabled: true,
      });
      saved.push(created);
    }

    for (const p of pages.slice(0, 40)) {
      if (existing.some((m) => m.notionSourceId === p.id)) continue;
      if (p.parentType !== 'workspace') continue;
      const matched = suggestCategoryMapping(p.title, categories);
      if (!matched) continue;
      const entityType = detectNotionSourceEntityType(p.title, p.properties);
      const created = await notionRepo.upsertCategoryMapping({
        connectionId,
        workspaceId,
        notionSourceId: p.id,
        notionSourceType: 'page',
        notionSourceName: p.title,
        surCategoryId: matched.id,
        surCategoryName: matched.name,
        targetEntityType: entityType,
        autoImportChildren: true,
        syncEnabled: true,
      });
      saved.push(created);
    }

    return saved;
  }

  async buildPreview(args: {
    connectionId: string;
    selectedPages: NotionPageSummary[];
    selectedDataSources: NotionDataSourceSummary[];
    categoryOverrides?: Record<string, { targetCategoryId: string | null; targetEntityType: NotionSyncEntityKind }>;
  }): Promise<{
    preview: NotionImportPreview;
    resolvedRecords: {
      page: NotionPageSummary;
      targetEntityType: NotionSyncEntityKind;
      targetCategoryId: string | null;
      notionDatabaseId: string | null;
      notionDataSourceId: string | null;
    }[];
  }> {
    const [mappings, catMaps] = await Promise.all([
      notionRepo.listPageMappings(),
      notionRepo.listCategoryMappings(),
    ]);
    const mapByNotionId = new Map(mappings.map((m) => [m.notionPageId, m]));

    const expandedRecords: {
      page: NotionPageSummary;
      targetEntityType: NotionSyncEntityKind;
      targetCategoryId: string | null;
      notionDatabaseId: string | null;
      notionDataSourceId: string | null;
      kind: 'page' | 'data_source_row';
    }[] = [];

    for (const p of args.selectedPages) {
      const ov = args.categoryOverrides?.[p.id];
      const catMap =
        catMaps.find((c) => c.notionSourceId === p.id) ||
        (p.parentId ? catMaps.find((c) => c.notionSourceId === p.parentId) : undefined);
      expandedRecords.push({
        page: p,
        targetEntityType: ov?.targetEntityType ?? catMap?.targetEntityType ?? detectNotionSourceEntityType(p.title, p.properties),
        targetCategoryId: ov?.targetCategoryId ?? catMap?.surCategoryId ?? null,
        notionDatabaseId: p.databaseId ?? null,
        notionDataSourceId: p.dataSourceId ?? null,
        kind: 'page',
      });
    }

    for (const ds of args.selectedDataSources) {
      const ov = args.categoryOverrides?.[ds.id];
      const catMap = catMaps.find((c) => c.notionSourceId === ds.id);
      const q = await notionApiClient.queryDataSource({
        connectionId: args.connectionId,
        dataSourceId: ds.id,
        fetchAll: true,
      });
      for (const row of q.rows) {
        expandedRecords.push({
          page: row,
          targetEntityType:
            ov?.targetEntityType ??
            catMap?.targetEntityType ??
            detectNotionSourceEntityType(ds.title, ds.properties),
          targetCategoryId: ov?.targetCategoryId ?? catMap?.surCategoryId ?? null,
          notionDatabaseId: ds.databaseId,
          notionDataSourceId: ds.id,
          kind: 'data_source_row',
        });
      }
    }

    // Deduplicate expanded records by notion page id
    const dedup = new Map<string, (typeof expandedRecords)[number]>();
    for (const r of expandedRecords) {
      if (!dedup.has(r.page.id)) dedup.set(r.page.id, r);
    }

    const previewItems: NotionImportPreview['items'] = [];
    let newRecordsCount = 0;
    let existingMappedCount = 0;
    let conflictCount = 0;

    for (const rec of dedup.values()) {
      const mapped = mapByNotionId.get(rec.page.id);
      let status: NotionImportPreview['items'][number]['status'] = 'new';
      if (mapped) {
        if (mapped.remoteUpdatedAt && rec.page.lastEditedTime && mapped.remoteUpdatedAt !== rec.page.lastEditedTime && mapped.localUpdatedAt && mapped.lastSyncedAt && mapped.localUpdatedAt > mapped.lastSyncedAt) {
          status = 'conflict';
          conflictCount += 1;
        } else {
          status = 'already_mapped';
          existingMappedCount += 1;
        }
      } else {
        newRecordsCount += 1;
      }

      previewItems.push({
        notionId: rec.page.id,
        kind: rec.kind,
        title: rec.page.title,
        targetEntityType: rec.targetEntityType,
        targetCategoryId: rec.targetCategoryId,
        status,
        existingSurId: mapped?.surRecordId,
        notionUrl: rec.page.url,
      });
    }

    return {
      preview: {
        totalSelected: previewItems.length,
        newRecordsCount,
        existingMappedCount,
        conflictCount,
        items: previewItems,
      },
      resolvedRecords: Array.from(dedup.values()).map(
        ({ page, targetEntityType, targetCategoryId, notionDatabaseId, notionDataSourceId }) => ({
          page,
          targetEntityType,
          targetCategoryId,
          notionDatabaseId,
          notionDataSourceId,
        })
      ),
    };
  }

  async startImport(args: {
    connectionId: string;
    workspaceId: string;
    importAsMasterData?: boolean;
    items: {
      page: NotionPageSummary;
      targetEntityType: NotionSyncEntityKind;
      targetCategoryId: string | null;
      notionDatabaseId: string | null;
      notionDataSourceId: string | null;
    }[];
  }): Promise<NotionImportProgress> {
    this.activeConnectionId = args.connectionId;
    this.activeWorkspaceId = args.workspaceId;
    this.importAsMasterData = Boolean(args.importAsMasterData);
    this.pendingItems = [...args.items];
    this.pauseRequested = false;
    this.cancelRequested = false;

    this.emit({
      jobId: `nimp_${Date.now()}`,
      status: 'running',
      processed: 0,
      total: args.items.length,
      created: 0,
      skipped: 0,
      failed: 0,
      currentTitle: args.items[0]?.page.title || null,
      errors: [],
    });

    return this.runRemainingQueue();
  }

  async resumeImport(): Promise<NotionImportProgress> {
    if (this.pendingItems.length === 0) {
      return this.getProgress();
    }
    this.pauseRequested = false;
    this.cancelRequested = false;
    this.emit({ status: 'running' });
    return this.runRemainingQueue();
  }

  async retryFailed(): Promise<NotionImportProgress> {
    if (this.progress.errors.length === 0 || !this.activeConnectionId) {
      return this.getProgress();
    }
    const failedIds = this.progress.errors.map((e) => e.notionId);
    this.emit({
      status: 'running',
      failed: 0,
      errors: [],
    });

    const retryItems: typeof this.pendingItems = [];
    for (const id of failedIds) {
      try {
        const res = await notionApiClient.getPage(this.activeConnectionId, id);
        retryItems.push({
          page: res.page,
          targetEntityType: detectNotionSourceEntityType(res.page.title, res.page.properties),
          targetCategoryId: null,
          notionDatabaseId: res.page.databaseId ?? null,
          notionDataSourceId: res.page.dataSourceId ?? null,
        });
      } catch (err) {
        this.emit({
          failed: this.progress.failed + 1,
          errors: [
            ...this.progress.errors,
            { notionId: id, title: id, error: err instanceof Error ? err.message : 'Retry fetch failed' },
          ],
        });
      }
    }

    this.pendingItems = retryItems;
    if (retryItems.length === 0) {
      this.emit({
        status: this.progress.errors.length > 0 ? 'completed_with_errors' : 'completed',
      });
      return this.getProgress();
    }
    return this.runRemainingQueue();
  }

  private async runRemainingQueue(): Promise<NotionImportProgress> {
    while (this.pendingItems.length > 0) {
      if (this.cancelRequested) {
        this.pendingItems = [];
        this.emit({ status: 'cancelled', currentTitle: null });
        return this.getProgress();
      }
      if (this.pauseRequested) {
        this.emit({ status: 'paused', currentTitle: null });
        return this.getProgress();
      }

      const item = this.pendingItems.shift()!;
      this.emit({ currentTitle: item.page.title });

      try {
        const outcome = await this.importSinglePage(
          this.activeConnectionId,
          this.activeWorkspaceId,
          item
        );
        if (outcome === 'created') {
          this.emit({
            processed: this.progress.processed + 1,
            created: this.progress.created + 1,
          });
        } else {
          this.emit({
            processed: this.progress.processed + 1,
            skipped: this.progress.skipped + 1,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Import failed';
        await notionRepo.logSync({
          connectionId: this.activeConnectionId,
          direction: 'import',
          entityType: item.targetEntityType,
          entityId: null,
          notionPageId: item.page.id,
          status: 'failed',
          message: msg,
          detailsJson: JSON.stringify({ title: item.page.title }),
        });
        this.emit({
          processed: this.progress.processed + 1,
          failed: this.progress.failed + 1,
          errors: [...this.progress.errors, { notionId: item.page.id, title: item.page.title, error: msg }],
        });
      }
    }

    this.emit({
      status: this.progress.failed > 0 ? 'completed_with_errors' : 'completed',
      currentTitle: null,
    });
    return this.getProgress();
  }

  private async importSinglePage(
    connectionId: string,
    workspaceId: string,
    item: (typeof this.pendingItems)[number]
  ): Promise<'created' | 'skipped'> {
    // Never automatically overwrite existing mapped records
    const existingMap = await notionRepo.findPageMappingByNotionId(item.page.id);
    if (existingMap) {
      await notionRepo.logSync({
        connectionId,
        direction: 'import',
        entityType: item.targetEntityType,
        entityId: existingMap.surRecordId,
        notionPageId: item.page.id,
        status: 'skipped',
        message: `Skipped existing mapped record "${item.page.title}" to protect local edits.`,
        detailsJson: '{}',
      });
      return 'skipped';
    }

    const detail = await notionApiClient.getPageWithBlocks(connectionId, item.page.id);
    const fullPage = detail.page;
    const blocks = detail.blocks;
    const attachments = extractAttachmentsFromPageAndBlocks(fullPage, blocks);
    const now = new Date().toISOString();

    let surRecordId = '';
    const masterOwnerOverride = this.importAsMasterData ? { ownerUserId: null } : {};

    if (item.targetEntityType === 'raag') {
      const input = notionPageToRaagInput(fullPage, blocks);
      const created = await raagRepo.createOrUpdateRaag(input);
      surRecordId = created.id;
    } else if (item.targetEntityType === 'pdf_book') {
      const input = notionPageToPdfBookInput(fullPage, attachments);
      const created = await pdfRepo.createBook({
        title: input.title,
        fileName: input.fileName,
        bookCategory: input.bookCategory,
        description: input.description,
        author: input.author,
        ...masterOwnerOverride,
      });
      surRecordId = created.id;
    } else if (item.targetEntityType === 'music_track') {
      const input = notionPageToMusicTrackInput(fullPage, attachments);
      const created = await musicRepo.createTrack({
        title: input.title,
        category: input.category,
        singer: input.singer,
        raagName: input.raagName,
        scaleSur: input.scaleSur,
        mimeType: input.mimeType,
        notes: input.notes,
        ...masterOwnerOverride,
      });
      surRecordId = created.id;
    } else if (item.targetEntityType === 'performance_list') {
      const created = await performanceRepo.createList({
        title: fullPage.title || 'Notion Performance List',
        description: blocksToPlainLyrics(blocks) || `Imported from Notion (${fullPage.url})`,
        ...masterOwnerOverride,
      });
      surRecordId = created.id;
    } else if (item.targetEntityType === 'event_booking') {
      const created = await eventRepo.save({
        title: fullPage.title || 'Notion Event',
        eventDate: now.slice(0, 10),
        notes: blocksToPlainLyrics(blocks) || `Imported from Notion (${fullPage.url})`,
        status: 'booked',
        ...masterOwnerOverride,
      });
      surRecordId = created.id;
    } else {
      const input = notionPageToBhajanInput(fullPage, blocks, item.targetCategoryId);
      const created = await bhajanRepo.create({
        ...input,
        ...masterOwnerOverride,
      });
      surRecordId = created.id;
    }

    const checksum = await computeChecksum(
      JSON.stringify({ title: fullPage.title, lastEditedTime: fullPage.lastEditedTime, surRecordId })
    );

    const parentMap = fullPage.parentId
      ? await notionRepo.findPageMappingByNotionId(fullPage.parentId)
      : null;

    await notionRepo.upsertPageMapping({
      connectionId,
      workspaceId,
      surEntityType: item.targetEntityType,
      surRecordId,
      notionPageId: fullPage.id,
      notionDatabaseId: item.notionDatabaseId ?? fullPage.databaseId ?? null,
      notionDataSourceId: item.notionDataSourceId ?? fullPage.dataSourceId ?? null,
      notionUrl: fullPage.url,
      parentNotionPageId: fullPage.parentId,
      parentSurRecordId: parentMap?.surRecordId ?? null,
      categoryId: item.targetCategoryId,
      sourceProvider: 'notion',
      title: fullPage.title,
      localUpdatedAt: now,
      remoteUpdatedAt: fullPage.lastEditedTime || now,
      lastSyncedAt: now,
      checksum,
      syncStatus: 'synced',
      conflictStatus: 'none',
      lastError: null,
      metadataJson: JSON.stringify({
        attachmentsCount: attachments.length,
        attachments,
        icon: fullPage.icon,
      }),
    });

    await notionRepo.logSync({
      connectionId,
      direction: 'import',
      entityType: item.targetEntityType,
      entityId: surRecordId,
      notionPageId: fullPage.id,
      status: 'success',
      message: `Imported "${fullPage.title}" into ${item.targetEntityType}.`,
      detailsJson: JSON.stringify({ notionUrl: fullPage.url, categoryId: item.targetCategoryId }),
    });

    return 'created';
  }
}

export const notionImportEngine = new NotionImportEngine();

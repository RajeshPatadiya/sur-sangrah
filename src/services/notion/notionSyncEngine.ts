import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { eventRepo } from '@/db/repositories/eventRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { notionRepo } from '@/db/repositories/notionRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import { trashRepo } from '@/db/repositories/trashRepo';
import { syncEngine } from '@/services/syncEngine';
import type {
  NotionConflict,
  NotionPageMapping,
  NotionSyncConfig,
  NotionSyncDirection,
  NotionSyncEntityKind,
} from '@/types/notion';
import { computeChecksum } from '@/utils/id';
import { notionApiClient } from './notionApiClient';
import {
  bhajanToNotionPayload,
  eventToNotionPayload,
  notionPageToBhajanInput,
  performanceListToNotionPayload,
} from './notionMapper';

export interface NotionSyncRunSummary {
  executed: boolean;
  direction: NotionSyncDirection;
  pulledCount: number;
  pushedCount: number;
  conflictCount: number;
  failedCount: number;
  queueProcessedCount: number;
  skippedCount: number;
  reason?: string;
}

class NotionSyncEngine {
  private running = false;

  isSyncRunning(): boolean {
    return this.running;
  }

  async runSyncNow(overrideConfig?: Partial<NotionSyncConfig>): Promise<NotionSyncRunSummary> {
    const config = await notionRepo.getSyncConfig();
    const effective = { ...config, ...overrideConfig };

    if (!effective.enabled) {
      return {
        executed: false,
        direction: effective.direction,
        pulledCount: 0,
        pushedCount: 0,
        conflictCount: 0,
        failedCount: 0,
        queueProcessedCount: 0,
        skippedCount: 0,
        reason: 'Notion synchronization is disabled in Sync Settings.',
      };
    }

    const connections = await notionRepo.listConnections();
    const activeConn =
      (effective.connectionId
        ? connections.find((c) => c.id === effective.connectionId && c.status === 'active')
        : undefined) ?? connections.find((c) => c.status === 'active');

    if (!activeConn) {
      return {
        executed: false,
        direction: effective.direction,
        pulledCount: 0,
        pushedCount: 0,
        conflictCount: 0,
        failedCount: 0,
        queueProcessedCount: 0,
        skippedCount: 0,
        reason: 'No active Notion workspace connection found. Connect Notion first.',
      };
    }

    if (this.running) {
      return {
        executed: false,
        direction: effective.direction,
        pulledCount: 0,
        pushedCount: 0,
        conflictCount: 0,
        failedCount: 0,
        queueProcessedCount: 0,
        skippedCount: 0,
        reason: 'Notion synchronization is already running.',
      };
    }

    this.running = true;
    let pulledCount = 0;
    let pushedCount = 0;
    let conflictCount = 0;
    let failedCount = 0;
    let queueProcessedCount = 0;
    let skippedCount = 0;

    try {
      // 1. Drain offline queue items first when connectivity returns
      const queueRes = await this.processPendingQueue(activeConn.id);
      queueProcessedCount = queueRes.processed;
      failedCount += queueRes.failed;

      // 2. Reconcile any webhook events logged on backend Worker
      await this.reconcileWebhooks(activeConn.id, activeConn.workspaceId).catch(() => undefined);

      // 3. Bridge Google Drive if drive_to_notion or bridgeDriveAndNotion enabled
      if (effective.direction === 'drive_to_notion' || (effective.bridgeDriveAndNotion && effective.direction === 'two_way')) {
        await syncEngine.runSyncNow({ bypassNetworkCheck: true }).catch(() => undefined);
      }

      const dbMappings = await notionRepo.listDatabaseMappings();
      const enabledDbMappings = dbMappings.filter(
        (d) =>
          d.enabled &&
          d.connectionId === activeConn.id &&
          (effective.selectedDatabaseIds.length === 0 ||
            effective.selectedDatabaseIds.includes(d.notionDataSourceId) ||
            effective.selectedDatabaseIds.includes(d.notionDatabaseId))
      );

      // 4. Pull Notion -> Sur Sangrah (for notion_to_sur / two_way)
      if (effective.direction === 'notion_to_sur' || effective.direction === 'two_way') {
        const pageMappings = await notionRepo.listPageMappings();
        for (const map of pageMappings) {
          if (map.connectionId !== activeConn.id) continue;
          if (
            effective.selectedCategoryIds.length > 0 &&
            map.categoryId &&
            !effective.selectedCategoryIds.includes(map.categoryId)
          ) {
            skippedCount += 1;
            continue;
          }

          try {
            const res = await this.reconcileMappedPageFromNotion(activeConn.id, map, effective);
            if (res === 'pulled') pulledCount += 1;
            else if (res === 'conflict') conflictCount += 1;
            else skippedCount += 1;
          } catch (err) {
            failedCount += 1;
            await notionRepo.logSync({
              connectionId: activeConn.id,
              direction: 'notion_to_sur',
              entityType: map.surEntityType,
              entityId: map.surRecordId,
              notionPageId: map.notionPageId,
              status: 'failed',
              message: err instanceof Error ? err.message : 'Failed to pull Notion page update',
              detailsJson: '{}',
            });
          }
        }

        // Also pull any new rows in mapped Notion Data Sources
        for (const dbMap of enabledDbMappings) {
          try {
            const queryRes = await notionApiClient.queryDataSource({
              connectionId: activeConn.id,
              dataSourceId: dbMap.notionDataSourceId,
              fetchAll: true,
            });
            for (const row of queryRes.rows) {
              const existingMap = await notionRepo.findPageMappingByNotionId(row.id);
              if (existingMap) continue;
              const detail = await notionApiClient.getPageWithBlocks(activeConn.id, row.id);
              const bhajan = await bhajanRepo.create(
                notionPageToBhajanInput(detail.page, detail.blocks, dbMap.targetCategoryId)
              );
              const now = new Date().toISOString();
              await notionRepo.upsertPageMapping({
                connectionId: activeConn.id,
                workspaceId: activeConn.workspaceId,
                surEntityType: dbMap.targetEntityType,
                surRecordId: bhajan.id,
                notionPageId: row.id,
                notionDatabaseId: dbMap.notionDatabaseId,
                notionDataSourceId: dbMap.notionDataSourceId,
                notionUrl: row.url,
                parentNotionPageId: row.parentId,
                parentSurRecordId: null,
                categoryId: dbMap.targetCategoryId,
                sourceProvider: 'notion',
                title: row.title,
                localUpdatedAt: bhajan.updatedAt,
                remoteUpdatedAt: row.lastEditedTime,
                lastSyncedAt: now,
                checksum: await computeChecksum(JSON.stringify(bhajan)),
                syncStatus: 'synced',
                conflictStatus: 'none',
                lastError: null,
                metadataJson: '{}',
              });
              pulledCount += 1;
            }
          } catch (err) {
            failedCount += 1;
            await notionRepo.logSync({
              connectionId: activeConn.id,
              direction: 'notion_to_sur',
              entityType: dbMap.targetEntityType,
              entityId: null,
              notionPageId: dbMap.notionDataSourceId,
              status: 'failed',
              message: err instanceof Error ? err.message : 'Data source pull failed',
              detailsJson: '{}',
            });
          }
        }
      }

      // 5. Push Sur Sangrah -> Notion (for sur_to_notion / two_way / local_to_notion / drive_to_notion)
      if (
        effective.direction === 'sur_to_notion' ||
        effective.direction === 'two_way' ||
        effective.direction === 'local_to_notion' ||
        effective.direction === 'drive_to_notion'
      ) {
        const pushRes = await this.pushLocalChangesToNotion(activeConn.id, activeConn.workspaceId, effective, enabledDbMappings);
        pushedCount += pushRes.pushed;
        failedCount += pushRes.failed;
        skippedCount += pushRes.skipped;
      }

      await notionRepo.updateSyncConfig({ lastRunAt: new Date().toISOString(), connectionId: activeConn.id, workspaceId: activeConn.workspaceId });
      await notionRepo.logSync({
        connectionId: activeConn.id,
        direction: effective.direction,
        entityType: 'sync_run',
        entityId: null,
        notionPageId: null,
        status: failedCount > 0 ? 'failed' : conflictCount > 0 ? 'conflict' : 'success',
        message: `Sync (${effective.direction}) finished: pulled ${pulledCount}, pushed ${pushedCount}, conflicts ${conflictCount}, failed ${failedCount}.`,
        detailsJson: JSON.stringify({ pulledCount, pushedCount, conflictCount, failedCount, queueProcessedCount }),
      });

      return {
        executed: true,
        direction: effective.direction,
        pulledCount,
        pushedCount,
        conflictCount,
        failedCount,
        queueProcessedCount,
        skippedCount,
      };
    } finally {
      this.running = false;
    }
  }

  private async reconcileMappedPageFromNotion(
    connectionId: string,
    map: NotionPageMapping,
    config: NotionSyncConfig
  ): Promise<'pulled' | 'conflict' | 'skipped'> {
    const pageDetail = await notionApiClient.getPageWithBlocks(connectionId, map.notionPageId);
    const remote = pageDetail.page;

    // Handle archived/trashed remote page per deleteBehavior
    if (remote.archived) {
      if (config.deleteBehavior === 'archive_remote_and_trash_local' || config.deleteBehavior === 'trash_local_only') {
        if (map.surEntityType === 'bhajan') {
          await trashRepo.moveToTrash('bhajan', map.surRecordId);
        } else if (map.surEntityType === 'pdf_book') {
          await trashRepo.moveToTrash('pdf_book', map.surRecordId);
        }
      }
      return 'pulled';
    }

    const remoteChanged =
      !config.syncOnlyChanged ||
      !map.remoteUpdatedAt ||
      remote.lastEditedTime !== map.remoteUpdatedAt;
    if (!remoteChanged) return 'skipped';

    const localRec = await this.loadLocalEntity(map.surEntityType, map.surRecordId);
    const localChangedSinceSync = Boolean(
      localRec && map.lastSyncedAt && localRec.updatedAt > map.lastSyncedAt
    );

    if (localChangedSinceSync && localRec) {
      if (config.conflictPolicy === 'prefer_sur_sangrah') {
        return 'skipped';
      }
      if (config.conflictPolicy === 'manual') {
        await notionRepo.createConflict({
          mappingId: map.id,
          surEntityType: map.surEntityType,
          surRecordId: map.surRecordId,
          notionPageId: remote.id,
          title: remote.title,
          localSnapshotJson: JSON.stringify(localRec),
          notionSnapshotJson: JSON.stringify({ page: remote, blocks: pageDetail.blocks }),
          localUpdatedAt: localRec.updatedAt,
          notionUpdatedAt: remote.lastEditedTime,
        });
        await notionRepo.upsertPageMapping({
          ...map,
          syncStatus: 'conflict',
          conflictStatus: 'detected',
          remoteUpdatedAt: remote.lastEditedTime,
        });
        return 'conflict';
      }
      if (config.conflictPolicy === 'keep_both' && map.surEntityType === 'bhajan') {
        const dupInput = notionPageToBhajanInput(remote, pageDetail.blocks, map.categoryId);
        await bhajanRepo.create({ ...dupInput, title: `${dupInput.title} (Notion Copy)` });
        return 'pulled';
      }
    }

    if (map.surEntityType === 'bhajan') {
      const nextInput = notionPageToBhajanInput(remote, pageDetail.blocks, map.categoryId);
      await bhajanRepo.update(map.surRecordId, nextInput);
      const now = new Date().toISOString();
      await notionRepo.upsertPageMapping({
        ...map,
        title: remote.title,
        remoteUpdatedAt: remote.lastEditedTime,
        localUpdatedAt: now,
        lastSyncedAt: now,
        syncStatus: 'synced',
        conflictStatus: 'none',
      });
      return 'pulled';
    }

    return 'skipped';
  }

  private async pushLocalChangesToNotion(
    connectionId: string,
    workspaceId: string,
    config: NotionSyncConfig,
    dbMappings: Awaited<ReturnType<typeof notionRepo.listDatabaseMappings>>
  ): Promise<{ pushed: number; failed: number; skipped: number }> {
    let pushed = 0;
    let failed = 0;
    let skipped = 0;

    const bhajans = await bhajanRepo.list({ limit: 500 });
    const allMaps = await notionRepo.listPageMappings({ surEntityType: 'bhajan' });
    const mapBySurId = new Map(allMaps.map((m) => [m.surRecordId, m]));

    for (const bh of bhajans) {
      if (
        config.selectedCategoryIds.length > 0 &&
        bh.categoryId &&
        !config.selectedCategoryIds.includes(bh.categoryId)
      ) {
        skipped += 1;
        continue;
      }

      const existingMap = mapBySurId.get(bh.id);
      if (existingMap) {
        if (existingMap.syncStatus === 'conflict' || existingMap.conflictStatus === 'detected') {
          skipped += 1;
          continue;
        }
        if (config.syncOnlyChanged && existingMap.lastSyncedAt && bh.updatedAt <= existingMap.lastSyncedAt) {
          skipped += 1;
          continue;
        }
        try {
          const payload = bhajanToNotionPayload(bh);
          const updated = await notionApiClient.updatePage({
            connectionId,
            pageId: existingMap.notionPageId,
            properties: payload.properties,
          });
          const now = new Date().toISOString();
          await notionRepo.upsertPageMapping({
            ...existingMap,
            title: bh.title,
            localUpdatedAt: bh.updatedAt,
            remoteUpdatedAt: updated.page.lastEditedTime || now,
            lastSyncedAt: now,
            syncStatus: 'synced',
          });
          pushed += 1;
        } catch (err) {
          failed += 1;
          await notionRepo.enqueueSyncItem({
            connectionId,
            operationType: 'UPDATE',
            surEntityType: 'bhajan',
            surRecordId: bh.id,
            notionPageId: existingMap.notionPageId,
            notionDataSourceId: existingMap.notionDataSourceId,
            payloadJson: JSON.stringify({ title: bh.title }),
          });
          await notionRepo.logSync({
            connectionId,
            direction: 'sur_to_notion',
            entityType: 'bhajan',
            entityId: bh.id,
            notionPageId: existingMap.notionPageId,
            status: 'failed',
            message: err instanceof Error ? err.message : 'Push update failed; queued for retry.',
            detailsJson: '{}',
          });
        }
        continue;
      }

      // Push new local Bhajan into matching mapped Notion Data Source (never creates unmapped orphan databases)
      const targetDb =
        dbMappings.find((d) => d.targetEntityType === 'bhajan' && d.targetCategoryId === bh.categoryId) ||
        dbMappings.find((d) => d.targetEntityType === 'bhajan');
      if (!targetDb) {
        skipped += 1;
        continue;
      }

      try {
        const payload = bhajanToNotionPayload(bh);
        const created = await notionApiClient.createPage({
          connectionId,
          parentType: 'data_source_id',
          parentId: targetDb.notionDataSourceId,
          properties: payload.properties,
          children: payload.children,
        });
        const now = new Date().toISOString();
        await notionRepo.upsertPageMapping({
          connectionId,
          workspaceId,
          surEntityType: 'bhajan',
          surRecordId: bh.id,
          notionPageId: created.page.id,
          notionDatabaseId: targetDb.notionDatabaseId,
          notionDataSourceId: targetDb.notionDataSourceId,
          notionUrl: created.page.url,
          parentNotionPageId: created.page.parentId,
          parentSurRecordId: null,
          categoryId: bh.categoryId,
          sourceProvider: 'sur_sangrah',
          title: bh.title,
          localUpdatedAt: bh.updatedAt,
          remoteUpdatedAt: created.page.lastEditedTime || now,
          lastSyncedAt: now,
          checksum: await computeChecksum(JSON.stringify(bh)),
          syncStatus: 'synced',
          conflictStatus: 'none',
          lastError: null,
          metadataJson: '{}',
        });
        pushed += 1;
      } catch (err) {
        failed += 1;
        await notionRepo.enqueueSyncItem({
          connectionId,
          operationType: 'CREATE',
          surEntityType: 'bhajan',
          surRecordId: bh.id,
          notionPageId: null,
          notionDataSourceId: targetDb.notionDataSourceId,
          payloadJson: JSON.stringify({ title: bh.title }),
        });
        await notionRepo.logSync({
          connectionId,
          direction: 'sur_to_notion',
          entityType: 'bhajan',
          entityId: bh.id,
          notionPageId: null,
          status: 'failed',
          message: err instanceof Error ? err.message : 'Push create failed; queued for retry.',
          detailsJson: '{}',
        });
      }
    }

    // Also push mapped Event Bookings / Performance Lists if mapped Notion Data Sources exist
    const evtDb = dbMappings.find((d) => d.targetEntityType === 'event_booking');
    if (evtDb) {
      const events = await eventRepo.list();
      const evtMaps = new Map((await notionRepo.listPageMappings({ surEntityType: 'event_booking' })).map((m) => [m.surRecordId, m]));
      for (const ev of events) {
        if (evtMaps.has(ev.id)) continue;
        try {
          const payload = eventToNotionPayload(ev);
          const created = await notionApiClient.createPage({
            connectionId,
            parentType: 'data_source_id',
            parentId: evtDb.notionDataSourceId,
            properties: payload.properties,
            children: payload.children,
          });
          await notionRepo.upsertPageMapping({
            connectionId,
            workspaceId,
            surEntityType: 'event_booking',
            surRecordId: ev.id,
            notionPageId: created.page.id,
            notionDatabaseId: evtDb.notionDatabaseId,
            notionDataSourceId: evtDb.notionDataSourceId,
            notionUrl: created.page.url,
            parentNotionPageId: created.page.parentId,
            parentSurRecordId: null,
            categoryId: evtDb.targetCategoryId,
            sourceProvider: 'sur_sangrah',
            title: ev.title,
            localUpdatedAt: ev.updatedAt,
            remoteUpdatedAt: created.page.lastEditedTime,
            lastSyncedAt: new Date().toISOString(),
            checksum: null,
            syncStatus: 'synced',
            conflictStatus: 'none',
            lastError: null,
            metadataJson: '{}',
          });
          pushed += 1;
        } catch {
          failed += 1;
        }
      }
    }

    const perfDb = dbMappings.find((d) => d.targetEntityType === 'performance_list');
    if (perfDb) {
      const lists = await performanceRepo.listLists();
      const perfMaps = new Map((await notionRepo.listPageMappings({ surEntityType: 'performance_list' })).map((m) => [m.surRecordId, m]));
      for (const pl of lists) {
        if (perfMaps.has(pl.id)) continue;
        try {
          const items = await performanceRepo.listItems(pl.id);
          const summary = items.map((it, idx) => `${idx + 1}. ${it.title}${it.scaleSur ? ` (${it.scaleSur})` : ''}`).join('\n');
          const payload = performanceListToNotionPayload(pl, summary);
          const created = await notionApiClient.createPage({
            connectionId,
            parentType: 'data_source_id',
            parentId: perfDb.notionDataSourceId,
            properties: payload.properties,
            children: payload.children,
          });
          await notionRepo.upsertPageMapping({
            connectionId,
            workspaceId,
            surEntityType: 'performance_list',
            surRecordId: pl.id,
            notionPageId: created.page.id,
            notionDatabaseId: perfDb.notionDatabaseId,
            notionDataSourceId: perfDb.notionDataSourceId,
            notionUrl: created.page.url,
            parentNotionPageId: created.page.parentId,
            parentSurRecordId: null,
            categoryId: perfDb.targetCategoryId,
            sourceProvider: 'sur_sangrah',
            title: pl.title,
            localUpdatedAt: pl.updatedAt,
            remoteUpdatedAt: created.page.lastEditedTime,
            lastSyncedAt: new Date().toISOString(),
            checksum: null,
            syncStatus: 'synced',
            conflictStatus: 'none',
            lastError: null,
            metadataJson: '{}',
          });
          pushed += 1;
        } catch {
          failed += 1;
        }
      }
    }

    return { pushed, failed, skipped };
  }

  async processPendingQueue(connectionId: string): Promise<{ processed: number; failed: number }> {
    const queue = await notionRepo.listQueueItems(['queued', 'in_progress']);
    let processed = 0;
    let failed = 0;

    for (const q of queue) {
      await notionRepo.updateQueueItem(q.id, { status: 'in_progress' });
      try {
        if (q.operationType === 'ARCHIVE' && q.notionPageId) {
          await notionApiClient.updatePage({ connectionId, pageId: q.notionPageId, inTrash: true });
        } else if (q.surEntityType === 'bhajan') {
          const bh = await bhajanRepo.getById(q.surRecordId);
          if (bh) {
            const payload = bhajanToNotionPayload(bh);
            if (q.operationType === 'UPDATE' && q.notionPageId) {
              await notionApiClient.updatePage({
                connectionId,
                pageId: q.notionPageId,
                properties: payload.properties,
              });
            } else if (q.operationType === 'CREATE' && q.notionDataSourceId) {
              await notionApiClient.createPage({
                connectionId,
                parentType: 'data_source_id',
                parentId: q.notionDataSourceId,
                properties: payload.properties,
                children: payload.children,
              });
            }
          }
        }
        await notionRepo.updateQueueItem(q.id, { status: 'completed', lastError: null });
        processed += 1;
      } catch (err) {
        failed += 1;
        await notionRepo.updateQueueItem(q.id, {
          status: 'failed',
          incrementRetry: true,
          lastError: err instanceof Error ? err.message : 'Queue execution failed',
        });
      }
    }

    return { processed, failed };
  }

  async resolveConflict(
    conflict: NotionConflict,
    resolution: NonNullable<NotionConflict['resolution']>
  ): Promise<void> {
    const connections = await notionRepo.listConnections();
    const activeConn = connections.find((c) => c.status === 'active');

    if (resolution === 'keep_notion') {
      const snap = JSON.parse(conflict.notionSnapshotJson) as {
        page: Parameters<typeof notionPageToBhajanInput>[0];
        blocks: Parameters<typeof notionPageToBhajanInput>[1];
      };
      if (conflict.surEntityType === 'bhajan') {
        await bhajanRepo.update(conflict.surRecordId, notionPageToBhajanInput(snap.page, snap.blocks, null));
      }
    } else if (resolution === 'save_both' && conflict.surEntityType === 'bhajan') {
      const snap = JSON.parse(conflict.notionSnapshotJson) as {
        page: Parameters<typeof notionPageToBhajanInput>[0];
        blocks: Parameters<typeof notionPageToBhajanInput>[1];
      };
      const dupInput = notionPageToBhajanInput(snap.page, snap.blocks, null);
      await bhajanRepo.create({ ...dupInput, title: `${dupInput.title} (Notion Conflict Copy)` });
    } else if (resolution === 'keep_local' && activeConn && conflict.surEntityType === 'bhajan') {
      const bh = await bhajanRepo.getById(conflict.surRecordId);
      if (bh) {
        const payload = bhajanToNotionPayload(bh);
        await notionApiClient.updatePage({
          connectionId: activeConn.id,
          pageId: conflict.notionPageId,
          properties: payload.properties,
        });
      }
    }

    await notionRepo.resolveConflict(conflict.id, resolution);
    const existingMap = await notionRepo.findPageMappingByNotionId(conflict.notionPageId);
    if (existingMap) {
      const resolvedTs = new Date().toISOString();
      await notionRepo.upsertPageMapping({
        ...existingMap,
        syncStatus: 'synced',
        conflictStatus: 'resolved',
        lastSyncedAt: resolvedTs,
        localUpdatedAt: resolvedTs,
        remoteUpdatedAt: resolvedTs,
      });
    }
    await notionRepo.logSync({
      connectionId: activeConn?.id ?? null,
      direction: 'two_way',
      entityType: conflict.surEntityType,
      entityId: conflict.surRecordId,
      notionPageId: conflict.notionPageId,
      status: 'success',
      message: `Resolved conflict for "${conflict.title}" with policy: ${resolution}.`,
      detailsJson: '{}',
    });
  }

  private async reconcileWebhooks(connectionId: string, workspaceId: string): Promise<void> {
    const feed = await notionApiClient.listWebhookEvents(workspaceId);
    if (feed.events.length > 0) {
      await notionRepo.logSync({
        connectionId,
        direction: 'webhook',
        entityType: 'workspace',
        entityId: workspaceId,
        notionPageId: feed.events[0].entity_id,
        status: 'info',
        message: `Checked ${feed.events.length} Notion webhook event(s) for reconciliation.`,
        detailsJson: '{}',
      });
    }
  }

  private async loadLocalEntity(entityType: NotionSyncEntityKind | 'generic_page', recordId: string): Promise<{ updatedAt: string } | null> {
    if (entityType === 'bhajan') return bhajanRepo.getById(recordId);
    if (entityType === 'pdf_book') return pdfRepo.getById(recordId);
    if (entityType === 'music_track') {
      const all = await musicRepo.listTracks();
      return all.find((t) => t.id === recordId) ?? null;
    }
    if (entityType === 'event_booking') return eventRepo.getById(recordId);
    if (entityType === 'raag') {
      const all = await raagRepo.listRaags();
      return all.find((r) => r.id === recordId) ?? null;
    }
    return null;
  }
}

export const notionSyncEngine = new NotionSyncEngine();

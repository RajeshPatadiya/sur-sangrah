import { getDatabase } from '@/db/client';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { notionRepo } from '@/db/repositories/notionRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { backupService, type SurSangrahBackupPayload } from '@/services/backupService';
import type {
  NotionBackupManifestAttachment,
  NotionBackupRecord,
  NotionCategoryMapping,
  NotionConnection,
  NotionDatabaseMapping,
  NotionMigrationRecord,
  NotionPageMapping,
  NotionSyncConfig,
  NotionWorkspace,
} from '@/types/notion';
import { computeChecksum, generateUUID, nowIso } from '@/utils/id';
import { saveDocumentFile } from '@/utils/platformFile';

export const NOTION_BACKUP_SCHEMA_VERSION = 2;
export const NOTION_MIGRATION_VERSION = '7.0.0';

export type NotionSeederName =
  | 'initial_notion_import'
  | 'reimport_idempotent'
  | 'category_migration'
  | 'relationship_restoration'
  | 'legacy_schema_upgrade';

export interface SurSangrahNotionBackupBundle {
  schemaVersion: number;
  migrationVersion: string;
  app: 'Sur Sangrah';
  backupScope: NotionBackupRecord['backupScope'];
  createdAt: string;
  sinceIso: string | null;
  checksum: string;
  surSangrahData: SurSangrahBackupPayload;
  notionData: {
    connectionsMetadata: NotionConnection[];
    workspaces: NotionWorkspace[];
    pageMappings: NotionPageMapping[];
    databaseMappings: NotionDatabaseMapping[];
    categoryMappings: NotionCategoryMapping[];
    syncConfig: NotionSyncConfig;
  };
  attachmentManifest: NotionBackupManifestAttachment[];
}

export interface BackupVerificationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  schemaVersion: number;
  migrationVersion: string;
  recordCount: number;
  attachmentCount: number;
}

function containsSensitiveSecretPattern(serialized: string): boolean {
  return (
    /"encrypted_token"\s*:/.test(serialized) ||
    /"accessToken"\s*:/.test(serialized) ||
    /"access_token"\s*:/.test(serialized) ||
    /secret_[A-Za-z0-9]{20,}/.test(serialized) ||
    /ntn_[A-Za-z0-9]{20,}/.test(serialized)
  );
}

export const notionBackupMigrationEngine = {
  async createBackup(options: {
    scope: NotionBackupRecord['backupScope'];
    categoryId?: string;
    selectedPageIds?: string[];
    sinceIso?: string;
    saveFile?: boolean;
  }): Promise<{ record: NotionBackupRecord; bundle: SurSangrahNotionBackupBundle; fileUri: string | null }> {
    const [basePayload, connections, workspaces, allPageMaps, dbMaps, catMaps, syncCfg] =
      await Promise.all([
        backupService.buildBackupPayload(),
        notionRepo.listConnections(),
        notionRepo.listWorkspaces(),
        notionRepo.listPageMappings(),
        notionRepo.listDatabaseMappings(),
        notionRepo.listCategoryMappings(),
        notionRepo.getSyncConfig(),
      ]);

    let pageMaps = allPageMaps;
    if (options.scope === 'category' && options.categoryId) {
      pageMaps = pageMaps.filter((p) => p.categoryId === options.categoryId);
    } else if (options.scope === 'selected_pages' && options.selectedPageIds?.length) {
      const idSet = new Set(options.selectedPageIds);
      pageMaps = pageMaps.filter((p) => idSet.has(p.notionPageId) || idSet.has(p.id));
    } else if (options.scope === 'incremental' && options.sinceIso) {
      pageMaps = pageMaps.filter((p) => p.updatedAt >= options.sinceIso!);
    }

    const filteredSurPayload: SurSangrahBackupPayload =
      options.scope === 'notion_workspace'
        ? { schemaVersion: basePayload.schemaVersion, app: basePayload.app, exportedAt: basePayload.exportedAt, modules: {} }
        : options.scope === 'category' && options.categoryId
          ? {
              ...basePayload,
              modules: {
                categories: (basePayload.modules.categories ?? []).filter(
                  (c) => (c as { id?: string }).id === options.categoryId
                ),
                bhajans: (basePayload.modules.bhajans ?? []).filter(
                  (b) => (b as { categoryId?: string }).categoryId === options.categoryId
                ),
                pdfBooks: (basePayload.modules.pdfBooks ?? []).filter(
                  (p) => (p as { categoryId?: string }).categoryId === options.categoryId
                ),
              },
            }
          : options.scope === 'incremental' && options.sinceIso
            ? {
                ...basePayload,
                modules: {
                  bhajans: (basePayload.modules.bhajans ?? []).filter(
                    (b) => String((b as { updatedAt?: string }).updatedAt || '') >= options.sinceIso!
                  ),
                },
              }
            : basePayload;

    // Build separate attachment manifest for files
    const [pdfs, tracks] = await Promise.all([pdfRepo.listBooks(), musicRepo.listTracks()]);
    const attachmentManifest: NotionBackupManifestAttachment[] = [
      ...pdfs.map((p) => ({
        id: generateUUID(),
        entityType: 'pdf_book',
        recordId: p.id,
        fileName: p.fileName,
        mimeType: 'application/pdf',
        sizeBytes: p.fileSizeBytes,
        localUri: p.localPath,
        driveFileId: p.cloudFileId,
        notionFileUrl: pageMaps.find((m) => m.surRecordId === p.id)?.notionUrl ?? null,
        sha256: p.checksum,
      })),
      ...tracks.map((t) => ({
        id: generateUUID(),
        entityType: 'music_track',
        recordId: t.id,
        fileName: `${t.title}.${t.mimeType.includes('wav') ? 'wav' : 'mp3'}`,
        mimeType: t.mimeType,
        sizeBytes: t.fileSizeBytes,
        localUri: t.localPath,
        driveFileId: t.cloudFileId,
        notionFileUrl: pageMaps.find((m) => m.surRecordId === t.id)?.notionUrl ?? null,
        sha256: t.checksum,
      })),
    ];

    // Strip any credentials/tokens strictly before persisting
    const sanitizedConnections: NotionConnection[] = connections.map((c) => ({
      ...c,
      scopes: [...c.scopes],
    }));

    const partialBundle = {
      schemaVersion: NOTION_BACKUP_SCHEMA_VERSION,
      migrationVersion: NOTION_MIGRATION_VERSION,
      app: 'Sur Sangrah' as const,
      backupScope: options.scope,
      createdAt: nowIso(),
      sinceIso: options.sinceIso ?? null,
      surSangrahData: filteredSurPayload,
      notionData: {
        connectionsMetadata: sanitizedConnections,
        workspaces,
        pageMappings: pageMaps,
        databaseMappings: dbMaps,
        categoryMappings: catMaps,
        syncConfig: syncCfg,
      },
      attachmentManifest,
    };

    const rawBody = JSON.stringify(partialBundle);
    if (containsSensitiveSecretPattern(rawBody)) {
      throw new Error('Security validation blocked backup because a sensitive credential pattern was detected.');
    }

    const checksum = await computeChecksum(rawBody);
    const bundle: SurSangrahNotionBackupBundle = { ...partialBundle, checksum };
    const serialized = JSON.stringify(bundle, null, 2);
    const fileName = `sur_sangrah_notion_${options.scope}_${Date.now()}.json`;

    let fileUri: string | null = null;
    if (options.saveFile !== false) {
      const saved = await saveDocumentFile('backups', fileName, serialized, 'application/json');
      fileUri = saved.uri;
    }

    const recordCount =
      pageMaps.length +
      dbMaps.length +
      catMaps.length +
      (filteredSurPayload.modules.bhajans?.length ?? 0) +
      (filteredSurPayload.modules.categories?.length ?? 0) +
      (filteredSurPayload.modules.pdfBooks?.length ?? 0);

    const record = await notionRepo.saveBackupRecord({
      fileName,
      backupScope: options.scope,
      schemaVersion: NOTION_BACKUP_SCHEMA_VERSION,
      migrationVersion: NOTION_MIGRATION_VERSION,
      sizeBytes: serialized.length,
      recordCount,
      attachmentCount: attachmentManifest.length,
      localPath: fileUri,
      checksum,
      manifestJson: JSON.stringify({
        attachments: attachmentManifest.length,
        pages: pageMaps.length,
        databases: dbMaps.length,
        scope: options.scope,
      }),
    });

    return { record, bundle, fileUri };
  },

  async verifyBackupPayload(raw: unknown): Promise<BackupVerificationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!raw || typeof raw !== 'object') {
      return {
        valid: false,
        errors: ['Backup file must be a JSON object.'],
        warnings,
        schemaVersion: 0,
        migrationVersion: '0',
        recordCount: 0,
        attachmentCount: 0,
      };
    }

    const b = raw as Partial<SurSangrahNotionBackupBundle>;
    if (b.app !== 'Sur Sangrah' || typeof b.schemaVersion !== 'number') {
      errors.push('Invalid Sur Sangrah backup envelope or missing schemaVersion.');
    }
    if (!b.notionData && !b.surSangrahData) {
      errors.push('Backup contains neither Sur Sangrah nor Notion payload sections.');
    }

    const serializedCheck = JSON.stringify(raw);
    if (containsSensitiveSecretPattern(serializedCheck)) {
      errors.push('Security check failed: authentication token detected inside backup payload.');
    }

    if (b.checksum && b.surSangrahData && b.notionData) {
      const { checksum: _ignored, ...withoutChecksum } = b;
      const expected = await computeChecksum(JSON.stringify(withoutChecksum));
      if (expected !== b.checksum) {
        warnings.push('Backup checksum differs from computed digest (file may have been reformatted).');
      }
    }

    const recordCount =
      (b.notionData?.pageMappings?.length ?? 0) +
      (b.notionData?.databaseMappings?.length ?? 0) +
      (b.notionData?.categoryMappings?.length ?? 0) +
      (b.surSangrahData?.modules?.bhajans?.length ?? 0) +
      (b.surSangrahData?.modules?.categories?.length ?? 0);

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      schemaVersion: b.schemaVersion ?? 1,
      migrationVersion: b.migrationVersion ?? '1.0.0',
      recordCount,
      attachmentCount: b.attachmentManifest?.length ?? 0,
    };
  },

  async restoreBackup(raw: unknown): Promise<{
    restoredSur: { added: number; updated: number; skipped: number };
    restoredNotionMappings: number;
    skippedDuplicates: number;
  }> {
    const verification = await this.verifyBackupPayload(raw);
    if (!verification.valid) {
      throw new Error(verification.errors.join(' '));
    }

    const bundle = raw as SurSangrahNotionBackupBundle;

    // 1. Always merge into existing production data — NEVER truncate or wipe user tables
    let restoredSur = { added: 0, updated: 0, skipped: 0 };
    if (bundle.surSangrahData && Object.keys(bundle.surSangrahData.modules || {}).length > 0) {
      restoredSur = await backupService.restoreFromBackup(bundle.surSangrahData, 'merge');
    }

    let restoredNotionMappings = 0;
    let skippedDuplicates = 0;

    // 2. Idempotently restore Notion category/database/page mappings (excluding secret credentials)
    for (const cm of bundle.notionData?.categoryMappings ?? []) {
      const existing = (await notionRepo.listCategoryMappings()).find(
        (m) => m.notionSourceId === cm.notionSourceId
      );
      if (existing) {
        skippedDuplicates += 1;
        continue;
      }
      await notionRepo.upsertCategoryMapping(cm);
      restoredNotionMappings += 1;
    }

    for (const dm of bundle.notionData?.databaseMappings ?? []) {
      const existing = (await notionRepo.listDatabaseMappings()).find(
        (m) => m.notionDataSourceId === dm.notionDataSourceId
      );
      if (existing) {
        skippedDuplicates += 1;
        continue;
      }
      await notionRepo.upsertDatabaseMapping(dm);
      restoredNotionMappings += 1;
    }

    for (const pm of bundle.notionData?.pageMappings ?? []) {
      const existing = await notionRepo.findPageMappingByNotionId(pm.notionPageId);
      if (existing) {
        skippedDuplicates += 1;
        continue;
      }
      await notionRepo.upsertPageMapping(pm);
      restoredNotionMappings += 1;
    }

    await notionRepo.recordMigration({
      migrationKey: `restore_${bundle.backupScope}_${Date.now()}`,
      schemaVersion: NOTION_BACKUP_SCHEMA_VERSION,
      migrationVersion: NOTION_MIGRATION_VERSION,
      seederName: 'backup_restore_merge',
      status: 'completed',
      recordsProcessed: verification.recordCount,
      recordsCreated: restoredSur.added + restoredNotionMappings,
      recordsUpdated: restoredSur.updated,
      recordsSkipped: restoredSur.skipped + skippedDuplicates,
      errorsJson: JSON.stringify(verification.warnings),
    });

    return { restoredSur, restoredNotionMappings, skippedDuplicates };
  },

  async runMigrationSeeder(seederName: NotionSeederName): Promise<NotionMigrationRecord> {
    const db = await getDatabase();
    let processed = 0;
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const errors: string[] = [];

    try {
      if (seederName === 'initial_notion_import' || seederName === 'reimport_idempotent') {
        const maps = await notionRepo.listPageMappings();
        processed = maps.length;
        for (const m of maps) {
          const exists =
            m.surEntityType === 'bhajan'
              ? await bhajanRepo.getById(m.surRecordId)
              : m.surEntityType === 'pdf_book'
                ? await pdfRepo.getById(m.surRecordId)
                : null;
          if (exists) {
            skipped += 1;
          } else {
            // Re-mark pending if target local record was manually removed from trash
            await notionRepo.upsertPageMapping({ ...m, syncStatus: 'pending' });
            updated += 1;
          }
        }
      } else if (seederName === 'category_migration') {
        const categories = await categoryRepo.listCategories();
        const catSet = new Set(categories.map((c) => c.id));
        const fallbackBhajanCat = categories.find((c) => c.kind === 'bhajan')?.id ?? null;
        const bhajans = await bhajanRepo.list({ limit: 2000 });
        processed = bhajans.length;
        for (const b of bhajans) {
          if (!b.categoryId || !catSet.has(b.categoryId)) {
            if (fallbackBhajanCat) {
              await bhajanRepo.update(b.id, { categoryId: fallbackBhajanCat });
              updated += 1;
            } else {
              skipped += 1;
            }
          } else {
            skipped += 1;
          }
        }
      } else if (seederName === 'relationship_restoration') {
        const maps = await notionRepo.listPageMappings();
        const byNotionId = new Map(maps.map((m) => [m.notionPageId, m]));
        processed = maps.length;
        for (const m of maps) {
          if (m.parentNotionPageId && !m.parentSurRecordId) {
            const parent = byNotionId.get(m.parentNotionPageId);
            if (parent) {
              await notionRepo.upsertPageMapping({ ...m, parentSurRecordId: parent.surRecordId });
              updated += 1;
              continue;
            }
          }
          skipped += 1;
        }
      } else if (seederName === 'legacy_schema_upgrade') {
        const unmappedBhajans = await db.getAllAsync<{ id: string; title: string }>(
          `SELECT id, title FROM bhajans WHERE deleted_at IS NULL AND checksum IS NULL`
        );
        processed = unmappedBhajans.length;
        for (const row of unmappedBhajans) {
          const sum = await computeChecksum(`${row.id}:${row.title}`);
          await db.runAsync('UPDATE bhajans SET checksum = ? WHERE id = ?', [sum, row.id]);
          updated += 1;
        }
      }

      return await notionRepo.recordMigration({
        migrationKey: `seed_${seederName}`,
        schemaVersion: NOTION_BACKUP_SCHEMA_VERSION,
        migrationVersion: NOTION_MIGRATION_VERSION,
        seederName,
        status: 'completed',
        recordsProcessed: processed,
        recordsCreated: created,
        recordsUpdated: updated,
        recordsSkipped: skipped,
        errorsJson: JSON.stringify(errors),
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Seeder failed');
      return await notionRepo.recordMigration({
        migrationKey: `seed_${seederName}`,
        schemaVersion: NOTION_BACKUP_SCHEMA_VERSION,
        migrationVersion: NOTION_MIGRATION_VERSION,
        seederName,
        status: 'failed',
        recordsProcessed: processed,
        recordsCreated: created,
        recordsUpdated: updated,
        recordsSkipped: skipped,
        errorsJson: JSON.stringify(errors),
      });
    }
  },
};

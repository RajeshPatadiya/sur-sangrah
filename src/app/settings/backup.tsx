import React, { useCallback, useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import JSZip from 'jszip';
import { buildOwnLocalBackupPayload } from '@/services/planEntitlements';
import { copyTextToClipboardOrShare, readFileBytesCrossPlatform, readFileTextCrossPlatform, saveDocumentFile } from '@/utils/platformFile';
import { PremiumUpgradeGate } from '@/components/PremiumUpgradeGate';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { activityRepo } from '@/db/repositories/activityRepo';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { notionRepo } from '@/db/repositories/notionRepo';
import {
  backupService,
  type ExportModuleKey,
  type RestorePreview,
} from '@/services/backupService';
import {
  notionBackupMigrationEngine,
  type BackupVerificationResult,
  type NotionSeederName,
} from '@/services/notion/notionBackupMigrationEngine';
import { useAppStore } from '@/stores/useAppStore';
import { canPerformCapability, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { BackupRecord, Category } from '@/types/models';
import type { NotionBackupRecord, NotionMigrationRecord } from '@/types/notion';
import { confirmAction, showNotice } from '@/utils/confirmDialog';
import { formatBytes, formatRelativeDate } from '@/utils/format';

const MODULE_CHOICES: [ExportModuleKey, string][] = [
  ['bhajans', 'Bhajans & Santvani'],
  ['categories', 'Categories'],
  ['performanceLists', 'Performance Lists'],
  ['performanceListItems', 'Performance Items'],
  ['pdfBooks', 'PDF Book Refs'],
  ['pdfPageReferences', 'PDF Page Refs'],
  ['musicTracks', 'Music Metadata'],
  ['raags', 'Raag Database'],
  ['favorites', 'Favorites'],
  ['settings', 'Settings'],
];

export default function BackupAndExportScreen() {
  const { colors } = useTheme();
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const cloudUser = useAuthStore((s) => s.user);
  const effectivePerms = useAuthStore((s) => s.effectivePermissions);
  const canExport = canPerformCapability(cloudUser, effectivePerms, 'canExport');
  const canCreateEdit = canPerformCapability(cloudUser, effectivePerms, 'canCreateEdit');
  const [selectedModules, setSelectedModules] = useState<ExportModuleKey[]>(
    MODULE_CHOICES.map((m) => m[0])
  );
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [notionBackups, setNotionBackups] = useState<NotionBackupRecord[]>([]);
  const [migrations, setMigrations] = useState<NotionMigrationRecord[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [backupScope, setBackupScope] = useState<NotionBackupRecord['backupScope']>('full_app');
  const [bundleVerification, setBundleVerification] = useState<BackupVerificationResult | null>(null);
  const [pendingBundleRaw, setPendingBundleRaw] = useState<unknown>(null);
  const [pendingRestoreRaw, setPendingRestoreRaw] = useState<unknown>(null);
  const [preview, setPreview] = useState<RestorePreview | null>(null);

  const load = useCallback(async () => {
    const [bks, nbks, migs, cats] = await Promise.all([
      activityRepo.listBackups(),
      notionRepo.listBackups(),
      notionRepo.listMigrations(),
      categoryRepo.listCategories(),
    ]);
    setBackups(bks);
    setNotionBackups(nbks);
    setMigrations(migs);
    setCategories(cats);
    if (cats[0]?.id && !selectedCatId) setSelectedCatId(cats[0].id);
  }, [selectedCatId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const toggleModule = (key: ExportModuleKey) => {
    setSelectedModules((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleExport = async (format: 'json' | 'csv' | 'txt' | 'pdf' | 'zip') => {
    if (!canExport) {
      showNotice(
        'Export Restricted',
        'Your current Access Package or Admin override does not allow exporting library files or DRM backups.'
      );
      return;
    }
    try {
      const rec = await backupService.exportToFile({
        format,
        selectedModules,
        shareAfterExport: true,
      });
      await load();
      showNotice('Export Ready', `Created ${rec.fileName} (${formatBytes(rec.sizeBytes)}).`);
    } catch (err) {
      showNotice('Export Failed', err instanceof Error ? err.message : 'Unable to export.');
    }
  };

  const handleCreateNotionMigrationBackup = async () => {
    if (!canExport) {
      showNotice('Export Restricted', 'Your Access Package does not permit backup creation.');
      return;
    }
    try {
      const res = await notionBackupMigrationEngine.createBackup({
        scope: backupScope,
        categoryId: backupScope === 'category' ? selectedCatId : undefined,
        sinceIso:
          backupScope === 'incremental' && notionBackups[0]?.createdAt
            ? notionBackups[0].createdAt
            : undefined,
      });
      if (res.fileUri && (await Sharing.isAvailableAsync().catch(() => false))) {
        await Sharing.shareAsync(res.fileUri).catch(() => undefined);
      }
      await load();
      showNotice(
        'Backup Created',
        `Saved ${res.record.fileName}\nRecords: ${res.record.recordCount} • Attachment Manifest: ${res.record.attachmentCount} • Zero tokens included.`
      );
    } catch (err) {
      showNotice('Backup Failed', err instanceof Error ? err.message : 'Unable to create backup.');
    }
  };

  const handlePickRestoreFile = async () => {
    if (!canCreateEdit) {
      showNotice(
        'Read-Only Package',
        'Your current Access Package does not allow restoring or modifying library data.'
      );
      return;
    }
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/json', 'application/zip', '*/*'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || res.assets.length === 0) return;

    try {
      const asset = res.assets[0];
      let rawObj: unknown;
      if (asset.name.toLowerCase().endsWith('.zip')) {
        const bytes = await readFileBytesCrossPlatform(asset.uri);
        const zip = await JSZip.loadAsync(bytes);
        const backupJsonFile = zip.file('backup.json');
        if (!backupJsonFile) {
          throw new Error('ZIP archive does not contain backup.json.');
        }
        rawObj = JSON.parse(await backupJsonFile.async('text'));
      } else {
        rawObj = JSON.parse(await readFileTextCrossPlatform(asset.uri));
      }

      const rawRec = rawObj as Record<string, unknown>;
      if (rawRec.notionData || rawRec.attachmentManifest) {
        const ver = await notionBackupMigrationEngine.verifyBackupPayload(rawObj);
        setBundleVerification(ver);
        setPendingBundleRaw(rawObj);
        return;
      }

      const prev = await backupService.previewRestore(rawObj);
      if (!prev.valid) {
        showNotice('Invalid Backup File', prev.errors.join('\n'));
        return;
      }
      setPendingRestoreRaw(rawObj);
      setPreview(prev);
    } catch (err) {
      showNotice('Import Error', err instanceof Error ? err.message : 'Unable to read backup file.');
    }
  };

  const handleRunSeeder = async (seeder: NotionSeederName) => {
    if (!canCreateEdit) {
      showNotice('Read-Only', 'Edit permission required to run migration seeders.');
      return;
    }
    const rec = await notionBackupMigrationEngine.runMigrationSeeder(seeder);
    await load();
    bumpRevision();
    showNotice(
      `Seeder: ${rec.seederName}`,
      `Status: ${rec.status.toUpperCase()}\nProcessed: ${rec.recordsProcessed}\nUpdated: ${rec.recordsUpdated}\nSkipped (Idempotent): ${rec.recordsSkipped}`
    );
  };

  const confirmRestore = async (mode: 'merge' | 'replace') => {
    if (!pendingRestoreRaw) return;
    const result = await backupService.restoreFromBackup(pendingRestoreRaw, mode);
    setPendingRestoreRaw(null);
    setPreview(null);
    bumpRevision();
    showNotice(
      'Restore Complete',
      `Added: ${result.added}\nUpdated: ${result.updated}\nSkipped duplicates: ${result.skipped}`
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader title="Backup & Migration" subtitle={canExport ? 'Unified JSON/ZIP, Notion & Seeders' : 'Personal Local Backup (Free Mode)'} showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        {!canExport ? (
          <>
            <Card>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
                Personal Local Backup (Your Created Data Only)
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 4, lineHeight: 18 }}>
                In Free Mode, you can export & backup all Bhajan lyrics, Saakhi verses, Events, and Setlists that you created yourself on this device. Full Master Cloud Exports require a Paid Plan.
              </Text>
              <PrimaryButton
                title="Download My Personal Local Backup (JSON)"
                icon="download-outline"
                onPress={async () => {
                  const payload = await buildOwnLocalBackupPayload(cloudUser?.id || 'local');
                  const jsonStr = JSON.stringify(payload, null, 2);
                  await saveDocumentFile(
                    'backups',
                    `sur_sangrah_own_${new Date().toISOString().slice(0, 10)}.json`,
                    jsonStr,
                    'application/json'
                  );
                  await copyTextToClipboardOrShare(jsonStr, 'My Sur Sangrah Local Backup');
                  showNotice(
                    'Personal Backup Created',
                    `Backed up ${payload.totalRecords} records owned by your account.`
                  );
                }}
                style={{ marginTop: 10 }}
              />
            </Card>
            <PremiumUpgradeGate
              featureTitle="Cloud Sync, Full Archive & Import/Export"
              featureDescription="Upgrade to a Paid Plan for multi-device Cloud Sync, Notion 2-way migration, PDF/ZIP full library exports, and automated backups."
            />
          </>
        ) : (
        <>
        <SectionTitle title="Notion & Full Ecosystem Backup" />
        <Card>
          <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 6 }}>Backup Scope</Text>
          <View style={styles.chipsWrap}>
            {(['full_app', 'notion_workspace', 'category', 'incremental'] as const).map((sc) => (
              <Chip
                key={sc}
                label={sc.replace('_', ' ').toUpperCase()}
                selected={backupScope === sc}
                onPress={() => setBackupScope(sc)}
              />
            ))}
          </View>
          {backupScope === 'category' ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              {categories.map((c) => (
                <Chip key={c.id} label={c.name} selected={selectedCatId === c.id} onPress={() => setSelectedCatId(c.id)} />
              ))}
            </ScrollView>
          ) : null}
          <PrimaryButton
            title="Create & Download Verified Backup Bundle"
            icon="shield-checkmark"
            onPress={() => void handleCreateNotionMigrationBackup()}
          />
          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 6 }}>
            Includes schemaVersion, migrationVersion, SHA-256 checksum & separate attachment manifest. Authentication tokens are never included.
          </Text>
        </Card>

        <SectionTitle title="Idempotent Migration Seeders" />
        <Card>
          <View style={styles.btnGrid}>
            {(
              [
                ['initial_notion_import', 'Initial Notion Seed'],
                ['reimport_idempotent', 'Re-Import Check'],
                ['category_migration', 'Category Migration'],
                ['relationship_restoration', 'Restore Relations'],
                ['legacy_schema_upgrade', 'Legacy Schema v7'],
              ] as [NotionSeederName, string][]
            ).map(([key, label]) => (
              <PrimaryButton
                key={key}
                title={label}
                variant="outline"
                onPress={() => void handleRunSeeder(key)}
                style={{ width: '48%' }}
              />
            ))}
          </View>
        </Card>

        <SectionTitle title="Library Module Exports" />
        <Card>
          <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 8 }}>Select Modules to Export</Text>
          <View style={styles.chipsWrap}>
            {MODULE_CHOICES.map(([k, lbl]) => (
              <Chip key={k} label={lbl} selected={selectedModules.includes(k)} onPress={() => toggleModule(k)} />
            ))}
          </View>
          <View style={styles.btnGrid}>
            {canExport ? (
              <>
                <PrimaryButton title="Export JSON" onPress={() => handleExport('json')} style={{ width: '48%' }} />
                <PrimaryButton title="Export ZIP" variant="secondary" onPress={() => handleExport('zip')} style={{ width: '48%' }} />
                <PrimaryButton title="Export PDF" variant="outline" onPress={() => handleExport('pdf')} style={{ width: '48%' }} />
                <PrimaryButton title="Export CSV" variant="outline" onPress={() => handleExport('csv')} style={{ width: '48%' }} />
                <PrimaryButton title="Export TXT" variant="outline" onPress={() => handleExport('txt')} style={{ width: '100%' }} />
              </>
            ) : (
              <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '700', width: '100%' }}>
                Read-only Access Package: File export is disabled by Admin / Package policy.
              </Text>
            )}
          </View>
        </Card>

        <Card>
          <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 6 }}>Import & Restore</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 10 }}>
            Select a JSON or ZIP backup file. A validation & diff preview is shown before any record is modified.
          </Text>
          {canCreateEdit ? (
            <PrimaryButton title="Choose Backup File to Restore" icon="folder-open" onPress={handlePickRestoreFile} />
          ) : (
            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '600' }}>
              Restore requires Create / Edit permission in your Access Package.
            </Text>
          )}
        </Card>

        <SectionTitle title="Notion Backup History" />
        {notionBackups.map((nb) => (
          <Card key={nb.id}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{nb.fileName}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              Scope: {nb.backupScope} • v{nb.schemaVersion} ({nb.migrationVersion}) • {nb.recordCount} records •{' '}
              {nb.attachmentCount} attachments • {formatBytes(nb.sizeBytes)}
            </Text>
          </Card>
        ))}

        <SectionTitle title="Migration & Seeder History" />
        {migrations.map((m) => (
          <Card key={m.id}>
            <Text style={{ color: m.status === 'failed' ? colors.danger : colors.text, fontWeight: '700' }}>
              {m.seederName} ({m.status.toUpperCase()})
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              Processed: {m.recordsProcessed} • Created: {m.recordsCreated} • Updated: {m.recordsUpdated} • Skipped: {m.recordsSkipped}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>{formatRelativeDate(m.executedAt)}</Text>
          </Card>
        ))}

        <SectionTitle title="Library Export History" />
        {backups.map((b) => (
          <Card key={b.id}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{b.fileName}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              {b.backupType.toUpperCase()} • {b.format.toUpperCase()} • {formatBytes(b.sizeBytes)} •{' '}
              {formatRelativeDate(b.createdAt)}
            </Text>
          </Card>
        ))}
        </>
        )}
      </ScrollView>

      {/* Notion + Ecosystem Bundle Restore Modal */}
      <Modal visible={Boolean(bundleVerification)} transparent animationType="slide" onRequestClose={() => setBundleVerification(null)}>
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>Verify & Restore Bundle</Text>
            {bundleVerification ? (
              <Card>
                <Text style={{ color: bundleVerification.valid ? colors.success : colors.danger, fontWeight: '700' }}>
                  {bundleVerification.valid ? 'Verified Valid Backup Bundle' : 'Verification Failed'}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
                  Schema v{bundleVerification.schemaVersion} ({bundleVerification.migrationVersion}) • {bundleVerification.recordCount} records • {bundleVerification.attachmentCount} attachments
                </Text>
                {bundleVerification.errors.map((e, i) => (
                  <Text key={i} style={{ color: colors.danger, fontSize: 11, marginTop: 4 }}>{e}</Text>
                ))}
                {bundleVerification.warnings.map((w, i) => (
                  <Text key={i} style={{ color: colors.warning, fontSize: 11, marginTop: 4 }}>{w}</Text>
                ))}
              </Card>
            ) : null}
            <View style={{ gap: 8 }}>
              {bundleVerification?.valid ? (
                <PrimaryButton
                  title="Restore Safely (Merge Without Truncation)"
                  onPress={async () => {
                    const out = await notionBackupMigrationEngine.restoreBackup(pendingBundleRaw);
                    setBundleVerification(null);
                    setPendingBundleRaw(null);
                    bumpRevision();
                    await load();
                    showNotice(
                      'Restore Complete',
                      `Sur Sangrah Added: ${out.restoredSur.added}\nNotion Mappings Restored: ${out.restoredNotionMappings}\nDuplicates Skipped: ${out.skippedDuplicates}`
                    );
                  }}
                />
              ) : null}
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setBundleVerification(null)} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Pre-Restore Summary Modal */}
      <Modal visible={Boolean(preview)} transparent animationType="slide" onRequestClose={() => setPreview(null)}>
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>Restore Preview</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              Exported: {preview?.exportedAt}
            </Text>
            <Card>
              <Text style={{ color: colors.success, fontWeight: '700' }}>Will Add: {preview?.willAddCount ?? 0} records</Text>
              <Text style={{ color: colors.primary, fontWeight: '700' }}>Will Update: {preview?.willUpdateCount ?? 0} records</Text>
              <Text style={{ color: colors.textMuted }}>Duplicates Skipped: {preview?.duplicatesSkipped ?? 0}</Text>
            </Card>
            <View style={{ gap: 8 }}>
              <PrimaryButton title="Merge (Keep Newer Records)" onPress={() => void confirmRestore('merge')} />
              <PrimaryButton
                title="Replace Existing Library Data"
                variant="danger"
                onPress={async () => {
                  const ok = await confirmAction({
                    title: 'Confirm Replace',
                    message: 'Replace all existing library records with this backup?',
                    confirmLabel: 'Replace',
                    destructive: true,
                  });
                  if (ok) await confirmRestore('replace');
                }}
              />
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setPreview(null)} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  btnGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, gap: 12 },
});

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import JSZip from 'jszip';
import { readFileBytesCrossPlatform, readFileTextCrossPlatform } from '@/utils/platformFile';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { activityRepo } from '@/db/repositories/activityRepo';
import {
  backupService,
  type ExportModuleKey,
  type RestorePreview,
} from '@/services/backupService';
import { useAppStore } from '@/stores/useAppStore';
import { canPerformCapability, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { BackupRecord } from '@/types/models';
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
  const [pendingRestoreRaw, setPendingRestoreRaw] = useState<unknown>(null);
  const [preview, setPreview] = useState<RestorePreview | null>(null);

  const load = useCallback(async () => {
    setBackups(await activityRepo.listBackups());
  }, []);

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
      Alert.alert(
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
      load();
      Alert.alert('Export Ready', `Created ${rec.fileName} (${formatBytes(rec.sizeBytes)}).`);
    } catch (err) {
      Alert.alert('Export Failed', err instanceof Error ? err.message : 'Unable to export.');
    }
  };

  const handlePickRestoreFile = async () => {
    if (!canCreateEdit) {
      Alert.alert(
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

      const prev = await backupService.previewRestore(rawObj);
      if (!prev.valid) {
        Alert.alert('Invalid Backup File', prev.errors.join('\n'));
        return;
      }
      setPendingRestoreRaw(rawObj);
      setPreview(prev);
    } catch (err) {
      Alert.alert('Import Error', err instanceof Error ? err.message : 'Unable to read backup file.');
    }
  };

  const confirmRestore = async (mode: 'merge' | 'replace') => {
    if (!pendingRestoreRaw) return;
    const result = await backupService.restoreFromBackup(pendingRestoreRaw, mode);
    setPendingRestoreRaw(null);
    setPreview(null);
    bumpRevision();
    Alert.alert(
      'Restore Complete',
      `Added: ${result.added}\nUpdated: ${result.updated}\nSkipped duplicates: ${result.skipped}`
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader title="Export, Backup & Restore" subtitle="Portable JSON, CSV, TXT, PDF & ZIP" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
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

        <SectionTitle title="Backup History" />
        {backups.map((b) => (
          <Card key={b.id}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{b.fileName}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              {b.backupType.toUpperCase()} • {b.format.toUpperCase()} • {formatBytes(b.sizeBytes)} •{' '}
              {formatRelativeDate(b.createdAt)}
            </Text>
          </Card>
        ))}
      </ScrollView>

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
              <PrimaryButton title="Merge (Keep Newer Records)" onPress={() => confirmRestore('merge')} />
              <PrimaryButton
                title="Replace Existing Library Data"
                variant="danger"
                onPress={() =>
                  Alert.alert('Confirm Replace', 'Replace all existing records with this backup?', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Replace', style: 'destructive', onPress: () => confirmRestore('replace') },
                  ])
                }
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

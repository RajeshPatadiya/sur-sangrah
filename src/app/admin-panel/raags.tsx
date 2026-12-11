import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { Chip, PrimaryButton } from '@/components/ui';
import { raagRepo } from '@/db/repositories/raagRepo';
import { useAppStore } from '@/stores/useAppStore';
import type { Prahar, Raag } from '@/types/models';
import { showNotice } from '@/utils/confirmDialog';
import { readFileBytesCrossPlatform, saveDocumentFile } from '@/utils/platformFile';
import {
  RAAG_IMPORT_COLUMNS,
  RAAG_SAMPLE_ROWS,
  buildSampleRaagsCsv,
  buildSampleRaagsXlsxBytes,
  parseRaagSpreadsheet,
  type RaagSpreadsheetParseResult,
} from '@/utils/raagSpreadsheet';

export default function AdminPanelRaagsScreen() {
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Raags state
  const [raags, setRaags] = useState<Raag[]>([]);
  const [prahars, setPrahars] = useState<Prahar[]>([]);
  const [raagSearch, setRaagSearch] = useState('');
  const [raagPraharFilter, setRaagPraharFilter] = useState('All');
  const [editingRaag, setEditingRaag] = useState<Partial<Raag> | null>(null);

  // Bulk Excel import state
  const [showFormatGuide, setShowFormatGuide] = useState(true);
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    result: RaagSpreadsheetParseResult;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const [rList, prList] = await Promise.all([
        raagRepo.listRaags(),
        raagRepo.listPrahars(),
      ]);
      setRaags(rList);
      setPrahars(prList);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to load catalog');
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const handleDownloadSampleXlsx = async () => {
    try {
      setBusyMsg('Generating Sample Excel (.xlsx)...');
      const bytes = await buildSampleRaagsXlsxBytes();
      await saveDocumentFile(
        'exports',
        'sur_sangrah_raags_template.xlsx',
        bytes,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      setBanner('Downloaded sample Excel file: sur_sangrah_raags_template.xlsx');
    } catch (err) {
      showNotice('Export Failed', err instanceof Error ? err.message : 'Unable to build Excel file.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleDownloadSampleCsv = async () => {
    try {
      setBusyMsg('Generating Sample CSV...');
      const csv = buildSampleRaagsCsv();
      await saveDocumentFile('exports', 'sur_sangrah_raags_template.csv', csv, 'text/csv;charset=utf-8');
      setBanner('Downloaded sample CSV file: sur_sangrah_raags_template.csv');
    } catch (err) {
      showNotice('Export Failed', err instanceof Error ? err.message : 'Unable to build CSV file.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleExportCurrentCatalogXlsx = async () => {
    try {
      setBusyMsg(`Exporting ${raags.length} Raags to Excel (.xlsx)...`);
      const bytes = await buildSampleRaagsXlsxBytes(raags);
      await saveDocumentFile(
        'exports',
        `sur_sangrah_master_raags_${raags.length}.xlsx`,
        bytes,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      setBanner(`Exported ${raags.length} Master Raags to Excel (.xlsx).`);
    } catch (err) {
      showNotice('Export Failed', err instanceof Error ? err.message : 'Unable to export Excel workbook.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handlePickExcelFile = async () => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-excel',
          'text/csv',
          'text/plain',
          '*/*',
        ],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.length) return;
      const asset = picked.assets[0];
      const fileName = asset.name || 'raags_import.xlsx';
      setBusyMsg(`Parsing ${fileName}...`);
      const bytes = await readFileBytesCrossPlatform(asset.uri);
      const parsed = await parseRaagSpreadsheet(bytes, fileName, prahars);
      setImportPreview({ fileName, result: parsed });
    } catch (err) {
      showNotice(
        'Spreadsheet Read Error',
        err instanceof Error ? err.message : 'Could not parse the selected Excel/CSV file.'
      );
    } finally {
      setBusyMsg(null);
    }
  };

  const handleConfirmBulkImport = async () => {
    if (!importPreview || !importPreview.result.rows.length) return;
    try {
      const existingByName = new Map(raags.map((r) => [r.name.trim().toLowerCase(), r]));
      let created = 0;
      let updated = 0;
      const total = importPreview.result.rows.length;

      for (let i = 0; i < total; i += 1) {
        const row = importPreview.result.rows[i];
        setBusyMsg(`Importing Raags ${i + 1}/${total}: ${row.name}...`);
        const existing = existingByName.get(row.name.trim().toLowerCase());
        await raagRepo.createOrUpdateRaag({
          id: existing?.id,
          name: row.name,
          gujaratiName: row.gujaratiName || existing?.gujaratiName || '',
          hindiName: row.hindiName || existing?.hindiName || '',
          thaat: row.thaat || existing?.thaat || 'Bilawal',
          jaati: row.jaati || existing?.jaati || 'Sampurna-Sampurna',
          vadi: row.vadi || existing?.vadi || '',
          samvadi: row.samvadi || existing?.samvadi || '',
          aaroh: row.aaroh || existing?.aaroh || '',
          avaroh: row.avaroh || existing?.avaroh || '',
          pakad: row.pakad || existing?.pakad || '',
          singingTime: row.singingTime || existing?.singingTime || '',
          praharId: row.praharId ?? existing?.praharId ?? null,
          praharName: row.praharName || existing?.praharName || '',
          moodRasa: row.moodRasa || existing?.moodRasa || 'Devotional',
          category: row.category || existing?.category || 'Classical',
          description: row.description || existing?.description || '',
          specialCharacteristics: row.specialCharacteristics || existing?.specialCharacteristics || '',
          riyazNotes: row.riyazNotes || existing?.riyazNotes || '',
          colorHex: row.colorHex || existing?.colorHex || '#4338CA',
        });
        if (existing) updated += 1;
        else created += 1;
      }

      setImportPreview(null);
      bumpRevision();
      await load();
      setBanner(
        `Bulk Excel import complete: ${created} new Raag(s) created, ${updated} existing Raag(s) updated.`
      );
    } catch (err) {
      showNotice('Import Failed', err instanceof Error ? err.message : 'Unable to save imported Raags.');
    } finally {
      setBusyMsg(null);
    }
  };

  return (
    <AdminDashboardShell
      activeKey="raags"
      title="Classical Raags Master Catalog"
      subtitle={`${raags.length} Classical Raags mapped across 8 Prahars`}
      onRefresh={load}
      busyMsg={busyMsg}
      statusBanner={banner}
    >
      {/* Bulk Excel / CSV Upload & Format Guide Card */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.cardTitle}>Bulk Upload Excel Sheet (.xlsx / .csv)</Text>
            <Text style={styles.cardSub}>
              Upload an Excel workbook (.xlsx) or CSV sheet to create or update Master Raags in bulk. Matching Raag names update cleanly without creating duplicates.
            </Text>
          </View>
          <Chip
            label={showFormatGuide ? 'Hide Format' : 'Format Example'}
            selected={showFormatGuide}
            onPress={() => setShowFormatGuide((v) => !v)}
          />
        </View>

        <View style={styles.actionRow}>
          <Pressable onPress={handlePickExcelFile} style={[styles.bulkBtn, styles.bulkBtnPrimary]}>
            <Ionicons name="cloud-upload-outline" size={16} color="#FFFFFF" />
            <Text style={styles.bulkBtnPrimaryText}>Upload Excel (.xlsx / .csv)</Text>
          </Pressable>
          <Pressable onPress={handleDownloadSampleXlsx} style={styles.bulkBtn}>
            <Ionicons name="document-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.bulkBtnText}>Sample Excel (.xlsx)</Text>
          </Pressable>
          <Pressable onPress={handleDownloadSampleCsv} style={styles.bulkBtn}>
            <Ionicons name="download-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.bulkBtnText}>Sample CSV</Text>
          </Pressable>
          <Pressable onPress={handleExportCurrentCatalogXlsx} style={styles.bulkBtn}>
            <Ionicons name="grid-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.bulkBtnText}>Export Catalog ({raags.length})</Text>
          </Pressable>
        </View>

        {showFormatGuide ? (
          <View style={styles.guideBox}>
            <Text style={styles.guideTitle}>Excel Sheet Column Format & Sample Rows</Text>
            <Text style={styles.guideHint}>
              Row 1 must contain column headers (exact or friendly names like name, gujaratiName, thaat, vadi, samvadi, aaroh, avaroh, pakad, praharName, singingTime). Prahar accepts values like &quot;Pratham Prahar (Night)&quot;, &quot;prahar-5&quot;, or &quot;પ્રથમ પ્રહર&quot;.
            </Text>

            <ScrollView horizontal showsHorizontalScrollIndicator style={{ marginTop: 8 }}>
              <View style={styles.tableWrap}>
                <View style={[styles.tableRow, styles.tableHeader]}>
                  {RAAG_IMPORT_COLUMNS.slice(0, 9).map((col) => (
                    <Text key={col.key} style={[styles.tableCell, styles.tableHeaderCell]}>
                      {col.header}
                      {col.required ? ' *' : ''}
                    </Text>
                  ))}
                </View>
                {RAAG_SAMPLE_ROWS.map((row, idx) => (
                  <View key={row.name} style={[styles.tableRow, idx % 2 === 1 && styles.tableRowAlt]}>
                    {RAAG_IMPORT_COLUMNS.slice(0, 9).map((col) => (
                      <Text key={col.key} style={styles.tableCell} numberOfLines={2}>
                        {row[col.header] || '—'}
                      </Text>
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>

            <View style={{ marginTop: 8, gap: 4 }}>
              {RAAG_IMPORT_COLUMNS.map((col) => (
                <Text key={col.key} style={styles.colSpecLine}>
                  <Text style={{ fontWeight: '800', color: ADMIN_THEME.textPrimary }}>
                    {col.header}
                    {col.required ? ' (Required)' : ''}:
                  </Text>{' '}
                  {col.notes} e.g. <Text style={{ color: ADMIN_THEME.accent }}>{col.example}</Text>
                </Text>
              ))}
            </View>
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Master Raags Catalog</Text>
          <Chip
            label="+ Add Raag"
                selected
                onPress={() =>
                  setEditingRaag({
                    name: '',
                    gujaratiName: '',
                    hindiName: '',
                    thaat: 'Kalyan',
                    jaati: 'Sampurna-Sampurna',
                    vadi: 'Ga (G)',
                    samvadi: 'Ni (N)',
                    aaroh: "S R G M P D N S'",
                    avaroh: "S' N D P M G R S",
                    pakad: '',
                    singingTime: '18:00 - 21:00',
                    praharId: prahars[4]?.id || 'prahar-5',
                    praharName: prahars[4]?.name || 'Pratham Prahar (Night)',
                    moodRasa: 'Devotional',
                  })
                }
              />
            </View>
            <TextInput
              value={raagSearch}
              onChangeText={setRaagSearch}
              placeholder="Search Raag name, Gujarati or Thaat..."
              placeholderTextColor="#94A3B8"
              style={styles.input}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Chip label="All Prahars" selected={raagPraharFilter === 'All'} onPress={() => setRaagPraharFilter('All')} />
                {prahars.map((pr) => (
                  <Chip
                    key={pr.id}
                    label={pr.gujaratiName.split('(')[0].trim()}
                    selected={raagPraharFilter === pr.id}
                    onPress={() => setRaagPraharFilter(pr.id)}
                  />
                ))}
              </View>
            </ScrollView>
          </View>

          {raags
            .filter((r) => {
              if (raagPraharFilter !== 'All' && r.praharId !== raagPraharFilter) return false;
              const q = raagSearch.trim().toLowerCase();
              if (!q) return true;
              return (
                r.name.toLowerCase().includes(q) ||
                r.gujaratiName.toLowerCase().includes(q) ||
                r.thaat.toLowerCase().includes(q)
              );
            })
            .slice(0, 60)
            .map((r) => (
              <View key={r.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.itemTitle}>
                      {r.name} ({r.gujaratiName})
                    </Text>
                    <Text style={styles.itemSub}>
                      {r.thaat} • {r.praharName} ({r.singingTime})
                    </Text>
                    <Text numberOfLines={1} style={styles.itemMeta}>Aaroh: {r.aaroh}</Text>
                  </View>
                  <Chip label="Edit" selected onPress={() => setEditingRaag(r)} />
                </View>
              </View>
            ))}

      {/* Raag Create/Edit Modal */}
      <Modal visible={Boolean(editingRaag)} transparent animationType="slide" onRequestClose={() => setEditingRaag(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalBox, { maxHeight: '86%' }]}>
            <Text style={styles.modalTitle}>{editingRaag?.id ? 'Edit Raag' : 'Add Master Raag'}</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              {(
                [
                  ['name', 'Raag Name (English)'],
                  ['gujaratiName', 'Gujarati Name'],
                  ['hindiName', 'Hindi Name'],
                  ['thaat', 'Thaat'],
                  ['jaati', 'Jaati'],
                  ['vadi', 'Vadi'],
                  ['samvadi', 'Samvadi'],
                  ['aaroh', 'Aaroh'],
                  ['avaroh', 'Avaroh'],
                  ['pakad', 'Pakad'],
                  ['singingTime', 'Time Window (e.g. 18:00 - 21:00)'],
                  ['moodRasa', 'Mood / Rasa'],
                ] as [keyof Raag, string][]
              ).map(([field, lbl]) => (
                <TextInput
                  key={field}
                  value={String(editingRaag?.[field] ?? '')}
                  onChangeText={(v) => setEditingRaag((prev) => ({ ...(prev || {}), [field]: v }))}
                  placeholder={lbl}
                  placeholderTextColor="#94A3B8"
                  style={styles.input}
                />
              ))}
              <Text style={styles.lbl}>Assigned Prahar</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {prahars.map((pr) => (
                  <Chip
                    key={pr.id}
                    label={pr.gujaratiName.split('(')[0].trim()}
                    selected={editingRaag?.praharId === pr.id}
                    onPress={() =>
                      setEditingRaag((prev) => ({
                        ...(prev || {}),
                        praharId: pr.id,
                        praharName: pr.name,
                      }))
                    }
                  />
                ))}
              </View>
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <PrimaryButton title="Cancel" variant="outline" style={{ flex: 1 }} onPress={() => setEditingRaag(null)} />
              <PrimaryButton
                title="Save Raag"
                style={{ flex: 1 }}
                onPress={async () => {
                  if (!editingRaag?.name?.trim()) {
                    showNotice('Validation', 'Raag Name is required.');
                    return;
                  }
                  await raagRepo.createOrUpdateRaag({
                    ...editingRaag,
                    id: editingRaag.id,
                    name: editingRaag.name.trim(),
                  });
                  setEditingRaag(null);
                  bumpRevision();
                  await load();
                  setBanner('Master Raag saved & queued for sync.');
                }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Bulk Excel Import Preview Modal */}
      <Modal
        visible={Boolean(importPreview)}
        transparent
        animationType="slide"
        onRequestClose={() => setImportPreview(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalBox, { maxWidth: 620, maxHeight: '88%' }]}>
            <Text style={styles.modalTitle}>Excel / CSV Import Preview</Text>
            <Text style={styles.cardSub}>
              File: {importPreview?.fileName} • Format: {importPreview?.result.format.toUpperCase()} •{' '}
              {importPreview?.result.rows.length ?? 0} ready / {importPreview?.result.totalRows ?? 0} total rows
            </Text>

            {importPreview?.result.errors.length ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorTitle}>
                  Notices ({importPreview.result.errors.length})
                </Text>
                {importPreview.result.errors.slice(0, 5).map((msg, idx) => (
                  <Text key={idx} style={styles.errorText}>
                    • {msg}
                  </Text>
                ))}
              </View>
            ) : null}

            <ScrollView style={{ marginTop: 10 }} showsVerticalScrollIndicator>
              {importPreview?.result.rows.map((row) => {
                const exists = raags.some(
                  (r) => r.name.trim().toLowerCase() === row.name.trim().toLowerCase()
                );
                return (
                  <View key={`${row.rowNumber}-${row.name}`} style={styles.previewRow}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.itemTitle}>
                        Row {row.rowNumber}: {row.name}{' '}
                        {row.gujaratiName ? `(${row.gujaratiName})` : ''}
                      </Text>
                      <View
                        style={[
                          styles.modeBadge,
                          { backgroundColor: exists ? '#FEF3C7' : '#DCFCE7' },
                        ]}
                      >
                        <Text
                          style={[
                            styles.modeBadgeText,
                            { color: exists ? '#B45309' : '#15803D' },
                          ]}
                        >
                          {exists ? 'UPDATE' : 'NEW'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.itemSub}>
                      Thaat: {row.thaat} • Vadi: {row.vadi || '—'} • Prahar:{' '}
                      {row.praharName || row.praharId || '—'} ({row.singingTime || '—'})
                    </Text>
                    <Text numberOfLines={1} style={styles.itemMeta}>
                      Aaroh: {row.aaroh} | Pakad: {row.pakad || '—'}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <PrimaryButton
                title="Cancel"
                variant="outline"
                style={{ flex: 1 }}
                onPress={() => setImportPreview(null)}
              />
              <PrimaryButton
                title={`Import ${importPreview?.result.rows.length ?? 0} Raags`}
                style={{ flex: 1 }}
                onPress={handleConfirmBulkImport}
              />
            </View>
          </View>
        </View>
      </Modal>
    </AdminDashboardShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ADMIN_THEME.cardBg,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    borderRadius: 14,
    padding: 14,
  },
  cardTitle: { color: ADMIN_THEME.textPrimary, fontSize: 14.5, fontWeight: '800' },
  cardSub: { color: ADMIN_THEME.textSecondary, fontSize: 12, marginTop: 3 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  bulkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
  },
  bulkBtnText: { color: ADMIN_THEME.accent, fontSize: 12.5, fontWeight: '700' },
  bulkBtnPrimary: { backgroundColor: ADMIN_THEME.accent, borderColor: ADMIN_THEME.accent },
  bulkBtnPrimaryText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  guideBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
  },
  guideTitle: { color: ADMIN_THEME.textPrimary, fontSize: 13, fontWeight: '800' },
  guideHint: { color: ADMIN_THEME.textSecondary, fontSize: 11.5, marginTop: 3, lineHeight: 16 },
  tableWrap: {
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  tableRowAlt: { backgroundColor: '#F8FAFC' },
  tableHeader: { backgroundColor: '#EEF2FF' },
  tableCell: { width: 130, paddingHorizontal: 8, paddingVertical: 6, fontSize: 11, color: ADMIN_THEME.textPrimary },
  tableHeaderCell: { fontWeight: '800', color: ADMIN_THEME.accent },
  colSpecLine: { fontSize: 11, color: ADMIN_THEME.textSecondary, lineHeight: 16 },
  errorBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorTitle: { color: '#991B1B', fontSize: 12, fontWeight: '800' },
  errorText: { color: '#B91C1C', fontSize: 11.5, marginTop: 2 },
  previewRow: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    marginBottom: 8,
    backgroundColor: '#F8FAFC',
  },
  modeBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  modeBadgeText: { fontSize: 10, fontWeight: '800' },
  itemTitle: { color: ADMIN_THEME.textPrimary, fontWeight: '700', fontSize: 14 },
  itemSub: { color: ADMIN_THEME.textSecondary, fontSize: 11.5, marginTop: 2 },
  itemMeta: { color: ADMIN_THEME.accent, fontSize: 11, fontWeight: '600', marginTop: 2 },
  lbl: { color: ADMIN_THEME.textSecondary, fontSize: 11.5, fontWeight: '700', marginTop: 10, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 8,
    fontSize: 13.5,
    color: ADMIN_THEME.textPrimary,
  },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.6)', justifyContent: 'center', alignItems: 'center', padding: 18 },
  modalBox: { width: '100%', maxWidth: 460, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18 },
  modalTitle: { color: ADMIN_THEME.textPrimary, fontSize: 17, fontWeight: '800', marginBottom: 8 },
});

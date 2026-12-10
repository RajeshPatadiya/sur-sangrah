import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { Chip, PrimaryButton } from '@/components/ui';
import { posterAssetRepo } from '@/db/repositories/posterAssetRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import type { PosterAsset, PosterAssetCategory, Prahar, Raag } from '@/types/models';
import { confirmMoveToTrash } from '@/utils/confirmDialog';
import { formatBytes } from '@/utils/format';
import { copyPickedFileToAppStorage } from '@/utils/platformFile';

export default function AdminPanelRaagsAndAssetsScreen() {
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const [section, setSection] = useState<'assets' | 'raags'>('assets');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Poster Assets state
  const [posterAssets, setPosterAssets] = useState<PosterAsset[]>([]);
  const [assetFilter, setAssetFilter] = useState<'all' | PosterAssetCategory>('all');
  const [newAssetName, setNewAssetName] = useState('');
  const [newAssetCategory, setNewAssetCategory] = useState<PosterAssetCategory>('clipart');

  // Raags state
  const [raags, setRaags] = useState<Raag[]>([]);
  const [prahars, setPrahars] = useState<Prahar[]>([]);
  const [raagSearch, setRaagSearch] = useState('');
  const [raagPraharFilter, setRaagPraharFilter] = useState('All');
  const [editingRaag, setEditingRaag] = useState<Partial<Raag> | null>(null);

  const load = useCallback(async () => {
    try {
      const [assets, rList, prList] = await Promise.all([
        posterAssetRepo.listAssets(),
        raagRepo.listRaags(),
        raagRepo.listPrahars(),
      ]);
      setPosterAssets(assets);
      setRaags(rList);
      setPrahars(prList);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to load catalog');
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  return (
    <AdminDashboardShell
      title="Master Raags & Drive Poster Assets"
      subtitle={`${posterAssets.length} Poster Studio Assets • ${raags.length} Classical Raags`}
      onRefresh={load}
      busyMsg={busyMsg}
      statusBanner={banner}
    >
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label={`Poster Drive Assets (${posterAssets.length})`} selected={section === 'assets'} onPress={() => setSection('assets')} />
        <Chip label={`Classical Raags (${raags.length})`} selected={section === 'raags'} onPress={() => setSection('raags')} />
      </View>

      {section === 'assets' ? (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Upload Poster Studio Assets (`Sur Sangrah/Posters/Poster Assets`)</Text>
            <Text style={styles.cardSub}>
              Upload PNG, JPG, WebP or SVG Clip Art, Social badges, Gujarati Calligraphy titles, Backgrounds & Frames directly into Google Drive.
            </Text>
            <TextInput
              value={newAssetName}
              onChangeText={setNewAssetName}
              placeholder="Display name (optional — defaults to filename)"
              placeholderTextColor="#94A3B8"
              style={styles.input}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(
                  [
                    ['clipart', 'Clip Art'],
                    ['social', 'Social & Icons'],
                    ['calligraphy', 'Calligraphy'],
                    ['background', 'Backgrounds'],
                    ['frame', 'Frames'],
                  ] as [PosterAssetCategory, string][]
                ).map(([catKey, label]) => (
                  <Chip key={catKey} label={label} selected={newAssetCategory === catKey} onPress={() => setNewAssetCategory(catKey)} />
                ))}
              </View>
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <PrimaryButton
                title="Upload Asset to Drive"
                icon="cloud-upload-outline"
                style={{ flex: 1, minWidth: 160 }}
                onPress={async () => {
                  const picked = await DocumentPicker.getDocumentAsync({
                    type: ['image/*', 'image/svg+xml'],
                    copyToCacheDirectory: true,
                  });
                  if (picked.canceled || !picked.assets[0]) return;
                  const file = picked.assets[0];
                  setBusyMsg(`Uploading "${file.name}"...`);
                  try {
                    const mime = file.mimeType || (file.name.endsWith('.svg') ? 'image/svg+xml' : 'image/png');
                    const stored = await copyPickedFileToAppStorage('poster_assets', file.name, file.uri, file.size || undefined, mime);
                    await posterAssetRepo.createAsset({
                      name: newAssetName.trim() || file.name.replace(/\.[^/.]+$/, ''),
                      assetCategory: newAssetCategory,
                      mimeType: mime,
                      fileName: file.name,
                      fileSizeBytes: stored.size || file.size || 0,
                      localPath: stored.uri,
                      tags: [newAssetCategory, 'admin-upload'],
                    });
                    setNewAssetName('');
                    if (await syncRepo.getDriveAccount()) {
                      await syncEngine.runSyncNow({ bypassNetworkCheck: true }).catch(() => undefined);
                    }
                    await load();
                    bumpRevision();
                    setBanner(`Added "${file.name}" to Poster Assets (${newAssetCategory}).`);
                  } catch (err) {
                    Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Unable to upload asset');
                  } finally {
                    setBusyMsg(null);
                  }
                }}
              />
              <PrimaryButton
                title="Sync Drive Folder"
                icon="sync-outline"
                variant="outline"
                style={{ flex: 1, minWidth: 140 }}
                onPress={async () => {
                  if (!(await syncRepo.getDriveAccount())) {
                    Alert.alert('Connect Google Drive', 'Connect Google Drive in Cloud Storage & Sync first.');
                    return;
                  }
                  setBusyMsg('Syncing Posters/Poster Assets...');
                  try {
                    const res = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
                    await load();
                    bumpRevision();
                    setBanner(`Drive sync complete (${res.downloadedCount} pulled, ${res.uploadedCount} uploaded).`);
                  } finally {
                    setBusyMsg(null);
                  }
                }}
              />
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(
                [
                  ['all', 'All'],
                  ['clipart', 'Clip Art'],
                  ['social', 'Social'],
                  ['calligraphy', 'Calligraphy'],
                  ['background', 'Backgrounds'],
                  ['frame', 'Frames'],
                ] as ['all' | PosterAssetCategory, string][]
              ).map(([k, lbl]) => (
                <Chip key={k} label={lbl} selected={assetFilter === k} onPress={() => setAssetFilter(k)} />
              ))}
            </View>
          </ScrollView>

          {posterAssets
            .filter((a) => assetFilter === 'all' || a.assetCategory === assetFilter)
            .map((asset) => (
              <View key={asset.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={styles.itemTitle}>{asset.name}</Text>
                    <Text style={styles.itemSub}>
                      {asset.assetCategory.toUpperCase()} • {asset.fileName} • {formatBytes(asset.fileSizeBytes)}
                    </Text>
                    <Text style={{ color: asset.cloudFileId ? ADMIN_THEME.emerald : ADMIN_THEME.textMuted, fontSize: 11, marginTop: 2 }}>
                      {asset.cloudFileId ? 'Synced in Google Drive' : asset.svgMarkup ? 'Built-in Offline Vector' : `Status: ${asset.syncStatus}`}
                    </Text>
                  </View>
                  <Chip
                    label="Trash"
                    color="#DC2626"
                    onPress={async () => {
                      const ok = await confirmMoveToTrash(asset.name);
                      if (!ok) return;
                      await posterAssetRepo.softDelete(asset.id);
                      bumpRevision();
                      await load();
                    }}
                  />
                </View>
              </View>
            ))}
        </>
      ) : (
        <>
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
        </>
      )}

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
                    Alert.alert('Validation', 'Raag Name is required.');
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

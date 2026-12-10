import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { posterAssetRepo } from '@/db/repositories/posterAssetRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import type { PosterAsset, PosterAssetCategory } from '@/types/models';
import { confirmMoveToTrash } from '@/utils/confirmDialog';
import { formatBytes } from '@/utils/format';
import { copyPickedFileToAppStorage } from '@/utils/platformFile';

const ASSET_CATS: { key: PosterAssetCategory | 'all'; label: string }[] = [
  { key: 'all', label: 'All Assets' },
  { key: 'clipart', label: 'Clip Art & Lamps' },
  { key: 'calligraphy', label: 'Calligraphy' },
  { key: 'social', label: 'Social Icons & Badges' },
  { key: 'frame', label: 'Devotional Borders & Frames' },
  { key: 'background', label: 'Poster Backdrops' },
];

export default function AdminPosterAssetsScreen() {
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [assets, setAssets] = useState<PosterAsset[]>([]);
  const [filterCat, setFilterCat] = useState<PosterAssetCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [syncing, setSyncing] = useState(false);

  const [modalVisible, setModalVisible] = useState(false);
  const [assetName, setAssetName] = useState('');
  const [assetCat, setAssetCat] = useState<PosterAssetCategory>('clipart');
  const [localPath, setLocalPath] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('image/png');
  const [fileSizeBytes, setFileSizeBytes] = useState(0);
  const [tagsText, setTagsText] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const all = await posterAssetRepo.listAssets(
      filterCat === 'all' ? undefined : filterCat
    );
    const q = search.trim().toLowerCase();
    setAssets(
      q ? all.filter((a) => a.name.toLowerCase().includes(q) || a.fileName.toLowerCase().includes(q)) : all
    );
  }, [filterCat, search]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  const handlePickImage = async () => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['image/*', 'image/svg+xml'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const f = picked.assets[0];
      const mime = f.mimeType || (f.name.endsWith('.svg') ? 'image/svg+xml' : 'image/png');
      const stored = await copyPickedFileToAppStorage('poster_assets', f.name, f.uri, f.size || undefined, mime);
      setLocalPath(stored.uri);
      setFileName(f.name);
      setMimeType(mime);
      setFileSizeBytes(stored.size || f.size || 0);
      if (!assetName.trim()) {
        setAssetName(f.name.replace(/\.[^.]+$/, ''));
      }
    } catch (err) {
      Alert.alert('File Pick Error', err instanceof Error ? err.message : 'Unable to pick image.');
    }
  };

  const handleSaveAsset = async () => {
    if (!assetName.trim()) {
      Alert.alert('Name Required', 'Enter a poster asset name.');
      return;
    }
    setSaving(true);
    try {
      await posterAssetRepo.createAsset({
        name: assetName.trim(),
        assetCategory: assetCat,
        mimeType,
        fileName: fileName || `${assetName.trim().toLowerCase().replace(/\s+/g, '_')}.png`,
        fileSizeBytes,
        localPath,
        tags: tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      bumpRevision();
      setModalVisible(false);
      setAssetName('');
      setLocalPath(null);
      setFileName('');
      setTagsText('');
      await load();
    } catch (err) {
      Alert.alert('Save Error', err instanceof Error ? err.message : 'Failed to save poster asset.');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncDrive = async () => {
    const acct = await syncRepo.getDriveAccount();
    if (!acct) {
      Alert.alert('Drive Not Connected', 'Connect Google Drive first inside Integrations.');
      return;
    }
    setSyncing(true);
    try {
      await syncEngine.runSyncNow({ bypassNetworkCheck: true });
      bumpRevision();
      await load();
      Alert.alert('Synced', 'Poster Studio Google Drive Assets refreshed.');
    } catch (err) {
      Alert.alert('Sync Failed', err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleDelete = async (asset: PosterAsset) => {
    const ok = await confirmMoveToTrash(asset.name);
    if (!ok) return;
    await posterAssetRepo.softDelete(asset.id);
    bumpRevision();
    await load();
  };

  return (
    <AdminDashboardShell
      activeKey="poster-assets"
      title="Poster Studio Drive Assets"
      subtitle={`${assets.length} devotional clip arts, calligraphy titles, borders & social badges`}
      onRefresh={load}
    >
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
          <Pressable
            onPress={() => void handleSyncDrive()}
            disabled={syncing}
            style={[styles.hdrBtn, { backgroundColor: ADMIN_THEME.accentSoft }]}
          >
            {syncing ? (
              <ActivityIndicator size="small" color={ADMIN_THEME.accent} />
            ) : (
              <Ionicons name="cloud-download-outline" size={16} color={ADMIN_THEME.accent} />
            )}
            <Text style={{ color: ADMIN_THEME.accent, fontWeight: '700', fontSize: 12 }}>
              Sync Drive Assets
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setModalVisible(true)}
            style={[styles.hdrBtn, { backgroundColor: ADMIN_THEME.accent }]}
          >
            <Ionicons name="add" size={16} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>Add New Asset</Text>
          </Pressable>
        </View>
        <Text style={styles.sectionTitle}>Google Drive Folder Source: Sur Sangrah / Posters / Poster Assets</Text>
        <Text style={styles.hint}>
          Assets uploaded here are available in Poster Studio on Web, Android, and iOS. Separate from Classical Raags.
        </Text>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search poster clip art, calligraphy, badges..."
          placeholderTextColor={ADMIN_THEME.textMuted}
          style={[styles.input, { marginTop: 10 }]}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
          {ASSET_CATS.map((c) => {
            const active = filterCat === c.key;
            return (
              <Pressable
                key={c.key}
                onPress={() => setFilterCat(c.key)}
                style={[
                  styles.chip,
                  active && { backgroundColor: ADMIN_THEME.accent, borderColor: ADMIN_THEME.accent },
                ]}
              >
                <Text style={[styles.chipText, active && { color: '#FFFFFF' }]}>{c.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {assets.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.emptyTitle}>No Poster Studio Assets Found</Text>
          <Text style={styles.hint}>
            Click &ldquo;Add Asset&rdquo; to upload PNG/SVG graphics or &ldquo;Sync Drive&rdquo; to pull files from Posters/Poster Assets.
          </Text>
        </View>
      ) : (
        assets.map((asset) => (
          <View key={asset.id} style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={styles.iconBox}>
                <Ionicons name="images-outline" size={20} color={ADMIN_THEME.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: ADMIN_THEME.textPrimary, fontWeight: '800', fontSize: 14 }}>
                  {asset.name}
                </Text>
                <Text style={{ color: ADMIN_THEME.textSecondary, fontSize: 12, marginTop: 2 }}>
                  {asset.assetCategory} • {asset.fileName || 'Asset'} • {formatBytes(asset.fileSizeBytes)}
                  {asset.cloudFileId ? ' • Drive Linked' : ' • Local'}
                </Text>
              </View>
              <Pressable onPress={() => void handleDelete(asset)} style={{ padding: 6 }}>
                <Ionicons name="trash-outline" size={18} color={ADMIN_THEME.danger} />
              </Pressable>
            </View>
          </View>
        ))
      )}

      <Modal visible={modalVisible} animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <ScrollView contentContainerStyle={styles.modalWrap}>
          <View style={styles.modalHdr}>
            <Text style={styles.modalTitle}>Add Poster Studio Asset</Text>
            <Pressable onPress={() => setModalVisible(false)}>
              <Ionicons name="close" size={24} color={ADMIN_THEME.textPrimary} />
            </Pressable>
          </View>

          <Text style={styles.lbl}>Asset Name</Text>
          <TextInput
            value={assetName}
            onChangeText={setAssetName}
            placeholder="e.g. Golden Ramapir Horse Emblem"
            style={styles.input}
          />

          <Text style={styles.lbl}>Category</Text>
          <View style={styles.catGrid}>
            {ASSET_CATS.filter((c) => c.key !== 'all').map((c) => (
              <Pressable
                key={c.key}
                onPress={() => setAssetCat(c.key as PosterAssetCategory)}
                style={[
                  styles.chip,
                  assetCat === c.key && { backgroundColor: ADMIN_THEME.accent, borderColor: ADMIN_THEME.accent },
                ]}
              >
                <Text style={[styles.chipText, assetCat === c.key && { color: '#FFFFFF' }]}>{c.label}</Text>
              </Pressable>
            ))}
          </View>

          <Pressable onPress={handlePickImage} style={styles.pickBtn}>
            <Ionicons name="cloud-upload-outline" size={18} color={ADMIN_THEME.accent} />
            <Text style={{ color: ADMIN_THEME.accent, fontWeight: '700' }}>
              {fileName ? `Selected: ${fileName}` : 'Choose PNG / WebP / Image File'}
            </Text>
          </Pressable>

          <Text style={styles.lbl}>Tags (comma separated)</Text>
          <TextInput
            value={tagsText}
            onChangeText={setTagsText}
            placeholder="santvani, calligraphy, gold"
            style={styles.input}
          />

          <Pressable
            onPress={() => void handleSaveAsset()}
            disabled={saving}
            style={styles.primaryBtn}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14 }}>
              {saving ? 'Saving Asset...' : 'Save Poster Asset'}
            </Text>
          </Pressable>
        </ScrollView>
      </Modal>
    </AdminDashboardShell>
  );
}

const styles = StyleSheet.create({
  hdrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  card: {
    backgroundColor: ADMIN_THEME.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    padding: 14,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: ADMIN_THEME.textPrimary },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: ADMIN_THEME.textPrimary, marginBottom: 4 },
  hint: { fontSize: 12, color: ADMIN_THEME.textSecondary, marginTop: 4, lineHeight: 18 },
  input: {
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: ADMIN_THEME.textPrimary,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
    marginRight: 8,
  },
  chipText: { fontSize: 12, fontWeight: '700', color: ADMIN_THEME.textSecondary },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: ADMIN_THEME.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalWrap: { padding: 20, gap: 10, backgroundColor: '#F1F5F9', flexGrow: 1 },
  modalHdr: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: ADMIN_THEME.textPrimary },
  lbl: { fontSize: 12, fontWeight: '700', color: ADMIN_THEME.textSecondary, marginTop: 6 },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ADMIN_THEME.accent,
    backgroundColor: ADMIN_THEME.accentSoft,
    marginTop: 6,
  },
  primaryBtn: {
    backgroundColor: ADMIN_THEME.accent,
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 12,
  },
});

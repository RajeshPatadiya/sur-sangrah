import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { AppHeader, Card, Chip, EmptyState, PrimaryButton, SearchInput } from '@/components/ui';
import { taalKitRepo } from '@/db/repositories/taalKitRepo';
import { trashRepo } from '@/db/repositories/trashRepo';
import { audioPlayerService } from '@/services/audioPlayerService';
import { getValidAccessToken } from '@/services/googleDriveAuth';
import { googleDriveApi } from '@/services/googleDriveApi';
import { syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { canPerformCapability, isCategoryAccessible, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { MusicTrack, TaalKitItem, TaalKitMediaType } from '@/types/models';
import { confirmMoveToTrash, showNotice } from '@/utils/confirmDialog';
import { formatBytes } from '@/utils/format';
import { copyPickedFileToAppStorage, getDocumentFileUri, localFileExists } from '@/utils/platformFile';

const TAAL_NAMES = ['All', 'Keherva', 'Dadra', 'Teen Taal', 'Bhajani', 'Deepchandi', 'Jhaptaal', 'Rupak', 'Ektaal'];

export default function TaalKitScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const cloudUser = useAuthStore((s) => s.user);
  const perms = useAuthStore((s) => s.effectivePermissions);

  const canManageTaalKit =
    cloudUser?.role === 'admin' || canPerformCapability(cloudUser, perms, 'canEditMasterData');
  const canDownloadDrm =
    cloudUser?.role === 'admin' || canPerformCapability(cloudUser, perms, 'canDownloadMedia');
  const canViewDrm =
    cloudUser?.role === 'admin' || canPerformCapability(cloudUser, perms, 'canViewDrmContent');

  const [items, setItems] = useState<TaalKitItem[]>([]);
  const [search, setSearch] = useState('');
  const [selectedTaal, setSelectedTaal] = useState('All');
  const [mediaFilter, setMediaFilter] = useState<'all' | TaalKitMediaType>('all');
  const [activeVideoItem, setActiveVideoItem] = useState<{ item: TaalKitItem; src: string } | null>(null);
  const [activeAudioId, setActiveAudioId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  // Admin Upload Modal
  const [uploadModal, setUploadModal] = useState(false);
  const [title, setTitle] = useState('');
  const [taalName, setTaalName] = useState('Keherva');
  const [matraCount, setMatraCount] = useState('8');
  const [scaleSur, setScaleSur] = useState('C# (1 Kali)');
  const [tempoBpm, setTempoBpm] = useState('90');
  const [mediaType, setMediaType] = useState<TaalKitMediaType>('audio');
  const [description, setDescription] = useState('');
  const [isDrmProtected, setIsDrmProtected] = useState(true);
  const [pickedFile, setPickedFile] = useState<{ uri: string; name: string; size: number; mimeType: string } | null>(
    null
  );
  const [saving, setSaving] = useState(false);

  const loadItems = useCallback(async () => {
    const list = await taalKitRepo.list({ search, taalName: selectedTaal, mediaType: mediaFilter });
    setItems(
      list.filter(
        (it) =>
          isCategoryAccessible(cloudUser, perms, it.categoryId) &&
          (!it.isDrmProtected || canViewDrm)
      )
    );
  }, [search, selectedTaal, mediaFilter, cloudUser, perms, canViewDrm]);

  useEffect(() => {
    void Promise.resolve().then(loadItems);
  }, [loadItems, dataRevision]);

  const resolvePlayableSource = async (item: TaalKitItem): Promise<string | null> => {
    if (localFileExists(item.localPath)) {
      return item.localPath!;
    }
    if (item.cloudFileId && !item.cloudFileId.includes(':')) {
      setLoadingId(item.id);
      try {
        if (Platform.OS === 'web') {
          const token = await getValidAccessToken();
          if (token) {
            const res = await fetch(
              `https://www.googleapis.com/drive/v3/files/${item.cloudFileId}?alt=media`,
              { headers: { Authorization: `Bearer ${token}` } }
            );
            if (res.ok) {
              const blob = await res.blob();
              return URL.createObjectURL(blob);
            }
          }
        }
        const ext = item.mediaType === 'video' ? 'mp4' : 'mp3';
        const dest = getDocumentFileUri('taal_kit_cache', `${item.id}.${ext}`);
        const uri = await googleDriveApi.downloadFileToLocal(item.cloudFileId, dest);
        // App-private cache only; do not expose as user download if DRM protected
        await taalKitRepo.update(item.id, { localPath: uri, isDownloaded: true });
        return uri;
      } finally {
        setLoadingId(null);
      }
    }
    return null;
  };

  const handlePlay = async (item: TaalKitItem) => {
    try {
      const src = await resolvePlayableSource(item);
      if (!src) {
        showNotice(
          'Media Unavailable',
          'Connect Google Drive in Sync Center to stream this Taal Kit file.'
        );
        return;
      }
      if (item.mediaType === 'audio') {
        const now = new Date().toISOString();
        const syntheticTrack: MusicTrack = {
          id: item.id,
          title: `${item.title} (${item.taalName})`,
          albumId: null,
          albumName: `Taal Kit • ${item.taalName}`,
          category: 'Taal Kit',
          singer: `${item.matraCount} Matra • ${item.scaleSur || 'Any Scale'}`,
          instrument: item.taalName || 'Taal Kit',
          raagId: null,
          raagName: '',
          scaleSur: item.scaleSur,
          taal: item.taalName,
          tempoBpm: item.tempoBpm,
          durationSeconds: 0,
          mimeType: item.mimeType || 'audio/mpeg',
          fileSizeBytes: item.fileSizeBytes,
          localPath: src,
          coverUri: null,
          isDownloaded: true,
          isDrmProtected: item.isDrmProtected,
          isFavorite: false,
          tags: ['taal-kit', item.taalName],
          notes: item.description,
          cloudFileId: item.cloudFileId,
          syncStatus: 'synced',
          cloudRevision: item.cloudRevision ?? null,
          checksum: item.checksum ?? null,
          version: item.version,
          createdAt: item.createdAt || now,
          updatedAt: item.updatedAt || now,
          deletedAt: null,
        };
        await audioPlayerService.playTrack(syntheticTrack);
        setActiveAudioId(item.id);
      } else {
        setActiveVideoItem({ item, src });
      }
    } catch (err) {
      Alert.alert('Playback Error', err instanceof Error ? err.message : 'Unable to stream Taal Kit media.');
    }
  };

  const handlePickMedia = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: mediaType === 'video' ? 'video/*' : 'audio/*',
      copyToCacheDirectory: true,
    });
    if (res.canceled || res.assets.length === 0) return;
    const asset = res.assets[0];
    setPickedFile({
      uri: asset.uri,
      name: asset.name || `taal_${Date.now()}.${mediaType === 'video' ? 'mp4' : 'mp3'}`,
      size: asset.size || 0,
      mimeType: asset.mimeType || (mediaType === 'video' ? 'video/mp4' : 'audio/mpeg'),
    });
    if (!title.trim()) {
      setTitle((asset.name || '').replace(/\.[^/.]+$/, ''));
    }
  };

  const handleSaveNewItem = async () => {
    if (!title.trim() || !pickedFile) {
      Alert.alert('Required', 'Enter a title and choose an audio or video file.');
      return;
    }
    setSaving(true);
    try {
      const stored = await copyPickedFileToAppStorage(
        'taal_kit',
        `${Date.now()}_${pickedFile.name}`,
        pickedFile.uri,
        pickedFile.size,
        pickedFile.mimeType
      );
      await taalKitRepo.create({
        title: title.trim(),
        taalName,
        matraCount: Number(matraCount) || 8,
        scaleSur: scaleSur.trim(),
        tempoBpm: Number(tempoBpm) || 90,
        mediaType,
        mimeType: pickedFile.mimeType,
        fileName: pickedFile.name,
        fileSizeBytes: stored.size,
        localPath: stored.uri,
        description: description.trim(),
        isDrmProtected,
      });
      setUploadModal(false);
      setTitle('');
      setDescription('');
      setPickedFile(null);
      bumpRevision();
      await syncEngine.runSyncNow({ bypassNetworkCheck: true }).catch(() => undefined);
      await loadItems();
    } catch (err) {
      Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Unable to save Taal Kit item.');
    } finally {
      setSaving(false);
    }
  };

  const inputStyle = [
    styles.input,
    { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader
        title="Taal Kit Master"
        subtitle={canDownloadDrm ? 'Admin / Full Media Access' : 'Stream Only • DRM Protected'}
        showBack
        rightAction={
          canManageTaalKit ? (
            <Pressable
              onPress={() => setUploadModal(true)}
              style={[styles.addBtn, { backgroundColor: colors.primary }]}
              accessibilityLabel="Upload Taal Kit Media"
            >
              <Ionicons name="add" size={22} color="#FFFFFF" />
            </Pressable>
          ) : null
        }
      />

      <View style={{ padding: 14, paddingBottom: 4 }}>
        <SearchInput value={search} onChangeText={setSearch} placeholder="Search Taal, Matra, Scale..." />
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <Chip label="All" selected={mediaFilter === 'all'} onPress={() => setMediaFilter('all')} />
          <Chip label="Audio" selected={mediaFilter === 'audio'} onPress={() => setMediaFilter('audio')} />
          <Chip label="Video" selected={mediaFilter === 'video'} onPress={() => setMediaFilter('video')} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
          {TAAL_NAMES.map((t) => (
            <Chip key={t} label={t} selected={selectedTaal === t} onPress={() => setSelectedTaal(t)} />
          ))}
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 48 }}>
        {items.length === 0 ? (
          <EmptyState
            icon="albums-outline"
            title="No Taal Kit Audio/Video Yet"
            message={
              canManageTaalKit
                ? 'Tap + above to upload Tabla / Dholak / Manjira Taal Kit audio & video loops to Google Drive.'
                : 'No Taal Kit items available in your current Access Package.'
            }
          />
        ) : (
          items.map((item) => {
            const drmLocked = item.isDrmProtected && !canDownloadDrm;
            const isPlayingThis = activeAudioId === item.id;
            const isOfflineReady = localFileExists(item.localPath);
            return (
              <Card key={item.id}>
                <View style={styles.row}>
                  <View
                    style={[
                      styles.mediaIcon,
                      { backgroundColor: item.mediaType === 'video' ? '#7C3AED18' : `${colors.primary}18` },
                    ]}
                  >
                    <Ionicons
                      name={item.mediaType === 'video' ? 'videocam' : 'musical-note'}
                      size={22}
                      color={item.mediaType === 'video' ? '#7C3AED' : colors.primary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text numberOfLines={1} style={[styles.title, { color: colors.text, fontFamily: gujaratiFontBold }]}>
                        {item.title}
                      </Text>
                      {drmLocked ? (
                        <View style={[styles.drmPill, { backgroundColor: '#DC262618' }]}>
                          <Ionicons name="lock-closed" size={10} color="#DC2626" />
                          <Text style={{ color: '#DC2626', fontSize: 10, fontWeight: '800' }}>DRM</Text>
                        </View>
                      ) : null}
                      {item.cloudFileId && !isOfflineReady ? (
                        <View style={[styles.drmPill, { backgroundColor: `${colors.primary}18` }]}>
                          <Ionicons name="cloud-outline" size={10} color={colors.primary} />
                          <Text style={{ color: colors.primary, fontSize: 10, fontWeight: '800' }}>Cloud</Text>
                        </View>
                      ) : isOfflineReady ? (
                        <View style={[styles.drmPill, { backgroundColor: `${colors.success}18` }]}>
                          <Ionicons name="checkmark-circle" size={10} color={colors.success} />
                          <Text style={{ color: colors.success, fontSize: 10, fontWeight: '800' }}>Offline</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                      {item.taalName} • {item.matraCount} Matra • {item.tempoBpm || 90} BPM • {item.scaleSur}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                      {item.mediaType.toUpperCase()} • {formatBytes(item.fileSizeBytes)} •{' '}
                      {item.syncStatus === 'synced' ? 'Synced' : 'Pending Sync'}
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  <PrimaryButton
                    title={
                      loadingId === item.id
                        ? 'Loading...'
                        : item.mediaType === 'video'
                          ? 'Watch Stream'
                          : isPlayingThis
                            ? 'Playing Audio'
                            : 'Play Stream'
                    }
                    icon={item.mediaType === 'video' ? 'play-circle' : 'volume-high'}
                    onPress={() => handlePlay(item)}
                    disabled={loadingId === item.id}
                    style={{ flex: 1 }}
                  />
                  {canManageTaalKit ? (
                    <PrimaryButton
                      title="Trash"
                      icon="trash-outline"
                      variant="danger"
                      onPress={async () => {
                        const ok = await confirmMoveToTrash(item.title);
                        if (ok) {
                          await trashRepo.moveToTrash('taal_kit_item', item.id);
                          bumpRevision();
                          await loadItems();
                        }
                      }}
                    />
                  ) : null}
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* Video Player Modal (DRM protected: no download button) */}
      <Modal
        visible={Boolean(activeVideoItem)}
        animationType="slide"
        onRequestClose={() => setActiveVideoItem(null)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: '#09071B' }}>
          <View style={styles.videoHeader}>
            <Text numberOfLines={1} style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 16, flex: 1 }}>
              {activeVideoItem?.item.title}
            </Text>
            <Pressable onPress={() => setActiveVideoItem(null)} style={{ padding: 6 }}>
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </Pressable>
          </View>
          {activeVideoItem ? (
            <View style={{ flex: 1, justifyContent: 'center', padding: 12 }}>
              {Platform.OS === 'web' ? (
                React.createElement('video', {
                  src: activeVideoItem.src,
                  controls: true,
                  autoPlay: true,
                  playsInline: true,
                  controlsList:
                    activeVideoItem.item.isDrmProtected && !canDownloadDrm ? 'nodownload' : undefined,
                  disablePictureInPicture: activeVideoItem.item.isDrmProtected && !canDownloadDrm,
                  onContextMenu: (e: { preventDefault: () => void }) => {
                    if (activeVideoItem.item.isDrmProtected && !canDownloadDrm) {
                      e.preventDefault();
                    }
                  },
                  style: { width: '100%', maxHeight: '78vh', borderRadius: 12, backgroundColor: '#000' },
                })
              ) : (() => {
                // eslint-disable-next-line @typescript-eslint/no-require-imports
                const { WebView } = require('react-native-webview') as typeof import('react-native-webview');
                const safeSrc = JSON.stringify(activeVideoItem.src);
                const videoHtml = `<!DOCTYPE html><html><body style="margin:0;background:#000;display:flex;align-items:center;justify-content:center;height:100vh;"><video id="v" controls autoplay playsinline controlsList="nodownload" style="width:100%;max-height:100%;"></video><script>document.getElementById('v').src=${safeSrc};</script></body></html>`;
                return (
                  <View style={{ flex: 1, minHeight: 280, borderRadius: 12, overflow: 'hidden' }}>
                    <WebView
                      originWhitelist={['*']}
                      source={{ html: videoHtml, baseUrl: 'https://localhost/' }}
                      allowsInlineMediaPlayback
                      mediaPlaybackRequiresUserAction={false}
                      allowFileAccess
                      style={{ flex: 1, backgroundColor: '#000' }}
                    />
                  </View>
                );
              })()}
              {activeVideoItem.item.isDrmProtected && !canDownloadDrm ? (
                <Text style={{ color: '#F87171', fontSize: 12, textAlign: 'center', marginTop: 10 }}>
                  DRM Protected Stream — Download & Export Disabled
                </Text>
              ) : null}
            </View>
          ) : null}
        </SafeAreaView>
      </Modal>

      {/* Admin Upload Taal Kit Modal */}
      <Modal visible={uploadModal} transparent animationType="slide" onRequestClose={() => setUploadModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>
              Upload Taal Kit Audio / Video (Admin)
            </Text>
            <ScrollView style={{ maxHeight: 440, marginVertical: 10 }}>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                <Chip
                  label="Audio (.mp3/.wav)"
                  selected={mediaType === 'audio'}
                  onPress={() => setMediaType('audio')}
                />
                <Chip
                  label="Video (.mp4)"
                  selected={mediaType === 'video'}
                  onPress={() => setMediaType('video')}
                />
              </View>
              <PrimaryButton
                title={pickedFile ? `Selected: ${pickedFile.name}` : `Pick ${mediaType.toUpperCase()} File`}
                icon="folder-open-outline"
                variant="outline"
                onPress={handlePickMedia}
              />
              <Text style={[styles.lbl, { color: colors.textSecondary }]}>Title</Text>
              <TextInput style={inputStyle} value={title} onChangeText={setTitle} placeholder="e.g. Bhajani Theka 90 BPM" placeholderTextColor={colors.textMuted} />
              <Text style={[styles.lbl, { color: colors.textSecondary }]}>Taal Name</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {TAAL_NAMES.filter((t) => t !== 'All').map((t) => (
                  <Chip key={t} label={t} selected={taalName === t} onPress={() => setTaalName(t)} />
                ))}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.lbl, { color: colors.textSecondary }]}>Matra</Text>
                  <TextInput style={inputStyle} value={matraCount} onChangeText={setMatraCount} keyboardType="number-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.lbl, { color: colors.textSecondary }]}>Tempo BPM</Text>
                  <TextInput style={inputStyle} value={tempoBpm} onChangeText={setTempoBpm} keyboardType="number-pad" />
                </View>
              </View>
              <Text style={[styles.lbl, { color: colors.textSecondary }]}>Scale / Sur</Text>
              <TextInput style={inputStyle} value={scaleSur} onChangeText={setScaleSur} />
              <Text style={[styles.lbl, { color: colors.textSecondary }]}>Description</Text>
              <TextInput style={inputStyle} value={description} onChangeText={setDescription} />
              <View style={styles.switchRow}>
                <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>
                  DRM Protected (Disable End-User Download/Export)
                </Text>
                <Switch value={isDrmProtected} onValueChange={setIsDrmProtected} />
              </View>
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setUploadModal(false)} style={{ flex: 1 }} />
              <PrimaryButton title={saving ? 'Saving...' : 'Upload & Sync'} onPress={handleSaveNewItem} disabled={saving} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  addBtn: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mediaIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15, fontWeight: '800', flexShrink: 1 },
  drmPill: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  videoHeader: { flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: '#1E1B4B' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 18 },
  modalCard: { width: '100%', maxWidth: 480, borderRadius: 16, borderWidth: 1, padding: 16 },
  lbl: { fontSize: 12, fontWeight: '700', marginTop: 8, marginBottom: 4 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
});

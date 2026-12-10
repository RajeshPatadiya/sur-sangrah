import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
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
import {
  copyPickedFileToAppStorage,
  deleteLocalFileIfExists,
  getDocumentFileUri,
  localFileExists,
} from '@/utils/platformFile';
import { AiSuggestionsStrip } from '@/components/AiSuggestionsStrip';
import { OwnerBadge } from '@/components/OwnerBadge';
import { AppHeader, Card, Chip, EmptyState, PrimaryButton, SearchInput } from '@/components/ui';
import { canUserDeleteRecord } from '@/services/planEntitlements';
import { confirmMoveToTrash, showNotice } from '@/utils/confirmDialog';
import { favoriteRepo } from '@/db/repositories/favoriteRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { SEED_IDS } from '@/db/seed';
import { audioPlayerService, type PlayerSnapshot } from '@/services/audioPlayerService';
import { googleDriveApi, type DriveFileMeta } from '@/services/googleDriveApi';
import { useAppStore } from '@/stores/useAppStore';
import { canPerformCapability, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { MusicTrack, Playlist } from '@/types/models';
import { formatBytes, formatDuration } from '@/utils/format';

const MUSIC_CATEGORIES = ['All', 'Audio', 'Albums', 'Instrumentals', 'Tanpura', 'Other Music'];

export default function MasterMusicLibraryScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const cloudUser = useAuthStore((s) => s.user);
  const effectivePerms = useAuthStore((s) => s.effectivePermissions);
  const isAdmin = cloudUser?.role === 'admin';
  const canCreateEdit = isAdmin || canPerformCapability(cloudUser, effectivePerms, 'canCreateEdit');
  const canDelete = isAdmin || canPerformCapability(cloudUser, effectivePerms, 'canDelete');
  const canDownloadMedia = isAdmin || canPerformCapability(cloudUser, effectivePerms, 'canDownloadMedia');
  const canViewDrm = isAdmin || canPerformCapability(cloudUser, effectivePerms, 'canViewDrmContent');

  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [menuTrack, setMenuTrack] = useState<MusicTrack | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [favOnly, setFavOnly] = useState(false);
  const [playerSnap, setPlayerSnap] = useState<PlayerSnapshot>(audioPlayerService.getSnapshot());
  const [editTrack, setEditTrack] = useState<MusicTrack | null>(null);
  const [driveModal, setDriveModal] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveFileMeta[]>([]);
  const [playlistModal, setPlaylistModal] = useState(false);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');

  const load = useCallback(async () => {
    const [list, pls] = await Promise.all([
      musicRepo.listTracks({ search, category, favoritesOnly: favOnly }),
      musicRepo.listPlaylists(),
    ]);
    setTracks(canViewDrm ? list : list.filter((t) => !t.isDrmProtected));
    setPlaylists(pls);
  }, [search, category, favOnly, canViewDrm]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  useEffect(() => {
    return audioPlayerService.subscribe(setPlayerSnap);
  }, []);

  const handleImportDeviceAudio = async () => {
    if (!canCreateEdit) {
      showNotice('Read-Only Package', 'Your current Access Package does not permit uploading new audio tracks.');
      return;
    }
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['audio/*', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/aac'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || res.assets.length === 0) return;

      const asset = res.assets[0];
      const safeName = asset.name || `track_${Date.now()}.mp3`;
      const stored = await copyPickedFileToAppStorage(
        'music_library',
        `${Date.now()}_${safeName}`,
        asset.uri,
        asset.size,
        asset.mimeType || 'audio/mpeg'
      );

      const created = await musicRepo.createTrack({
        title: safeName.replace(/\.[^.]+$/, ''),
        category: category === 'All' ? 'Audio' : category,
        mimeType: asset.mimeType || 'audio/mpeg',
        fileSizeBytes: stored.size,
        localPath: stored.uri,
        isDownloaded: true,
      });
      bumpRevision();
      setEditTrack(created);
    } catch (err) {
      showNotice('Upload Audio Error', err instanceof Error ? err.message : 'Unable to upload audio file.');
    }
  };

  const handleBrowseDriveAudio = async () => {
    if (!canCreateEdit) {
      showNotice('Read-Only Package', 'Your current Access Package does not permit importing new Drive audio tracks.');
      return;
    }
    try {
      const files = await googleDriveApi.searchFiles('.');
      const audioFiles = files.filter((f) => /\.(mp3|m4a|wav|aac)$/i.test(f.name) || f.mimeType.startsWith('audio/'));
      setDriveFiles(audioFiles);
      setDriveModal(true);
    } catch (err) {
      showNotice('Google Drive', err instanceof Error ? err.message : 'Connect Google Drive first in Cloud Drive settings.');
    }
  };

  const handleDownloadOffline = async (track: MusicTrack) => {
    if (!track.cloudFileId) return;
    if (track.isDrmProtected && !canDownloadMedia) {
      showNotice(
        'DRM Read-Only Content',
        'This track is DRM protected and can only be streamed inside Sur Sangrah unless Admin grants Download permission.'
      );
      return;
    }
    try {
      const destUri = getDocumentFileUri('music_library', `${track.id}.mp3`);
      const uri = await googleDriveApi.downloadFileToLocal(track.cloudFileId, destUri);
      await musicRepo.updateTrack(track.id, { localPath: uri, isDownloaded: true });
      bumpRevision();
    } catch (err) {
      showNotice('Download Error', err instanceof Error ? err.message : 'Unable to download track.');
    }
  };

  const handleTrackMenu = (track: MusicTrack) => {
    setMenuTrack(track);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="Master Music Library"
        subtitle={`${tracks.length} tracks • ${playlists.length} playlists`}
        showBack
        rightAction={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => setPlaylistModal(true)}
              style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
              accessibilityLabel="Playlists"
            >
              <Ionicons name="albums-outline" size={18} color={colors.text} />
            </Pressable>
            {canCreateEdit ? (
              <>
                <Pressable
                  onPress={handleBrowseDriveAudio}
                  style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
                  accessibilityLabel="Import from Drive"
                >
                  <Ionicons name="cloud-download-outline" size={18} color={colors.primary} />
                </Pressable>
                <Pressable
                  onPress={handleImportDeviceAudio}
                  style={[styles.hdrBtn, { backgroundColor: colors.primary }]}
                  accessibilityLabel="Upload Audio"
                >
                  <Ionicons name="add" size={22} color="#FFFFFF" />
                </Pressable>
              </>
            ) : null}
          </View>
        }
      />

      <View style={{ padding: 14, gap: 10 }}>
        <SearchInput value={search} onChangeText={setSearch} placeholder="Search title, album, singer, raag..." />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chip label="Favorites" selected={favOnly} color="#E11D48" onPress={() => setFavOnly((v) => !v)} />
          {MUSIC_CATEGORIES.map((c) => (
            <Chip key={c} label={c} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </ScrollView>

        {/* Master Volume Bar */}
        <View style={[styles.volBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="volume-medium" size={18} color={colors.primary} />
          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
            Player Volume: {Math.round(playerSnap.volume * 100)}%
          </Text>
          <View style={{ flexDirection: 'row', gap: 6, marginLeft: 'auto' }}>
            <Pressable onPress={() => audioPlayerService.setVolume(playerSnap.volume - 0.1)} style={[styles.volBtn, { backgroundColor: colors.surfaceMuted }]}>
              <Text style={{ color: colors.text, fontWeight: '700' }}>-</Text>
            </Pressable>
            <Pressable onPress={() => audioPlayerService.setVolume(playerSnap.volume + 0.1)} style={[styles.volBtn, { backgroundColor: colors.surfaceMuted }]}>
              <Text style={{ color: colors.text, fontWeight: '700' }}>+</Text>
            </Pressable>
          </View>
        </View>
        <AiSuggestionsStrip module="music" compact />
        {playerSnap.error ? (
          <View
            style={{
              backgroundColor: `${colors.warning}1A`,
              borderColor: colors.warning,
              borderWidth: 1,
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 8,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Ionicons name="information-circle" size={18} color={colors.warning} />
            <Text style={{ color: colors.text, fontSize: 12, flex: 1 }}>{playerSnap.error}</Text>
            <Pressable onPress={() => audioPlayerService.stop()} accessibilityLabel="Dismiss player alert">
              <Ionicons name="close" size={16} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : null}
      </View>

      <FlatList
        data={tracks}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 40 }}
        ListEmptyComponent={
          <EmptyState
            icon="disc-outline"
            title="Master Music Library Is Empty"
            message="Import MP3, M4A, WAV, or AAC tracks once, then link them across any number of Bhajans without duplicating files."
            actionTitle="Upload Audio from Device"
            onAction={handleImportDeviceAudio}
          />
        }
        renderItem={({ item }) => {
          const isCurrent = playerSnap.currentTrack?.id === item.id;
          const isOfflineReady = Boolean(item.isDownloaded && localFileExists(item.localPath));
          const isRemoteCloud = Boolean(item.cloudFileId && !isOfflineReady);
          return (
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Pressable
                  onPress={() =>
                    isCurrent && (playerSnap.isPlaying || playerSnap.error)
                      ? audioPlayerService.togglePlayPause()
                      : audioPlayerService.playTrack(item, tracks)
                  }
                  style={[styles.playCircle, { backgroundColor: isCurrent ? colors.primary : colors.indigo }]}
                  accessibilityLabel={isCurrent && playerSnap.isPlaying ? 'Pause Track' : 'Play Track'}
                >
                  <Ionicons
                    name={isCurrent && playerSnap.isPlaying ? 'pause' : 'play'}
                    size={20}
                    color="#FFFFFF"
                  />
                </Pressable>
                <Pressable onPress={() => handleTrackMenu(item)} style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 15, fontFamily: gujaratiFontBold }}>
                    {item.title}
                  </Text>
                  <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                    {item.singer || item.instrument || item.category}
                    {item.raagName ? ` • Raag ${item.raagName}` : ''}
                    {item.scaleSur ? ` • ${item.scaleSur}` : ''}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                    <OwnerBadge ownerUserId={item.ownerUserId} compact />
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                      {item.durationSeconds ? formatDuration(item.durationSeconds) : formatBytes(item.fileSizeBytes)}
                    </Text>
                    {isOfflineReady ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: `${colors.success}1C` }}>
                        <Ionicons name="checkmark-circle" size={11} color={colors.success} />
                        <Text style={{ color: colors.success, fontSize: 10, fontWeight: '700' }}>Offline Ready</Text>
                      </View>
                    ) : isRemoteCloud ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: `${colors.primary}18` }}>
                        <Ionicons name="cloud-outline" size={11} color={colors.primary} />
                        <Text style={{ color: colors.primary, fontSize: 10, fontWeight: '700' }}>Cloud • Tap Play to Cache</Text>
                      </View>
                    ) : (
                      <Text style={{ color: colors.textMuted, fontSize: 11 }}>• Metadata Only</Text>
                    )}
                  </View>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    const nextFav = !item.isFavorite;
                    await musicRepo.updateTrack(item.id, { isFavorite: nextFav });
                    if (nextFav) {
                      await favoriteRepo.addToGroup({
                        groupId: SEED_IDS.favGroupMusic,
                        targetType: 'music_track',
                        targetId: item.id,
                        title: item.title,
                        subtitle: item.singer || item.category,
                      });
                    }
                    bumpRevision();
                  }}
                  style={{ padding: 6 }}
                  accessibilityLabel="Toggle Favorite"
                >
                  <Ionicons
                    name={item.isFavorite ? 'heart' : 'heart-outline'}
                    size={19}
                    color={item.isFavorite ? '#E11D48' : colors.textMuted}
                  />
                </Pressable>
                <Pressable onPress={() => handleTrackMenu(item)} style={{ padding: 6 }} accessibilityLabel="Track Actions">
                  <Ionicons name="ellipsis-vertical" size={18} color={colors.textMuted} />
                </Pressable>
              </View>
            </Card>
          );
        }}
      />

      {/* Track Action Sheet Modal */}
      <Modal
        visible={Boolean(menuTrack)}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuTrack(null)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuTrack(null)} />
          <View style={[styles.sheetCard, { backgroundColor: colors.surface }]}>
            <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>
              {menuTrack?.title}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 6 }}>
              {menuTrack?.singer || menuTrack?.category || 'Music Track'}
              {menuTrack?.isDrmProtected ? ' • DRM Protected' : ''}
            </Text>
            <PrimaryButton
              title="Play Track"
              icon="play"
              onPress={() => {
                if (!menuTrack) return;
                const t = menuTrack;
                setMenuTrack(null);
                void audioPlayerService.playTrack(t);
              }}
            />
            {canCreateEdit && menuTrack ? (
              <PrimaryButton
                title="Edit Metadata & DRM"
                icon="create-outline"
                variant="outline"
                onPress={() => {
                  const t = menuTrack;
                  setMenuTrack(null);
                  setEditTrack(t);
                }}
              />
            ) : null}
            {menuTrack ? (
              <PrimaryButton
                title={menuTrack.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                icon={menuTrack.isFavorite ? 'heart-dislike-outline' : 'heart-outline'}
                variant="outline"
                onPress={async () => {
                  const t = menuTrack;
                  setMenuTrack(null);
                  const nextFav = !t.isFavorite;
                  await musicRepo.updateTrack(t.id, { isFavorite: nextFav });
                  if (nextFav) {
                    await favoriteRepo.addToGroup({
                      groupId: SEED_IDS.favGroupMusic,
                      targetType: 'music_track',
                      targetId: t.id,
                      title: t.title,
                      subtitle: t.singer || t.category,
                    });
                  }
                  bumpRevision();
                }}
              />
            ) : null}
            {menuTrack?.isDownloaded && menuTrack?.cloudFileId ? (
              <PrimaryButton
                title="Clear Local Cache (Keep Cloud)"
                icon="cloud-done-outline"
                variant="outline"
                onPress={async () => {
                  const t = menuTrack;
                  setMenuTrack(null);
                  deleteLocalFileIfExists(t.localPath);
                  await musicRepo.clearLocalCache(t.id);
                  bumpRevision();
                }}
              />
            ) : menuTrack?.cloudFileId ? (
              menuTrack.isDrmProtected && !canDownloadMedia ? (
                <PrimaryButton
                  title="DRM Stream Only"
                  icon="lock-closed-outline"
                  variant="outline"
                  onPress={() => {
                    const t = menuTrack;
                    setMenuTrack(null);
                    void audioPlayerService.playTrack(t);
                  }}
                />
              ) : (
                <PrimaryButton
                  title="Download Offline"
                  icon="cloud-download-outline"
                  variant="outline"
                  onPress={async () => {
                    const t = menuTrack;
                    setMenuTrack(null);
                    await handleDownloadOffline(t);
                  }}
                />
              )
            ) : null}
            {canDelete && menuTrack && canUserDeleteRecord(cloudUser, menuTrack.ownerUserId, effectivePerms) ? (
              <PrimaryButton
                title="Move to Master Trash Bin"
                icon="trash-outline"
                variant="danger"
                onPress={async () => {
                  const t = menuTrack;
                  setMenuTrack(null);
                  const ok = await confirmMoveToTrash(t.title);
                  if (!ok) return;
                  await musicRepo.softDeleteTrack(t.id);
                  bumpRevision();
                }}
              />
            ) : null}
            <PrimaryButton title="Cancel" variant="outline" onPress={() => setMenuTrack(null)} />
          </View>
        </View>
      </Modal>

      {/* Edit Metadata Modal */}
      <Modal visible={Boolean(editTrack)} animationType="slide" onRequestClose={() => setEditTrack(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Edit Track Metadata"
            rightAction={
              <Pressable onPress={() => setEditTrack(null)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          {editTrack ? (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
              <TextInput
                value={editTrack.title}
                onChangeText={(v) => setEditTrack({ ...editTrack, title: v })}
                placeholder="Track Title"
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
              />
              <TextInput
                value={editTrack.singer}
                onChangeText={(v) => setEditTrack({ ...editTrack, singer: v })}
                placeholder="Singer"
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
              />
              <TextInput
                value={editTrack.instrument}
                onChangeText={(v) => setEditTrack({ ...editTrack, instrument: v })}
                placeholder="Instrument (Harmonium / Tabla / Santoor)"
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
              />
              <TextInput
                value={editTrack.raagName}
                onChangeText={(v) => setEditTrack({ ...editTrack, raagName: v })}
                placeholder="Raag"
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
              />
              <TextInput
                value={editTrack.scaleSur}
                onChangeText={(v) => setEditTrack({ ...editTrack, scaleSur: v })}
                placeholder="Scale / Sur (e.g. C#)"
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
              />
              <TextInput
                value={editTrack.taal}
                onChangeText={(v) => setEditTrack({ ...editTrack, taal: v })}
                placeholder="Taal (e.g. Kaharva)"
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 }}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>DRM Read-Only Content</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    Prevent end-users from downloading or exporting audio unless explicitly permitted.
                  </Text>
                </View>
                <Switch
                  value={Boolean(editTrack.isDrmProtected)}
                  onValueChange={(v) => setEditTrack({ ...editTrack, isDrmProtected: v })}
                  trackColor={{ true: colors.primary }}
                />
              </View>
              <PrimaryButton
                title="Save Metadata"
                onPress={async () => {
                  if (!canCreateEdit) {
                    showNotice('Read-Only', 'Your package does not allow editing metadata.');
                    return;
                  }
                  await musicRepo.updateTrack(editTrack.id, editTrack);
                  setEditTrack(null);
                  bumpRevision();
                }}
              />
            </ScrollView>
          ) : null}
        </SafeAreaView>
      </Modal>

      {/* Playlists Modal */}
      <Modal visible={playlistModal} animationType="slide" onRequestClose={() => setPlaylistModal(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Audio Playlists"
            rightAction={
              <Pressable onPress={() => setPlaylistModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <View style={{ padding: 14, gap: 8 }}>
            <TextInput
              value={newPlaylistTitle}
              onChangeText={setNewPlaylistTitle}
              placeholder="New Playlist Title"
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />
            <PrimaryButton
              title="Create Playlist"
              onPress={async () => {
                if (!newPlaylistTitle.trim()) return;
                await musicRepo.createPlaylist(newPlaylistTitle.trim());
                setNewPlaylistTitle('');
                load();
              }}
            />
          </View>
          <FlatList
            data={playlists}
            keyExtractor={(p) => p.id}
            contentContainerStyle={{ padding: 14 }}
            renderItem={({ item }) => (
              <Card>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{item.title}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{item.description || 'Audio Playlist'}</Text>
              </Card>
            )}
          />
        </SafeAreaView>
      </Modal>

      {/* Drive Import Modal */}
      <Modal visible={driveModal} animationType="slide" onRequestClose={() => setDriveModal(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Google Drive Audio"
            rightAction={
              <Pressable onPress={() => setDriveModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <FlatList
            data={driveFiles}
            keyExtractor={(f) => f.id}
            contentContainerStyle={{ padding: 14 }}
            renderItem={({ item }) => (
              <Card
                onPress={async () => {
                  await musicRepo.createTrack({
                    title: item.name.replace(/\.[^.]+$/, ''),
                    mimeType: item.mimeType || 'audio/mpeg',
                    fileSizeBytes: Number(item.size || 0),
                    cloudFileId: item.id,
                    isDownloaded: false,
                  });
                  setDriveModal(false);
                  bumpRevision();
                }}
              >
                <Text style={{ color: colors.text, fontWeight: '700' }}>{item.name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{formatBytes(Number(item.size || 0))}</Text>
              </Card>
            )}
          />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hdrBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  volBar: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, borderWidth: 1 },
  volBtn: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  playCircle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end', padding: 12 },
  sheetCard: { borderRadius: 20, padding: 18, gap: 8, maxWidth: 520, width: '100%', alignSelf: 'center' },
  input: { borderWidth: 1, borderRadius: 10, padding: 11, fontSize: 15 },
});

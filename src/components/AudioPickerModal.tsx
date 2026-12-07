import React, { useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { musicRepo } from '@/db/repositories/musicRepo';
import { audioPlayerService } from '@/services/audioPlayerService';
import { useTheme } from '@/theme/ThemeProvider';
import type { MusicTrack } from '@/types/models';
import { formatDuration } from '@/utils/format';
import { Chip, EmptyState, PrimaryButton, SearchInput } from './ui';

export function AudioPickerModal({
  visible,
  onClose,
  onSelectTrack,
  selectedTrackId,
}: {
  visible: boolean;
  onClose: () => void;
  onSelectTrack: (track: MusicTrack) => void;
  selectedTrackId?: string | null;
}) {
  const { colors, gujaratiFontBold } = useTheme();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [picked, setPicked] = useState<MusicTrack | null>(null);

  useEffect(() => {
    if (!visible) return;
    musicRepo.listTracks({ search, category }).then((list) => {
      setTracks(list);
      if (selectedTrackId) {
        const found = list.find((t) => t.id === selectedTrackId) ?? null;
        setPicked(found);
      }
    });
  }, [visible, search, category, selectedTrackId]);

  const categories = ['All', 'Audio', 'Instrumentals', 'Tanpura', 'Albums'];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.text, fontFamily: gujaratiFontBold }]}>
            Master Music Library
          </Text>
          <Pressable onPress={onClose}>
            <Ionicons name="close" size={24} color={colors.text} />
          </Pressable>
        </View>

        <View style={{ padding: 14, gap: 10 }}>
          <SearchInput value={search} onChangeText={setSearch} placeholder="Search track, singer, raag..." />
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={categories}
            keyExtractor={(item) => item}
            renderItem={({ item }) => (
              <Chip label={item} selected={category === item} onPress={() => setCategory(item)} />
            )}
          />
        </View>

        <FlatList
          data={tracks}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 100 }}
          ListEmptyComponent={
            <EmptyState
              icon="musical-notes-outline"
              title="No Audio Tracks Found"
              message="Upload or import tracks in the Music Library module to assign them here."
            />
          }
          renderItem={({ item }) => {
            const isSelected = picked?.id === item.id;
            return (
              <Pressable
                onPress={() => setPicked(item)}
                style={[
                  styles.trackCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: isSelected ? colors.primary : colors.border,
                    borderWidth: isSelected ? 2 : 1,
                  },
                ]}
              >
                <Pressable
                  onPress={() => audioPlayerService.playTrack(item)}
                  style={[styles.playBtn, { backgroundColor: colors.surfaceMuted }]}
                  accessibilityLabel={`Preview ${item.title}`}
                >
                  <Ionicons name="play" size={18} color={colors.primary} />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[styles.trackTitle, { color: colors.text }]}>
                    {item.title}
                  </Text>
                  <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12 }}>
                    {item.singer || item.instrument || item.category}
                    {item.raagName ? ` • Raag ${item.raagName}` : ''}
                    {item.durationSeconds ? ` • ${formatDuration(item.durationSeconds)}` : ''}
                  </Text>
                </View>
                {isSelected ? <Ionicons name="checkmark-circle" size={22} color={colors.primary} /> : null}
              </Pressable>
            );
          }}
        />

        <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          <PrimaryButton title="Cancel" variant="outline" onPress={onClose} style={{ flex: 1 }} />
          <PrimaryButton
            title="Confirm Selection"
            disabled={!picked}
            onPress={() => {
              if (picked) {
                onSelectTrack(picked);
                onClose();
              }
            }}
            style={{ flex: 1.4 }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 18, fontWeight: '700' },
  trackCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
  },
  playBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  trackTitle: { fontSize: 15, fontWeight: '700' },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader, Card, Chip, EmptyState, PrimaryButton } from '@/components/ui';
import { trashRepo, type TrashEntityType, type TrashItem } from '@/db/repositories/trashRepo';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import { confirmAction, confirmPermanentDelete } from '@/utils/confirmDialog';
import { formatRelativeDate } from '@/utils/format';

const FILTER_OPTIONS: [TrashEntityType | 'all', string][] = [
  ['all', 'All'],
  ['bhajan', 'Bhajans'],
  ['pdf_book', 'PDF Books'],
  ['music_track', 'Music'],
  ['performance_list', 'Setlists'],
  ['poster', 'Posters'],
  ['event_booking', 'Events'],
  ['raag', 'Raags'],
  ['category', 'Categories'],
  ['riyaz_routine', 'Riyaz'],
  ['practice_recording', 'Recordings'],
  ['favorite', 'Favorites'],
];

export default function MasterTrashBinScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const user = useAuthStore((s) => s.user);
  const isAdmin = !user || user.role === 'admin';

  const [filter, setFilter] = useState<TrashEntityType | 'all'>('all');
  const [items, setItems] = useState<TrashItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setItems(await trashRepo.listAll(filter));
  }, [filter]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  const handleRestore = async (item: TrashItem) => {
    const ok = await confirmAction({
      title: 'Restore Item?',
      message: `Restore "${item.title}" back to ${item.moduleLabel}?`,
      confirmLabel: 'Restore',
    });
    if (!ok) return;
    setBusyId(item.id);
    try {
      await trashRepo.restoreItem(item.entityType, item.id);
      bumpRevision();
      await load();
      Alert.alert('Restored', `"${item.title}" has been restored.`);
    } finally {
      setBusyId(null);
    }
  };

  const handlePermanentDelete = async (item: TrashItem) => {
    const ok = await confirmPermanentDelete(item.title);
    if (!ok) return;
    setBusyId(item.id);
    try {
      await trashRepo.permanentlyDeleteItem(item.entityType, item.id);
      bumpRevision();
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const handleEmptyTrash = async () => {
    if (items.length === 0) return;
    const ok = await confirmAction({
      title: 'Empty Master Trash Bin?',
      message: `Permanently delete all ${items.length} trashed items? Local files and cloud links for these trashed items cannot be recovered afterwards.`,
      confirmLabel: 'Empty Trash Forever',
      destructive: true,
    });
    if (!ok) return;
    await trashRepo.emptyAll();
    bumpRevision();
    await load();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="Master Trash Bin"
        subtitle={`${items.length} deleted item${items.length === 1 ? '' : 's'} recoverable`}
        showBack
        rightAction={
          items.length > 0 ? (
            <Pressable
              onPress={handleEmptyTrash}
              style={[styles.emptyBtn, { backgroundColor: `${colors.danger}18` }]}
            >
              <Ionicons name="trash" size={16} color={colors.danger} />
              <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 12 }}>Empty</Text>
            </Pressable>
          ) : undefined
        }
      />

      <View style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6 }}>
        <View style={[styles.notice, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
          <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
          <Text style={{ color: colors.textSecondary, fontSize: 12, flex: 1, lineHeight: 17 }}>
            {isAdmin
              ? 'Master Trash Bin: items deleted across Sur Sangrah stay safely here until you Restore or Delete Forever.'
              : 'Personal Trash Bin: only your own deleted creations appear here. Restore anytime or Delete Forever.'}
          </Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
          {FILTER_OPTIONS.map(([key, label]) => (
            <Chip key={key} label={label} selected={filter === key} onPress={() => setFilter(key)} />
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={items}
        keyExtractor={(it) => `${it.entityType}:${it.id}`}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        ListEmptyComponent={
          <EmptyState
            icon="trash-bin-outline"
            title="Master Trash Bin Is Empty"
            message="Deleted Bhajans, PDF books, music tracks, posters, setlists, and categories will appear here for safe recovery."
          />
        }
        renderItem={({ item }) => (
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={[styles.badge, { backgroundColor: `${colors.danger}15` }]}>
                <Ionicons name="trash-outline" size={20} color={colors.danger} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800' }}>
                  {item.moduleLabel.toUpperCase()}
                </Text>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15, fontFamily: gujaratiFontBold }}>
                  {item.title}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  {item.subtitle} • Deleted {formatRelativeDate(item.deletedAt)}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <PrimaryButton
                title="Restore"
                icon="refresh"
                variant="outline"
                disabled={busyId === item.id}
                onPress={() => handleRestore(item)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Delete Forever"
                icon="close-circle-outline"
                variant="danger"
                disabled={busyId === item.id}
                onPress={() => handlePermanentDelete(item)}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

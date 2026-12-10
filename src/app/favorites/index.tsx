import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { AppHeader, Card, Chip, EmptyState, PrimaryButton } from '@/components/ui';
import { favoriteRepo } from '@/db/repositories/favoriteRepo';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Favorite, FavoriteGroup } from '@/types/models';
import { confirmMoveToTrash } from '@/utils/confirmDialog';
import { safeJsonParse } from '@/utils/format';

export default function FavoritesScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const [groups, setGroups] = useState<FavoriteGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | undefined>(undefined);
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [addingGroup, setAddingGroup] = useState(false);

  const load = useCallback(async () => {
    const [grps, favs] = await Promise.all([
      favoriteRepo.listGroups(),
      favoriteRepo.listFavorites(selectedGroupId),
    ]);
    setGroups(grps);
    setFavorites(favs);
  }, [selectedGroupId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    await favoriteRepo.createGroup(newGroupName.trim());
    setNewGroupName('');
    setAddingGroup(false);
    load();
  };

  const openFavorite = (fav: Favorite) => {
    if (fav.targetType === 'bhajan') {
      router.push(`/bhajan/${fav.targetId}` as never);
    } else if (fav.targetType === 'pdf_book') {
      router.push(`/pdf/${fav.targetId}` as never);
    } else if (fav.targetType === 'pdf_page') {
      const meta = safeJsonParse<{ pdfBookId?: string; pageNumber?: number }>(fav.metaJson, {});
      if (meta.pdfBookId) {
        router.push(`/pdf/${meta.pdfBookId}?page=${meta.pageNumber ?? 1}` as never);
      }
    } else if (fav.targetType === 'performance_list') {
      router.push(`/performance/${fav.targetId}` as never);
    } else if (fav.targetType === 'raag') {
      router.push(`/raag/${fav.targetId}` as never);
    } else if (fav.targetType === 'music_track') {
      router.push('/music');
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="Favorites & Collections"
        subtitle="Custom smart favorite groups"
        showBack
        rightAction={
          <Pressable
            onPress={() => setAddingGroup((v) => !v)}
            style={{ backgroundColor: colors.primary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>+ Group</Text>
          </Pressable>
        }
      />

      {addingGroup ? (
        <View style={{ padding: 14, gap: 8 }}>
          <TextInput
            value={newGroupName}
            onChangeText={setNewGroupName}
            placeholder="Group Name (e.g. Navratri Garba)"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
          />
          <PrimaryButton title="Create Favorite Group" onPress={handleCreateGroup} />
        </View>
      ) : null}

      <View style={{ paddingVertical: 10, paddingHorizontal: 14 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chip label="All Favorites" selected={!selectedGroupId} onPress={() => setSelectedGroupId(undefined)} />
          {groups.map((g) => (
            <Chip
              key={g.id}
              label={g.name}
              selected={selectedGroupId === g.id}
              color={g.color}
              onPress={() => setSelectedGroupId(g.id)}
            />
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={favorites}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 40 }}
        ListEmptyComponent={
          <EmptyState
            icon="heart-outline"
            title="No Favorites in This Group"
            message="Tap the heart icon on any Bhajan, PDF page, Raag, Track, or Performance List to collect it here."
          />
        }
        renderItem={({ item }) => (
          <Card onPress={() => openFavorite(item)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name="heart" size={20} color="#E11D48" />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15, fontFamily: gujaratiFontBold }}>
                  {item.titleSnapshot}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {item.targetType.replace('_', ' ').toUpperCase()}
                  {item.subtitleSnapshot ? ` • ${item.subtitleSnapshot}` : ''}
                </Text>
              </View>
              <Pressable
                onPress={async () => {
                  const ok = await confirmMoveToTrash(item.titleSnapshot);
                  if (!ok) return;
                  await favoriteRepo.removeFavorite(item.id);
                  load();
                }}
              >
                <Ionicons name="close-circle-outline" size={20} color={colors.textMuted} />
              </Pressable>
            </View>
          </Card>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 10, padding: 11, fontSize: 15 },
});

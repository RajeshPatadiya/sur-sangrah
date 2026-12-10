import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { AiSuggestionsStrip } from '@/components/AiSuggestionsStrip';
import { MusicLinkButton } from '@/components/MusicLinkButton';
import { OwnerBadge } from '@/components/OwnerBadge';
import { AppHeader, Card, Chip, EmptyState, SearchInput } from '@/components/ui';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { useAppStore } from '@/stores/useAppStore';
import {
  canPerformCapability,
  hasModuleAccess,
  isCategoryAccessible,
  useAuthStore,
} from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Bhajan, Category } from '@/types/models';

export default function LibraryScreen() {
  const { colors, gujaratiFontBold, gujaratiFontRegular } = useTheme();
  const params = useLocalSearchParams<{ type?: string }>();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const cloudUser = useAuthStore((s) => s.user);
  const perms = useAuthStore((s) => s.effectivePermissions);

  const [search, setSearch] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<string | null>(null);
  const [favOnly, setFavOnly] = useState(false);
  const [entryFilterOverride, setEntryFilterOverride] = useState<'all' | 'bhajan_santvani' | 'song' | null>(null);
  const [items, setItems] = useState<Bhajan[]>([]);

  const activeEntryFilter: 'all' | 'bhajan_santvani' | 'song' =
    entryFilterOverride !== null
      ? entryFilterOverride
      : params.type === 'song'
        ? 'song'
        : params.type === 'santvani'
          ? 'bhajan_santvani'
          : 'all';

  const loadData = useCallback(async () => {
    const [cats, bhajans] = await Promise.all([
      categoryRepo.listCategories('bhajan'),
      bhajanRepo.list({
        categoryId: selectedCatId,
        entryType: activeEntryFilter === 'song' ? 'song' : undefined,
        favoritesOnly: favOnly,
        search,
      }),
    ]);
    const filteredEntry =
      activeEntryFilter === 'bhajan_santvani'
        ? bhajans.filter((b) => b.entryType === 'bhajan' || b.entryType === 'santvani')
        : bhajans;
    setCategories(cats.filter((c) => isCategoryAccessible(cloudUser, perms, c.id)));
    setItems(filteredEntry.filter((b) => isCategoryAccessible(cloudUser, perms, b.categoryId)));
  }, [selectedCatId, favOnly, search, activeEntryFilter, cloudUser, perms]);

  const canCreateEdit = canPerformCapability(cloudUser, perms, 'canCreateEdit');
  const canCategories = hasModuleAccess(cloudUser, perms, 'categories');

  useEffect(() => {
    void Promise.resolve().then(loadData);
  }, [loadData, dataRevision]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader
        title={activeEntryFilter === 'song' ? 'Songs Library (Hindi Lyrics)' : 'Bhajan & Santvani Library'}
        subtitle={`${items.length} compositions • Offline ready`}
        rightAction={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {canCategories ? (
              <Pressable
                onPress={() => router.push('/categories')}
                style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
                accessibilityLabel="Manage Categories"
              >
                <Ionicons name="pricetags-outline" size={18} color={colors.text} />
              </Pressable>
            ) : null}
            {canCreateEdit ? (
              <Pressable
                onPress={() => router.push('/bhajan/edit')}
                style={[styles.hdrBtn, { backgroundColor: colors.primary }]}
                accessibilityLabel="Add Bhajan"
              >
                <Ionicons name="add" size={22} color="#FFFFFF" />
              </Pressable>
            ) : null}
          </View>
        }
      />

      <View style={styles.controls}>
        <SearchInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search Gujarati, Hindi, Raag, Poet, Lyrics..."
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
          <Chip label="All" selected={!selectedCatId && !favOnly && activeEntryFilter === 'all'} onPress={() => { setSelectedCatId(null); setFavOnly(false); setEntryFilterOverride('all'); }} />
          <Chip label="Bhajan / Santvani" selected={activeEntryFilter === 'bhajan_santvani'} onPress={() => setEntryFilterOverride(activeEntryFilter === 'bhajan_santvani' ? 'all' : 'bhajan_santvani')} color="#D97706" />
          <Chip label="Hindi Songs" selected={activeEntryFilter === 'song'} onPress={() => setEntryFilterOverride(activeEntryFilter === 'song' ? 'all' : 'song')} color="#E11D48" />
          <Chip label="Favorites" selected={favOnly} onPress={() => setFavOnly((v) => !v)} color="#E11D48" />
          {categories.map((cat) => (
            <Chip
              key={cat.id}
              label={cat.gujaratiName || cat.name}
              selected={selectedCatId === cat.id}
              color={cat.color}
              onPress={() => setSelectedCatId((prev) => (prev === cat.id ? null : cat.id))}
            />
          ))}
        </ScrollView>

        <View style={styles.subLinks}>
          <Pressable onPress={() => router.push('/pdf')} style={[styles.subLinkPill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="document-text" size={16} color={colors.saffron} />
            <Text style={{ color: colors.text, fontWeight: '600', fontSize: 12 }}>PDF Books</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/music')} style={[styles.subLinkPill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="disc" size={16} color={colors.primary} />
            <Text style={{ color: colors.text, fontWeight: '600', fontSize: 12 }}>Master Music</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/favorites')} style={[styles.subLinkPill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="heart" size={16} color="#E11D48" />
            <Text style={{ color: colors.text, fontWeight: '600', fontSize: 12 }}>Collections</Text>
          </Pressable>
        </View>
      </View>

      <View style={{ paddingHorizontal: 14 }}>
        <AiSuggestionsStrip module="bhajan_library" compact />
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 32 }}
        ListEmptyComponent={
          <EmptyState
            icon="musical-notes-outline"
            title="No Bhajans or Songs Found"
            message="Create a new Bhajan, Santvani, Garba, or Gazal — works seamlessly offline and syncs to Google Drive."
            actionTitle="+ Add Bhajan"
            onAction={() => router.push('/bhajan/edit')}
          />
        }
        renderItem={({ item }) => (
          <Card onPress={() => router.push(`/bhajan/${item.id}` as never)}>
            <View style={styles.cardRow}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text numberOfLines={1} style={[styles.title, { color: colors.text, fontFamily: gujaratiFontBold }]}>
                    {item.title}
                  </Text>
                  {item.isFavorite ? <Ionicons name="heart" size={15} color="#E11D48" /> : null}
                </View>
                {item.alternateTitle ? (
                  <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12 }}>
                    {item.alternateTitle}
                  </Text>
                ) : null}
                <Text numberOfLines={2} style={[styles.preview, { color: colors.textMuted, fontFamily: gujaratiFontRegular }]}>
                  {item.gujaratiLyrics || item.hindiLyrics || item.otherLyrics || 'No lyrics added yet'}
                </Text>
                <View style={styles.metaRow}>
                  <OwnerBadge ownerUserId={item.ownerUserId} compact />
                  {item.raagName ? (
                    <View style={[styles.tag, { backgroundColor: colors.badgeBg }]}>
                      <Text style={{ color: colors.badgeText, fontSize: 11, fontWeight: '700' }}>
                        Raag {item.raagName}
                      </Text>
                    </View>
                  ) : null}
                  {item.scaleSur ? (
                    <View style={[styles.tag, { backgroundColor: colors.surfaceMuted }]}>
                      <Text style={{ color: colors.textSecondary, fontSize: 11 }}>{item.scaleSur}</Text>
                    </View>
                  ) : null}
                  {item.taal ? (
                    <View style={[styles.tag, { backgroundColor: colors.surfaceMuted }]}>
                      <Text style={{ color: colors.textSecondary, fontSize: 11 }}>{item.taal}</Text>
                    </View>
                  ) : null}
                </View>
              </View>

              {/* Music Link Icon: Active plays track; Gray prompts Master Music Library selection */}
              <MusicLinkButton
                bhajanId={item.id}
                musicTrackId={item.musicTrackId}
                onAssigned={loadData}
              />
            </View>
          </Card>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hdrBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  controls: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 },
  subLinks: { flexDirection: 'row', gap: 8, marginTop: 10 },
  subLinkPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 16, fontWeight: '700', flex: 1 },
  preview: { fontSize: 13, marginTop: 4, lineHeight: 18 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
});

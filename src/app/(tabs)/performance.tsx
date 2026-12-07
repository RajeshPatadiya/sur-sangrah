import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { AppHeader, Card, Chip, EmptyState, PrimaryButton, SearchInput } from '@/components/ui';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { PerformanceList } from '@/types/models';

const LIST_CATEGORIES = [
  'All',
  'આજનો કાર્યક્રમ',
  'સંતવાણી કાર્યક્રમ',
  'રામાપીર ભજન',
  'સાંજનો સત્સંગ',
  'પ્રભાતિયા',
  'ભજન સંધ્યા',
  'Special Event',
];

const COVER_COLORS = ['#EA580C', '#D97706', '#4338CA', '#0F766E', '#DC2626', '#7C3AED'];

export default function PerformanceListsScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [lists, setLists] = useState<PerformanceList[]>([]);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [showArchived, setShowArchived] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newCat, setNewCat] = useState('આજનો કાર્યક્રમ');
  const [newVenue, setNewVenue] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newColor, setNewColor] = useState('#EA580C');

  const load = useCallback(async () => {
    const all = await performanceRepo.listLists({ includeArchived: showArchived, search });
    setLists(catFilter === 'All' ? all : all.filter((l) => l.categoryName === catFilter));
  }, [showArchived, search, catFilter]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  const handleCreate = async () => {
    if (!newTitle.trim()) return;
    const created = await performanceRepo.createList({
      title: newTitle.trim(),
      categoryName: newCat,
      venue: newVenue.trim(),
      description: newDesc.trim(),
      coverColor: newColor,
    });
    setModalVisible(false);
    setNewTitle('');
    setNewVenue('');
    setNewDesc('');
    bumpRevision();
    router.push(`/performance/${created.id}` as never);
  };

  const handleActions = (list: PerformanceList) => {
    Alert.alert(list.title, 'Manage Performance List', [
      { text: 'Open List', onPress: () => router.push(`/performance/${list.id}` as never) },
      { text: 'Launch Stage Mode', onPress: () => router.push(`/performance/live/${list.id}` as never) },
      {
        text: 'Duplicate List',
        onPress: async () => {
          await performanceRepo.duplicateList(list.id);
          bumpRevision();
        },
      },
      {
        text: list.isArchived ? 'Unarchive' : 'Archive',
        onPress: async () => {
          await performanceRepo.updateList(list.id, { isArchived: !list.isArchived });
          bumpRevision();
        },
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          Alert.alert('Delete List?', `Delete "${list.title}"?`, [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                await performanceRepo.softDeleteList(list.id);
                bumpRevision();
              },
            },
          ]);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader
        title="Performance Lists"
        subtitle="Live Stage Programs & Setlists"
        rightAction={
          <Pressable
            onPress={() => setModalVisible(true)}
            style={[styles.addBtn, { backgroundColor: colors.primary }]}
          >
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </Pressable>
        }
      />

      <View style={{ padding: 14, gap: 10 }}>
        <SearchInput value={search} onChangeText={setSearch} placeholder="Search programs, venues..." />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {LIST_CATEGORIES.map((c) => (
            <Chip key={c} label={c} selected={catFilter === c} onPress={() => setCatFilter(c)} />
          ))}
          <Chip
            label={showArchived ? 'Hide Archived' : 'Show Archived'}
            selected={showArchived}
            color="#64748B"
            onPress={() => setShowArchived((v) => !v)}
          />
        </ScrollView>
      </View>

      <FlatList
        data={lists}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 40 }}
        ListEmptyComponent={
          <EmptyState
            icon="mic-outline"
            title="No Performance Lists Yet"
            message="Create a stage program list and add Bhajans, Santvani, Audio tracks, or exact PDF book pages."
            actionTitle="+ Create Performance List"
            onAction={() => setModalVisible(true)}
          />
        }
        renderItem={({ item }) => (
          <Card onPress={() => router.push(`/performance/${item.id}` as never)}>
            <View style={styles.row}>
              <View style={[styles.coverStripe, { backgroundColor: item.coverColor }]}>
                <Ionicons name="mic" size={20} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[styles.title, { color: colors.text, fontFamily: gujaratiFontBold }]}>
                  {item.title}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  {item.categoryName}
                  {item.venue ? ` • ${item.venue}` : ''} • ~{item.estimatedMinutes} min
                </Text>
              </View>
              <Pressable
                onPress={() => router.push(`/performance/live/${item.id}` as never)}
                style={[styles.stagePill, { backgroundColor: colors.indigo }]}
              >
                <Ionicons name="play" size={14} color={colors.gold} />
                <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>STAGE</Text>
              </Pressable>
              <Pressable onPress={() => handleActions(item)} style={{ padding: 6 }}>
                <Ionicons name="ellipsis-vertical" size={18} color={colors.textMuted} />
              </Pressable>
            </View>
          </Card>
        )}
      />

      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>New Performance List</Text>
            <TextInput
              value={newTitle}
              onChangeText={setNewTitle}
              placeholder="Program Title (e.g. રામાપીર સંતવાણી)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {LIST_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <Chip key={c} label={c} selected={newCat === c} onPress={() => setNewCat(c)} />
              ))}
            </ScrollView>
            <TextInput
              value={newVenue}
              onChangeText={setNewVenue}
              placeholder="Venue / Event Location (Optional)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            />
            <TextInput
              value={newDesc}
              onChangeText={setNewDesc}
              placeholder="Notes / Description"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {COVER_COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setNewColor(c)}
                  style={[
                    styles.colorCircle,
                    { backgroundColor: c, borderWidth: newColor === c ? 3 : 0, borderColor: colors.text },
                  ]}
                />
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setModalVisible(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Create List" onPress={handleCreate} style={{ flex: 1.3 }} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  addBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  coverStripe: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15, fontWeight: '700' },
  stagePill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, gap: 12 },
  sheetTitle: { fontSize: 18, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 10, padding: 11, fontSize: 15 },
  colorCircle: { width: 28, height: 28, borderRadius: 14 },
});

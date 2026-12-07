import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { AudioPickerModal } from '@/components/AudioPickerModal';
import { AppHeader, Card, EmptyState, LoadingView, PrimaryButton } from '@/components/ui';
import { activityRepo } from '@/db/repositories/activityRepo';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { audioPlayerService } from '@/services/audioPlayerService';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Bhajan, MusicTrack, PDFBook, PerformanceList, PerformanceListItem } from '@/types/models';

export default function PerformanceListDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [list, setList] = useState<PerformanceList | null>(null);
  const [items, setItems] = useState<PerformanceListItem[]>([]);
  const [addModal, setAddModal] = useState(false);
  const [bhajans, setBhajans] = useState<Bhajan[]>([]);
  const [books, setBooks] = useState<PDFBook[]>([]);
  const [noteTitle, setNoteTitle] = useState('');
  const [pdfPagePick, setPdfPagePick] = useState<{ book: PDFBook; page: string; customTitle: string } | null>(null);
  const [audioPickerForItem, setAudioPickerForItem] = useState<PerformanceListItem | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    const [pl, its] = await Promise.all([
      performanceRepo.getListById(id),
      performanceRepo.listItems(id),
    ]);
    setList(pl);
    setItems(its);
    if (pl) {
      await activityRepo.log({
        eventType: 'performance_open',
        recordId: pl.id,
        recordTitle: pl.title,
      });
    }
  }, [id]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  const openAddModal = async () => {
    const [bList, pBooks] = await Promise.all([bhajanRepo.list({ limit: 100 }), pdfRepo.listBooks()]);
    setBhajans(bList);
    setBooks(pBooks);
    setAddModal(true);
  };

  const openItem = async (item: PerformanceListItem) => {
    if (item.itemKind === 'pdf_page' && item.pdfBookId) {
      // Exact PDF Book + Page Restoration (Scenario B!)
      router.push(`/pdf/${item.pdfBookId}?page=${item.pdfPageNumber || 1}` as never);
      return;
    }
    if (item.bhajanId) {
      router.push(`/bhajan/${item.bhajanId}` as never);
      return;
    }
    if (item.musicTrackId) {
      const track = await musicRepo.getTrackById(item.musicTrackId);
      if (track) await audioPlayerService.playTrack(track);
      return;
    }
    Alert.alert(item.title, item.notes || item.sourceLabel || 'Stage cue');
  };

  const moveItem = async (index: number, delta: -1 | 1) => {
    if (!list) return;
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setItems(copy);
    await performanceRepo.reorderItems(list.id, copy.map((i) => i.id));
    bumpRevision();
  };

  const handleShareList = async () => {
    if (!list) return;
    const lines = items.map(
      (it, idx) =>
        `${idx + 1}. ${it.title} (${it.categoryName || it.itemKind})${it.raagName ? ` — Raag ${it.raagName}` : ''}${it.pdfPageNumber ? ` [PDF p.${it.pdfPageNumber}]` : ''}`
    );
    await Share.share({
      title: list.title,
      message: `${list.title}\n${list.venue ? `Venue: ${list.venue}\n` : ''}\n${lines.join('\n')}`,
    });
  };

  if (!list) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <AppHeader title="Performance List" showBack />
        <LoadingView />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader
        title={list.title}
        subtitle={`${items.length} items • ~${list.estimatedMinutes} min`}
        showBack
        rightAction={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={handleShareList} style={{ padding: 6 }}>
              <Ionicons name="share-outline" size={20} color={colors.text} />
            </Pressable>
            <Pressable
              onPress={() => router.push(`/performance/live/${list.id}` as never)}
              style={[styles.stageBtn, { backgroundColor: colors.indigo }]}
            >
              <Ionicons name="mic" size={16} color={colors.gold} />
              <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>LIVE STAGE</Text>
            </Pressable>
          </View>
        }
      />

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 14, paddingBottom: 100 }}
        ListEmptyComponent={
          <EmptyState
            icon="list-outline"
            title="Setlist Is Empty"
            message="Add Bhajans, Santvani, PDF Book pages, Audio tracks, or Intermission notes."
            actionTitle="+ Add Stage Item"
            onAction={openAddModal}
          />
        }
        renderItem={({ item, index }) => (
          <Card onPress={() => openItem(item)}>
            <View style={styles.itemRow}>
              <View style={[styles.seqBadge, { backgroundColor: colors.indigo }]}>
                <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{index + 1}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[styles.itemTitle, { color: colors.text, fontFamily: gujaratiFontBold }]}>
                  {item.title}
                </Text>
                <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  {item.categoryName || item.itemKind}
                  {item.sourceLabel ? ` • ${item.sourceLabel}` : ''}
                </Text>
                <View style={styles.metaChips}>
                  {item.pdfPageNumber ? (
                    <View style={[styles.chipTag, { backgroundColor: colors.badgeBg }]}>
                      <Text style={{ color: colors.badgeText, fontSize: 11, fontWeight: '700' }}>
                        PDF Page {item.pdfPageNumber}
                      </Text>
                    </View>
                  ) : null}
                  {item.raagName ? (
                    <View style={[styles.chipTag, { backgroundColor: colors.surfaceMuted }]}>
                      <Text style={{ color: colors.textSecondary, fontSize: 11 }}>Raag {item.raagName}</Text>
                    </View>
                  ) : null}
                  {item.scaleSur ? (
                    <View style={[styles.chipTag, { backgroundColor: colors.surfaceMuted }]}>
                      <Text style={{ color: colors.textSecondary, fontSize: 11 }}>{item.scaleSur}</Text>
                    </View>
                  ) : null}
                </View>
              </View>

              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  <Pressable onPress={() => moveItem(index, -1)} style={{ padding: 4 }}>
                    <Ionicons name="chevron-up" size={16} color={colors.textMuted} />
                  </Pressable>
                  <Pressable onPress={() => moveItem(index, 1)} style={{ padding: 4 }}>
                    <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
                  </Pressable>
                </View>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pressable
                    onPress={async () => {
                      if (item.musicTrackId) {
                        const track = await musicRepo.getTrackById(item.musicTrackId);
                        if (track) await audioPlayerService.playTrack(track);
                      } else {
                        setAudioPickerForItem(item);
                      }
                    }}
                  >
                    <Ionicons
                      name={item.musicTrackId ? 'musical-notes' : 'musical-notes-outline'}
                      size={18}
                      color={item.musicTrackId ? colors.primary : colors.textMuted}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      Alert.alert('Remove Item', `Remove "${item.title}" from this list?`, [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Remove',
                          style: 'destructive',
                          onPress: async () => {
                            await performanceRepo.removeItem(item.id);
                            bumpRevision();
                          },
                        },
                      ]);
                    }}
                  >
                    <Ionicons name="trash-outline" size={18} color={colors.danger} />
                  </Pressable>
                </View>
              </View>
            </View>
          </Card>
        )}
      />

      <Pressable
        onPress={openAddModal}
        style={[styles.fab, { backgroundColor: colors.primary }]}
        accessibilityLabel="Add item to performance list"
      >
        <Ionicons name="add" size={26} color="#FFFFFF" />
      </Pressable>

      {/* Add Item Modal */}
      <Modal visible={addModal} animationType="slide" onRequestClose={() => setAddModal(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Add to Performance List"
            rightAction={
              <Pressable onPress={() => setAddModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <FlatList
            data={bhajans}
            keyExtractor={(b) => b.id}
            contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
            ListHeaderComponent={
              <View style={{ gap: 10, marginBottom: 16 }}>
                <Card>
                  <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 6 }}>
                    Quick Note / Intermission Marker
                  </Text>
                  <TextInput
                    value={noteTitle}
                    onChangeText={setNoteTitle}
                    placeholder="e.g. Aarti Break / Tea Intermission (10 min)"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                  />
                  <PrimaryButton
                    title="Add Note / Break"
                    style={{ marginTop: 8 }}
                    onPress={async () => {
                      if (!noteTitle.trim()) return;
                      await performanceRepo.addItem({
                        performanceListId: list.id,
                        itemKind: noteTitle.toLowerCase().includes('break') ? 'intermission' : 'custom_note',
                        title: noteTitle.trim(),
                        categoryName: 'Stage Cue',
                        sourceLabel: 'Custom Note',
                      });
                      setNoteTitle('');
                      setAddModal(false);
                      bumpRevision();
                    }}
                  />
                </Card>

                {books.length > 0 ? (
                  <Card>
                    <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 6 }}>
                      Add Exact PDF Page Reference
                    </Text>
                    {books.map((bk) => (
                      <Pressable
                        key={bk.id}
                        onPress={() => setPdfPagePick({ book: bk, page: String(bk.lastOpenedPage || 1), customTitle: `${bk.title} Page` })}
                        style={{ paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}
                      >
                        <Text style={{ color: colors.primary, fontWeight: '700' }}>+ {bk.title}</Text>
                      </Pressable>
                    ))}
                  </Card>
                ) : null}

                <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 12 }}>
                  SELECT FROM BHAJAN & SANTVANI LIBRARY
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <Card
                onPress={async () => {
                  await performanceRepo.addItem({
                    performanceListId: list.id,
                    itemKind: item.entryType,
                    title: item.title,
                    categoryName: item.entryType === 'santvani' ? 'સંતવાણી' : 'ભજન',
                    sourceLabel: item.poetWriter || 'Bhajan Library',
                    bhajanId: item.id,
                    musicTrackId: item.musicTrackId,
                    raagName: item.raagName,
                    prahar: item.prahar,
                    scaleSur: item.scaleSur,
                  });
                  setAddModal(false);
                  bumpRevision();
                }}
              >
                <Text style={{ color: colors.text, fontWeight: '700', fontFamily: gujaratiFontBold }}>{item.title}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {item.raagName || 'Bhajan'} • {item.scaleSur || 'Any Scale'}
                </Text>
              </Card>
            )}
          />
        </SafeAreaView>
      </Modal>

      {/* PDF Page Number Entry Modal */}
      <Modal visible={Boolean(pdfPagePick)} transparent animationType="fade" onRequestClose={() => setPdfPagePick(null)}>
        <View style={styles.backdrop}>
          <View style={[styles.dialog, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>
              {pdfPagePick?.book.title}
            </Text>
            <TextInput
              value={pdfPagePick?.page || ''}
              onChangeText={(v) => setPdfPagePick((p) => (p ? { ...p, page: v } : p))}
              keyboardType="number-pad"
              placeholder="Page number"
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            />
            <TextInput
              value={pdfPagePick?.customTitle || ''}
              onChangeText={(v) => setPdfPagePick((p) => (p ? { ...p, customTitle: v } : p))}
              placeholder="Custom Bhajan Title"
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setPdfPagePick(null)} style={{ flex: 1 }} />
              <PrimaryButton
                title="Add Page"
                onPress={async () => {
                  if (!pdfPagePick) return;
                  await performanceRepo.addPdfPageToPerformanceList({
                    performanceListId: list.id,
                    pdfBookId: pdfPagePick.book.id,
                    cloudFileId: pdfPagePick.book.cloudFileId,
                    pdfTitle: pdfPagePick.book.title,
                    pageNumber: Math.max(1, Number(pdfPagePick.page) || 1),
                    customTitle: pdfPagePick.customTitle.trim() || `${pdfPagePick.book.title} p.${pdfPagePick.page}`,
                    categoryName: 'સંતવાણી',
                  });
                  setPdfPagePick(null);
                  setAddModal(false);
                  bumpRevision();
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Assign Audio to Performance Item */}
      <AudioPickerModal
        visible={Boolean(audioPickerForItem)}
        selectedTrackId={audioPickerForItem?.musicTrackId}
        onClose={() => setAudioPickerForItem(null)}
        onSelectTrack={async (track: MusicTrack) => {
          if (!audioPickerForItem) return;
          await performanceRepo.updateItem(audioPickerForItem.id, { musicTrackId: track.id });
          bumpRevision();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  stageBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  seqBadge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontSize: 15, fontWeight: '700' },
  metaChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  chipTag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 15 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 340, borderRadius: 16, padding: 18, gap: 10 },
});

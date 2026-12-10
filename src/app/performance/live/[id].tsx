import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { LoadingView, PrimaryButton } from '@/components/ui';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { audioPlayerService } from '@/services/audioPlayerService';
import { useTheme } from '@/theme/ThemeProvider';
import type { Bhajan, PerformanceList, PerformanceListItem } from '@/types/models';

export default function LiveStagePerformanceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { gujaratiFontBold, gujaratiFontRegular } = useTheme();

  const [list, setList] = useState<PerformanceList | null>(null);
  const [items, setItems] = useState<PerformanceListItem[]>([]);
  const [index, setIndex] = useState(0);
  const [linkedBhajan, setLinkedBhajan] = useState<Bhajan | null>(null);
  const [keepAwake, setKeepAwake] = useState(true);
  const [stageLocked, setStageLocked] = useState(true);
  const [fontSize, setFontSize] = useState(24);

  useEffect(() => {
    if (!id) return;
    Promise.all([performanceRepo.getListById(id), performanceRepo.listItems(id)]).then(([pl, its]) => {
      setList(pl);
      setItems(its);
    });
  }, [id]);

  useEffect(() => {
    if (keepAwake) {
      activateKeepAwakeAsync('stage-mode').catch(() => undefined);
      return () => {
        deactivateKeepAwake('stage-mode');
      };
    }
  }, [keepAwake]);

  const currentItem = items[index] ?? null;

  useEffect(() => {
    if (!currentItem?.bhajanId) return;
    let active = true;
    bhajanRepo.getById(currentItem.bhajanId).then((b) => {
      if (active) setLinkedBhajan(b);
    });
    return () => {
      active = false;
    };
  }, [currentItem?.bhajanId]);

  const activeBhajan =
    currentItem?.bhajanId && linkedBhajan?.id === currentItem.bhajanId ? linkedBhajan : null;

  if (!list) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#09090B' }}>
        <LoadingView label="Entering Stage Mode..." />
      </SafeAreaView>
    );
  }

  const playCurrentAudio = async () => {
    const trackId = currentItem?.musicTrackId || activeBhajan?.musicTrackId;
    if (!trackId) return;
    const track = await musicRepo.getTrackById(trackId);
    if (track) await audioPlayerService.playTrack(track);
  };

  return (
    <SafeAreaView style={styles.stageBg} edges={['top', 'bottom']}>
      {/* Minimal Stage Header */}
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.pillBtn}>
          <Ionicons name="arrow-back" size={18} color="#FFFFFF" />
          <Text style={styles.pillText}>Exit Stage</Text>
        </Pressable>

        <Text style={styles.counter}>
          {items.length > 0 ? `${index + 1} / ${items.length}` : '0 / 0'}
        </Text>

        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pressable
            onPress={() => setKeepAwake((v) => !v)}
            style={[styles.iconCircle, { backgroundColor: keepAwake ? '#F59E0B' : '#1E293B' }]}
            accessibilityLabel="Keep screen awake"
          >
            <Ionicons name="sunny" size={16} color={keepAwake ? '#09090B' : '#94A3B8'} />
          </Pressable>
          <Pressable
            onPress={() => setStageLocked((v) => !v)}
            style={[styles.iconCircle, { backgroundColor: stageLocked ? '#059669' : '#1E293B' }]}
            accessibilityLabel="Stage safety lock"
          >
            <Ionicons name={stageLocked ? 'lock-closed' : 'lock-open'} size={16} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {currentItem ? (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.listLabel}>
            {list.title} • {currentItem.categoryName || currentItem.itemKind.toUpperCase()}
          </Text>
          <Text style={[styles.itemTitle, { fontFamily: gujaratiFontBold }]}>
            {currentItem.title}
          </Text>

          <View style={styles.badgeRow}>
            {currentItem.raagName ? <Text style={styles.stageBadge}>Raag: {currentItem.raagName}</Text> : null}
            {currentItem.scaleSur ? <Text style={styles.stageBadge}>Sur: {currentItem.scaleSur}</Text> : null}
            {currentItem.pdfPageNumber ? (
              <Text style={[styles.stageBadge, { backgroundColor: '#7C2D12' }]}>
                PDF Page {currentItem.pdfPageNumber}
              </Text>
            ) : null}
          </View>

          <View style={styles.quickActionRow}>
            {(currentItem.musicTrackId || activeBhajan?.musicTrackId) ? (
              <PrimaryButton title="Play Linked Music" icon="musical-notes" onPress={playCurrentAudio} style={{ flex: 1 }} />
            ) : null}
            {currentItem.pdfBookId ? (
              <PrimaryButton
                title={`Open PDF Page ${currentItem.pdfPageNumber || 1}`}
                icon="document-text"
                variant="secondary"
                onPress={() =>
                  router.push(`/pdf/${currentItem.pdfBookId}?page=${currentItem.pdfPageNumber || 1}` as never)
                }
                style={{ flex: 1 }}
              />
            ) : null}
          </View>

          {currentItem.notes ? (
            <View style={styles.notesBox}>
              <Text style={styles.notesText}>Cue: {currentItem.notes}</Text>
            </View>
          ) : null}

          {activeBhajan ? (
            <View style={{ marginTop: 18 }}>
              <View style={styles.fontCtrl}>
                <Pressable onPress={() => setFontSize((f) => Math.max(18, f - 2))} style={styles.fontBtn}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>A-</Text>
                </Pressable>
                <Pressable onPress={() => setFontSize((f) => Math.min(40, f + 2))} style={styles.fontBtn}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>A+</Text>
                </Pressable>
              </View>
              {activeBhajan.saakhiDoha ? (
                <View
                  style={{
                    marginBottom: 14,
                    padding: 12,
                    borderRadius: 12,
                    backgroundColor: 'rgba(245, 158, 11, 0.14)',
                    borderLeftWidth: 3,
                    borderLeftColor: '#F59E0B',
                  }}
                >
                  <Text style={{ color: '#FCD34D', fontSize: 11, fontWeight: '800', marginBottom: 4 }}>
                    SAAKHI / DOHA
                  </Text>
                  <Text
                    style={{
                      color: '#FEF3C7',
                      fontSize: Math.max(16, fontSize - 2),
                      lineHeight: Math.round(Math.max(16, fontSize - 2) * 1.55),
                      fontFamily: gujaratiFontRegular,
                      fontStyle: 'italic',
                    }}
                  >
                    {activeBhajan.saakhiDoha}
                  </Text>
                </View>
              ) : null}
              <Text
                style={[
                  styles.lyrics,
                  { fontSize, lineHeight: fontSize * 1.65, fontFamily: gujaratiFontRegular },
                ]}
              >
                {activeBhajan.gujaratiLyrics || activeBhajan.hindiLyrics || activeBhajan.otherLyrics}
              </Text>
            </View>
          ) : null}
        </ScrollView>
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#94A3B8', fontSize: 16 }}>No items in this Performance List.</Text>
        </View>
      )}

      {/* Large One-Handed Stage Prev / Next Controls */}
      <View style={styles.footerNav}>
        <Pressable
          disabled={index === 0}
          onPress={() => setIndex((i) => Math.max(0, i - 1))}
          style={[styles.navBtn, { opacity: index === 0 ? 0.35 : 1 }]}
        >
          <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
          <Text style={styles.navBtnText}>Previous</Text>
        </Pressable>

        <Pressable
          disabled={index >= items.length - 1}
          onPress={() => setIndex((i) => Math.min(items.length - 1, i + 1))}
          style={[styles.navBtn, { backgroundColor: '#F59E0B', opacity: index >= items.length - 1 ? 0.35 : 1 }]}
        >
          <Text style={[styles.navBtnText, { color: '#09090B' }]}>Next Item</Text>
          <Ionicons name="chevron-forward" size={26} color="#09090B" />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  stageBg: { flex: 1, backgroundColor: '#09090B' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  pillBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#1E293B', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18 },
  pillText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  counter: { color: '#FCD34D', fontWeight: '800', fontSize: 16 },
  iconCircle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 20, paddingBottom: 40 },
  listLabel: { color: '#F59E0B', fontSize: 12, fontWeight: '800', letterSpacing: 0.6, marginBottom: 6 },
  itemTitle: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', lineHeight: 36 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  stageBadge: {
    color: '#FDE68A',
    backgroundColor: '#1E1B4B',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    fontWeight: '700',
    fontSize: 13,
  },
  quickActionRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  notesBox: { marginTop: 14, backgroundColor: '#18181B', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#27272A' },
  notesText: { color: '#FBBF24', fontSize: 15, fontWeight: '600' },
  fontCtrl: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end', marginBottom: 8 },
  fontBtn: { backgroundColor: '#1E293B', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  lyrics: { color: '#F8FAFC' },
  footerNav: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  navBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    paddingVertical: 15,
    borderRadius: 14,
  },
  navBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
});

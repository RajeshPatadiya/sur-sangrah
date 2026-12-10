import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { router, useLocalSearchParams } from 'expo-router';
import { saveDocumentFile } from '@/utils/platformFile';
import { AddToPerformanceModal } from '@/components/AddToPerformanceModal';
import { MusicLinkButton } from '@/components/MusicLinkButton';
import { OwnerBadge } from '@/components/OwnerBadge';
import { canUserDeleteRecord, canUserModifyRecord } from '@/services/planEntitlements';
import { AppHeader, Card, Chip, LoadingView } from '@/components/ui';
import { activityRepo } from '@/db/repositories/activityRepo';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { favoriteRepo } from '@/db/repositories/favoriteRepo';
import { SEED_IDS } from '@/db/seed';
import { useAppStore } from '@/stores/useAppStore';
import { canPerformCapability, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Bhajan } from '@/types/models';
import { confirmMoveToTrash } from '@/utils/confirmDialog';
import { safeJsonParse } from '@/utils/format';

type ReaderTheme = 'app' | 'light' | 'dark' | 'parchment';

export default function BhajanReaderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, gujaratiFontBold, gujaratiFontRegular } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const cloudUser = useAuthStore((s) => s.user);
  const effectivePerms = useAuthStore((s) => s.effectivePermissions);
  const canCreateEdit = canPerformCapability(cloudUser, effectivePerms, 'canCreateEdit');
  const canDelete = canPerformCapability(cloudUser, effectivePerms, 'canDelete');
  const canExport = canPerformCapability(cloudUser, effectivePerms, 'canExport');

  const [bhajan, setBhajan] = useState<Bhajan | null>(null);
  const [fontSize, setFontSize] = useState(20);
  const [lineHeightMult, setLineHeightMult] = useState(1.65);
  const [readerTheme, setReaderTheme] = useState<ReaderTheme>('app');
  const [fullscreen, setFullscreen] = useState(false);
  const [liveMode, setLiveMode] = useState(false);
  const [autoScroll, setAutoScroll] = useState(false);
  const [scrollSpeed, setScrollSpeed] = useState(1); // 1, 2, 3
  const [perfModalVisible, setPerfModalVisible] = useState(false);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollOffsetRef = useRef(0);

  const load = useCallback(async () => {
    if (!id) return;
    const item = await bhajanRepo.getById(id);
    setBhajan(item);
    if (item) {
      await activityRepo.log({
        eventType: item.entryType === 'song' ? 'song_open' : 'bhajan_open',
        recordId: item.id,
        recordTitle: item.title,
      });
    }
  }, [id]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  useEffect(() => {
    if (liveMode || fullscreen) {
      activateKeepAwakeAsync('bhajan-reader').catch(() => undefined);
      return () => {
        deactivateKeepAwake('bhajan-reader');
      };
    }
  }, [liveMode, fullscreen]);

  useEffect(() => {
    if (!autoScroll) return;
    const timer = setInterval(() => {
      scrollOffsetRef.current += scrollSpeed * 1.4;
      scrollRef.current?.scrollTo({ y: scrollOffsetRef.current, animated: false });
    }, 50);
    return () => clearInterval(timer);
  }, [autoScroll, scrollSpeed]);

  if (!bhajan) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <AppHeader title="Lyrics Reader" showBack />
        <LoadingView label="Loading composition..." />
      </SafeAreaView>
    );
  }

  const themeBg =
    readerTheme === 'dark'
      ? '#09090B'
      : readerTheme === 'light'
        ? '#FFFFFF'
        : readerTheme === 'parchment'
          ? '#FDF6E3'
          : colors.background;

  const themeFg =
    readerTheme === 'dark'
      ? '#F8FAFC'
      : readerTheme === 'light' || readerTheme === 'parchment'
        ? '#1E1B4B'
        : colors.text;

  const visibleFields = safeJsonParse<string[]>(settings?.bhajanVisibleFieldsJson, [
    'poetWriter',
    'raagName',
    'prahar',
    'scaleSur',
    'taal',
  ]);

  const handleToggleFavorite = async () => {
    const updated = await bhajanRepo.toggleFavorite(bhajan.id);
    if (updated) {
      setBhajan(updated);
      if (updated.isFavorite) {
        await favoriteRepo.addToGroup({
          groupId:
            updated.entryType === 'santvani'
              ? SEED_IDS.favGroupSantvani
              : SEED_IDS.favGroupBhajans,
          targetType: 'bhajan',
          targetId: updated.id,
          title: updated.title,
          subtitle: `${updated.poetWriter || 'Traditional'} • ${updated.raagName || ''}`,
        });
      }
      bumpRevision();
    }
  };

  const handleShare = async () => {
    const lyrics = [bhajan.gujaratiLyrics, bhajan.hindiLyrics, bhajan.otherLyrics]
      .filter(Boolean)
      .join('\n\n');
    await Share.share({
      title: bhajan.title,
      message: `${bhajan.title}\n${bhajan.poetWriter ? `— ${bhajan.poetWriter}\n` : ''}\n${lyrics}`,
    });
  };

  const handleExportPdf = async () => {
    const lyrics = [bhajan.gujaratiLyrics, bhajan.hindiLyrics, bhajan.otherLyrics]
      .filter(Boolean)
      .join('\n\n')
      .replace(/\n/g, '<br/>');
    const html = `<html><head><meta charset="utf-8"/></head><body style="font-family:sans-serif;padding:28px;"><h1>${bhajan.title}</h1><p>${bhajan.poetWriter || ''} ${bhajan.raagName ? `• Raag ${bhajan.raagName}` : ''}</p><hr/><div style="font-size:18px;line-height:1.8;">${lyrics}</div></body></html>`;
    const file = await Print.printToFileAsync({ html });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri);
    }
  };

  const handleExportTxt = async () => {
    const lyrics = [bhajan.gujaratiLyrics, bhajan.hindiLyrics, bhajan.otherLyrics].filter(Boolean).join('\n\n');
    const txtContent = `${bhajan.title}\nRaag: ${bhajan.raagName}\nScale: ${bhajan.scaleSur}\n\n${lyrics}`;
    const { uri } = await saveDocumentFile('exports', `${bhajan.id}.txt`, txtContent, 'text/plain');
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri);
    }
  };

  const handleDelete = async () => {
    const ok = await confirmMoveToTrash(bhajan.title);
    if (!ok) return;
    await bhajanRepo.softDelete(bhajan.id);
    bumpRevision();
    router.back();
  };

  const canModifyThis = bhajan ? canUserModifyRecord(cloudUser, bhajan.ownerUserId, effectivePerms) : canCreateEdit;
  const canDeleteThis = bhajan ? canUserDeleteRecord(cloudUser, bhajan.ownerUserId, effectivePerms) : canDelete;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeBg }} edges={['top', 'bottom']}>
      {!fullscreen && !liveMode ? (
        <AppHeader
          title={bhajan.title}
          subtitle={bhajan.poetWriter || bhajan.raagName || 'Lyrics Reader'}
          showBack
          rightAction={
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <OwnerBadge ownerUserId={bhajan.ownerUserId} compact />
              <MusicLinkButton bhajanId={bhajan.id} musicTrackId={bhajan.musicTrackId} onAssigned={load} />
              <Pressable onPress={handleToggleFavorite} style={{ padding: 6 }}>
                <Ionicons
                  name={bhajan.isFavorite ? 'heart' : 'heart-outline'}
                  size={22}
                  color={bhajan.isFavorite ? '#E11D48' : colors.text}
                />
              </Pressable>
              {canModifyThis ? (
                <Pressable
                  onPress={() => router.push(`/bhajan/edit?id=${bhajan.id}` as never)}
                  style={{ padding: 6 }}
                >
                  <Ionicons name="create-outline" size={21} color={colors.text} />
                </Pressable>
              ) : null}
              {canDeleteThis ? (
                <Pressable
                  onPress={handleDelete}
                  style={{ padding: 6 }}
                  accessibilityLabel="Move Bhajan to Trash"
                >
                  <Ionicons name="trash-outline" size={20} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>
          }
        />
      ) : (
        <View style={styles.liveTopBar}>
          <Pressable
            onPress={() => {
              setFullscreen(false);
              setLiveMode(false);
            }}
            style={styles.exitPill}
          >
            <Ionicons name="contract" size={16} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>Exit Stage View</Text>
          </Pressable>
          <MusicLinkButton bhajanId={bhajan.id} musicTrackId={bhajan.musicTrackId} onAssigned={load} />
        </View>
      )}

      {/* Reader Controls Toolbar */}
      {!liveMode ? (
        <View style={[styles.toolbar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center', gap: 6 }}>
            <Pressable onPress={() => setFontSize((s) => Math.max(14, s - 2))} style={[styles.toolBtn, { backgroundColor: colors.surfaceMuted }]}>
              <Text style={{ color: colors.text, fontWeight: '800' }}>A-</Text>
            </Pressable>
            <Pressable onPress={() => setFontSize((s) => Math.min(36, s + 2))} style={[styles.toolBtn, { backgroundColor: colors.surfaceMuted }]}>
              <Text style={{ color: colors.text, fontWeight: '800' }}>A+</Text>
            </Pressable>
            <Pressable
              onPress={() => setLineHeightMult((m) => (m >= 2.0 ? 1.45 : Number((m + 0.2).toFixed(2))))}
              style={[styles.toolBtn, { backgroundColor: colors.surfaceMuted }]}
            >
              <Ionicons name="reorder-three" size={18} color={colors.text} />
            </Pressable>
            <Chip
              label={autoScroll ? `Scroll ${scrollSpeed}x` : 'Auto-Scroll'}
              selected={autoScroll}
              onPress={() => setAutoScroll((v) => !v)}
            />
            {autoScroll ? (
              <Chip
                label="Speed"
                onPress={() => setScrollSpeed((s) => (s >= 3 ? 1 : s + 1))}
              />
            ) : null}
            <Chip
              label="Stage Mode"
              selected={liveMode}
              color="#4338CA"
              onPress={() => {
                setLiveMode(true);
                setFontSize((f) => Math.max(f, 24));
              }}
            />
            <Chip label="Fullscreen" selected={fullscreen} onPress={() => setFullscreen((v) => !v)} />
            {(['app', 'light', 'dark', 'parchment'] as ReaderTheme[]).map((t) => (
              <Chip key={t} label={t} selected={readerTheme === t} onPress={() => setReaderTheme(t)} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        onScroll={(e) => {
          scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={100}
        contentContainerStyle={{ padding: liveMode ? 24 : 18, paddingBottom: 110 }}
      >
        <Text
          style={[
            styles.mainTitle,
            { color: themeFg, fontSize: Math.max(22, fontSize + 4), fontFamily: gujaratiFontBold },
          ]}
        >
          {bhajan.title}
        </Text>

        {!liveMode && bhajan.alternateTitle ? (
          <Text style={{ color: colors.textSecondary, fontSize: 14, marginBottom: 10 }}>
            {bhajan.alternateTitle}
          </Text>
        ) : null}

        {!liveMode ? (
          <Card style={{ marginVertical: 10 }}>
            <View style={styles.metaGrid}>
              {visibleFields.includes('poetWriter') && bhajan.poetWriter ? (
                <Text style={[styles.metaItem, { color: colors.text }]}>Poet: {bhajan.poetWriter}</Text>
              ) : null}
              {visibleFields.includes('raagName') && bhajan.raagName ? (
                <Text style={[styles.metaItem, { color: colors.primary }]}>Raag: {bhajan.raagName}</Text>
              ) : null}
              {visibleFields.includes('thaat') && bhajan.thaat ? (
                <Text style={[styles.metaItem, { color: colors.textSecondary }]}>Thaat: {bhajan.thaat}</Text>
              ) : null}
              {visibleFields.includes('prahar') && bhajan.prahar ? (
                <Text style={[styles.metaItem, { color: colors.textSecondary }]}>Prahar: {bhajan.prahar}</Text>
              ) : null}
              {visibleFields.includes('scaleSur') && bhajan.scaleSur ? (
                <Text style={[styles.metaItem, { color: colors.textSecondary }]}>Scale: {bhajan.scaleSur}</Text>
              ) : null}
              {visibleFields.includes('taal') && bhajan.taal ? (
                <Text style={[styles.metaItem, { color: colors.textSecondary }]}>Taal: {bhajan.taal}</Text>
              ) : null}
              {visibleFields.includes('laya') && bhajan.laya ? (
                <Text style={[styles.metaItem, { color: colors.textSecondary }]}>Laya: {bhajan.laya}</Text>
              ) : null}
            </View>
            {bhajan.aaroh ? (
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6 }}>
                Aaroh: {bhajan.aaroh} | Avaroh: {bhajan.avaroh}
              </Text>
            ) : null}
          </Card>
        ) : null}

        {bhajan.saakhiDoha ? (
          <View
            style={{
              marginTop: 12,
              marginBottom: 8,
              padding: 14,
              borderRadius: 14,
              backgroundColor: liveMode ? 'rgba(245, 158, 11, 0.14)' : `${colors.primary}12`,
              borderLeftWidth: 4,
              borderLeftColor: colors.primary,
            }}
          >
            <Text style={[styles.langLabel, { color: liveMode ? '#FCD34D' : colors.primary, marginBottom: 4 }]}>
              OPENING SAAKHI / DOHA (સાખી / દુહો)
            </Text>
            <Text
              selectable
              style={{
                color: themeFg,
                fontSize: Math.max(15, fontSize - 2),
                lineHeight: Math.round(Math.max(15, fontSize - 2) * lineHeightMult),
                fontFamily: gujaratiFontRegular,
                fontStyle: 'italic',
              }}
            >
              {bhajan.saakhiDoha}
            </Text>
          </View>
        ) : null}

        {bhajan.gujaratiLyrics ? (
          <View style={{ marginTop: 10 }}>
            {!liveMode && (bhajan.hindiLyrics || bhajan.otherLyrics) ? (
              <Text style={[styles.langLabel, { color: colors.primary }]}>GUJARATI LYRICS</Text>
            ) : null}
            <Text
              selectable
              style={{
                color: themeFg,
                fontSize,
                lineHeight: fontSize * lineHeightMult,
                fontFamily: gujaratiFontRegular,
              }}
            >
              {bhajan.gujaratiLyrics}
            </Text>
          </View>
        ) : null}

        {bhajan.hindiLyrics ? (
          <View style={{ marginTop: 20 }}>
            <Text style={[styles.langLabel, { color: colors.primary }]}>HINDI LYRICS</Text>
            <Text
              selectable
              style={{
                color: themeFg,
                fontSize,
                lineHeight: fontSize * lineHeightMult,
                fontFamily: 'NotoSansDevanagari_400Regular',
              }}
            >
              {bhajan.hindiLyrics}
            </Text>
          </View>
        ) : null}

        {bhajan.otherLyrics ? (
          <View style={{ marginTop: 20 }}>
            <Text style={[styles.langLabel, { color: colors.primary }]}>OTHER LYRICS</Text>
            <Text
              selectable
              style={{
                color: themeFg,
                fontSize,
                lineHeight: fontSize * lineHeightMult,
              }}
            >
              {bhajan.otherLyrics}
            </Text>
          </View>
        ) : null}

        {!liveMode && bhajan.notes ? (
          <Card style={{ marginTop: 20 }}>
            <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 12, marginBottom: 4 }}>
              Artist Notes
            </Text>
            <Text style={{ color: colors.text }}>{bhajan.notes}</Text>
          </Card>
        ) : null}

        {!liveMode ? (
          <View style={styles.bottomActions}>
            <Pressable
              onPress={() => setPerfModalVisible(true)}
              style={[styles.actionBtn, { backgroundColor: colors.primary }]}
            >
              <Ionicons name="add-circle" size={18} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>Add to Performance List</Text>
            </Pressable>
            {canExport ? (
              <>
                <Pressable
                  onPress={handleShare}
                  style={[styles.actionBtn, { backgroundColor: colors.indigo }]}
                >
                  <Ionicons name="share-social" size={18} color="#FFFFFF" />
                  <Text style={styles.actionBtnText}>Share</Text>
                </Pressable>
                <Pressable
                  onPress={handleExportPdf}
                  style={[styles.actionBtn, { backgroundColor: colors.surfaceMuted }]}
                >
                  <Ionicons name="document" size={18} color={colors.text} />
                  <Text style={[styles.actionBtnText, { color: colors.text }]}>PDF</Text>
                </Pressable>
                <Pressable
                  onPress={handleExportTxt}
                  style={[styles.actionBtn, { backgroundColor: colors.surfaceMuted }]}
                >
                  <Ionicons name="text" size={18} color={colors.text} />
                  <Text style={[styles.actionBtnText, { color: colors.text }]}>TXT</Text>
                </Pressable>
              </>
            ) : null}
            {canDelete ? (
              <Pressable
                onPress={handleDelete}
                style={[styles.actionBtn, { backgroundColor: `${colors.danger}18` }]}
              >
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <AddToPerformanceModal
        visible={perfModalVisible}
        onClose={() => setPerfModalVisible(false)}
        source={{ kind: 'bhajan', bhajan }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  toolbar: { paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  toolBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  liveTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  exitPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E1B4B',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
  },
  mainTitle: { fontWeight: '800', marginBottom: 4 },
  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metaItem: { fontSize: 13, fontWeight: '600' },
  langLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7, marginBottom: 6 },
  bottomActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 24 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  actionBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
});

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { AppHeader, Card, EmptyState, SectionTitle } from '@/components/ui';
import { posterRepo } from '@/db/repositories/posterRepo';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Poster, PosterTemplate } from '@/types/models';
import { safeJsonParse } from '@/utils/format';

export default function PosterStudioGalleryScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [templates, setTemplates] = useState<PosterTemplate[]>([]);
  const [posters, setPosters] = useState<Poster[]>([]);

  const load = useCallback(async () => {
    const [tpls, pList] = await Promise.all([posterRepo.listTemplates(), posterRepo.listPosters()]);
    setTemplates(tpls);
    setPosters(pList);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader
        title="Master Poster Studio"
        subtitle="Santvani • Bhajan Sandhya • Event Posters"
        showBack
        rightAction={
          <Pressable
            onPress={() => router.push('/poster/editor')}
            style={[styles.newBtn, { backgroundColor: colors.primary }]}
          >
            <Ionicons name="add" size={20} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>Blank</Text>
          </Pressable>
        }
      />

      <FlatList
        data={posters}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        ListHeaderComponent={
          <View style={{ marginBottom: 14 }}>
            <SectionTitle title="Professional Templates (Tap to Customize)" />
            <View style={styles.tplGrid}>
              {templates.map((tpl) => (
                <Pressable
                  key={tpl.id}
                  onPress={() => router.push(`/poster/editor?templateId=${tpl.id}` as never)}
                  style={styles.tplCardWrap}
                >
                  <LinearGradient colors={tpl.gradientColors} style={styles.tplCard}>
                    <Ionicons name="sparkles" size={20} color="#FCD34D" />
                    <Text numberOfLines={2} style={styles.tplName}>{tpl.name}</Text>
                    <Text style={styles.tplMeta}>{tpl.category.replace('_', ' ').toUpperCase()}</Text>
                  </LinearGradient>
                </Pressable>
              ))}
            </View>
            <SectionTitle title="Saved Drafts & Exported Posters" />
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="image-outline"
            title="No Saved Posters Yet"
            message="Choose any template above or start from a blank canvas with Gujarati typography, devotional motifs, and artist portraits."
          />
        }
        renderItem={({ item }) => {
          const grad = safeJsonParse<[string, string]>(item.gradientColorsJson, ['#1E1B4B', '#7C2D12']);
          return (
            <Card onPress={() => router.push(`/poster/editor?posterId=${item.id}` as never)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <LinearGradient colors={grad} style={styles.thumbPreview}>
                  <Ionicons name="image" size={20} color="#FDE68A" />
                </LinearGradient>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15, fontFamily: gujaratiFontBold }}>
                    {item.title}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                    {item.formatId} • {item.isDraft ? 'Draft' : 'Exported'}
                  </Text>
                </View>
                <Pressable
                  onPress={async () => {
                    await posterRepo.duplicatePoster(item.id);
                    bumpRevision();
                  }}
                  style={{ padding: 6 }}
                >
                  <Ionicons name="copy-outline" size={18} color={colors.textMuted} />
                </Pressable>
                <Pressable
                  onPress={() =>
                    Alert.alert('Delete Poster', `Delete "${item.title}"?`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: async () => {
                          await posterRepo.deletePoster(item.id);
                          bumpRevision();
                        },
                      },
                    ])
                  }
                  style={{ padding: 6 }}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </Pressable>
              </View>
            </Card>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  tplGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tplCardWrap: { width: '48%' },
  tplCard: { borderRadius: 14, padding: 14, minHeight: 108, justifyContent: 'space-between' },
  tplName: { color: '#FFFFFF', fontWeight: '800', fontSize: 14, marginTop: 8 },
  tplMeta: { color: '#FDE68A', fontSize: 10, fontWeight: '700' },
  thumbPreview: { width: 48, height: 56, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});

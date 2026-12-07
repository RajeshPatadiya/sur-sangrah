import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { AppHeader, Card, Chip, EmptyState, SearchInput } from '@/components/ui';
import { activityRepo } from '@/db/repositories/activityRepo';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import { useTheme } from '@/theme/ThemeProvider';

interface SearchResultItem {
  id: string;
  kind: 'bhajan' | 'pdf' | 'performance' | 'music' | 'raag';
  title: string;
  subtitle: string;
  route: string;
}

export default function GlobalSearchScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'bhajan' | 'pdf' | 'performance' | 'music' | 'raag'>('all');
  const [history, setHistory] = useState<string[]>([]);
  const [results, setResults] = useState<SearchResultItem[]>([]);

  useEffect(() => {
    activityRepo.listSearchHistory().then(setHistory);
  }, []);

  useEffect(() => {
    const clean = query.trim();
    if (!clean) {
      setResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      const [bhajans, pdfs, perfs, tracks, raags] = await Promise.all([
        bhajanRepo.list({ search: clean, limit: 25 }),
        pdfRepo.listBooks(clean),
        performanceRepo.listLists({ search: clean }),
        musicRepo.listTracks({ search: clean }),
        raagRepo.listRaags({ search: clean }),
      ]);

      const combined: SearchResultItem[] = [
        ...bhajans.map((b) => ({
          id: `b-${b.id}`,
          kind: 'bhajan' as const,
          title: b.title,
          subtitle: `${b.entryType.toUpperCase()} • ${b.raagName || b.poetWriter || 'Lyrics'}`,
          route: `/bhajan/${b.id}`,
        })),
        ...pdfs.map((p) => ({
          id: `p-${p.id}`,
          kind: 'pdf' as const,
          title: p.title,
          subtitle: `PDF Book • Page ${p.lastOpenedPage}`,
          route: `/pdf/${p.id}?page=${p.lastOpenedPage}`,
        })),
        ...perfs.map((pl) => ({
          id: `pl-${pl.id}`,
          kind: 'performance' as const,
          title: pl.title,
          subtitle: `Performance List • ${pl.categoryName}`,
          route: `/performance/${pl.id}`,
        })),
        ...tracks.map((m) => ({
          id: `m-${m.id}`,
          kind: 'music' as const,
          title: m.title,
          subtitle: `Music • ${m.singer || m.category}`,
          route: '/music',
        })),
        ...raags.map((r) => ({
          id: `r-${r.id}`,
          kind: 'raag' as const,
          title: `${r.name} (${r.gujaratiName})`,
          subtitle: `Raag • ${r.thaat} Thaat • ${r.praharName}`,
          route: `/raag/${r.id}`,
        })),
      ];

      setResults(filter === 'all' ? combined : combined.filter((x) => x.kind === filter));
      await activityRepo.addSearchHistory(clean, filter);
      setHistory(await activityRepo.listSearchHistory());
    }, 180);

    return () => clearTimeout(timer);
  }, [query, filter]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader title="Global Search" subtitle="Offline search across Gujarati, Hindi & English" showBack />
      <View style={{ padding: 14, gap: 10 }}>
        <SearchInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search Bhajans, lyrics, PDFs, Raags, tracks..."
          autoFocus
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {(['all', 'bhajan', 'pdf', 'performance', 'music', 'raag'] as const).map((f) => (
            <Chip key={f} label={f.toUpperCase()} selected={filter === f} onPress={() => setFilter(f)} />
          ))}
        </ScrollView>
      </View>

      {!query.trim() && history.length > 0 ? (
        <View style={{ paddingHorizontal: 14 }}>
          <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 12, marginBottom: 8 }}>
            RECENT SEARCHES
          </Text>
          <View style={styles.historyWrap}>
            {history.map((h) => (
              <Pressable
                key={h}
                onPress={() => setQuery(h)}
                style={[styles.histPill, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Ionicons name="time-outline" size={14} color={colors.textMuted} />
                <Text style={{ color: colors.text, fontSize: 13 }}>{h}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : (
        <FlatList
          data={results}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 40 }}
          ListEmptyComponent={
            query.trim() ? (
              <EmptyState icon="search-outline" title="No Matches" message="Try another Gujarati, Hindi, or English keyword." />
            ) : null
          }
          renderItem={({ item }) => (
            <Card onPress={() => router.push(item.route as never)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons
                  name={
                    item.kind === 'pdf'
                      ? 'document-text'
                      : item.kind === 'raag'
                        ? 'sparkles'
                        : item.kind === 'performance'
                          ? 'mic'
                          : item.kind === 'music'
                            ? 'disc'
                            : 'musical-notes'
                  }
                  size={20}
                  color={colors.primary}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15, fontFamily: gujaratiFontBold }}>
                    {item.title}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{item.subtitle}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </View>
            </Card>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  historyWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  histPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
  },
});

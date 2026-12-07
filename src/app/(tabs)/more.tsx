import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { AppHeader, Card } from '@/components/ui';
import { trashRepo } from '@/db/repositories/trashRepo';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';

const MORE_ITEMS: {
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  route: string;
}[] = [
  { title: 'Master Music Library', subtitle: 'Central audio database, albums, playlists & offline cache', icon: 'disc', color: '#0F766E', route: '/music' },
  { title: 'Programs & Event Calendar', subtitle: 'Book events, organizer details, advance fees & early reminders', icon: 'calendar', color: '#DC2626', route: '/events' },
  { title: 'PDF Books & Reader', subtitle: 'Bhajan & Santvani books, bookmarks, add pages to Performance Lists', icon: 'document-text', color: '#B45309', route: '/pdf' },
  { title: 'Raag & Prahar Database', subtitle: 'Classical Raag details, Thaat, Vadi/Samvadi & configurable timetable', icon: 'sparkles', color: '#7C3AED', route: '/raag' },
  { title: 'Master Poster Studio', subtitle: 'Create Santvani, Bhajan Sandhya & event posters with Gujarati fonts', icon: 'image', color: '#9333EA', route: '/poster' },
  { title: 'Artist Toolkit', subtitle: 'Live stage mode shortcuts, teleprompter, scale & Prahar reference', icon: 'mic', color: '#EA580C', route: '/toolkit' },
  { title: 'Favorites & Collections', subtitle: 'Custom groups for Bhajans, Raags, PDF pages & Performance Lists', icon: 'heart', color: '#E11D48', route: '/favorites' },
  { title: 'Global Search', subtitle: 'Search Gujarati, Hindi & English lyrics, books, tracks & Raags', icon: 'search', color: '#2563EB', route: '/search' },
  { title: 'Google Drive & Sync Center', subtitle: 'Cloud folders, Sync dashboard, pending queue & conflict resolution', icon: 'cloud', color: '#059669', route: '/drive' },
  { title: 'Export, Backup & Restore', subtitle: 'JSON, CSV, TXT, PDF & ZIP backups with restore preview', icon: 'archive', color: '#D97706', route: '/settings/backup' },
  { title: 'Master Trash Bin', subtitle: 'Recover deleted items or permanently delete data', icon: 'trash-bin', color: '#DC2626', route: '/settings/trash' },
  { title: 'Access Logs & Analytics', subtitle: 'Most opened Bhajans, PDFs, music, Riyaz stats & log retention', icon: 'bar-chart', color: '#475569', route: '/settings/logs' },
  { title: 'Settings & Security', subtitle: 'Theme, accents, Gujarati font, App Lock PIN/Biometrics, Reminders', icon: 'settings', color: '#1E1B4B', route: '/settings' },
];

export default function MoreTabScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const [trashCount, setTrashCount] = useState(0);

  useEffect(() => {
    trashRepo.getCount().then(setTrashCount).catch(() => undefined);
  }, [dataRevision]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader title="Studio Modules" subtitle="All tools, cloud sync & configuration" />
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        {MORE_ITEMS.map((item) => {
          const isTrash = item.route === '/settings/trash';
          return (
            <Card key={item.route} onPress={() => router.push(item.route as never)}>
              <View style={styles.row}>
                <View style={[styles.iconBox, { backgroundColor: `${item.color}18` }]}>
                  <Ionicons name={item.icon} size={22} color={item.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.title, { color: colors.text, fontFamily: gujaratiFontBold }]}>
                    {item.title}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>{item.subtitle}</Text>
                </View>
                {isTrash && trashCount > 0 ? (
                  <View style={styles.trashBadge}>
                    <Text style={styles.trashBadgeText}>{trashCount}</Text>
                  </View>
                ) : null}
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </View>
            </Card>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15, fontWeight: '700' },
  trashBadge: { backgroundColor: '#DC2626', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  trashBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
});

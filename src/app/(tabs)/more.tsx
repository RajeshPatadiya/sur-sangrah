import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { AppHeader, Card } from '@/components/ui';
import { trashRepo } from '@/db/repositories/trashRepo';
import { useAppStore } from '@/stores/useAppStore';
import { hasModuleAccess, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { AppModuleKey } from '@/types/models';

const MORE_ITEMS: {
  moduleKey: AppModuleKey;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  route: string;
}[] = [
  { moduleKey: 'music_library', title: 'Master Music Library', subtitle: 'Central audio database, albums, playlists & offline cache', icon: 'disc', color: '#0F766E', route: '/music' },
  { moduleKey: 'saakhi_master', title: 'Master Saakhi / Doha / Chhaand', subtitle: 'Standalone classical Saakhi, Doha, Chhaand & Soratha verses', icon: 'bookmarks', color: '#B45309', route: '/saakhi' },
  { moduleKey: 'taal_kit', title: 'Taal Kit Master Library', subtitle: 'Tabla, Dholak & Manjira Taal audio/video loops with Drive sync', icon: 'pulse', color: '#D97706', route: '/taal-kit' },
  { moduleKey: 'event_calendar', title: 'Programs & Event Calendar', subtitle: 'Book events, organizer details, advance fees & early reminders', icon: 'calendar', color: '#DC2626', route: '/events' },
  { moduleKey: 'pdf_books', title: 'PDF Books & Reader', subtitle: 'Bhajan & Santvani books, bookmarks, add pages to Performance Lists', icon: 'document-text', color: '#B45309', route: '/pdf' },
  { moduleKey: 'raags', title: 'Raag & Prahar Database', subtitle: 'Classical Raag details, Thaat, Vadi/Samvadi & configurable timetable', icon: 'sparkles', color: '#7C3AED', route: '/raag' },
  { moduleKey: 'riyaz', title: 'Harmonium Digital Tuner', subtitle: 'Live pitch & cents meter calibrated to selectable base Hz (432/440/444 Hz)', icon: 'options', color: '#059669', route: '/riyaz/tuner' },
  { moduleKey: 'ai_studio', title: 'AI Pitch, Tempo & Song Finder', subtitle: 'Detect live vocal pitch, BPM tempo, song identification & AI Prahar picks', icon: 'analytics', color: '#2563EB', route: '/ai-studio' },
  { moduleKey: 'posters', title: 'Master Poster Studio', subtitle: 'Create Santvani, Bhajan Sandhya & event posters with Gujarati fonts', icon: 'image', color: '#9333EA', route: '/poster' },
  { moduleKey: 'toolkit', title: 'Artist Toolkit', subtitle: 'Live stage mode shortcuts, teleprompter, scale & Prahar reference', icon: 'mic', color: '#EA580C', route: '/toolkit' },
  { moduleKey: 'favorites', title: 'Favorites & Collections', subtitle: 'Custom groups for Bhajans, Raags, PDF pages & Performance Lists', icon: 'heart', color: '#E11D48', route: '/favorites' },
  { moduleKey: 'search', title: 'Global Search', subtitle: 'Search Gujarati, Hindi & English lyrics, books, tracks & Raags', icon: 'search', color: '#2563EB', route: '/search' },
  { moduleKey: 'drive_sync', title: 'Cloud & Drive Sync Center', subtitle: 'Cloud folders, Sync dashboard, pending queue & conflict resolution', icon: 'cloud', color: '#059669', route: '/drive' },
  { moduleKey: 'notion_workspace', title: 'Notion Workspace', subtitle: 'Browse pages & databases, edit blocks, import & 2-way sync', icon: 'albums', color: '#4F46E5', route: '/notion' },
  { moduleKey: 'backup_export', title: 'Backup & Migration', subtitle: 'JSON, CSV, TXT, PDF, ZIP backups, Notion restore & seeders', icon: 'archive', color: '#D97706', route: '/settings/backup' },
  { moduleKey: 'trash_bin', title: 'Master Trash Bin', subtitle: 'Recover deleted items or permanently delete data', icon: 'trash-bin', color: '#DC2626', route: '/settings/trash' },
  { moduleKey: 'activity_logs', title: 'Access Logs & Analytics', subtitle: 'Most opened Bhajans, PDFs, music, Riyaz stats & log retention', icon: 'bar-chart', color: '#475569', route: '/settings/logs' },
  { moduleKey: 'settings', title: 'My Plan & Upgrade Features', subtitle: 'Subscription duration, Free vs Pro features & personal backup', icon: 'ribbon', color: '#D97706', route: '/settings/plan' },
  { moduleKey: 'settings', title: 'Settings & Security', subtitle: 'Theme, Gujarati font, App Lock PIN/Biometrics, Reminders', icon: 'settings', color: '#1E1B4B', route: '/settings' },
];

export default function MoreTabScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const user = useAuthStore((s) => s.user);
  const perms = useAuthStore((s) => s.effectivePermissions);
  const accessPackage = useAuthStore((s) => s.accessPackage);
  const [trashCount, setTrashCount] = useState(0);

  useEffect(() => {
    trashRepo.getCount().then(setTrashCount).catch(() => undefined);
  }, [dataRevision]);

  const visibleItems = MORE_ITEMS.filter((item) => hasModuleAccess(user, perms, item.moduleKey));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader
        title="Studio Modules"
        subtitle={
          user
            ? `${user.displayName} • ${user.role === 'admin' ? 'Admin' : accessPackage?.name || 'Access Package'}`
            : 'All tools, cloud sync & configuration'
        }
      />
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        {user?.role === 'admin' && user.status === 'approved' ? (
          <Card
            onPress={() => router.push('/admin-panel' as never)}
            style={{ borderColor: colors.primary, borderWidth: 1.5 }}
          >
            <View style={styles.row}>
              <View style={[styles.iconBox, { backgroundColor: `${colors.primary}22` }]}>
                <Ionicons name="shield-checkmark" size={22} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: colors.primary }]}>Admin Panel (/admin-panel)</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  Open Admin Dashboard for users, packages, app theme, master config & developer controls
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.primary} />
            </View>
          </Card>
        ) : null}

        <Card onPress={() => router.push('/download' as never)}>
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: '#15803D18' }]}>
              <Ionicons name="cloud-download" size={22} color="#15803D" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>Download App &amp; Updates</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                Get latest Android APK &amp; iOS IPA installer (/download)
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </View>
        </Card>

        <Card onPress={() => router.push('/about' as never)}>
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: '#7C3AED18' }]}>
              <Ionicons name="information-circle" size={22} color="#7C3AED" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>About Sur Sangrah</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                Installed build info, master description &amp; developer credits
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </View>
        </Card>

        <Card onPress={() => router.push('/auth' as never)}>
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: '#0284C718' }]}>
              <Ionicons name="person-circle" size={24} color="#0284C7" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                {user ? `Cloud Account (@${user.username})` : 'Cloud Account & Login'}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                {user
                  ? `${user.email} • Package: ${user.role === 'admin' ? 'Full Admin' : accessPackage?.name || 'Default'}`
                  : 'Sign in, check approval status, or inspect central cloud URL'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </View>
        </Card>

        {visibleItems.map((item) => {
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

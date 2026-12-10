import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { AiSuggestionsStrip } from '@/components/AiSuggestionsStrip';
import { Card, SectionTitle } from '@/components/ui';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { describeDaysUntilEvent, eventRepo, type UpcomingHighlightSummary } from '@/db/repositories/eventRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import { riyazRepo } from '@/db/repositories/riyazRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { syncRepo, type SyncDashboardSummary } from '@/db/repositories/syncRepo';
import { getCurrentPraharSnapshot, type PraharSnapshot } from '@/services/praharEngine';
import { describeStorageMode } from '@/services/storageBackends/backendRegistry';
import { syncEngine } from '@/services/syncEngine';
import { getAppDisplayName, useAppStore } from '@/stores/useAppStore';
import {
  hasModuleAccess,
  isCategoryAccessible,
  useAuthStore,
} from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { AppModuleKey, Bhajan, DriveAccount, MusicTrack, PDFBook, PerformanceList, Raag, RiyazSession } from '@/types/models';
import { formatClockRange, formatClockTime, formatDuration, safeJsonParse } from '@/utils/format';

interface ShortcutMeta {
  key: string;
  moduleKey: AppModuleKey;
  label: string;
  gujLabel: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  route: string;
}

const SHORTCUT_CATALOG: Record<string, ShortcutMeta> = {
  bhajan_library: { key: 'bhajan_library', moduleKey: 'bhajan_library', label: 'Bhajan / Santvani', gujLabel: 'ભજન • સંતવાણી', icon: 'musical-notes', color: '#D97706', route: '/(tabs)/library' },
  songs_library: { key: 'songs_library', moduleKey: 'bhajan_library', label: 'Songs Library', gujLabel: 'હિન્દી ગીતો', icon: 'mic-outline', color: '#E11D48', route: '/(tabs)/library?type=song' },
  saakhi_master: { key: 'saakhi_master', moduleKey: 'saakhi_master', label: 'Doha, Chhaand & Saakhi', gujLabel: 'સાખી • દુહા • છંદ', icon: 'bookmarks', color: '#B45309', route: '/saakhi' },
  harmonium_tuner: { key: 'harmonium_tuner', moduleKey: 'riyaz', label: 'Tuner Module', gujLabel: 'હાર્મોનિયમ ટ્યુનર', icon: 'options', color: '#059669', route: '/riyaz/tuner' },
  pdf_books: { key: 'pdf_books', moduleKey: 'pdf_books', label: 'PDF Books', gujLabel: 'પુસ્તકો', icon: 'document-text', color: '#B45309', route: '/pdf' },
  performance_lists: { key: 'performance_lists', moduleKey: 'performance_lists', label: 'Performance Lists', gujLabel: 'કાર્યક્રમ', icon: 'mic', color: '#4338CA', route: '/(tabs)/performance' },
  event_calendar: { key: 'event_calendar', moduleKey: 'event_calendar', label: 'Event Calendar', gujLabel: 'કાર્યક્રમ કેલેન્ડર', icon: 'calendar', color: '#DC2626', route: '/events' },
  music_library: { key: 'music_library', moduleKey: 'music_library', label: 'Master Music', gujLabel: 'માસ્ટર મ્યુઝિક', icon: 'disc', color: '#0F766E', route: '/music' },
  taal_kit: { key: 'taal_kit', moduleKey: 'taal_kit', label: 'Taal Kit', gujLabel: 'તાલ કિટ', icon: 'pulse', color: '#B45309', route: '/taal-kit' },
  raag_database: { key: 'raag_database', moduleKey: 'raags', label: 'Raag Database', gujLabel: 'રાગ જ્ઞાન', icon: 'sparkles', color: '#7C3AED', route: '/raag' },
  ai_music_studio: { key: 'ai_music_studio', moduleKey: 'riyaz', label: 'AI Pitch & Song', gujLabel: 'AI સ્વર/ગીત', icon: 'analytics', color: '#2563EB', route: '/ai-studio' },
  riyaz_studio: { key: 'riyaz_studio', moduleKey: 'riyaz', label: 'Riyaz Studio', gujLabel: 'રિયાઝ', icon: 'school', color: '#0284C7', route: '/riyaz/studio' },
  tanpura: { key: 'tanpura', moduleKey: 'riyaz', label: 'Tanpura', gujLabel: 'તાનપુરા', icon: 'radio', color: '#EA580C', route: '/riyaz/tanpura' },
  metronome: { key: 'metronome', moduleKey: 'riyaz', label: 'Metronome', gujLabel: 'તાલ / લય', icon: 'speedometer', color: '#DC2626', route: '/riyaz/metronome' },
  favorites: { key: 'favorites', moduleKey: 'favorites', label: 'Favorites', gujLabel: 'પસંદગી', icon: 'heart', color: '#E11D48', route: '/favorites' },
  poster_studio: { key: 'poster_studio', moduleKey: 'posters', label: 'Poster Studio', gujLabel: 'પોસ્ટર', icon: 'image', color: '#9333EA', route: '/poster' },
  recent_activity: { key: 'recent_activity', moduleKey: 'activity_logs', label: 'Recent Activity', gujLabel: 'પ્રવૃત્તિ', icon: 'time', color: '#475569', route: '/settings/logs' },
};

export default function HomeDashboardScreen() {
  const { isDark, colors, gujaratiFontBold, gujaratiFontRegular, allowUserThemeSwitch, toggleTheme } = useTheme();
  const { width } = useWindowDimensions();
  const settings = useAppStore((s) => s.settings);
  const dataRevision = useAppStore((s) => s.dataRevision);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const cloudUser = useAuthStore((s) => s.user);
  const perms = useAuthStore((s) => s.effectivePermissions);
  const accessPackage = useAuthStore((s) => s.accessPackage);
  const globalSettings = useAuthStore((s) => s.globalSettings);

  const [refreshing, setRefreshing] = useState(false);
  const [prahar, setPrahar] = useState<PraharSnapshot | null>(null);
  const [driveAccount, setDriveAccount] = useState<DriveAccount | null>(null);
  const [syncSummary, setSyncSummary] = useState<SyncDashboardSummary | null>(null);
  const [recentBhajans, setRecentBhajans] = useState<Bhajan[]>([]);
  const [recentBooks, setRecentBooks] = useState<PDFBook[]>([]);
  const [recentMusic, setRecentMusic] = useState<MusicTrack[]>([]);
  const [recentLists, setRecentLists] = useState<PerformanceList[]>([]);
  const [favoriteRaags, setFavoriteRaags] = useState<Raag[]>([]);
  const [recentRiyaz, setRecentRiyaz] = useState<RiyazSession[]>([]);
  const [upcomingHighlight, setUpcomingHighlight] = useState<UpcomingHighlightSummary | null>(null);
  const [reorderingShortcuts, setReorderingShortcuts] = useState(false);

  const loadAll = useCallback(async () => {
    const [pSnap, acc, sSum, bhajans, books, tracks, lists, raags, sessions, upHighlight] = await Promise.all([
      getCurrentPraharSnapshot(),
      syncRepo.getDriveAccount(),
      syncRepo.getDashboardSummary(),
      bhajanRepo.list({ limit: 5 }),
      pdfRepo.listBooks(),
      musicRepo.listTracks(),
      performanceRepo.listLists(),
      raagRepo.listRaags({ favoritesOnly: true }),
      riyazRepo.listSessions(4),
      eventRepo.getUpcomingHighlight(30),
    ]);
    setPrahar(pSnap);
    setDriveAccount(acc);
    setSyncSummary(sSum);
    setRecentBhajans(bhajans);
    setRecentBooks(books.slice(0, 4));
    setRecentMusic(tracks.slice(0, 4));
    setRecentLists(lists.slice(0, 4));
    setFavoriteRaags(raags.slice(0, 5));
    setRecentRiyaz(sessions);
    setUpcomingHighlight(upHighlight);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadAll);
    const timer = setInterval(() => {
      getCurrentPraharSnapshot().then(setPrahar).catch(() => undefined);
    }, 30000);
    return () => clearInterval(timer);
  }, [loadAll, dataRevision]);

  const onRefresh = async () => {
    setRefreshing(true);
    await syncEngine.runSyncNow().catch(() => undefined);
    await loadAll();
    setRefreshing(false);
  };

  const normalizedSavedKeys = safeJsonParse<string[]>(
    settings?.shortcutOrderJson,
    Object.keys(SHORTCUT_CATALOG)
  ).filter((k) => k !== 'santvani_library');
  const hiddenShortcutKeys = new Set(
    safeJsonParse<string[]>(settings?.hiddenShortcutsJson, [])
  );
  const shortcutKeys = [
    ...normalizedSavedKeys,
    ...Object.keys(SHORTCUT_CATALOG).filter((k) => !normalizedSavedKeys.includes(k)),
  ];
  const allAllowedShortcuts = shortcutKeys
    .map((k) => SHORTCUT_CATALOG[k])
    .filter(
      (item): item is ShortcutMeta =>
        Boolean(item) && hasModuleAccess(cloudUser, perms, item.moduleKey)
    );
  const shortcuts = reorderingShortcuts
    ? allAllowedShortcuts
    : allAllowedShortcuts.filter((item) => !hiddenShortcutKeys.has(item.key));

  const timeFormat: '12h' | '24h' = settings?.timeFormat === '24h' ? '24h' : '12h';

  const moveShortcut = async (key: string, delta: -1 | 1) => {
    const visibleList = allAllowedShortcuts.map((s) => s.key);
    const idx = visibleList.indexOf(key);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= visibleList.length) return;
    const targetKey = visibleList[target];
    const fullCopy = [...shortcutKeys];
    const a = fullCopy.indexOf(key);
    const b = fullCopy.indexOf(targetKey);
    if (a >= 0 && b >= 0) {
      [fullCopy[a], fullCopy[b]] = [fullCopy[b], fullCopy[a]];
      await settingsRepo.updateSettings({ shortcutOrderJson: JSON.stringify(fullCopy) });
      await refreshSettings();
    }
  };

  const toggleShortcutVisibility = async (key: string) => {
    const nextHidden = new Set(hiddenShortcutKeys);
    if (nextHidden.has(key)) nextHidden.delete(key);
    else nextHidden.add(key);
    await settingsRepo.updateSettings({ hiddenShortcutsJson: JSON.stringify([...nextHidden]) });
    await refreshSettings();
  };

  const showAllShortcuts = async () => {
    await settingsRepo.updateSettings({ hiddenShortcutsJson: '[]' });
    await refreshSettings();
  };

  const visibleBhajans = hasModuleAccess(cloudUser, perms, 'bhajan_library')
    ? recentBhajans.filter((b) => isCategoryAccessible(cloudUser, perms, b.categoryId))
    : [];
  const canEvents = hasModuleAccess(cloudUser, perms, 'event_calendar');
  const canRaags = hasModuleAccess(cloudUser, perms, 'raags');
  const canSearch = hasModuleAccess(cloudUser, perms, 'search');
  const canDrive = hasModuleAccess(cloudUser, perms, 'drive_sync');
  const canSettings = hasModuleAccess(cloudUser, perms, 'settings');
  const canLists = hasModuleAccess(cloudUser, perms, 'performance_lists');

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'શુભ પ્રભાત • Good Morning' : hour < 17 ? 'નમસ્તે • Good Afternoon' : 'શુભ સંધ્યા • Good Evening';

  const isCompactPhone = width < 430;
  const headerBtnSize = isCompactPhone ? 31 : 38;
  const headerIconSize = isCompactPhone ? 16 : 19;
  const columns = width >= 720 ? 4 : 3;
  const tileWidthPct = `${Math.floor(100 / columns) - 2}%` as `${number}%`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Top Studio Bar */}
        <View style={[styles.topRow, { gap: isCompactPhone ? 6 : 10 }]}>
          <View style={styles.brandRow}>
            <View
              style={[
                styles.logoBadge,
                {
                  width: isCompactPhone ? 36 : 44,
                  height: isCompactPhone ? 36 : 44,
                  borderRadius: isCompactPhone ? 11 : 14,
                  backgroundColor: colors.indigo,
                  borderColor: colors.gold,
                },
              ]}
            >
              <Ionicons name="musical-notes" size={isCompactPhone ? 18 : 22} color={colors.gold} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={[
                  styles.appName,
                  { fontSize: isCompactPhone ? 17 : 20, color: colors.text, fontFamily: gujaratiFontBold },
                ]}
              >
                {getAppDisplayName(settings)}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.greeting,
                  { fontSize: isCompactPhone ? 10.5 : 12, color: colors.textSecondary, fontFamily: gujaratiFontRegular },
                ]}
              >
                {greeting}
              </Text>
            </View>
          </View>

          <View style={[styles.topActions, { gap: isCompactPhone ? 5 : 8 }]}>
            {cloudUser?.role === 'admin' && cloudUser.status === 'approved' ? (
              <Pressable
                onPress={() => router.push('/admin-panel' as never)}
                style={[
                  styles.roundBtn,
                  {
                    width: headerBtnSize,
                    height: headerBtnSize,
                    borderRadius: isCompactPhone ? 10 : 12,
                    backgroundColor: `${colors.primary}20`,
                    borderColor: colors.primary,
                  },
                ]}
                accessibilityLabel="Admin Panel"
              >
                <Ionicons name="shield-checkmark" size={headerIconSize} color={colors.primary} />
              </Pressable>
            ) : null}
            {canSearch ? (
              <Pressable
                onPress={() => router.push('/search')}
                style={[
                  styles.roundBtn,
                  {
                    width: headerBtnSize,
                    height: headerBtnSize,
                    borderRadius: isCompactPhone ? 10 : 12,
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
                accessibilityLabel="Global Search"
              >
                <Ionicons name="search" size={headerIconSize} color={colors.text} />
              </Pressable>
            ) : null}
            {canDrive ? (
              <Pressable
                onPress={() => router.push('/drive')}
                style={[
                  styles.roundBtn,
                  {
                    width: headerBtnSize,
                    height: headerBtnSize,
                    borderRadius: isCompactPhone ? 10 : 12,
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
                accessibilityLabel="Google Drive & Sync"
              >
                <Ionicons
                  name={driveAccount ? 'cloud-done' : 'cloud-offline'}
                  size={headerIconSize}
                  color={driveAccount ? colors.success : colors.textMuted}
                />
              </Pressable>
            ) : null}
            {canSettings ? (
              <Pressable
                onPress={() => router.push('/settings')}
                style={[
                  styles.roundBtn,
                  {
                    width: headerBtnSize,
                    height: headerBtnSize,
                    borderRadius: isCompactPhone ? 10 : 12,
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
                accessibilityLabel="Settings"
              >
                <Ionicons name="settings-outline" size={headerIconSize} color={colors.text} />
              </Pressable>
            ) : null}
            {allowUserThemeSwitch || cloudUser?.role === 'admin' ? (
              <Pressable
                onPress={() => {
                  void toggleTheme();
                }}
                style={[
                  styles.roundBtn,
                  {
                    width: headerBtnSize,
                    height: headerBtnSize,
                    borderRadius: isCompactPhone ? 10 : 12,
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
                accessibilityLabel={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                <Ionicons
                  name={isDark ? 'sunny' : 'moon'}
                  size={headerIconSize}
                  color={isDark ? colors.gold : colors.primary}
                />
              </Pressable>
            ) : null}
          </View>
        </View>

        {globalSettings?.announcementBanner ? (
          <View
            style={[
              styles.syncStrip,
              { backgroundColor: `${colors.primary}15`, borderColor: colors.primary, marginBottom: 8 },
            ]}
          >
            <View style={styles.syncStripLeft}>
              <Ionicons name="megaphone-outline" size={16} color={colors.primary} />
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: '600', flex: 1 }}>
                {globalSettings.announcementBanner}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Cloud Account & Sync Status Pill */}
        <Pressable
          onPress={() => router.push((cloudUser ? '/auth' : canDrive ? '/drive' : '/auth') as never)}
          style={[styles.syncStrip, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View style={styles.syncStripLeft}>
            <Ionicons
              name={syncSummary && syncSummary.pendingUploads > 0 ? 'sync-circle' : 'checkmark-circle'}
              size={18}
              color={syncSummary && syncSummary.pendingUploads > 0 ? colors.warning : colors.success}
            />
            <Text numberOfLines={1} style={{ color: colors.text, fontSize: 12, fontWeight: '600', flex: 1 }}>
              {cloudUser
                ? `${cloudUser.displayName} • ${cloudUser.role === 'admin' ? 'Admin' : accessPackage?.name || 'Cloud User'}`
                : settings?.structuredDatabaseBackend === 'local_sqlite_only' && settings?.mediaStorageBackend === 'local_only'
                  ? 'Local SQLite Only • Individual Offline DB'
                  : driveAccount
                    ? `${describeStorageMode(settings)} • ${syncSummary?.pendingUploads ?? 0} pending`
                    : `${describeStorageMode(settings)} • ${syncSummary?.pendingUploads ?? 0} queued`}
            </Text>
          </View>
          <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
            {prahar ? `${prahar.formattedDate} • ${prahar.formattedTime}` : ''}
          </Text>
        </Pressable>

        {/* Upcoming Program Early Highlight Banner */}
        {canEvents && upcomingHighlight?.nextEvent ? (() => {
          const ev = upcomingHighlight.nextEvent;
          const cd = describeDaysUntilEvent(ev.eventDate);
          return (
            <Pressable
              onPress={() => router.push('/events' as never)}
              style={[
                styles.upcomingBanner,
                {
                  backgroundColor: cd.isUrgent ? '#7F1D1D' : colors.indigo,
                  borderColor: cd.isUrgent ? '#F59E0B' : colors.border,
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="calendar" size={14} color="#FCD34D" />
                  <Text style={styles.upcomingTag}>
                    UPCOMING PROGRAM • {cd.label}
                  </Text>
                </View>
                <Text numberOfLines={1} style={[styles.upcomingTitle, { fontFamily: gujaratiFontBold }]}>
                  {ev.title}
                </Text>
                <Text numberOfLines={1} style={styles.upcomingMeta}>
                  {ev.eventDate} • {formatClockTime(ev.eventTime, timeFormat)}{ev.venue ? ` • ${ev.venue}` : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#FCD34D" />
            </Pressable>
          );
        })() : null}

        {/* Current Prahar & Raag Recommendation Card */}
        {canRaags && prahar?.currentPrahar ? (
          <LinearGradient
            colors={['#1E1B4B', '#312E81', '#7C2D12']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.praharCard}
          >
            <View style={styles.praharHeader}>
              <View style={styles.praharBadge}>
                <Ionicons name="sunny" size={15} color="#FCD34D" />
                <Text style={styles.praharBadgeText}>CURRENT PRAHAR • {prahar.timezone}</Text>
              </View>
              <Pressable onPress={() => router.push('/raag/timetable')}>
                <Text style={styles.configureLink}>Configure</Text>
              </Pressable>
            </View>

            <Text style={[styles.praharTitle, { fontFamily: gujaratiFontBold }]}>
              {prahar.currentPrahar.gujaratiName}
            </Text>
            <Text style={styles.praharSubtitle}>
              {prahar.currentPrahar.name} (
              {formatClockRange(prahar.currentPrahar.startTime24, prahar.currentPrahar.endTime24, timeFormat)}
              ) • {prahar.formattedTime}
            </Text>

            <View style={[styles.praharGrid, { flexDirection: width >= 620 ? 'row' : 'column' }]}>
              <View style={styles.praharBox}>
                <View style={styles.praharBoxHdr}>
                  <Text style={styles.praharBoxLabel}>Recommended Raags</Text>
                  <Pressable
                    onPress={() =>
                      router.push(`/raag?praharId=${prahar.currentPrahar?.id}` as never)
                    }
                  >
                    <Text style={styles.viewAllLink}>View All ({prahar.recommendedRaags.length})</Text>
                  </Pressable>
                </View>
                <View style={styles.raagChipWrap}>
                  {prahar.recommendedRaags.slice(0, 12).map((r) => (
                    <Pressable
                      key={r.id}
                      onPress={() => router.push(`/raag/${r.id}` as never)}
                      style={styles.miniRaagPill}
                    >
                      <Text numberOfLines={1} style={styles.miniRaagText}>
                        {r.name} ({r.gujaratiName})
                      </Text>
                    </Pressable>
                  ))}
                  {prahar.recommendedRaags.length === 0 ? (
                    <Text style={styles.praharBoxValue}>Configure Raags for this Prahar</Text>
                  ) : null}
                </View>
              </View>
              <View style={styles.praharBox}>
                <View style={styles.praharBoxHdr}>
                  <Text style={styles.praharBoxLabel}>Next Prahar ({prahar.remainingFormatted})</Text>
                  {prahar.nextPrahar ? (
                    <Pressable
                      onPress={() =>
                        router.push(`/raag?praharId=${prahar.nextPrahar?.id}` as never)
                      }
                    >
                      <Text style={styles.viewAllLink}>View All ({prahar.nextRecommendedRaags.length})</Text>
                    </Pressable>
                  ) : null}
                </View>
                <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '700', marginBottom: 6 }}>
                  {prahar.nextPrahar?.name}
                  {prahar.nextPrahar
                    ? ` (${formatClockRange(prahar.nextPrahar.startTime24, prahar.nextPrahar.endTime24, timeFormat)})`
                    : ''}
                </Text>
                <View style={styles.raagChipWrap}>
                  {prahar.nextRecommendedRaags.slice(0, 12).map((r) => (
                    <Pressable
                      key={r.id}
                      onPress={() => router.push(`/raag/${r.id}` as never)}
                      style={styles.miniRaagPill}
                    >
                      <Text numberOfLines={1} style={styles.miniRaagText}>
                        {r.name} ({r.gujaratiName})
                      </Text>
                    </Pressable>
                  ))}
                  {prahar.nextRecommendedRaags.length === 0 ? (
                    <Text style={styles.praharBoxValue}>Custom</Text>
                  ) : null}
                </View>
              </View>
            </View>

            <View style={styles.praharQuickBtns}>
              <Pressable
                onPress={() => router.push('/raag')}
                style={styles.praharActionPill}
              >
                <Ionicons name="musical-notes" size={14} color="#1E1B4B" />
                <Text style={styles.praharActionText}>Explore Raags</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/toolkit')}
                style={[styles.praharActionPill, { backgroundColor: 'rgba(255,255,255,0.16)' }]}
              >
                <Ionicons name="mic" size={14} color="#FFFFFF" />
                <Text style={[styles.praharActionText, { color: '#FFFFFF' }]}>Artist Toolkit</Text>
              </Pressable>
            </View>
          </LinearGradient>
        ) : null}

        {/* AI Picks for Current Prahar (above Quick Studio Access) */}
        <AiSuggestionsStrip module="home" />

        {/* Main Shortcuts Grid */}
        <SectionTitle
          title="Quick Studio Access"
          actionLabel={reorderingShortcuts ? 'Done' : 'Customize Display & Order'}
          onAction={() => setReorderingShortcuts((v) => !v)}
        />
        {reorderingShortcuts && hiddenShortcutKeys.size > 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>
              {hiddenShortcutKeys.size} shortcut(s) hidden. Tap eye icon to show/hide.
            </Text>
            <Pressable onPress={() => void showAllShortcuts()}>
              <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '800' }}>Show All</Text>
            </Pressable>
          </View>
        ) : null}
        <View style={styles.shortcutGrid}>
          {shortcuts.map((sc) => {
            const isHidden = hiddenShortcutKeys.has(sc.key);
            return (
              <Pressable
                key={sc.key}
                onPress={() => !reorderingShortcuts && router.push(sc.route as never)}
                style={[
                  styles.shortcutTile,
                  {
                    width: tileWidthPct,
                    backgroundColor: colors.surface,
                    borderColor: isHidden ? colors.warning : colors.border,
                    opacity: isHidden ? 0.48 : 1,
                  },
                ]}
              >
                <View style={[styles.shortcutIconWrap, { backgroundColor: `${sc.color}18` }]}>
                  <Ionicons name={sc.icon} size={22} color={sc.color} />
                </View>
                <Text numberOfLines={1} style={[styles.shortcutGuj, { color: colors.text, fontFamily: gujaratiFontBold }]}>
                  {sc.gujLabel}
                </Text>
                <Text numberOfLines={1} style={[styles.shortcutLabel, { color: colors.textSecondary }]}>
                  {sc.label}
                </Text>
                {reorderingShortcuts ? (
                  <View style={styles.reorderBtns}>
                    <Pressable onPress={() => void moveShortcut(sc.key, -1)} style={styles.miniArrow} accessibilityLabel="Move Left">
                      <Ionicons name="chevron-back" size={14} color={colors.primary} />
                    </Pressable>
                    <Pressable onPress={() => void toggleShortcutVisibility(sc.key)} style={styles.miniArrow} accessibilityLabel="Toggle Visibility">
                      <Ionicons name={isHidden ? 'eye-off-outline' : 'eye-outline'} size={14} color={isHidden ? colors.danger : colors.success} />
                    </Pressable>
                    <Pressable onPress={() => void moveShortcut(sc.key, 1)} style={styles.miniArrow} accessibilityLabel="Move Right">
                      <Ionicons name="chevron-forward" size={14} color={colors.primary} />
                    </Pressable>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {/* Home Recommendations */}
        {hasModuleAccess(cloudUser, perms, 'bhajan_library') ? (
          <>
            <SectionTitle
              title="Recently Opened Bhajans"
              actionLabel="See All"
              onAction={() => router.push('/(tabs)/library')}
            />
            {visibleBhajans.map((b) => (
              <Card key={b.id} onPress={() => router.push(`/bhajan/${b.id}` as never)}>
                <View style={styles.itemRow}>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={[styles.itemTitle, { color: colors.text, fontFamily: gujaratiFontBold }]}>
                      {b.title}
                    </Text>
                    <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                      {b.poetWriter || 'Traditional'} • {b.raagName || 'Free Form'} • {b.scaleSur || 'Any Scale'}
                    </Text>
                  </View>
                  <Ionicons
                    name={b.musicTrackId ? 'musical-notes' : 'musical-notes-outline'}
                    size={18}
                    color={b.musicTrackId ? colors.primary : colors.textMuted}
                  />
                </View>
              </Card>
            ))}
          </>
        ) : null}

        {canLists && recentLists.length > 0 ? (
          <>
            <SectionTitle
              title="Recent Performance Lists"
              actionLabel="Open Stage"
              onAction={() => router.push('/(tabs)/performance')}
            />
            {recentLists.map((pl) => (
              <Card key={pl.id} onPress={() => router.push(`/performance/${pl.id}` as never)}>
                <View style={styles.itemRow}>
                  <View style={[styles.colorDot, { backgroundColor: pl.coverColor }]} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={[styles.itemTitle, { color: colors.text, fontFamily: gujaratiFontBold }]}>
                      {pl.title}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      {pl.categoryName} • ~{pl.estimatedMinutes} min
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </View>
              </Card>
            ))}
          </>
        ) : null}

        {recentBooks.length > 0 ? (
          <>
            <SectionTitle title="Recently Opened PDF Books" actionLabel="PDF Books" onAction={() => router.push('/pdf')} />
            {recentBooks.map((book) => (
              <Card key={book.id} onPress={() => router.push(`/pdf/${book.id}?page=${book.lastOpenedPage}` as never)}>
                <View style={styles.itemRow}>
                  <Ionicons name="document-text" size={22} color={colors.saffron} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={[styles.itemTitle, { color: colors.text }]}>{book.title}</Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      Page {book.lastOpenedPage}{book.pageCount ? ` of ${book.pageCount}` : ''} • {book.isDownloaded ? 'Offline Ready' : 'Cloud'}
                    </Text>
                  </View>
                </View>
              </Card>
            ))}
          </>
        ) : null}

        {recentMusic.length > 0 ? (
          <>
            <SectionTitle title="Master Music Tracks" actionLabel="Music Library" onAction={() => router.push('/music')} />
            {recentMusic.map((t) => (
              <Card key={t.id} onPress={() => router.push('/music')}>
                <View style={styles.itemRow}>
                  <Ionicons name="disc" size={20} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={[styles.itemTitle, { color: colors.text }]}>{t.title}</Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      {t.singer || t.category} {t.raagName ? `• ${t.raagName}` : ''}
                    </Text>
                  </View>
                </View>
              </Card>
            ))}
          </>
        ) : null}

        {favoriteRaags.length > 0 ? (
          <>
            <SectionTitle title="Favorite Raags" actionLabel="All Raags" onAction={() => router.push('/raag')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {favoriteRaags.map((r) => (
                <Pressable
                  key={r.id}
                  onPress={() => router.push(`/raag/${r.id}` as never)}
                  style={[styles.raagPill, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <Text style={[styles.raagPillName, { color: colors.text }]}>{r.name}</Text>
                  <Text style={{ color: colors.primary, fontSize: 12, fontFamily: gujaratiFontRegular }}>
                    {r.gujaratiName} • {r.thaat}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        {recentRiyaz.length > 0 ? (
          <>
            <SectionTitle title="Recently Practiced" actionLabel="Riyaz Studio" onAction={() => router.push('/riyaz/studio')} />
            {recentRiyaz.map((s) => (
              <Card key={s.id}>
                <View style={styles.itemRow}>
                  <Ionicons name="checkmark-done-circle" size={20} color={colors.success} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemTitle, { color: colors.text }]}>{s.title}</Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      {formatDuration(s.durationSeconds)} • Sa: {s.tanpuraNote}
                    </Text>
                  </View>
                </View>
              </Card>
            ))}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 40 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  logoBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  appName: { fontSize: 20, fontWeight: '800' },
  greeting: { fontSize: 12, marginTop: 1 },
  topActions: { flexDirection: 'row', gap: 8, flexShrink: 0 },
  roundBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  syncStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  syncStripLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  upcomingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 12,
  },
  upcomingTag: { color: '#FCD34D', fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  upcomingTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', marginTop: 2 },
  upcomingMeta: { color: '#FDE68A', fontSize: 12, marginTop: 1 },
  praharCard: { borderRadius: 16, padding: 14, marginBottom: 10 },
  praharHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  praharBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  praharBadgeText: { color: '#FCD34D', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5 },
  configureLink: { color: '#FDE68A', fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
  praharTitle: { color: '#FFFFFF', fontSize: 21, fontWeight: '800' },
  praharSubtitle: { color: '#E2E8F0', fontSize: 11.5, marginTop: 2, marginBottom: 10 },
  praharGrid: { flexDirection: 'row', gap: 10 },
  praharBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    padding: 11,
  },
  praharBoxLabel: { color: '#FDE68A', fontSize: 11, fontWeight: '800' },
  praharBoxHdr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, gap: 6 },
  viewAllLink: { color: '#FCD34D', fontSize: 10.5, fontWeight: '800', textDecorationLine: 'underline' },
  raagChipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  miniRaagPill: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(252,211,77,0.25)',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  miniRaagText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '700' },
  praharBoxValue: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', lineHeight: 17 },
  praharQuickBtns: { flexDirection: 'row', gap: 10, marginTop: 12 },
  praharActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FBBF24',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  praharActionText: { color: '#1E1B4B', fontWeight: '700', fontSize: 12 },
  shortcutGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  shortcutTile: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 11,
    alignItems: 'center',
    marginBottom: 4,
  },
  shortcutIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  shortcutGuj: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  shortcutLabel: { fontSize: 11, textAlign: 'center', marginTop: 1 },
  reorderBtns: { flexDirection: 'row', gap: 8, marginTop: 6 },
  miniArrow: { padding: 4, borderRadius: 6, backgroundColor: 'rgba(217,119,6,0.12)' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  itemTitle: { fontSize: 15, fontWeight: '700' },
  colorDot: { width: 12, height: 32, borderRadius: 6 },
  raagPill: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginRight: 10,
  },
  raagPillName: { fontSize: 14, fontWeight: '700' },
});

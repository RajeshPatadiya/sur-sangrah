import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Platform, Pressable, Share, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { activityRepo, type ActivityAnalytics } from '@/db/repositories/activityRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import {
  clearCrashReports,
  type CrashReportEntry,
  formatCrashReportText,
  listCrashReports,
} from '@/services/crashLogger';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { ActivityLog } from '@/types/models';
import { confirmAction } from '@/utils/confirmDialog';
import { formatDuration, formatRelativeDate } from '@/utils/format';

export default function AccessLogsAnalyticsScreen() {
  const { colors } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);

  const [analytics, setAnalytics] = useState<ActivityAnalytics | null>(null);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [crashLogs, setCrashLogs] = useState<CrashReportEntry[]>([]);
  const [expandedCrashId, setExpandedCrashId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [an, lg, crashes] = await Promise.all([
      activityRepo.getAnalytics(),
      activityRepo.listRecent(100),
      listCrashReports(),
    ]);
    setAnalytics(an);
    setLogs(lg);
    setCrashLogs(crashes);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const setRetention = async (days: number) => {
    await settingsRepo.updateSettings({ logRetentionDays: days });
    await activityRepo.pruneOldLogs(days);
    await refreshSettings();
    load();
  };

  const shareCrashEntry = async (entry: CrashReportEntry) => {
    const txt = formatCrashReportText(entry);
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(txt);
        Alert.alert('Copied', 'Full stack trace copied to clipboard.');
        return;
      } catch {
        // Fallback below
      }
    }
    try {
      await Share.share({
        title: `Sur Sangrah Crash Report (${entry.name})`,
        message: txt,
      });
    } catch {
      Alert.alert('Crash Stack', txt.slice(0, 1200));
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader title="Activity & Crash Stack Logs" subtitle="Diagnostics, crash traces & usage analytics" showBack />
      <FlatList
        data={logs}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        ListHeaderComponent={
          <View style={{ marginBottom: 12 }}>
            <SectionTitle title={`Crash & Error Stack Traces (${crashLogs.length})`} />
            {crashLogs.length === 0 ? (
              <Card>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons name="shield-checkmark" size={22} color={colors.success} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: '700' }}>Zero Unhandled Crashes Recorded</Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                      Global JS exception, Promise rejection, and React render crash capture is active on Phone & Tablet.
                    </Text>
                  </View>
                </View>
              </Card>
            ) : (
              <View style={{ marginBottom: 8 }}>
                {crashLogs.map((c) => {
                  const isOpen = expandedCrashId === c.id;
                  return (
                    <Card key={c.id} style={{ borderColor: c.isFatal ? colors.danger : colors.warning }}>
                      <Pressable
                        onPress={() => setExpandedCrashId(isOpen ? null : c.id)}
                        style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}
                      >
                        <Ionicons
                          name={c.isFatal ? 'bug' : 'warning'}
                          size={18}
                          color={c.isFatal ? colors.danger : colors.warning}
                          style={{ marginTop: 2 }}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>
                            {c.name}: {c.message}
                          </Text>
                          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                            {formatRelativeDate(c.timestamp)} • {c.source} • {c.device.os.toUpperCase()} {c.device.osVersion} •{' '}
                            {c.device.formFactor === 'desktop'
                              ? 'Desktop'
                              : c.device.isTablet
                                ? 'Tablet'
                                : 'Phone'}{' '}
                            ({c.device.screen})
                          </Text>
                        </View>
                        <Ionicons
                          name={isOpen ? 'chevron-up' : 'chevron-down'}
                          size={18}
                          color={colors.textSecondary}
                        />
                      </Pressable>

                      {isOpen ? (
                        <View style={{ marginTop: 10 }}>
                          <View
                            style={{
                              backgroundColor: '#0B0A1A',
                              borderRadius: 8,
                              padding: 10,
                              borderWidth: 1,
                              borderColor: colors.border,
                            }}
                          >
                            <Text
                              selectable
                              style={{
                                color: '#E2E8F0',
                                fontSize: 11,
                                fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
                              }}
                            >
                              {formatCrashReportText(c)}
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                            <View style={{ flex: 1 }}>
                              <PrimaryButton
                                title="Share / Copy Stack"
                                icon="share-outline"
                                variant="outline"
                                onPress={() => shareCrashEntry(c)}
                              />
                            </View>
                          </View>
                        </View>
                      ) : null}
                    </Card>
                  );
                })}
                <PrimaryButton
                  title="Clear Saved Crash Logs"
                  variant="danger"
                  onPress={async () => {
                    const ok = await confirmAction({
                      title: 'Clear Crash Stack Logs?',
                      message: 'Remove all stored crash reports from device storage?',
                      confirmLabel: 'Clear Crash Logs',
                      destructive: true,
                    });
                    if (!ok) return;
                    await clearCrashReports();
                    load();
                  }}
                />
              </View>
            )}

            {analytics ? (
              <Card>
                <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16, marginBottom: 8 }}>
                  Studio Usage Summary
                </Text>
                <Text style={{ color: colors.textSecondary }}>
                  Total App Launches:{' '}
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{analytics.totalAppLaunches}</Text>
                </Text>
                <Text style={{ color: colors.textSecondary, marginTop: 4 }}>
                  Total Riyaz Time:{' '}
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>
                    {formatDuration(analytics.totalRiyazSeconds)}
                  </Text>
                </Text>

                {analytics.topBhajans.length > 0 ? (
                  <Text style={{ color: colors.textSecondary, marginTop: 8 }}>
                    Top Bhajans: {analytics.topBhajans.map((x) => `${x.title} (${x.count})`).join(', ')}
                  </Text>
                ) : null}
                {analytics.topPdfBooks.length > 0 ? (
                  <Text style={{ color: colors.textSecondary, marginTop: 4 }}>
                    Top PDF Books: {analytics.topPdfBooks.map((x) => `${x.title} (${x.count})`).join(', ')}
                  </Text>
                ) : null}
                {analytics.topRaags.length > 0 ? (
                  <Text style={{ color: colors.textSecondary, marginTop: 4 }}>
                    Most Viewed Raags: {analytics.topRaags.map((x) => `${x.title} (${x.count})`).join(', ')}
                  </Text>
                ) : null}
              </Card>
            ) : null}

            <Card>
              <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 8 }}>
                Log Retention ({settings?.logRetentionDays ?? 90} days)
              </Text>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
                {[30, 90, 180, 365].map((d) => (
                  <Chip key={d} label={`${d}d`} selected={settings?.logRetentionDays === d} onPress={() => setRetention(d)} />
                ))}
              </View>
              <PrimaryButton
                title="Clear Activity History"
                variant="danger"
                onPress={async () => {
                  const ok = await confirmAction({
                    title: 'Clear Activity History?',
                    message: 'Delete all recorded activity log entries? This does not erase your library items.',
                    confirmLabel: 'Clear History',
                    destructive: true,
                  });
                  if (!ok) return;
                  await activityRepo.clearAllLogs();
                  load();
                }}
              />
            </Card>
            <SectionTitle title="Recent Activity Log" />
          </View>
        }
        renderItem={({ item }) => (
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>
                {item.recordTitle || item.eventType.toUpperCase()}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>{formatRelativeDate(item.timestamp)}</Text>
            </View>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              Event: {item.eventType} {item.durationSeconds ? `• ${formatDuration(item.durationSeconds)}` : ''}
            </Text>
          </Card>
        )}
      />
    </SafeAreaView>
  );
}

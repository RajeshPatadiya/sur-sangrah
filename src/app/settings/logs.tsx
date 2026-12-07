import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { activityRepo, type ActivityAnalytics } from '@/db/repositories/activityRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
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

  const load = useCallback(async () => {
    const [an, lg] = await Promise.all([activityRepo.getAnalytics(), activityRepo.listRecent(100)]);
    setAnalytics(an);
    setLogs(lg);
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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader title="Activity Logs & Analytics" subtitle="Privacy-safe usage insights" showBack />
      <FlatList
        data={logs}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        ListHeaderComponent={
          <View style={{ marginBottom: 12 }}>
            {analytics ? (
              <Card>
                <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16, marginBottom: 8 }}>
                  Studio Usage Summary
                </Text>
                <Text style={{ color: colors.textSecondary }}>
                  Total App Launches: <Text style={{ color: colors.text, fontWeight: '700' }}>{analytics.totalAppLaunches}</Text>
                </Text>
                <Text style={{ color: colors.textSecondary, marginTop: 4 }}>
                  Total Riyaz Time: <Text style={{ color: colors.primary, fontWeight: '700' }}>{formatDuration(analytics.totalRiyazSeconds)}</Text>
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

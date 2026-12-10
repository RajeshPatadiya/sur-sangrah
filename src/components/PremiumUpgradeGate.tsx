import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Card, PrimaryButton } from '@/components/ui';
import { PLAN_DURATIONS } from '@/config/accessControl';
import { getUserPlanSummary } from '@/services/planEntitlements';
import { useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';

export function PremiumUpgradeGate({
  featureTitle,
  featureDescription,
  compact = false,
}: {
  featureTitle: string;
  featureDescription?: string;
  compact?: boolean;
}) {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const pkg = useAuthStore((s) => s.accessPackage);
  const perms = useAuthStore((s) => s.effectivePermissions);
  const globalSettings = useAuthStore((s) => s.globalSettings);
  const summary = getUserPlanSummary(user, pkg, perms, globalSettings);

  return (
    <Card style={{ borderColor: `${colors.primary}45`, borderWidth: 1.5 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={[styles.iconWrap, { backgroundColor: `${colors.primary}18` }]}>
          <Ionicons name="sparkles" size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
            {featureTitle}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
            {summary.isExpired
              ? 'Your subscription plan expired. Account is in Free Mode.'
              : `Current Plan: ${summary.planName} (${summary.durationLabel})`}
          </Text>
        </View>
        <View style={[styles.lockBadge, { backgroundColor: `${colors.warning}20` }]}>
          <Ionicons name="lock-closed" size={12} color={colors.warning} />
          <Text style={{ color: colors.warning, fontSize: 10, fontWeight: '800' }}>PREMIUM</Text>
        </View>
      </View>

      {featureDescription ? (
        <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 8, lineHeight: 19 }}>
          {featureDescription}
        </Text>
      ) : null}

      {!compact ? (
        <>
          <View style={[styles.listBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12, marginBottom: 6 }}>
              Included in Paid SaaS Plans:
            </Text>
            {summary.upgradeHighlights.map((point, idx) => (
              <View key={`up_${idx}`} style={styles.bulletRow}>
                <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                <Text style={{ color: colors.text, fontSize: 12, flex: 1 }}>{point}</Text>
              </View>
            ))}
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {PLAN_DURATIONS.map((d) => (
              <View
                key={d.id}
                style={[styles.durPill, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '700' }}>
                  {d.shortLabel}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}

      <View style={{ marginTop: 12 }}>
        <PrimaryButton
          title="View Plan Benefits & Upgrade"
          icon="ribbon-outline"
          onPress={() => router.push('/settings/plan' as never)}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  listBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 5,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  durPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
});

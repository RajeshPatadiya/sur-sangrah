import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { PLAN_DURATIONS } from '@/config/accessControl';
import { buildOwnLocalBackupPayload, getUserPlanSummary } from '@/services/planEntitlements';
import { useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import { copyTextToClipboardOrShare, saveDocumentFile } from '@/utils/platformFile';

export default function PlanAndFeaturesScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const pkg = useAuthStore((s) => s.accessPackage);
  const perms = useAuthStore((s) => s.effectivePermissions);
  const globalSettings = useAuthStore((s) => s.globalSettings);
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const summary = getUserPlanSummary(user, pkg, perms, globalSettings);

  const [backingUp, setBackingUp] = useState(false);

  const handlePersonalBackup = async () => {
    const uid = user?.id || 'local';
    setBackingUp(true);
    try {
      const payload = await buildOwnLocalBackupPayload(uid);
      const jsonText = JSON.stringify(payload, null, 2);
      const { uri } = await saveDocumentFile(
        'backups',
        `sur_sangrah_my_content_${new Date().toISOString().slice(0, 10)}.json`,
        jsonText,
        'application/json'
      );
      await copyTextToClipboardOrShare(jsonText, 'My Sur Sangrah Local Backup');
      Alert.alert(
        'Personal Backup Ready',
        `Exported ${payload.totalRecords} records created by your account.\nSaved to: ${uri}`
      );
    } catch (err) {
      Alert.alert('Backup Error', err instanceof Error ? err.message : 'Unable to export backup.');
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="My Subscription Plan & Features"
        subtitle={summary.isFreeMode ? 'Free Local Mode Active' : `${summary.planName} • Active`}
        showBack
      />

      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 48 }}>
        {/* Active Plan Banner */}
        <Card
          style={{
            borderColor: summary.isFreeMode ? `${colors.warning}60` : `${colors.success}60`,
            borderWidth: 1.5,
          }}
        >
          <View style={styles.planTop}>
            <View
              style={[
                styles.badgeCircle,
                {
                  backgroundColor: summary.isFreeMode ? `${colors.warning}1E` : `${colors.success}1E`,
                },
              ]}
            >
              <Ionicons
                name={summary.isAdmin ? 'shield-checkmark' : summary.isFreeMode ? 'person-outline' : 'ribbon'}
                size={24}
                color={summary.isFreeMode ? colors.warning : colors.success}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '900', fontSize: 17 }}>
                {summary.planName}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 2 }}>
                Duration: {summary.durationLabel}
                {summary.expiresAt && !summary.isAdmin
                  ? ` • Expires ${summary.expiresAt.slice(0, 10)}${summary.daysRemaining !== null ? ` (${summary.daysRemaining}d left)` : ''}`
                  : ''}
              </Text>
            </View>
            <View
              style={[
                styles.statusPill,
                { backgroundColor: summary.isFreeMode ? colors.warning : colors.success },
              ]}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '900' }}>
                {summary.isAdmin ? 'ADMIN' : summary.isExpired ? 'EXPIRED' : summary.isFreeMode ? 'FREE' : 'PRO'}
              </Text>
            </View>
          </View>

          <View style={styles.entitlementRow}>
            <Chip label={`AI Studio: ${summary.canUseAi ? 'Included' : 'Paid Plan'}`} selected={summary.canUseAi} />
            <Chip
              label={`Premium Themes: ${summary.canUsePremiumTheme ? 'Unlocked' : 'Paid Plan'}`}
              selected={summary.canUsePremiumTheme}
            />
            <Chip
              label={`Cloud Sync & Export: ${summary.canUseCloudSync ? 'Unlocked' : 'Local Only'}`}
              selected={summary.canUseCloudSync}
            />
          </View>

          <PrimaryButton
            title="Refresh Plan Status from Cloud"
            icon="refresh"
            variant="outline"
            onPress={() => void refreshSession()}
            style={{ marginTop: 10 }}
          />
        </Card>

        {/* Current Plan Capabilities */}
        <SectionTitle title="Included in Your Current Plan" />
        <Card>
          {summary.currentHighlights.map((line, i) => (
            <View key={`cur_${i}`} style={styles.bulletRow}>
              <Ionicons name="checkmark-circle" size={16} color={colors.success} />
              <Text style={{ color: colors.text, fontSize: 13, flex: 1, lineHeight: 19 }}>{line}</Text>
            </View>
          ))}
        </Card>

        {/* Paid SaaS Plan Highlights (Managed by Admin) */}
        <SectionTitle title="Paid SaaS Plan Benefits & Durations" />
        <Card>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 10 }}>
            Upgrade with your Administrator to unlock full cloud storage, AI features, Premium App Themes, and complete master libraries:
          </Text>
          {summary.upgradeHighlights.map((line, i) => (
            <View key={`upg_${i}`} style={styles.bulletRow}>
              <Ionicons
                name={summary.isFreeMode ? 'sparkles-outline' : 'checkmark-done-circle'}
                size={16}
                color={colors.primary}
              />
              <Text style={{ color: colors.text, fontSize: 13, flex: 1, lineHeight: 19 }}>{line}</Text>
            </View>
          ))}

          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12.5, marginTop: 12, marginBottom: 6 }}>
            Available Plan Durations:
          </Text>
          <View style={styles.durGrid}>
            {PLAN_DURATIONS.map((d) => (
              <View
                key={d.id}
                style={[styles.durPill, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
              >
                <Text style={{ color: colors.text, fontSize: 11.5, fontWeight: '700' }}>{d.label}</Text>
              </View>
            ))}
          </View>
        </Card>

        {/* Personal Local Backup for User's Own Content */}
        <SectionTitle title="Personal Local Backup (Your Own Content)" />
        <Card>
          <Text style={{ color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 }}>
            Backup your own personally created Bhajan lyrics, Saakhi verses, Setlists, Events, and Posters as a portable JSON file anytime — even in Free Mode.
          </Text>
          <PrimaryButton
            title={backingUp ? 'Preparing Backup...' : 'Backup My Created Content (JSON)'}
            icon="download-outline"
            disabled={backingUp}
            onPress={() => void handlePersonalBackup()}
            style={{ marginTop: 10 }}
          />
          {summary.canExportGlobal ? (
            <PrimaryButton
              title="Open Full Cloud Backup & Archive"
              icon="archive-outline"
              variant="secondary"
              onPress={() => router.push('/settings/backup')}
              style={{ marginTop: 8 }}
            />
          ) : null}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  planTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badgeCircle: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  entitlementRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 8,
  },
  durGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  durPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
});

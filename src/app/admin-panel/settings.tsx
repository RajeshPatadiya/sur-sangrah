import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { Chip, PrimaryButton } from '@/components/ui';
import { PAID_PLAN_DEFAULT_HIGHLIGHTS } from '@/config/accessControl';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { cloudApi } from '@/services/cloudApi';
import { useAppStore } from '@/stores/useAppStore';
import { applyCentralGlobalSettings, useAuthStore } from '@/stores/useAuthStore';
import type { AccessPackage, CloudGlobalSettings, StorageArchitecturePreset } from '@/types/models';

export default function AdminPanelSettingsScreen() {
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const settings = useAppStore((s) => s.settings);

  const [globalForm, setGlobalForm] = useState<CloudGlobalSettings | null>(null);
  const [packages, setPackages] = useState<AccessPackage[]>([]);
  const [paidHighlightsText, setPaidHighlightsText] = useState(
    PAID_PLAN_DEFAULT_HIGHLIGHTS.join('\n')
  );
  const [timeFormat, setTimeFormat] = useState<'12h' | '24h'>(settings?.timeFormat === '24h' ? '24h' : '12h');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [boot, pRes, localSettings] = await Promise.all([
        cloudApi.bootstrap(),
        cloudApi.adminListPackages(),
        settingsRepo.getSettings(),
      ]);
      if (boot.globalSettings) {
        setGlobalForm(boot.globalSettings);
        const list =
          boot.globalSettings.paidPlanFeatureHighlights &&
          boot.globalSettings.paidPlanFeatureHighlights.length > 0
            ? boot.globalSettings.paidPlanFeatureHighlights
            : PAID_PLAN_DEFAULT_HIGHLIGHTS;
        setPaidHighlightsText(list.join('\n'));
      }
      setPackages(pRes.packages);
      setTimeFormat(localSettings.timeFormat === '24h' ? '24h' : '12h');
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to load settings');
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const handleSaveGlobal = async () => {
    if (!globalForm) return;
    setBusyMsg('Publishing global config & SaaS plan highlights...');
    try {
      const highlights = paidHighlightsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await settingsRepo.updateSettings({
        timeFormat,
        keepScreenAwake: globalForm.defaultKeepScreenAwake !== false,
        backgroundAudioEnabled: globalForm.defaultBackgroundAudio !== false,
      });
      const res = await cloudApi.adminUpdateGlobalSettings({
        ...globalForm,
        paidPlanFeatureHighlights: highlights,
      });
      setGlobalForm(res.globalSettings);
      await applyCentralGlobalSettings(res.globalSettings);
      await refreshSession();
      setBanner('Global configuration & Paid Plan showcase list published.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusyMsg(null);
    }
  };

  return (
    <AdminDashboardShell
      activeKey="settings"
      title="Global App Config & SaaS Feature Highlights"
      subtitle="Branding, Free Mode limits, Paid Plan benefits checklist & audio/display defaults"
      onRefresh={load}
      busyMsg={busyMsg}
      statusBanner={banner}
    >
      {globalForm ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Central Application Policy</Text>

          <Text style={styles.lbl}>Application Name</Text>
          <TextInput
            value={globalForm.appName}
            onChangeText={(v) => setGlobalForm({ ...globalForm, appName: v })}
            style={styles.input}
          />

          <Text style={styles.lbl}>Home Announcement Banner</Text>
          <TextInput
            value={globalForm.announcementBanner}
            onChangeText={(v) => setGlobalForm({ ...globalForm, announcementBanner: v })}
            placeholder="Optional notice banner shown in user Home tab"
            placeholderTextColor="#94A3B8"
            style={styles.input}
          />

          <Text style={styles.lbl}>Global Time Format</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label="12-Hour (AM/PM)" selected={timeFormat === '12h'} onPress={() => setTimeFormat('12h')} />
            <Chip label="24-Hour (00:00)" selected={timeFormat === '24h'} onPress={() => setTimeFormat('24h')} />
          </View>

          <Text style={styles.lbl}>Default Storage Architecture</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(
                [
                  ['central_cloud_only', 'Central Cloud D1'],
                  ['google_drive_plus_central_cloud', 'Drive + Central Cloud'],
                  ['google_drive_only', 'Google Drive Only'],
                  ['individual_local', 'Local SQLite Only'],
                ] as [StorageArchitecturePreset, string][]
              ).map(([id, lbl]) => (
                <Chip
                  key={id}
                  label={lbl}
                  selected={globalForm.defaultStorageMode === id}
                  onPress={() => setGlobalForm({ ...globalForm, defaultStorageMode: id })}
                />
              ))}
            </View>
          </ScrollView>

          <Text style={styles.lbl}>Default Package for Newly Approved Users</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {packages.map((p) => (
                <Chip
                  key={p.id}
                  label={p.name}
                  selected={globalForm.defaultPackageId === p.id}
                  onPress={() => setGlobalForm({ ...globalForm, defaultPackageId: p.id })}
                />
              ))}
            </View>
          </ScrollView>

          <View style={styles.switchList}>
            <View style={styles.switchRow}>
              <Text style={styles.switchLbl}>Default Whole-App Screen Awake</Text>
              <Switch
                value={globalForm.defaultKeepScreenAwake !== false}
                onValueChange={(v) => setGlobalForm({ ...globalForm, defaultKeepScreenAwake: v })}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLbl}>Default Background Music Playback</Text>
              <Switch
                value={globalForm.defaultBackgroundAudio !== false}
                onValueChange={(v) => setGlobalForm({ ...globalForm, defaultBackgroundAudio: v })}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLbl}>Allow New User Self-Registration</Text>
              <Switch
                value={globalForm.allowSelfRegistration}
                onValueChange={(v) => setGlobalForm({ ...globalForm, allowSelfRegistration: v })}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLbl}>Require Admin Approval Before Access</Text>
              <Switch
                value={globalForm.requireAdminApproval}
                onValueChange={(v) => setGlobalForm({ ...globalForm, requireAdminApproval: v })}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLbl}>Allow Admin Sign-In Inside End-User App</Text>
              <Switch
                value={globalForm.allowAdminSelfLogin !== false}
                onValueChange={(v) => setGlobalForm({ ...globalForm, allowAdminSelfLogin: v })}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLbl}>Maintenance Mode (Lock Non-Admin Users)</Text>
              <Switch
                value={globalForm.maintenanceMode}
                onValueChange={(v) => setGlobalForm({ ...globalForm, maintenanceMode: v })}
              />
            </View>
          </View>

          <PrimaryButton
            title="Publish Common Settings & Plan Highlights"
            icon="cloud-upload-outline"
            onPress={handleSaveGlobal}
            style={{ marginTop: 12 }}
          />
        </View>
      ) : null}

      {/* Paid Plan Feature Showcase & Free Plan Caps */}
      {globalForm ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>SaaS Paid Plan Feature Showcase & Free Mode Limit</Text>
          <Text style={styles.cardSub}>
            Edit the exact bullet points displayed to Free Mode users in the &ldquo;Plan Benefits &amp; Upgrade&rdquo; screen across Mobile &amp; Web.
          </Text>
          <Text style={styles.lbl}>Free Mode Max Local Items Limit</Text>
          <TextInput
            value={String(globalForm.freePlanMaxLocalItems ?? 25)}
            onChangeText={(v) =>
              setGlobalForm({ ...globalForm, freePlanMaxLocalItems: Number(v) || 25 })
            }
            keyboardType="number-pad"
            style={styles.input}
          />
          <Text style={styles.lbl}>Paid Plan Feature Bullet Points (One Per Line)</Text>
          <TextInput
            value={paidHighlightsText}
            onChangeText={setPaidHighlightsText}
            multiline
            placeholder="One feature highlight per line..."
            style={[styles.input, { minHeight: 120, textAlignVertical: 'top' }]}
          />
          <PrimaryButton
            title="Save Plan Showcase List"
            icon="ribbon-outline"
            onPress={handleSaveGlobal}
            style={{ marginTop: 12 }}
          />
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Dedicated Admin Submodules</Text>
        <Text style={styles.cardSub}>
          Each subsystem now has its own dedicated control screen in the sidebar:
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Pressable onPress={() => router.push('/admin-panel/prahar' as never)} style={styles.quickBtn}>
            <Text style={styles.quickBtnText}>8-Prahar Timetable →</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/admin-panel/storage' as never)} style={styles.quickBtn}>
            <Text style={styles.quickBtnText}>Storage & Databases →</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/admin-panel/integrations' as never)} style={styles.quickBtn}>
            <Text style={styles.quickBtnText}>Integrations & Cloud Access →</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/admin-panel/trash' as never)} style={styles.quickBtn}>
            <Text style={styles.quickBtnText}>Admin Master Trash →</Text>
          </Pressable>
        </View>
      </View>
    </AdminDashboardShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ADMIN_THEME.cardBg,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    borderRadius: 14,
    padding: 14,
  },
  cardTitle: { color: ADMIN_THEME.textPrimary, fontSize: 15, fontWeight: '800' },
  cardSub: { color: ADMIN_THEME.textSecondary, fontSize: 12, marginTop: 2, marginBottom: 8 },
  lbl: { color: ADMIN_THEME.textSecondary, fontSize: 11.5, fontWeight: '700', marginTop: 12, marginBottom: 6 },
  quickBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: ADMIN_THEME.accentSoft,
    borderWidth: 1,
    borderColor: ADMIN_THEME.accent,
  },
  quickBtnText: { color: ADMIN_THEME.accent, fontWeight: '700', fontSize: 12 },
  input: {
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
    color: ADMIN_THEME.textPrimary,
  },
  switchList: { marginTop: 10, borderTopWidth: 1, borderTopColor: ADMIN_THEME.cardBorder },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  switchLbl: { color: ADMIN_THEME.textPrimary, fontSize: 13, fontWeight: '600', flex: 1, paddingRight: 8 },
  praharRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: ADMIN_THEME.cardBorder,
  },
  timeInput: {
    width: 68,
    textAlign: 'center',
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    paddingVertical: 5,
    fontSize: 12.5,
    color: ADMIN_THEME.textPrimary,
  },
});

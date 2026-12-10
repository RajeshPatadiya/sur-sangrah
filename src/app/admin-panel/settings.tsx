import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { Chip, PrimaryButton } from '@/components/ui';
import { raagRepo } from '@/db/repositories/raagRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { cloudApi } from '@/services/cloudApi';
import { useAppStore } from '@/stores/useAppStore';
import { applyCentralGlobalSettings, useAuthStore } from '@/stores/useAuthStore';
import type { AccessPackage, CloudGlobalSettings, Prahar, StorageArchitecturePreset } from '@/types/models';

export default function AdminPanelSettingsScreen() {
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const settings = useAppStore((s) => s.settings);

  const [globalForm, setGlobalForm] = useState<CloudGlobalSettings | null>(null);
  const [packages, setPackages] = useState<AccessPackage[]>([]);
  const [prahars, setPrahars] = useState<Prahar[]>([]);
  const [timeFormat, setTimeFormat] = useState<'12h' | '24h'>(settings?.timeFormat === '24h' ? '24h' : '12h');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [boot, pRes, prList, localSettings] = await Promise.all([
        cloudApi.bootstrap(),
        cloudApi.adminListPackages(),
        raagRepo.listPrahars(),
        settingsRepo.getSettings(),
      ]);
      if (boot.globalSettings) setGlobalForm(boot.globalSettings);
      setPackages(pRes.packages);
      setPrahars(prList);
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
    setBusyMsg('Publishing common configuration to Central Cloud...');
    try {
      await settingsRepo.updateSettings({
        timeFormat,
        keepScreenAwake: globalForm.defaultKeepScreenAwake !== false,
        backgroundAudioEnabled: globalForm.defaultBackgroundAudio !== false,
      });
      const res = await cloudApi.adminUpdateGlobalSettings(globalForm);
      setGlobalForm(res.globalSettings);
      await applyCentralGlobalSettings(res.globalSettings);
      await refreshSession();
      setBanner('Common settings published globally to Android, iOS & Web.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusyMsg(null);
    }
  };

  return (
    <AdminDashboardShell
      title="Common Config & Prahar Timetable"
      subtitle="Control central branding, access policies, awake/background defaults & 8-Prahar windows"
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
            title="Publish Common Settings Globally"
            icon="cloud-upload-outline"
            onPress={handleSaveGlobal}
            style={{ marginTop: 12 }}
          />
        </View>
      ) : null}

      {/* Prahar Timetable Editor */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>8-Prahar Master Timetable Windows</Text>
        <Text style={styles.cardSub}>Configure singing windows shown across Home, Raag Explorer & AI Recommendations.</Text>
        {prahars.map((p, idx) => (
          <View key={p.id} style={styles.praharRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: ADMIN_THEME.textPrimary, fontWeight: '700', fontSize: 13 }}>
                {p.gujaratiName}
              </Text>
              <Text numberOfLines={1} style={{ color: ADMIN_THEME.textMuted, fontSize: 11 }}>{p.name}</Text>
            </View>
            <TextInput
              value={p.startTime24}
              onChangeText={(v) =>
                setPrahars((prev) => prev.map((x, i) => (i === idx ? { ...x, startTime24: v } : x)))
              }
              style={styles.timeInput}
            />
            <Text style={{ color: ADMIN_THEME.textMuted }}>–</Text>
            <TextInput
              value={p.endTime24}
              onChangeText={(v) =>
                setPrahars((prev) => prev.map((x, i) => (i === idx ? { ...x, endTime24: v } : x)))
              }
              style={styles.timeInput}
            />
          </View>
        ))}

        <PrimaryButton
          title="Save Prahar Timetable & Queue Sync"
          icon="time-outline"
          onPress={async () => {
            setBusyMsg('Saving Prahar windows...');
            try {
              for (const p of prahars) {
                await raagRepo.updatePraharSchedule(p.id, {
                  startTime24: p.startTime24,
                  endTime24: p.endTime24,
                  name: p.name,
                });
              }
              bumpRevision();
              setBanner('Prahar schedule saved locally and queued for sync.');
            } finally {
              setBusyMsg(null);
            }
          }}
          style={{ marginTop: 12 }}
        />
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

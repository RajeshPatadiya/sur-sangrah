import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { setAppPin } from '@/components/PinLockGate';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { APP_CONFIG } from '@/config/appConfig';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import {
  applyReminderSchedules,
  DEFAULT_REMINDER_CONFIG,
  type ReminderConfig,
} from '@/services/notificationService';
import { describeStorageMode } from '@/services/storageBackends/backendRegistry';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { ACCENT_PRESETS } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import type { AccentPalette, GujaratiFontFamily, LayoutDensity, ThemeMode, UserProfile } from '@/types/models';
import { safeJsonParse } from '@/utils/format';

export default function SettingsScreen() {
  const { colors } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const cloudUser = useAuthStore((s) => s.user);
  const accessPackage = useAuthStore((s) => s.accessPackage);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [appName, setAppName] = useState(settings?.appName || APP_CONFIG.defaultAppName);
  const [pinInput, setPinInput] = useState('');
  const [reminders, setReminders] = useState<ReminderConfig>(
    safeJsonParse<ReminderConfig>(settings?.reminderConfigJson, DEFAULT_REMINDER_CONFIG)
  );

  useEffect(() => {
    settingsRepo.getProfile().then(setProfile);
  }, []);

  const updateSettings = async (patch: Parameters<typeof settingsRepo.updateSettings>[0]) => {
    await settingsRepo.updateSettings(patch);
    await refreshSettings();
  };

  const toggleReminder = async (key: keyof ReminderConfig, enabled: boolean) => {
    const next = { ...reminders, [key]: { ...reminders[key], enabled } };
    setReminders(next);
    await updateSettings({ reminderConfigJson: JSON.stringify(next) });
    await applyReminderSchedules();
  };

  const handleEnablePin = async () => {
    if (pinInput.trim().length < 4) {
      Alert.alert('Invalid PIN', 'Enter at least 4 digits.');
      return;
    }
    await setAppPin(pinInput.trim());
    await updateSettings({ appLockEnabled: true });
    setPinInput('');
    Alert.alert('App Lock Enabled', 'Sur Sangrah will require your PIN on launch/resume.');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader title="Settings & Security" subtitle="Appearance • Audio • Drive • Privacy" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {/* Account & Configurable App Name */}
        <SectionTitle title="Account & Branding" />
        <Card>
          <Text style={styles.lbl}>Application Name (Configurable)</Text>
          <TextInput
            value={appName}
            onChangeText={setAppName}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
          />
          {profile ? (
            <>
              <Text style={[styles.lbl, { marginTop: 10 }]}>Artist / Singer Name</Text>
              <TextInput
                value={profile.stageName}
                onChangeText={(v) => setProfile({ ...profile, stageName: v })}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
              />
            </>
          ) : null}
          <PrimaryButton
            title="Save Profile & App Name"
            style={{ marginTop: 10 }}
            onPress={async () => {
              await updateSettings({ appName: appName.trim() || APP_CONFIG.defaultAppName });
              if (profile) await settingsRepo.updateProfile(profile);
              Alert.alert('Saved', 'Profile and app name updated.');
            }}
          />
        </Card>

        {/* Quick Navigation Sections */}
        {cloudUser?.role === 'admin' ? (
          <Card onPress={() => router.push('/admin' as never)} style={{ borderColor: colors.primary, borderWidth: 1.5 }}>
            <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 11 }}>ADMINISTRATOR</Text>
            <Text style={{ color: colors.text, fontWeight: '700', marginTop: 2 }}>Admin Control Panel</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              Approve users, manage access packages, common app config & central master data
            </Text>
          </Card>
        ) : null}
        <Card onPress={() => router.push('/auth' as never)}>
          <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 11 }}>CENTRAL CLOUD ACCOUNT</Text>
          <Text style={{ color: colors.text, fontWeight: '700', marginTop: 2 }}>
            {cloudUser ? `@${cloudUser.username} (${cloudUser.role})` : 'Sign In / Cloud Profile'}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
            {cloudUser
              ? `Package: ${cloudUser.role === 'admin' ? 'Full Access' : accessPackage?.name || 'Default'}`
              : 'Connect to Central Cloudflare D1 database across Web, Android & iOS'}
          </Text>
        </Card>
        <Card onPress={() => router.push('/settings/storage')}>
          <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 11 }}>STORAGE & DATABASE MODE</Text>
          <Text style={{ color: colors.text, fontWeight: '700', marginTop: 2 }}>{describeStorageMode(settings)}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
            Choose Google Drive, MongoDB, MySQL, PostgreSQL/REST, or Local SQLite only
          </Text>
        </Card>
        <Card onPress={() => router.push('/drive')}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>Google Drive & Sync Settings</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Account, Wi-Fi only, auto-sync & conflicts</Text>
        </Card>
        <Card onPress={() => router.push('/settings/integrations/notion' as never)}>
          <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 11 }}>INTEGRATIONS</Text>
          <Text style={{ color: colors.text, fontWeight: '700', marginTop: 2 }}>Notion Workspace, Import & Sync</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>OAuth / internal token, Import Center, category mapping & 2-way sync</Text>
        </Card>
        <Card onPress={() => router.push('/raag/timetable')}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>Raag & Prahar Timetable</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Timezone ({settings?.timezone}) & 8-Prahar windows</Text>
        </Card>
        <Card onPress={() => router.push('/settings/backup')}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>Backup & Migration</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>JSON, CSV, TXT, PDF, ZIP, Notion backup & idempotent seeders</Text>
        </Card>
        <Card onPress={() => router.push('/settings/logs')}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>Access Logs & Analytics</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Usage insights, retention ({settings?.logRetentionDays}d) & clear</Text>
        </Card>

        {/* Appearance */}
        <SectionTitle title="Appearance & Gujarati Typography" />
        <Card>
          <Text style={styles.lbl}>Theme Mode</Text>
          <View style={styles.chipRow}>
            {(['system', 'light', 'dark'] as ThemeMode[]).map((m) => (
              <Chip key={m} label={m.toUpperCase()} selected={settings?.themeMode === m} onPress={() => updateSettings({ themeMode: m })} />
            ))}
          </View>

          <Text style={[styles.lbl, { marginTop: 12 }]}>Accent Color Palette</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
            {(Object.keys(ACCENT_PRESETS) as AccentPalette[]).map((acc) => (
              <Chip
                key={acc}
                label={ACCENT_PRESETS[acc].name}
                selected={settings?.accentPalette === acc}
                color={ACCENT_PRESETS[acc].primaryLight}
                onPress={() => updateSettings({ accentPalette: acc })}
              />
            ))}
          </ScrollView>

          <Text style={[styles.lbl, { marginTop: 12 }]}>Gujarati Font Preference</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
            {(
              [
                ['noto_sans', 'Noto Sans Gujarati'],
                ['noto_serif', 'Noto Serif Gujarati'],
                ['system', 'System Default'],
              ] as [GujaratiFontFamily, string][]
            ).map(([gf, lbl]) => (
              <Chip key={gf} label={lbl} selected={settings?.gujaratiFont === gf} onPress={() => updateSettings({ gujaratiFont: gf })} />
            ))}
          </ScrollView>

          <Text style={[styles.lbl, { marginTop: 12 }]}>Layout Density</Text>
          <View style={styles.chipRow}>
            {(['comfortable', 'compact'] as LayoutDensity[]).map((d) => (
              <Chip key={d} label={d.toUpperCase()} selected={settings?.layoutDensity === d} onPress={() => updateSettings({ layoutDensity: d })} />
            ))}
          </View>
        </Card>

        {/* Reminders & Notifications */}
        <SectionTitle title="Smart Reminders" />
        <Card>
          {(
            [
              ['dailyRiyaz', 'Daily Riyaz Reminder'],
              ['scheduledPractice', 'Scheduled Practice Reminder'],
              ['favoriteBhajanPractice', 'Favorite Bhajan Practice'],
              ['currentPraharRaag', 'Current Prahar Raag Alert'],
              ['pendingSync', 'Pending Sync Reminder'],
              ['backupReminder', 'Weekly Backup Reminder'],
            ] as [keyof ReminderConfig, string][]
          ).map(([key, label]) => (
            <View key={key} style={styles.switchRow}>
              <Text style={{ color: colors.text }}>{label}</Text>
              <Switch value={reminders[key].enabled} onValueChange={(v) => toggleReminder(key, v)} />
            </View>
          ))}
        </Card>

        {/* Security & Recovery */}
        <SectionTitle title="Recovery & Master Trash Bin" />
        <Card onPress={() => router.push('/settings/trash' as never)}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>Open Master Trash Bin</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
            Restore deleted Bhajans, PDFs, music tracks, posters, and setlists, or erase permanently.
          </Text>
        </Card>

        {/* Security */}
        <SectionTitle title="App Lock & Security" />
        <Card>
          <View style={styles.switchRow}>
            <Text style={{ color: colors.text, fontWeight: '600' }}>App Lock Enabled</Text>
            <Switch
              value={settings?.appLockEnabled ?? false}
              onValueChange={(v) => updateSettings({ appLockEnabled: v })}
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: colors.text }}>Allow Biometrics (Fingerprint / Face)</Text>
            <Switch
              value={settings?.biometricEnabled ?? false}
              onValueChange={(v) => updateSettings({ biometricEnabled: v })}
            />
          </View>
          <TextInput
            value={pinInput}
            onChangeText={setPinInput}
            keyboardType="number-pad"
            secureTextEntry
            placeholder="Set 4-8 Digit App PIN"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 8 }]}
          />
          <PrimaryButton title="Set / Update PIN" onPress={handleEnablePin} style={{ marginTop: 8 }} />
        </Card>

        {/* About */}
        <SectionTitle title="About" />
        <Card>
          <Text style={{ color: colors.text, fontWeight: '700' }}>
            {settings?.appName || APP_CONFIG.defaultAppName} v{APP_CONFIG.appVersion} (Build {APP_CONFIG.buildVersion})
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6, lineHeight: 18 }}>
            Offline-first personal music ecosystem. Google Drive permissions (`drive.file` & `drive.metadata.readonly`) are requested solely to store and synchronize your Sur Sangrah folders, PDFs, audio, posters, and backups. OAuth tokens are stored exclusively in device SecureStore.
          </Text>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  lbl: { fontSize: 12, fontWeight: '700', color: '#64748B', textTransform: 'uppercase' },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 15, marginTop: 4 },
  chipRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
});

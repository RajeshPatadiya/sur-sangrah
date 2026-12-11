import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { notionRepo } from '@/db/repositories/notionRepo';
import { parseAdminDeveloperConfig, settingsRepo } from '@/db/repositories/settingsRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { cloudApi } from '@/services/cloudApi';
import { secureBackendCredentials } from '@/services/storageBackends/secureBackendCredentials';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import type { AdminDeveloperConfig } from '@/types/models';
import { showNotice } from '@/utils/confirmDialog';

export default function AdminIntegrationsScreen() {
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const globalSettings = useAuthStore((s) => s.globalSettings);
  const user = useAuthStore((s) => s.user);
  const refreshSession = useAuthStore((s) => s.refreshSession);

  const [masterNotionConnCount, setMasterNotionConnCount] = useState(0);
  const [driveEmail, setDriveEmail] = useState<string | null>(null);
  const [openAiKey, setOpenAiKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [devCfg, setDevCfg] = useState<AdminDeveloperConfig>(() =>
    parseAdminDeveloperConfig(settings?.developerConfigJson)
  );
  const [allowSelfReg, setAllowSelfReg] = useState(globalSettings?.allowSelfRegistration ?? true);
  const [requireApproval, setRequireApproval] = useState(globalSettings?.requireAdminApproval ?? true);
  const [allowAdminSelfLogin, setAllowAdminSelfLogin] = useState(
    globalSettings?.allowAdminSelfLogin ?? true
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void Promise.resolve().then(() => {
      setDevCfg(parseAdminDeveloperConfig(settings?.developerConfigJson));
      if (globalSettings) {
        setAllowSelfReg(globalSettings.allowSelfRegistration);
        setRequireApproval(globalSettings.requireAdminApproval);
        setAllowAdminSelfLogin(globalSettings.allowAdminSelfLogin ?? true);
      }
    });
    Promise.all([
      notionRepo.listConnections('master').catch(() => []),
      syncRepo.getDriveAccount().catch(() => null),
      secureBackendCredentials.getOpenAiApiKey().catch(() => ''),
      secureBackendCredentials.getGeminiApiKey().catch(() => ''),
    ]).then(([conns, acct, oai, gem]) => {
      setMasterNotionConnCount(conns.length);
      setDriveEmail(acct?.email ?? null);
      setOpenAiKey(oai);
      setGeminiKey(gem);
    });
  }, [settings, globalSettings]);

  const saveIntegrationControls = async () => {
    setSaving(true);
    try {
      await Promise.all([
        secureBackendCredentials.saveOpenAiApiKey(openAiKey),
        secureBackendCredentials.saveGeminiApiKey(geminiKey),
      ]);
      const jsonStr = JSON.stringify(devCfg);
      await settingsRepo.updateSettings({ developerConfigJson: jsonStr });
      await cloudApi
        .adminUpdateGlobalSettings({
          allowSelfRegistration: allowSelfReg,
          requireAdminApproval: requireApproval,
          allowAdminSelfLogin,
          developerConfigJson: jsonStr,
        })
        .catch(() => undefined);
      await refreshSettings();
      await refreshSession().catch(() => undefined);
      showNotice('Saved', 'Integrations, Cloud Access Policy & AI Keys updated.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminDashboardShell
      activeKey="integrations"
      title="Integrations & Cloud Access"
      subtitle="Manage Master Notion Sync, Google Drive Origin, AI API Keys & Cloud Access Rules"
    >
      {/* Cloud Account & Access */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Cloud Account & Access Control</Text>
        <Text style={styles.hint}>
          Active Admin: {user?.displayName || 'Admin'} (@{user?.username || 'admin'}) • Default role policy managed in Central D1.
        </Text>
        <View style={styles.switchRow}>
          <Text style={styles.switchLbl}>Allow New User Self-Registration</Text>
          <Switch value={allowSelfReg} onValueChange={setAllowSelfReg} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLbl}>Require Admin Approval Before Login</Text>
          <Switch value={requireApproval} onValueChange={setRequireApproval} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLbl}>Allow Admin Sign-In on End-User App</Text>
          <Switch value={allowAdminSelfLogin} onValueChange={setAllowAdminSelfLogin} />
        </View>
        <View style={styles.btnRow}>
          <Pressable onPress={() => router.push('/admin-panel/users')} style={styles.linkBtn}>
            <Ionicons name="people-outline" size={16} color={ADMIN_THEME.accent} />
            <Text style={styles.linkBtnText}>Manage Users & Plans</Text>
          </Pressable>
        </View>
      </View>

      {/* Master Admin Notion Integration Hub */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Master Notion Workspace, Import & 2-Way Sync</Text>
            <Text style={styles.hint}>
              Admin Master Notion ({masterNotionConnCount} workspace{masterNotionConnCount === 1 ? '' : 's'}) pulls/syncs master catalog records into Sur Sangrah. Separate from end-users&apos; personal Notion workspaces.
            </Text>
          </View>
          <Switch
            value={devCfg.enabledIntegrations.notion}
            onValueChange={(v) =>
              setDevCfg((p) => ({ ...p, enabledIntegrations: { ...p.enabledIntegrations, notion: v } }))
            }
          />
        </View>
        <View style={styles.btnRow}>
          <Pressable onPress={() => router.push('/admin-panel/integrations/notion' as never)} style={styles.linkBtn}>
            <Ionicons name="key-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.linkBtnText}>Master Notion Hub</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/admin-panel/integrations/notion/import' as never)} style={styles.linkBtn}>
            <Ionicons name="download-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.linkBtnText}>Import Center</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/admin-panel/integrations/notion/sync' as never)} style={styles.linkBtn}>
            <Ionicons name="sync-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.linkBtnText}>2-Way Sync</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/admin-panel/integrations/notion/workspace' as never)} style={styles.linkBtn}>
            <Ionicons name="document-text-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.linkBtnText}>Master Workspace</Text>
          </Pressable>
        </View>
      </View>

      {/* Google Drive Integration */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Google Drive Storage & Sync Engine</Text>
            <Text style={styles.hint}>
              Account: {driveEmail || 'Not connected'} • Master Drive Folder Structure, Poster Assets, Taal Kit & PDF Books.
            </Text>
          </View>
          <Switch
            value={devCfg.enabledIntegrations.googleDrive}
            onValueChange={(v) =>
              setDevCfg((p) => ({ ...p, enabledIntegrations: { ...p.enabledIntegrations, googleDrive: v } }))
            }
          />
        </View>
        <View style={styles.btnRow}>
          <Pressable onPress={() => router.push('/admin-panel/drive' as never)} style={styles.linkBtn}>
            <Ionicons name="logo-google" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.linkBtnText}>Open Google Drive Sync Center</Text>
          </Pressable>
        </View>
      </View>

      {/* AI Keys & Feature Flags */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Premium AI Integration (ChatGPT / Gemini)</Text>
        <Text style={styles.hint}>
          AI Studio, Live Song Detection, Prahar Picks, and AI Poster Generator are exclusively unlocked on Paid SaaS Plans.
        </Text>
        <View style={styles.switchRow}>
          <Text style={styles.switchLbl}>Enable AI Pitch, Tempo & Song Finder</Text>
          <Switch
            value={devCfg.featureFlags.enableAiPitchFinder}
            onValueChange={(v) =>
              setDevCfg((p) => ({ ...p, featureFlags: { ...p.featureFlags, enableAiPitchFinder: v } }))
            }
          />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLbl}>Enable AI Poster Generator</Text>
          <Switch
            value={devCfg.featureFlags.enableAiPosterGenerator}
            onValueChange={(v) =>
              setDevCfg((p) => ({ ...p, featureFlags: { ...p.featureFlags, enableAiPosterGenerator: v } }))
            }
          />
        </View>
        <Text style={styles.lbl}>OpenAI / ChatGPT API Key (Device Vault)</Text>
        <TextInput
          value={openAiKey}
          onChangeText={setOpenAiKey}
          secureTextEntry
          placeholder="sk-..."
          style={styles.input}
        />
        <Text style={styles.lbl}>Google Gemini API Key (Device Vault)</Text>
        <TextInput
          value={geminiKey}
          onChangeText={setGeminiKey}
          secureTextEntry
          placeholder="AIza..."
          style={styles.input}
        />
        <Pressable
          onPress={() => void saveIntegrationControls()}
          disabled={saving}
          style={[styles.primaryBtn, { marginTop: 14 }]}
        >
          <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 13 }}>
            {saving ? 'Saving...' : 'Save Integration Settings'}
          </Text>
        </Pressable>
      </View>
    </AdminDashboardShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ADMIN_THEME.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    padding: 14,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: ADMIN_THEME.textPrimary },
  hint: { fontSize: 12, color: ADMIN_THEME.textSecondary, marginTop: 3, lineHeight: 17 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 10,
  },
  switchLbl: { fontSize: 13, fontWeight: '700', color: ADMIN_THEME.textPrimary, flex: 1 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: ADMIN_THEME.accent,
    backgroundColor: ADMIN_THEME.accentSoft,
  },
  linkBtnText: { color: ADMIN_THEME.accent, fontWeight: '700', fontSize: 12 },
  lbl: { fontSize: 12, fontWeight: '700', color: ADMIN_THEME.textSecondary, marginTop: 10 },
  input: {
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: ADMIN_THEME.textPrimary,
    marginTop: 4,
  },
  primaryBtn: {
    backgroundColor: ADMIN_THEME.accent,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
});

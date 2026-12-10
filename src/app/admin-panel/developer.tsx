import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { Chip, PrimaryButton } from '@/components/ui';
import { getDatabase } from '@/db/client';
import { initializeDatabase, LATEST_SCHEMA_VERSION, resetDatabaseInitFlag } from '@/db/migrations';
import { seedExtendedRaagCatalog } from '@/db/raagCatalog';
import {
  DEFAULT_ADMIN_DEVELOPER_CONFIG,
  parseAdminDeveloperConfig,
  settingsRepo,
} from '@/db/repositories/settingsRepo';
import { cloudApi, type AdminCloudRecordItem, type AdminMasterStatsResponse } from '@/services/cloudApi';
import { clearCrashReports, listCrashReports, type CrashReportEntry } from '@/services/crashLogger';
import { useAppStore } from '@/stores/useAppStore';
import { applyCentralGlobalSettings, useAuthStore } from '@/stores/useAuthStore';
import type { AdminDeveloperConfig, CloudGlobalSettings } from '@/types/models';
import { confirmAction } from '@/utils/confirmDialog';

export default function AdminPanelDeveloperScreen() {
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const refreshSession = useAuthStore((s) => s.refreshSession);

  const [devCfg, setDevCfg] = useState<AdminDeveloperConfig>(DEFAULT_ADMIN_DEVELOPER_CONFIG);
  const [globalForm, setGlobalForm] = useState<CloudGlobalSettings | null>(null);
  const [migrations, setMigrations] = useState<{ version: number; name: string; applied_at: string }[]>([]);
  const [pendingOpsCount, setPendingOpsCount] = useState(0);
  const [stats, setStats] = useState<AdminMasterStatsResponse | null>(null);
  const [cloudRecords, setCloudRecords] = useState<AdminCloudRecordItem[]>([]);
  const [selectedEntityFilter, setSelectedEntityFilter] = useState('bhajan');
  const [crashes, setCrashes] = useState<CrashReportEntry[]>([]);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const db = await getDatabase();
      const [localSettings, migRows, opsRow, crashList, boot, st, recRes] = await Promise.all([
        settingsRepo.getSettings(),
        db.getAllAsync<{ version: number; name: string; applied_at: string }>(
          'SELECT version, name, applied_at FROM schema_migrations ORDER BY version DESC'
        ),
        db.getFirstAsync<{ cnt: number }>(
          "SELECT COUNT(*) AS cnt FROM sync_operations WHERE status IN ('queued', 'in_progress')"
        ),
        listCrashReports(),
        cloudApi.bootstrap().catch(() => null),
        cloudApi.adminGetMasterStats().catch(() => null),
        cloudApi.adminListRecords(selectedEntityFilter).catch(() => ({ records: [] })),
      ]);

      const rawDev =
        boot?.globalSettings?.developerConfigJson && boot.globalSettings.developerConfigJson.trim() !== '{}'
          ? boot.globalSettings.developerConfigJson
          : localSettings.developerConfigJson;
      setDevCfg(parseAdminDeveloperConfig(rawDev));
      if (boot?.globalSettings) setGlobalForm(boot.globalSettings);
      setMigrations(Array.isArray(migRows) ? migRows : []);
      setPendingOpsCount(opsRow?.cnt ?? 0);
      setCrashes(Array.isArray(crashList) ? crashList : []);
      if (st) setStats(st);
      setCloudRecords(Array.isArray(recRes?.records) ? recRes.records : []);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to inspect diagnostics');
    }
  }, [selectedEntityFilter]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const saveDeveloperControl = async () => {
    setBusyMsg('Saving developer integration & feature control settings...');
    const devJson = JSON.stringify(devCfg);
    try {
      await settingsRepo.updateSettings({
        developerConfigJson: devJson,
        keepScreenAwake: devCfg.featureFlags.enableKeepScreenAwake,
        backgroundAudioEnabled: devCfg.featureFlags.enableBackgroundAudio,
      });
      await refreshSettings();
      if (globalForm) {
        const res = await cloudApi.adminUpdateGlobalSettings({
          ...globalForm,
          developerConfigJson: devJson,
          defaultKeepScreenAwake: devCfg.featureFlags.enableKeepScreenAwake,
          defaultBackgroundAudio: devCfg.featureFlags.enableBackgroundAudio,
        });
        setGlobalForm(res.globalSettings);
        await applyCentralGlobalSettings(res.globalSettings);
        await refreshSession();
      }
      setBanner('Developer integration & feature policies published.');
    } catch (err) {
      Alert.alert('Save Error', err instanceof Error ? err.message : 'Failed to save developer settings');
    } finally {
      setBusyMsg(null);
    }
  };

  return (
    <AdminDashboardShell
      title="Developer Options, Seeders & Data Controls"
      subtitle={`SQLite Schema v${LATEST_SCHEMA_VERSION} • ${pendingOpsCount} pending sync ops • ${crashes.length} crash logs`}
      onRefresh={load}
      busyMsg={busyMsg}
      statusBanner={banner}
    >
      {/* 1. Data Origin & Source Registry */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Data Origin & Module Routing Registry</Text>
        <Text style={styles.cardSub}>Inspect and document where each Sur Sangrah dataset originates and synchronizes.</Text>
        {(
          [
            ['bhajans', 'Bhajans, Songs & Lyrics'],
            ['pdfs', 'PDF Books & Reader'],
            ['music', 'Master Music Library'],
            ['raags', 'Raag & Prahar Database'],
            ['posters', 'Poster Studio Drive Assets'],
            ['events', 'Event Bookings & Panchang'],
          ] as [keyof AdminDeveloperConfig['dataSourceModes'], string][]
        ).map(([k, lbl]) => (
          <View key={k} style={{ marginTop: 8 }}>
            <Text style={styles.lbl}>{lbl}</Text>
            <TextInput
              value={devCfg.dataSourceModes[k]}
              onChangeText={(v) =>
                setDevCfg((p) => ({ ...p, dataSourceModes: { ...p.dataSourceModes, [k]: v } }))
              }
              style={styles.input}
            />
          </View>
        ))}
      </View>

      {/* 2. Active Integrations & Allow / Block Switches */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Integration Allow / Block Gates</Text>
        <Text style={styles.cardSub}>Control which external integrations and studio subsystems are permitted.</Text>
        {(
          [
            ['googleDrive', 'Google Drive Sync & Folder Assets'],
            ['notion', 'Notion Ecosystem & Import Center'],
            ['centralCloud', 'Central Cloudflare D1 Cloud Database'],
            ['mongodb', 'MongoDB Data API Adapter'],
            ['mysql', 'MySQL REST Adapter'],
            ['postgres', 'PostgreSQL / PostgREST Adapter'],
            ['openai', 'OpenAI ChatGPT / DALL-E / Whisper'],
            ['gemini', 'Google Gemini Poster Studio Engine'],
          ] as [keyof AdminDeveloperConfig['enabledIntegrations'], string][]
        ).map(([k, lbl]) => (
          <View key={k} style={styles.switchRow}>
            <Text style={styles.switchLbl}>{lbl}</Text>
            <Switch
              value={devCfg.enabledIntegrations[k]}
              onValueChange={(v) =>
                setDevCfg((p) => ({
                  ...p,
                  enabledIntegrations: { ...p.enabledIntegrations, [k]: v },
                }))
              }
            />
          </View>
        ))}

        <Text style={[styles.cardTitle, { marginTop: 14 }]}>Runtime Feature Flags</Text>
        {(
          [
            ['enableLiveMicTuner', 'Allow Harmonium Live Mic Tuner'],
            ['enableAiPitchFinder', 'Allow AI Pitch, Tempo & Song Finder'],
            ['enablePosterStudio', 'Allow Master Poster Studio'],
            ['enableKeepScreenAwake', 'Keep Screen Awake While App Is Open'],
            ['enableBackgroundAudio', 'Allow Background Music Playback'],
          ] as [keyof AdminDeveloperConfig['featureFlags'], string][]
        ).map(([k, lbl]) => (
          <View key={k} style={styles.switchRow}>
            <Text style={styles.switchLbl}>{lbl}</Text>
            <Switch
              value={devCfg.featureFlags[k]}
              onValueChange={(v) =>
                setDevCfg((p) => ({
                  ...p,
                  featureFlags: { ...p.featureFlags, [k]: v },
                }))
              }
            />
          </View>
        ))}

        <PrimaryButton
          title="Save & Publish Integration & Feature Rules"
          icon="shield-checkmark-outline"
          onPress={saveDeveloperControl}
          style={{ marginTop: 12 }}
        />
      </View>

      {/* 3. Migration & Seeder Runner */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>SQLite Schema Migrations & Idempotent Seeders</Text>
        <Text style={styles.cardSub}>
          Applied migrations: {migrations.length} (Latest v{LATEST_SCHEMA_VERSION}). Seeders insert missing records cleanly without truncating user data.
        </Text>
        <View style={styles.btnWrap}>
          <PrimaryButton
            title="Run Schema Migrations & Base Seeder"
            icon="build-outline"
            onPress={async () => {
              setBusyMsg('Running database migrations & idempotent seeder...');
              try {
                resetDatabaseInitFlag();
                await initializeDatabase();
                bumpRevision();
                await load();
                setBanner(`Schema migrations & base seeder verified cleanly through v${LATEST_SCHEMA_VERSION}.`);
              } finally {
                setBusyMsg(null);
              }
            }}
            style={{ flex: 1, minWidth: 180 }}
          />
          <PrimaryButton
            title="Seed Extended Raag Catalog"
            icon="sparkles-outline"
            variant="secondary"
            onPress={async () => {
              setBusyMsg('Seeding curated 8-Prahar Raags...');
              try {
                const db = await getDatabase();
                await seedExtendedRaagCatalog(db, new Date().toISOString());
                bumpRevision();
                setBanner('Extended Raag catalog verified & seeded cleanly.');
              } finally {
                setBusyMsg(null);
              }
            }}
            style={{ flex: 1, minWidth: 160 }}
          />
        </View>

        <View style={styles.migBox}>
          {migrations.slice(0, 6).map((m) => (
            <Text key={m.version} style={styles.migLine}>
              v{m.version} • {m.name} ({String(m.applied_at || '').slice(0, 10)})
            </Text>
          ))}
        </View>
      </View>

      {/* 4. Central Cloud D1 Record Inspector */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Central Cloudflare D1 Record Inspector</Text>
        {stats?.recordCounts?.length ? (
          <View style={{ marginVertical: 6 }}>
            {stats.recordCounts.map((rc) => (
              <Text key={rc.entity_type} style={styles.migLine}>
                {rc.entity_type}: {rc.active_count} active / {rc.trashed_count} trashed
              </Text>
            ))}
          </View>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 8 }}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {['bhajan', 'category', 'raag', 'poster_asset', 'taal_kit_item', 'event_booking', 'pdf_book', 'music_track'].map((et) => (
              <Chip key={et} label={et} selected={selectedEntityFilter === et} onPress={() => setSelectedEntityFilter(et)} />
            ))}
          </View>
        </ScrollView>

        {cloudRecords.slice(0, 20).map((rec) => {
          const payload = rec.payload || {};
          const title = String(payload.title || payload.name || rec.entityId);
          return (
            <View key={`${rec.entityType}:${rec.entityId}`} style={styles.recRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: ADMIN_THEME.textPrimary, fontWeight: '700', fontSize: 13 }}>
                  {title}
                </Text>
                <Text numberOfLines={1} style={{ color: ADMIN_THEME.textMuted, fontSize: 11 }}>
                  {rec.entityId} • {rec.isDeleted ? 'TRASHED' : 'ACTIVE'} • {String(rec.updatedAt || '').slice(0, 10)}
                </Text>
              </View>
              <Chip
                label="Remove"
                color="#DC2626"
                onPress={async () => {
                  const ok = await confirmAction({
                    title: 'Delete Cloud Record?',
                    message: `Remove "${title}" from Cloudflare D1?`,
                    confirmLabel: 'Delete',
                    destructive: true,
                  });
                  if (ok) {
                    await cloudApi.adminDeleteRecord(rec.entityType, rec.entityId);
                    await load();
                  }
                }}
              />
            </View>
          );
        })}
      </View>

      {/* 5. Crash Diagnostics */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={styles.cardTitle}>Runtime Crash Logs ({crashes.length})</Text>
          {crashes.length > 0 ? (
            <Chip
              label="Clear Logs"
              color="#DC2626"
              onPress={async () => {
                await clearCrashReports();
                await load();
              }}
            />
          ) : null}
        </View>
        {crashes.length === 0 ? (
          <Text style={{ color: ADMIN_THEME.emerald, fontSize: 12, fontWeight: '700', marginTop: 6 }}>
            No runtime crash entries recorded.
          </Text>
        ) : (
          crashes.slice(0, 5).map((c) => (
            <View key={c.id} style={styles.migBox}>
              <Text style={{ color: ADMIN_THEME.danger, fontWeight: '800', fontSize: 12 }}>
                [{c.source}] {c.name}: {c.message}
              </Text>
              <Text style={{ color: ADMIN_THEME.textMuted, fontSize: 10.5 }}>
                {c.timestamp} • {c.device?.os || 'unknown'} • {c.device?.screen || ''}
              </Text>
            </View>
          ))
        )}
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
  cardTitle: { color: ADMIN_THEME.textPrimary, fontSize: 14.5, fontWeight: '800' },
  cardSub: { color: ADMIN_THEME.textSecondary, fontSize: 12, marginTop: 2, marginBottom: 6 },
  lbl: { color: ADMIN_THEME.textSecondary, fontSize: 11.5, fontWeight: '700', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12.5,
    color: ADMIN_THEME.textPrimary,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  switchLbl: { color: ADMIN_THEME.textPrimary, fontSize: 13, fontWeight: '600', flex: 1, paddingRight: 8 },
  btnWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  migBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
    gap: 3,
  },
  migLine: { color: ADMIN_THEME.textSecondary, fontSize: 11.5, fontWeight: '600' },
  recRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: ADMIN_THEME.cardBorder,
  },
});

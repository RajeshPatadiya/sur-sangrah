import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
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
import { syncRepo } from '@/db/repositories/syncRepo';
import { cloudApi, type AdminCloudRecordItem, type AdminMasterStatsResponse } from '@/services/cloudApi';
import { clearCrashReports, listCrashReports, type CrashReportEntry } from '@/services/crashLogger';
import { describeStorageMode } from '@/services/storageBackends/backendRegistry';
import { syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { applyCentralGlobalSettings, useAuthStore } from '@/stores/useAuthStore';
import type { AdminDeveloperConfig, AppSettings, CloudGlobalSettings } from '@/types/models';
import { confirmAction } from '@/utils/confirmDialog';
import { copyTextToClipboardOrShare } from '@/utils/platformFile';

interface LiveTableCounts {
  bhajans: number;
  saakhi_items: number;
  raags: number;
  pdf_books: number;
  music_tracks: number;
  taal_kit_items: number;
  poster_assets: number;
  posters: number;
  event_bookings: number;
  queuedOps: number;
  failedOps: number;
  completedOps: number;
}

const EMPTY_COUNTS: LiveTableCounts = {
  bhajans: 0,
  saakhi_items: 0,
  raags: 0,
  pdf_books: 0,
  music_tracks: 0,
  taal_kit_items: 0,
  poster_assets: 0,
  posters: 0,
  event_bookings: 0,
  queuedOps: 0,
  failedOps: 0,
  completedOps: 0,
};

export default function AdminPanelDeveloperScreen() {
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const refreshSession = useAuthStore((s) => s.refreshSession);

  const [localSettingsState, setLocalSettingsState] = useState<AppSettings | null>(null);
  const [devCfg, setDevCfg] = useState<AdminDeveloperConfig>(DEFAULT_ADMIN_DEVELOPER_CONFIG);
  const [globalForm, setGlobalForm] = useState<CloudGlobalSettings | null>(null);
  const [migrations, setMigrations] = useState<{ version: number; name: string; applied_at: string }[]>([]);
  const [counts, setCounts] = useState<LiveTableCounts>(EMPTY_COUNTS);
  const [driveEmail, setDriveEmail] = useState<string | null>(null);
  const [stats, setStats] = useState<AdminMasterStatsResponse | null>(null);
  const [cloudRecords, setCloudRecords] = useState<AdminCloudRecordItem[]>([]);
  const [selectedEntityFilter, setSelectedEntityFilter] = useState('bhajan');
  const [d1Search, setD1Search] = useState('');
  const [d1DeletedOnly, setD1DeletedOnly] = useState(false);
  const [healthStatus, setHealthStatus] = useState<string>('Not probed yet');
  const [crashes, setCrashes] = useState<CrashReportEntry[]>([]);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const countActive = async (db: Awaited<ReturnType<typeof getDatabase>>, table: string) => {
    const r = await db
      .getFirstAsync<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM ${table} WHERE deleted_at IS NULL`)
      .catch(() => ({ cnt: 0 }));
    return r?.cnt ?? 0;
  };

  const load = useCallback(async () => {
    try {
      const db = await getDatabase();
      const [localSettings, migRows, opRows, crashList, boot, st, recRes, driveAcct] = await Promise.all([
        settingsRepo.getSettings(),
        db.getAllAsync<{ version: number; name: string; applied_at: string }>(
          'SELECT version, name, applied_at FROM schema_migrations ORDER BY version DESC'
        ),
        db.getAllAsync<{ status: string; cnt: number }>(
          'SELECT status, COUNT(*) AS cnt FROM sync_operations GROUP BY status'
        ),
        listCrashReports(),
        cloudApi.bootstrap().catch(() => null),
        cloudApi.adminGetMasterStats().catch(() => null),
        cloudApi
          .adminListRecords({ entityType: selectedEntityFilter, deletedOnly: d1DeletedOnly })
          .catch(() => ({ records: [] })),
        syncRepo.getDriveAccount().catch(() => null),
      ]);

      const [
        bhajans,
        saakhi_items,
        raags,
        pdf_books,
        music_tracks,
        taal_kit_items,
        poster_assets,
        posters,
        event_bookings,
      ] = await Promise.all([
        countActive(db, 'bhajans'),
        countActive(db, 'saakhi_items'),
        countActive(db, 'raags'),
        countActive(db, 'pdf_books'),
        countActive(db, 'music_tracks'),
        countActive(db, 'taal_kit_items'),
        countActive(db, 'poster_assets'),
        countActive(db, 'posters'),
        countActive(db, 'event_bookings'),
      ]);

      const opMap = new Map((opRows || []).map((r) => [r.status, r.cnt]));
      setCounts({
        bhajans,
        saakhi_items,
        raags,
        pdf_books,
        music_tracks,
        taal_kit_items,
        poster_assets,
        posters,
        event_bookings,
        queuedOps: (opMap.get('queued') ?? 0) + (opMap.get('in_progress') ?? 0),
        failedOps: opMap.get('failed') ?? 0,
        completedOps: opMap.get('completed') ?? 0,
      });

      setLocalSettingsState(localSettings);
      setDriveEmail(driveAcct?.email ?? null);
      const rawDev =
        boot?.globalSettings?.developerConfigJson && boot.globalSettings.developerConfigJson.trim() !== '{}'
          ? boot.globalSettings.developerConfigJson
          : localSettings.developerConfigJson;
      setDevCfg(parseAdminDeveloperConfig(rawDev));
      if (boot?.globalSettings) setGlobalForm(boot.globalSettings);
      setMigrations(Array.isArray(migRows) ? migRows : []);
      setCrashes(Array.isArray(crashList) ? crashList : []);
      if (st) setStats(st);
      setCloudRecords(Array.isArray(recRes?.records) ? recRes.records : []);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to inspect diagnostics');
    }
  }, [selectedEntityFilter, d1DeletedOnly]);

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

  const handleRetryFailedOps = async () => {
    setBusyMsg('Re-queuing failed sync operations and running Sync...');
    try {
      const db = await getDatabase();
      await db.runAsync(
        "UPDATE sync_operations SET status = 'queued', retry_count = 0, last_error = NULL WHERE status = 'failed'"
      );
      const res = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
      bumpRevision();
      await load();
      setBanner(
        res.executed
          ? `Sync finished: ${res.uploadedCount} up, ${res.downloadedCount} down, ${res.failedCount} failed.`
          : res.reason || 'Sync skipped.'
      );
    } finally {
      setBusyMsg(null);
    }
  };

  const handleClearQueue = async () => {
    const ok = await confirmAction({
      title: 'Clear Failed / Completed Queue?',
      message: 'Remove failed and completed rows from local sync_operations telemetry table.',
      confirmLabel: 'Clear Queue',
      destructive: true,
    });
    if (!ok) return;
    const db = await getDatabase();
    await db.runAsync("DELETE FROM sync_operations WHERE status IN ('failed', 'completed')");
    await load();
    setBanner('Cleared completed/failed sync queue rows.');
  };

  const handleProbeCloudHealth = async () => {
    setBusyMsg('Probing Cloudflare Worker / D1 / Bootstrap...');
    const started = Date.now();
    try {
      const boot = await cloudApi.bootstrap();
      const ms = Date.now() - started;
      setHealthStatus(
        boot.cloudConfigured
          ? `Connected • D1 Ready • Admin=${boot.hasAdminBootstrapped ? 'Yes' : 'No'} (${ms}ms)`
          : `Reachable but D1 not bound (${ms}ms)`
      );
    } catch (err) {
      setHealthStatus(`Error: ${err instanceof Error ? err.message : 'Unreachable'}`);
    } finally {
      setBusyMsg(null);
    }
  };

  const handleExportDiagnostics = async () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      schemaVersion: LATEST_SCHEMA_VERSION,
      storageSummary: describeStorageMode(localSettingsState),
      driveAccount: driveEmail,
      cloudHealth: healthStatus,
      liveCounts: counts,
      cloudStats: stats,
      developerConfig: devCfg,
      recentCrashes: crashes.slice(0, 10),
    };
    const mode = await copyTextToClipboardOrShare(JSON.stringify(payload, null, 2), 'Sur Sangrah Diagnostics');
    setBanner(mode === 'copied' ? 'Live diagnostic snapshot JSON copied to clipboard.' : 'Diagnostic snapshot shared.');
  };

  const filteredCloudRecords = cloudRecords.filter((rec) => {
    if (!d1Search.trim()) return true;
    const q = d1Search.trim().toLowerCase();
    const title = String(rec.payload?.title || rec.payload?.name || '').toLowerCase();
    return (
      title.includes(q) ||
      rec.entityId.toLowerCase().includes(q) ||
      (rec.updatedByUserId || '').toLowerCase().includes(q)
    );
  });

  const liveRoutingModules = [
    {
      label: 'Bhajans, Songs & Saakhi',
      count: `${counts.bhajans} bhajans • ${counts.saakhi_items} saakhi`,
      route: `SQLite (${localSettingsState?.structuredDatabaseBackend || 'central_cloud'})`,
    },
    {
      label: 'PDF Books & Reader',
      count: `${counts.pdf_books} books`,
      route: localSettingsState?.mediaStorageBackend === 'google_drive' ? `Google Drive (${driveEmail ? 'Connected' : 'Link Needed'})` : 'Local Device',
    },
    {
      label: 'Master Music & Taal Kit',
      count: `${counts.music_tracks} tracks • ${counts.taal_kit_items} taal kits`,
      route: localSettingsState?.mediaStorageBackend === 'google_drive' ? 'Drive Media + DRM Policy' : 'Local Audio Store',
    },
    {
      label: 'Classical Raags & 8-Prahar',
      count: `${counts.raags} raags`,
      route: 'SQLite Master Seed + D1 Sync',
    },
    {
      label: 'Poster Studio & Drive Assets',
      count: `${counts.posters} posters • ${counts.poster_assets} assets`,
      route: 'Posters / Poster Assets (Drive)',
    },
    {
      label: 'Events & Panchang',
      count: `${counts.event_bookings} bookings`,
      route: 'Owner-Scoped SQLite + D1 + Panchang Engine',
    },
  ];

  return (
    <AdminDashboardShell
      activeKey="developer"
      title="Developer Diagnostics, Telemetry & Controls"
      subtitle={`Schema v${LATEST_SCHEMA_VERSION} • ${counts.queuedOps} queued / ${counts.failedOps} failed • ${crashes.length} crashes`}
      onRefresh={load}
      busyMsg={busyMsg}
      statusBanner={banner}
    >
      {/* 1. Live Data Storage Telemetry & Sync Queue Controls */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Live Storage Routing, Counts & Sync Telemetry</Text>
            <Text style={styles.cardSub}>
              Active Mode: {describeStorageMode(localSettingsState)} • D1 Health: {healthStatus}
            </Text>
          </View>
          <Pressable onPress={() => router.push('/admin-panel/storage' as never)} style={styles.badgeBtn}>
            <Text style={{ color: ADMIN_THEME.accent, fontWeight: '800', fontSize: 11 }}>Configure Storage →</Text>
          </Pressable>
        </View>

        <View style={styles.telemetryGrid}>
          {liveRoutingModules.map((mod) => (
            <View key={mod.label} style={styles.telemetryCell}>
              <Text style={{ color: ADMIN_THEME.textPrimary, fontWeight: '800', fontSize: 12.5 }}>{mod.label}</Text>
              <Text style={{ color: ADMIN_THEME.accent, fontWeight: '700', fontSize: 11.5, marginTop: 2 }}>{mod.count}</Text>
              <Text style={{ color: ADMIN_THEME.textMuted, fontSize: 10.5, marginTop: 2 }}>{mod.route}</Text>
            </View>
          ))}
        </View>

        <View style={styles.queueStrip}>
          <Text style={styles.queueStat}>Queued: {counts.queuedOps}</Text>
          <Text style={[styles.queueStat, counts.failedOps > 0 && { color: ADMIN_THEME.danger }]}>
            Failed: {counts.failedOps}
          </Text>
          <Text style={[styles.queueStat, { color: ADMIN_THEME.emerald }]}>Completed: {counts.completedOps}</Text>
        </View>

        <View style={styles.btnWrap}>
          <PrimaryButton title="Probe Backend Health" icon="pulse-outline" onPress={handleProbeCloudHealth} style={{ flex: 1, minWidth: 150 }} />
          <PrimaryButton title="Retry Failed & Sync" icon="sync-outline" variant="secondary" onPress={handleRetryFailedOps} style={{ flex: 1, minWidth: 150 }} />
          <PrimaryButton title="Export JSON" icon="download-outline" variant="outline" onPress={handleExportDiagnostics} style={{ flex: 1, minWidth: 120 }} />
          <Chip label="Clear Done/Failed Queue" color="#DC2626" onPress={handleClearQueue} />
        </View>
      </View>

      {/* 2. Integration Gates & Feature Flags */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Integration Allow / Block Gates (Enforced at Runtime)</Text>
        <Text style={styles.cardSub}>Disable or enable external engines & runtime studio subsystems across the app.</Text>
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
            ['enableAiPitchFinder', 'Allow AI Pitch, Tempo & Song Finder (Paid Plans)'],
            ['enableAiPosterGenerator', 'Allow AI Poster Generator (Paid Plans)'],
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
          title="Save & Publish Runtime Rules"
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
            title="Run Schema Migrations & Seeder"
            icon="build-outline"
            onPress={async () => {
              setBusyMsg('Running database migrations & idempotent seeder...');
              try {
                resetDatabaseInitFlag();
                await initializeDatabase();
                bumpRevision();
                await load();
                setBanner(`Schema migrations & base seeder verified through v${LATEST_SCHEMA_VERSION}.`);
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
          <View style={styles.migBox}>
            {stats.recordCounts.map((rc) => (
              <Text key={rc.entity_type} style={styles.migLine}>
                {rc.entity_type}: {rc.active_count} active / {rc.trashed_count} trashed
              </Text>
            ))}
          </View>
        ) : (
          <Text style={styles.cardSub}>No cloud D1 record summary loaded yet (check Cloud sign-in).</Text>
        )}

        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 10 }}>
          <TextInput
            value={d1Search}
            onChangeText={setD1Search}
            placeholder="Filter by title, record ID, or owner user ID..."
            placeholderTextColor="#94A3B8"
            style={[styles.input, { flex: 1 }]}
          />
          <Chip
            label={d1DeletedOnly ? 'Trashed Only' : 'All Statuses'}
            selected={d1DeletedOnly}
            onPress={() => setD1DeletedOnly((v) => !v)}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 8 }}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {['bhajan', 'saakhi_item', 'category', 'raag', 'poster_asset', 'taal_kit_item', 'event_booking', 'pdf_book', 'music_track'].map((et) => (
              <Chip key={et} label={et} selected={selectedEntityFilter === et} onPress={() => setSelectedEntityFilter(et)} />
            ))}
          </View>
        </ScrollView>

        {filteredCloudRecords.length === 0 ? (
          <Text style={styles.cardSub}>No matching D1 records for {selectedEntityFilter}.</Text>
        ) : (
          filteredCloudRecords.slice(0, 25).map((rec) => {
            const payload = rec.payload || {};
            const title = String(payload.title || payload.name || rec.entityId);
            return (
              <View key={`${rec.entityType}:${rec.entityId}`} style={styles.recRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: ADMIN_THEME.textPrimary, fontWeight: '700', fontSize: 13 }}>
                    {title}
                  </Text>
                  <Text numberOfLines={1} style={{ color: ADMIN_THEME.textMuted, fontSize: 11 }}>
                    {rec.entityId} • Owner: {rec.updatedByUserId || 'Master'} • {rec.isDeleted ? 'TRASHED' : 'ACTIVE'} • {String(rec.updatedAt || '').slice(0, 10)}
                  </Text>
                </View>
                {rec.isDeleted ? (
                  <Chip
                    label="Restore"
                    color="#15803D"
                    onPress={async () => {
                      await cloudApi.adminRestoreRecord(rec.entityType, rec.entityId);
                      await load();
                    }}
                  />
                ) : null}
                <Chip
                  label="Remove"
                  color="#DC2626"
                  onPress={async () => {
                    const ok = await confirmAction({
                      title: 'Delete Cloud Record?',
                      message: `Permanently remove "${title}" from Cloudflare D1?`,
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
          })
        )}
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
  badgeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: ADMIN_THEME.accentSoft,
  },
  telemetryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  telemetryCell: {
    flexGrow: 1,
    minWidth: 170,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    borderRadius: 10,
    padding: 10,
  },
  queueStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    marginTop: 10,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
  },
  queueStat: { fontSize: 12, fontWeight: '800', color: ADMIN_THEME.textPrimary },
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
  btnWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' },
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
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: ADMIN_THEME.cardBorder,
  },
});

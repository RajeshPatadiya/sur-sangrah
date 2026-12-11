import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { DEFAULT_REMOTE_DB_CONFIG, settingsRepo } from '@/db/repositories/settingsRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { cloudApi } from '@/services/cloudApi';
import { createRemoteDatabaseAdapter, describeStorageMode, STORAGE_PRESETS } from '@/services/storageBackends/backendRegistry';
import { secureBackendCredentials } from '@/services/storageBackends/secureBackendCredentials';
import { syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import type {
  MediaStorageBackend,
  RemoteDatabaseConfig,
  StorageArchitecturePreset,
  StructuredDatabaseBackend,
} from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { nowIso } from '@/utils/id';

export default function AdminStorageArchitectureScreen() {
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const globalSettings = useAuthStore((s) => s.globalSettings);
  const refreshSession = useAuthStore((s) => s.refreshSession);

  const [mediaBackend, setMediaBackend] = useState<MediaStorageBackend>('google_drive');
  const [dbBackend, setDbBackend] = useState<StructuredDatabaseBackend>('central_cloud');
  const [config, setConfig] = useState<RemoteDatabaseConfig>(DEFAULT_REMOTE_DB_CONFIG);
  const [mongoSecret, setMongoSecret] = useState('');
  const [mysqlSecret, setMysqlSecret] = useState('');
  const [postgresSecret, setPostgresSecret] = useState('');
  const [driveEmail, setDriveEmail] = useState<string | null>(null);
  const [allowPerUserCustomStorage, setAllowPerUserCustomStorage] = useState(
    Boolean(globalSettings?.allowPerUserCustomStorage)
  );
  const [defaultCloudPreset, setDefaultCloudPreset] = useState<StorageArchitecturePreset>(
    globalSettings?.defaultStorageMode ?? 'central_cloud_only'
  );
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    void Promise.resolve().then(() => {
      if (settings) {
        setMediaBackend(settings.mediaStorageBackend);
        setDbBackend(settings.structuredDatabaseBackend);
        setConfig({
          ...DEFAULT_REMOTE_DB_CONFIG,
          ...safeJsonParse<Partial<RemoteDatabaseConfig>>(settings.remoteDbConfigJson, {}),
        });
      }
      if (globalSettings) {
        setAllowPerUserCustomStorage(Boolean(globalSettings.allowPerUserCustomStorage));
        setDefaultCloudPreset(globalSettings.defaultStorageMode);
      }
    });
    Promise.all([
      secureBackendCredentials.getAll(),
      syncRepo.getDriveAccount(),
    ])
      .then(([creds, acct]) => {
        setMongoSecret(creds.mongoApiKey);
        setMysqlSecret(creds.mysqlAuthToken);
        setPostgresSecret(creds.postgresAuthToken);
        setDriveEmail(acct?.email ?? null);
      })
      .catch(() => undefined);
  }, [settings, globalSettings]);

  const activePresetId = STORAGE_PRESETS.find(
    (p) => p.mediaBackend === mediaBackend && p.dbBackend === dbBackend
  )?.id;

  const saveAll = async (overrideCfg?: RemoteDatabaseConfig) => {
    setSaving(true);
    try {
      const nextCfg = overrideCfg ?? config;
      await Promise.all([
        secureBackendCredentials.saveMongoApiKey(mongoSecret),
        secureBackendCredentials.saveMysqlAuthToken(mysqlSecret),
        secureBackendCredentials.savePostgresAuthToken(postgresSecret),
      ]);
      await settingsRepo.updateSettings({
        mediaStorageBackend: mediaBackend,
        structuredDatabaseBackend: dbBackend,
        remoteDbConfigJson: JSON.stringify(nextCfg),
      });

      const presetForCloud: StorageArchitecturePreset =
        dbBackend === 'central_cloud' && mediaBackend === 'google_drive'
          ? 'google_drive_plus_central_cloud'
          : dbBackend === 'central_cloud'
            ? 'central_cloud_only'
            : dbBackend === 'google_drive_json'
              ? 'google_drive_only'
              : dbBackend === 'local_sqlite_only'
                ? 'individual_local'
                : defaultCloudPreset;

      await cloudApi
        .adminUpdateGlobalSettings({
          defaultStorageMode: presetForCloud,
          allowPerUserCustomStorage,
        })
        .catch(() => undefined);

      await refreshSettings();
      await refreshSession().catch(() => undefined);
      Alert.alert('Saved', 'Admin Storage Architecture & Per-User Storage Policy updated.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      await saveAll();
      const adapter = await createRemoteDatabaseAdapter(
        await settingsRepo.getSettings(),
        { mongoApiKey: mongoSecret, mysqlAuthToken: mysqlSecret, postgresAuthToken: postgresSecret }
      );
      if (!adapter) {
        Alert.alert('Local / Drive Mode', describeStorageMode(settings));
        return;
      }
      const res = await adapter.testConnection();
      const stamped: RemoteDatabaseConfig = {
        ...config,
        lastTestedAt: nowIso(),
        lastTestStatus: res.ok ? 'ok' : 'error',
        lastTestMessage: res.message,
      };
      setConfig(stamped);
      await saveAll(stamped);
      Alert.alert(res.ok ? 'Connected' : 'Connection Failed', `${res.message} (${res.latencyMs}ms)`);
    } finally {
      setTesting(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await saveAll();
      const res = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
      bumpRevision();
      Alert.alert(
        res.executed ? 'Sync Completed' : 'Sync Notice',
        res.reason || `Uploaded: ${res.uploadedCount}\nDownloaded: ${res.downloadedCount}\nFailed: ${res.failedCount}`
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <AdminDashboardShell
      activeKey="storage"
      title="Data Storage & Databases"
      subtitle="Master Active Storage Architecture, MongoDB/MySQL/Postgres & Per-User Isolation"
    >
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Per-User Storage Governance</Text>
        <Text style={styles.hint}>
          Clients store their own added/edited data strictly inside their personal account space, while common Admin master catalogs & global architecture apply system-wide.
        </Text>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: ADMIN_THEME.textPrimary, fontWeight: '700', fontSize: 13 }}>
              Allow Users to Manage Own Storage Architecture
            </Text>
            <Text style={styles.hint}>
              When OFF, Active Storage Architecture stays hidden from end-user Settings and is controlled here by Admin only (individual override still possible in Users & Plans).
            </Text>
          </View>
          <Switch value={allowPerUserCustomStorage} onValueChange={setAllowPerUserCustomStorage} />
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Active Storage Architecture Presets</Text>
        <Text style={styles.hint}>Current active engine: {describeStorageMode(settings)}</Text>
        <View style={{ gap: 8, marginTop: 10 }}>
          {STORAGE_PRESETS.map((preset) => {
            const selected = activePresetId === preset.id;
            return (
              <Pressable
                key={preset.id}
                onPress={() => {
                  setMediaBackend(preset.mediaBackend);
                  setDbBackend(preset.dbBackend);
                }}
                style={[
                  styles.presetRow,
                  selected && { borderColor: ADMIN_THEME.accent, backgroundColor: ADMIN_THEME.accentSoft },
                ]}
              >
                <Ionicons
                  name={selected ? 'radio-button-on' : 'radio-button-off'}
                  size={18}
                  color={selected ? ADMIN_THEME.accent : ADMIN_THEME.textMuted}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: ADMIN_THEME.textPrimary, fontWeight: '700', fontSize: 13 }}>{preset.title}</Text>
                  <Text style={{ color: ADMIN_THEME.textSecondary, fontSize: 11 }}>{preset.subtitle}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Granular Media & Structured Database Backends</Text>
        <Text style={styles.hint}>
          Why does Google Drive appear twice below? Sur Sangrah separates heavy binary media files from structured text database records so sync stays fast and modular:
        </Text>

        <View style={styles.compareBox}>
          <Text style={styles.compareTitle}>1. Media Files Backend (Heavy Files)</Text>
          <Text style={styles.compareSub}>
            • <Text style={{ fontWeight: '800' }}>Google Drive</Text>: Stores large binary assets — PDF Books, Master Music MP3/MP4, Taal Kit recordings & Poster Studio PNG/SVG assets.{'\n'}
            • <Text style={{ fontWeight: '800' }}>Local Device Only</Text>: Keeps uploaded files only inside this device&apos;s storage without uploading binaries to Drive.
          </Text>
        </View>

        <Text style={styles.lbl}>Select Media Storage (PDF Books, Audio, Posters, Taal Kit)</Text>
        <View style={styles.chipRow}>
          <Pressable
            onPress={() => setMediaBackend('google_drive')}
            style={[styles.chip, mediaBackend === 'google_drive' && styles.chipActive]}
          >
            <Text style={[styles.chipText, mediaBackend === 'google_drive' && { color: '#FFF' }]}>Google Drive (Recommended)</Text>
          </Pressable>
          <Pressable
            onPress={() => setMediaBackend('local_only')}
            style={[styles.chip, mediaBackend === 'local_only' && styles.chipActive]}
          >
            <Text style={[styles.chipText, mediaBackend === 'local_only' && { color: '#FFF' }]}>Local Device Only</Text>
          </Pressable>
        </View>

        <View style={[styles.compareBox, { marginTop: 14 }]}>
          <Text style={styles.compareTitle}>2. Structured Database Backend (Searchable Text & Metadata)</Text>
          <Text style={styles.compareSub}>
            • <Text style={{ fontWeight: '800' }}>Central Cloud (D1)</Text>: Best for multi-user SaaS, RBAC, logins & fast live sync.{'\n'}
            • <Text style={{ fontWeight: '800' }}>Google Drive JSON</Text>: Mirrors Bhajans, Lyrics, Saakhi, Raags, Setlists & Events as JSON backup files inside your Google Drive (no external SQL/NoSQL server needed).{'\n'}
            • <Text style={{ fontWeight: '800' }}>MongoDB / MySQL / PostgreSQL</Text>: Use your own self-hosted database server.{'\n'}
            • <Text style={{ fontWeight: '800' }}>Local SQLite Only</Text>: 100% offline free mode inside device SQLite.
          </Text>
        </View>

        <Text style={[styles.lbl, { marginTop: 10 }]}>Select Structured Database Backend</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
          {(
            [
              ['central_cloud', 'Central Cloud (D1)'],
              ['google_drive_json', 'Google Drive JSON'],
              ['mongodb', 'MongoDB'],
              ['mysql', 'MySQL'],
              ['postgres_rest', 'PostgreSQL / REST'],
              ['local_sqlite_only', 'Local SQLite Only'],
            ] as [StructuredDatabaseBackend, string][]
          ).map(([id, label]) => (
            <Pressable
              key={id}
              onPress={() => setDbBackend(id)}
              style={[styles.chip, dbBackend === id && styles.chipActive]}
            >
              <Text style={[styles.chipText, dbBackend === id && { color: '#FFF' }]}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {(mediaBackend === 'google_drive' || dbBackend === 'google_drive_json') ? (
          <Pressable onPress={() => router.push('/admin-panel/drive' as never)} style={styles.driveBanner}>
            <Ionicons name="logo-google" size={16} color={ADMIN_THEME.accent} />
            <Text style={{ color: ADMIN_THEME.textPrimary, fontWeight: '700', fontSize: 12, flex: 1 }}>
              Google Drive Sync & Folder Engine ({driveEmail || 'Not Connected'}) — Open /admin-panel/drive
            </Text>
            <Ionicons name="chevron-forward" size={16} color={ADMIN_THEME.textMuted} />
          </Pressable>
        ) : null}

        {dbBackend === 'central_cloud' ? (
          <View style={{ marginTop: 12 }}>
            <Text style={styles.lbl}>Central Cloud API Base URL</Text>
            <TextInput
              value={config.centralCloudUrl || ''}
              onChangeText={(v) => setConfig({ ...config, centralCloudUrl: v })}
              placeholder="https://sur-sangrah.patadiya-rajesh2013.workers.dev"
              autoCapitalize="none"
              style={styles.input}
            />
          </View>
        ) : null}

        {dbBackend === 'mongodb' ? (
          <View style={{ marginTop: 12, gap: 6 }}>
            <Text style={styles.lbl}>MongoDB Endpoint URL</Text>
            <TextInput
              value={config.mongoEndpointUrl}
              onChangeText={(v) => setConfig({ ...config, mongoEndpointUrl: v })}
              placeholder="https://data.mongodb-api.com/..."
              autoCapitalize="none"
              style={styles.input}
            />
            <Text style={styles.lbl}>Database Name</Text>
            <TextInput
              value={config.mongoDatabaseName}
              onChangeText={(v) => setConfig({ ...config, mongoDatabaseName: v })}
              style={styles.input}
            />
            <Text style={styles.lbl}>MongoDB API Key / Bearer Token</Text>
            <TextInput value={mongoSecret} onChangeText={setMongoSecret} secureTextEntry style={styles.input} />
          </View>
        ) : null}

        {dbBackend === 'mysql' ? (
          <View style={{ marginTop: 12, gap: 6 }}>
            <Text style={styles.lbl}>MySQL REST Bridge URL</Text>
            <TextInput
              value={config.mysqlEndpointUrl}
              onChangeText={(v) => setConfig({ ...config, mysqlEndpointUrl: v })}
              autoCapitalize="none"
              style={styles.input}
            />
            <Text style={styles.lbl}>MySQL Database Name</Text>
            <TextInput
              value={config.mysqlDatabaseName}
              onChangeText={(v) => setConfig({ ...config, mysqlDatabaseName: v })}
              style={styles.input}
            />
            <Text style={styles.lbl}>MySQL Auth Token</Text>
            <TextInput value={mysqlSecret} onChangeText={setMysqlSecret} secureTextEntry style={styles.input} />
          </View>
        ) : null}

        {dbBackend === 'postgres_rest' ? (
          <View style={{ marginTop: 12, gap: 6 }}>
            <Text style={styles.lbl}>PostgreSQL / PostgREST URL</Text>
            <TextInput
              value={config.postgresEndpointUrl}
              onChangeText={(v) => setConfig({ ...config, postgresEndpointUrl: v })}
              autoCapitalize="none"
              style={styles.input}
            />
            <Text style={styles.lbl}>Auth Token / API Key</Text>
            <TextInput value={postgresSecret} onChangeText={setPostgresSecret} secureTextEntry style={styles.input} />
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
          <Pressable onPress={() => void saveAll()} disabled={saving} style={styles.primaryBtn}>
            <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 13 }}>
              {saving ? 'Saving...' : 'Save Storage Architecture'}
            </Text>
          </Pressable>
          <Pressable onPress={() => void handleTest()} disabled={testing} style={styles.outlineBtn}>
            {testing ? <ActivityIndicator size="small" color={ADMIN_THEME.accent} /> : null}
            <Text style={{ color: ADMIN_THEME.accent, fontWeight: '800', fontSize: 13 }}>Test Connection</Text>
          </Pressable>
          <Pressable onPress={() => void handleSync()} disabled={syncing} style={styles.outlineBtn}>
            <Text style={{ color: ADMIN_THEME.textPrimary, fontWeight: '800', fontSize: 13 }}>
              {syncing ? 'Syncing...' : 'Sync Now'}
            </Text>
          </Pressable>
        </View>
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
  compareBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
  },
  compareTitle: { fontSize: 12.5, fontWeight: '800', color: ADMIN_THEME.textPrimary },
  compareSub: { fontSize: 11.5, color: ADMIN_THEME.textSecondary, marginTop: 4, lineHeight: 17 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
  },
  lbl: { fontSize: 12, fontWeight: '700', color: ADMIN_THEME.textSecondary, marginTop: 4 },
  chipRow: { flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
    marginRight: 8,
  },
  chipActive: { backgroundColor: ADMIN_THEME.accent, borderColor: ADMIN_THEME.accent },
  chipText: { fontSize: 12, fontWeight: '700', color: ADMIN_THEME.textSecondary },
  driveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
  },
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
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
  },
});

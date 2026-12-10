import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { DEFAULT_REMOTE_DB_CONFIG, settingsRepo } from '@/db/repositories/settingsRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import {
  createRemoteDatabaseAdapter,
  describeStorageMode,
  resolvePresetFromBackends,
  STORAGE_PRESETS,
} from '@/services/storageBackends/backendRegistry';
import { secureBackendCredentials } from '@/services/storageBackends/secureBackendCredentials';
import { syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { getUserPlanSummary } from '@/services/planEntitlements';
import { useTheme } from '@/theme/ThemeProvider';
import type {
  DriveAccount,
  MediaStorageBackend,
  RemoteDatabaseConfig,
  StructuredDatabaseBackend,
} from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { nowIso } from '@/utils/id';

export default function StorageBackendSettingsScreen() {
  const { colors } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const authUser = useAuthStore((s) => s.user);
  const authPkg = useAuthStore((s) => s.accessPackage);
  const authPerms = useAuthStore((s) => s.effectivePermissions);
  const authGlobal = useAuthStore((s) => s.globalSettings);
  const planSummary = getUserPlanSummary(authUser, authPkg, authPerms, authGlobal);

  const [mediaBackend, setMediaBackend] = useState<MediaStorageBackend>(
    settings?.mediaStorageBackend ?? 'google_drive'
  );
  const [dbBackend, setDbBackend] = useState<StructuredDatabaseBackend>(
    settings?.structuredDatabaseBackend ?? 'google_drive_json'
  );
  const [config, setConfig] = useState<RemoteDatabaseConfig>(
    safeJsonParse<RemoteDatabaseConfig>(settings?.remoteDbConfigJson, DEFAULT_REMOTE_DB_CONFIG)
  );
  const [mongoSecret, setMongoSecret] = useState('');
  const [mysqlSecret, setMysqlSecret] = useState('');
  const [postgresSecret, setPostgresSecret] = useState('');
  const [driveAccount, setDriveAccount] = useState<DriveAccount | null>(null);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    Promise.all([secureBackendCredentials.getAll(), syncRepo.getDriveAccount()]).then(
      ([creds, acc]) => {
        setMongoSecret(creds.mongoApiKey);
        setMysqlSecret(creds.mysqlAuthToken);
        setPostgresSecret(creds.postgresAuthToken);
        setDriveAccount(acc);
      }
    );
  }, []);

  const activePresetId = resolvePresetFromBackends(mediaBackend, dbBackend);

  const persistAll = async (nextConfig: RemoteDatabaseConfig = config) => {
    await Promise.all([
      secureBackendCredentials.saveMongoApiKey(mongoSecret),
      secureBackendCredentials.saveMysqlAuthToken(mysqlSecret),
      secureBackendCredentials.savePostgresAuthToken(postgresSecret),
    ]);
    const updated = await settingsRepo.updateSettings({
      mediaStorageBackend: mediaBackend,
      structuredDatabaseBackend: dbBackend,
      remoteDbConfigJson: JSON.stringify(nextConfig),
    });
    await refreshSettings();
    bumpRevision();
    return updated;
  };

  const handleSave = async () => {
    await persistAll();
    Alert.alert(
      'Storage Settings Saved',
      `Active mode: ${mediaBackend === 'google_drive' ? 'Google Drive + ' : ''}${dbBackend}`
    );
  };

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      const updated = await persistAll();
      if (dbBackend === 'local_sqlite_only') {
        Alert.alert('Individual SQLite Ready', 'Local SQLite database is active and working offline.');
        return;
      }
      if (dbBackend === 'google_drive_json') {
        Alert.alert(
          driveAccount ? 'Google Drive Connected' : 'Google Drive Not Connected',
          driveAccount
            ? `Connected as ${driveAccount.email}`
            : 'Open Google Drive & Sync Center to sign in with Google.'
        );
        return;
      }

      const adapter = await createRemoteDatabaseAdapter(updated, {
        mongoApiKey: mongoSecret,
        mysqlAuthToken: mysqlSecret,
        postgresAuthToken: postgresSecret,
      });
      if (!adapter) return;
      const result = await adapter.testConnection();
      const stamped: RemoteDatabaseConfig = {
        ...config,
        lastTestedAt: nowIso(),
        lastTestStatus: result.ok ? 'ok' : 'error',
        lastTestMessage: result.message,
      };
      setConfig(stamped);
      await persistAll(stamped);
      Alert.alert(
        result.ok ? 'Connection Successful' : 'Connection Failed',
        `${result.message} (${result.latencyMs} ms)`
      );
    } finally {
      setTesting(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      await persistAll();
      const res = await syncEngine.runSyncNow({ bypassNetworkCheck: false });
      if (!res.executed && res.reason) {
        Alert.alert('Sync Status', res.reason);
      } else {
        Alert.alert(
          'Sync Completed',
          `Uploaded: ${res.uploadedCount}\nDownloaded: ${res.downloadedCount}\nConflicts: ${res.conflictCount}\nFailed: ${res.failedCount}`
        );
      }
      bumpRevision();
    } finally {
      setSyncing(false);
    }
  };

  const inputStyle = [
    styles.input,
    { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted },
  ];

  if (authUser && !planSummary.canUseCustomStorage) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
        <AppHeader title="Data Storage & Databases" subtitle="Admin Managed Architecture" showBack />
        <View style={{ padding: 16 }}>
          <Card>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
              Active Storage Architecture Managed by Admin
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 6, lineHeight: 19 }}>
              Global Active Storage Architecture ({describeStorageMode(settings)}) is managed centrally by your Administrator. Your personal creations are stored privately in your isolated account space.
            </Text>
            <PrimaryButton
              title="Back to Settings"
              onPress={() => router.replace('/settings' as never)}
              style={{ marginTop: 12 }}
            />
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="Data Storage & Databases"
        subtitle={describeStorageMode(settings)}
        showBack
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        {/* Quick Architecture Presets */}
        <SectionTitle title="Choose Storage & Database Mode" />
        {STORAGE_PRESETS.map((preset) => {
          const selected = activePresetId === preset.id;
          return (
            <Card
              key={preset.id}
              onPress={() => {
                setMediaBackend(preset.mediaBackend);
                setDbBackend(preset.dbBackend);
              }}
              style={selected ? { borderColor: colors.primary, borderWidth: 2 } : undefined}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons
                  name={selected ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={selected ? colors.primary : colors.textMuted}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>
                    {preset.title}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                    {preset.subtitle}
                  </Text>
                </View>
              </View>
            </Card>
          );
        })}

        {/* Granular Mix & Match */}
        <SectionTitle title="Custom Split Configuration" />
        <Card>
          <Text style={[styles.lbl, { color: colors.textSecondary }]}>
            Media Files (PDF Books, Audio, Posters, Backups)
          </Text>
          <View style={styles.chipRow}>
            <Chip
              label="Google Drive"
              selected={mediaBackend === 'google_drive'}
              onPress={() => setMediaBackend('google_drive')}
            />
            <Chip
              label="Local Device Only"
              selected={mediaBackend === 'local_only'}
              onPress={() => setMediaBackend('local_only')}
            />
          </View>

          <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 14 }]}>
            Structured Database (Bhajans, Raags, Lists, Settings)
          </Text>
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
            ).map(([id, lbl]) => (
              <Chip key={id} label={lbl} selected={dbBackend === id} onPress={() => setDbBackend(id)} />
            ))}
          </ScrollView>
        </Card>

        {/* Google Drive Status if selected */}
        {(mediaBackend === 'google_drive' || dbBackend === 'google_drive_json') && (
          <Card onPress={() => router.push('/drive')}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>
                  Google Drive: {driveAccount ? driveAccount.email : 'Not Connected'}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  Tap to connect, configure Drive folders, or resolve sync conflicts
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </Card>
        )}

        {/* Central Cloud Configuration */}
        {dbBackend === 'central_cloud' && (
          <Card>
            <Text style={[styles.sectionHead, { color: colors.primary }]}>CENTRAL CLOUD DATABASE (D1)</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 8 }}>
              Shared across Web, Android, and iOS. Uses your signed-in Cloud Account and Admin Access Package.
            </Text>
            <Text style={[styles.lbl, { color: colors.textSecondary }]}>Central Cloud API Base URL</Text>
            <TextInput
              style={inputStyle}
              value={config.centralCloudUrl || ''}
              onChangeText={(v) => setConfig({ ...config, centralCloudUrl: v })}
              placeholder="https://sur-sangrah.patadiya-rajesh2013.workers.dev"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
            />
          </Card>
        )}

        {/* MongoDB Configuration */}
        {dbBackend === 'mongodb' && (
          <Card>
            <Text style={[styles.sectionHead, { color: colors.primary }]}>MONGODB CONNECTION</Text>
            <View style={styles.chipRow}>
              <Chip
                label="REST Bridge"
                selected={config.mongoMode === 'custom_rest'}
                onPress={() => setConfig({ ...config, mongoMode: 'custom_rest' })}
              />
              <Chip
                label="Atlas Data API"
                selected={config.mongoMode === 'atlas_data_api'}
                onPress={() => setConfig({ ...config, mongoMode: 'atlas_data_api' })}
              />
            </View>
            <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 10 }]}>Endpoint URL</Text>
            <TextInput
              value={config.mongoEndpointUrl}
              onChangeText={(v) => setConfig({ ...config, mongoEndpointUrl: v })}
              placeholder={
                config.mongoMode === 'atlas_data_api'
                  ? 'https://data.mongodb-api.com/app/<app-id>/endpoint/data/v1'
                  : 'https://your-server.example.com'
              }
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={inputStyle}
            />
            {config.mongoMode === 'atlas_data_api' && (
              <>
                <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 8 }]}>Atlas Data Source</Text>
                <TextInput
                  value={config.mongoDataSource}
                  onChangeText={(v) => setConfig({ ...config, mongoDataSource: v })}
                  placeholder="Cluster0"
                  placeholderTextColor={colors.textMuted}
                  style={inputStyle}
                />
              </>
            )}
            <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 8 }]}>Database Name</Text>
            <TextInput
              value={config.mongoDatabaseName}
              onChangeText={(v) => setConfig({ ...config, mongoDatabaseName: v })}
              placeholder="sur_sangrah"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={inputStyle}
            />
            <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 8 }]}>Collection Prefix</Text>
            <TextInput
              value={config.mongoCollectionPrefix}
              onChangeText={(v) => setConfig({ ...config, mongoCollectionPrefix: v })}
              placeholder="ss_"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={inputStyle}
            />
            <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 8 }]}>
              API Key / Bearer Token (Stored in SecureStore)
            </Text>
            <TextInput
              value={mongoSecret}
              onChangeText={setMongoSecret}
              placeholder="MongoDB API Key or Bearer Token"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={inputStyle}
            />
          </Card>
        )}

        {/* MySQL Configuration */}
        {dbBackend === 'mysql' && (
          <Card>
            <Text style={[styles.sectionHead, { color: colors.primary }]}>MYSQL CONNECTION</Text>
            <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 6 }]}>MySQL REST Bridge URL</Text>
            <TextInput
              value={config.mysqlEndpointUrl}
              onChangeText={(v) => setConfig({ ...config, mysqlEndpointUrl: v })}
              placeholder="https://your-mysql-bridge.example.com"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={inputStyle}
            />
            <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 8 }]}>MySQL Database Name</Text>
            <TextInput
              value={config.mysqlDatabaseName}
              onChangeText={(v) => setConfig({ ...config, mysqlDatabaseName: v })}
              placeholder="sur_sangrah"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={inputStyle}
            />
            <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 8 }]}>Table Prefix</Text>
            <TextInput
              value={config.mysqlTablePrefix}
              onChangeText={(v) => setConfig({ ...config, mysqlTablePrefix: v })}
              placeholder="ss_"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={inputStyle}
            />
            <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 8 }]}>
              Auth Token / API Key (Stored in SecureStore)
            </Text>
            <TextInput
              value={mysqlSecret}
              onChangeText={setMysqlSecret}
              placeholder="Bearer Token or API Key"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={inputStyle}
            />
          </Card>
        )}

        {/* PostgreSQL / Custom REST Configuration */}
        {dbBackend === 'postgres_rest' && (
          <Card>
            <Text style={[styles.sectionHead, { color: colors.primary }]}>POSTGRESQL / CUSTOM REST DB</Text>
            <View style={styles.chipRow}>
              <Chip
                label="REST Bridge"
                selected={config.postgresDialect === 'custom_rest'}
                onPress={() => setConfig({ ...config, postgresDialect: 'custom_rest' })}
              />
              <Chip
                label="PostgREST"
                selected={config.postgresDialect === 'postgrest'}
                onPress={() => setConfig({ ...config, postgresDialect: 'postgrest' })}
              />
            </View>
            <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 10 }]}>Endpoint URL</Text>
            <TextInput
              value={config.postgresEndpointUrl}
              onChangeText={(v) => setConfig({ ...config, postgresEndpointUrl: v })}
              placeholder="https://your-postgres-api.example.com"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={inputStyle}
            />
            <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 8 }]}>Schema</Text>
            <TextInput
              value={config.postgresSchema}
              onChangeText={(v) => setConfig({ ...config, postgresSchema: v })}
              placeholder="public"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={inputStyle}
            />
            <Text style={[styles.lbl, { color: colors.textSecondary, marginTop: 8 }]}>
              API Key / Bearer Token (Stored in SecureStore)
            </Text>
            <TextInput
              value={postgresSecret}
              onChangeText={setPostgresSecret}
              placeholder="Bearer Token or PostgREST apikey"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={inputStyle}
            />
          </Card>
        )}

        {config.lastTestStatus !== 'untested' && (
          <Card>
            <Text
              style={{
                color: config.lastTestStatus === 'ok' ? colors.success : colors.danger,
                fontWeight: '700',
                fontSize: 13,
              }}
            >
              Last Test: {config.lastTestMessage}
            </Text>
          </Card>
        )}

        <View style={{ gap: 10, marginTop: 6 }}>
          <PrimaryButton title="Save Storage Configuration" icon="save" onPress={handleSave} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <PrimaryButton
              title={testing ? 'Testing...' : 'Test Connection'}
              icon="pulse"
              variant="outline"
              disabled={testing}
              onPress={handleTestConnection}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              title={syncing ? 'Syncing...' : 'Sync Now'}
              icon="sync"
              variant="secondary"
              disabled={syncing}
              onPress={handleSyncNow}
              style={{ flex: 1 }}
            />
          </View>
        </View>

        <Pressable onPress={() => router.push('/drive')} style={{ marginTop: 14, alignItems: 'center' }}>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>
            Open Sync Queue & Conflict Resolution Dashboard
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  lbl: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  sectionHead: { fontSize: 12, fontWeight: '800', letterSpacing: 0.7, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 14, marginTop: 4 },
});

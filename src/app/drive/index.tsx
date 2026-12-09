import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { AppHeader, Card, PrimaryButton, SearchInput, SectionTitle } from '@/components/ui';
import { APP_CONFIG } from '@/config/appConfig';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { syncRepo, type SyncDashboardSummary } from '@/db/repositories/syncRepo';
import { googleDriveApi, type DriveFileMeta } from '@/services/googleDriveApi';
import {
  completeGoogleSignIn,
  connectWithAccessToken,
  consumeWebOAuthHashCallback,
  disconnectGoogleDrive,
  getGoogleOAuthRuntimeConfig,
  GOOGLE_DISCOVERY,
  startWebGoogleImplicitSignIn,
} from '@/services/googleDriveAuth';
import { describeStorageMode } from '@/services/storageBackends/backendRegistry';
import { enableBackgroundSyncSchedule, syncEngine, type SyncProgressState } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { DriveAccount, DriveFolder, SyncConflict, SyncOperation } from '@/types/models';
import { confirmAction } from '@/utils/confirmDialog';
import { formatBytes, formatRelativeDate } from '@/utils/format';

export default function GoogleDriveSyncScreen() {
  const { colors } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [account, setAccount] = useState<DriveAccount | null>(null);
  const [summary, setSummary] = useState<SyncDashboardSummary | null>(null);
  const [folders, setFolders] = useState<DriveFolder[]>([]);
  const [pendingOps, setPendingOps] = useState<SyncOperation[]>([]);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [rootFolderName, setRootFolderName] = useState(settings?.driveRootFolderName || 'Sur Sangrah');
  const [syncingState, setSyncingState] = useState<SyncProgressState>(() => syncEngine.getProgress());
  const [driveSearch, setDriveSearch] = useState('');
  const [driveResults, setDriveResults] = useState<DriveFileMeta[]>([]);
  const [activeConflict, setActiveConflict] = useState<SyncConflict | null>(null);
  const [tokenModal, setTokenModal] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [connectingToken, setConnectingToken] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const oauthRuntime = useMemo(() => getGoogleOAuthRuntimeConfig(), []);
  const effectiveClientId = oauthRuntime.clientId || 'unconfigured-client-id';

  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    {
      clientId: effectiveClientId,
      scopes: [...APP_CONFIG.oauth.scopes],
      redirectUri: oauthRuntime.redirectUri,
      usePKCE: true,
      extraParams:
        Platform.OS === 'web'
          ? { access_type: 'offline', prompt: 'consent' }
          : { prompt: 'select_account' },
    },
    GOOGLE_DISCOVERY
  );

  const load = useCallback(async () => {
    const [acc, sum, flds, ops, confs] = await Promise.all([
      syncRepo.getDriveAccount(),
      syncRepo.getDashboardSummary(),
      syncRepo.listDriveFolders(),
      syncRepo.listPendingOperations(),
      syncRepo.listConflicts(),
    ]);
    setAccount(acc);
    setSummary(sum);
    setFolders(flds);
    setPendingOps(ops);
    setConflicts(confs);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
    if (Platform.OS === 'web') {
      consumeWebOAuthHashCallback()
        .then(async (res) => {
          if (!res.handled) return;
          if (res.error) {
            setAuthNotice(res.error);
            return;
          }
          setAuthNotice(null);
          await enableBackgroundSyncSchedule();
          await syncEngine.runSyncNow().catch(() => undefined);
          bumpRevision();
          load();
        })
        .catch((err) => {
          setAuthNotice(err instanceof Error ? err.message : 'Unable to finish Google Sign-In.');
        });
    }
    return syncEngine.subscribe((st) => {
      setSyncingState(st);
      if (!st.isSyncing) {
        load().catch(() => undefined);
      }
    });
  }, [load, bumpRevision]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (response?.type === 'error') {
      Alert.alert(
        'Google Sign-In Error',
        response.error?.message ||
          response.params?.error_description ||
          `Authorization failed (${response.params?.error || 'invalid_request'}).`
      );
      return;
    }
    if (response?.type === 'success' && response.params.code && request?.codeVerifier) {
      completeGoogleSignIn({
        code: response.params.code,
        codeVerifier: request.codeVerifier,
        redirectUri: oauthRuntime.redirectUri,
        clientId: oauthRuntime.clientId,
      })
        .then(async () => {
          await enableBackgroundSyncSchedule();
          await syncEngine.runSyncNow().catch(() => undefined);
          bumpRevision();
          load();
        })
        .catch((err) => {
          Alert.alert('Google Sign-In Error', err instanceof Error ? err.message : 'Unable to sign in.');
        });
    }
  }, [response, request?.codeVerifier, oauthRuntime.redirectUri, oauthRuntime.clientId, bumpRevision, load]);

  const handleConnect = async () => {
    setAuthNotice(null);
    if (!oauthRuntime.canUseBrowserOAuth) {
      if (oauthRuntime.blockReason?.includes('Expo Go')) {
        setTokenModal(true);
      } else {
        const msg =
          oauthRuntime.blockReason ||
          'Set your Google Cloud OAuth 2.0 Client IDs in .env before connecting Google Drive.';
        setAuthNotice(msg);
        Alert.alert('Google OAuth Configuration Required', msg);
      }
      return;
    }
    if (Platform.OS === 'web') {
      try {
        startWebGoogleImplicitSignIn(oauthRuntime.redirectUri);
      } catch (err) {
        setAuthNotice(err instanceof Error ? err.message : 'Unable to start Google Sign-In.');
      }
      return;
    }
    await promptAsync();
  };

  const handleConnectWithToken = async () => {
    setConnectingToken(true);
    try {
      await connectWithAccessToken(manualToken);
      setTokenModal(false);
      setManualToken('');
      await enableBackgroundSyncSchedule();
      await syncEngine.runSyncNow().catch(() => undefined);
      bumpRevision();
      load();
      Alert.alert('Connected', 'Google Drive connected successfully.');
    } catch (err) {
      Alert.alert('Token Connection Failed', err instanceof Error ? err.message : 'Invalid token.');
    } finally {
      setConnectingToken(false);
    }
  };

  const handleSyncNow = async () => {
    const res = await syncEngine.runSyncNow();
    if (!res.executed && res.reason) {
      Alert.alert('Sync Notice', res.reason);
    } else {
      Alert.alert(
        'Sync Finished',
        `Uploaded: ${res.uploadedCount}\nDownloaded: ${res.downloadedCount}\nConflicts: ${res.conflictCount}\nFailed: ${res.failedCount}`
      );
    }
    load();
    bumpRevision();
  };

  const handleSearchDrive = async () => {
    if (!driveSearch.trim()) return;
    try {
      setDriveResults(await googleDriveApi.searchFiles(driveSearch.trim()));
    } catch (err) {
      Alert.alert('Drive Search', err instanceof Error ? err.message : 'Search failed.');
    }
  };

  const toggleSetting = async (
    key: 'autoSyncEnabled' | 'syncWifiOnly' | 'syncOnMobileData' | 'syncPaused',
    val: boolean
  ) => {
    await settingsRepo.updateSettings({ [key]: val });
    await refreshSettings();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader title="Cloud Storage & Sync" subtitle={describeStorageMode(settings)} showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Card onPress={() => router.push('/settings/storage')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800' }}>ACTIVE STORAGE ARCHITECTURE</Text>
              <Text style={{ color: colors.text, fontWeight: '700', marginTop: 2 }}>{describeStorageMode(settings)}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                Tap to switch between Google Drive, MongoDB, MySQL, PostgreSQL, or Local SQLite
              </Text>
            </View>
            <Ionicons name="options-outline" size={20} color={colors.primary} />
          </View>
        </Card>

        {/* Account Card */}
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={[styles.cloudBadge, { backgroundColor: account ? `${colors.success}20` : colors.surfaceMuted }]}>
              <Ionicons
                name={account ? 'cloud-done' : 'cloud-offline'}
                size={26}
                color={account ? colors.success : colors.textMuted}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>
                {account ? account.displayName : 'Google Drive Not Connected'}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                {account
                  ? `${account.email} • ${formatBytes(account.quotaUsedBytes)} / ${formatBytes(account.quotaLimitBytes)}`
                  : 'Local SQLite works offline. Connect Drive for personal cloud sync.'}
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            {account ? (
              <>
                <PrimaryButton
                  title={syncingState.isSyncing ? 'Syncing...' : 'Sync Now'}
                  icon="sync"
                  disabled={syncingState.isSyncing}
                  onPress={handleSyncNow}
                  style={{ flex: 1.3 }}
                />
                <PrimaryButton
                  title="Disconnect"
                  variant="danger"
                  onPress={async () => {
                    const ok = await confirmAction({
                      title: 'Disconnect Google Drive?',
                      message: 'Local offline records will remain intact on your device.',
                      confirmLabel: 'Disconnect',
                      destructive: true,
                    });
                    if (ok) {
                      await disconnectGoogleDrive();
                      load();
                    }
                  }}
                  style={{ flex: 1 }}
                />
              </>
            ) : (
              <View style={{ flex: 1, gap: 8 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <PrimaryButton title="Connect Google Drive" icon="logo-google" onPress={handleConnect} style={{ flex: 1 }} />
                  <PrimaryButton
                    title="Token Connect"
                    icon="key-outline"
                    variant="outline"
                    onPress={() => setTokenModal(true)}
                  />
                </View>
                {oauthRuntime.blockReason ? (
                  <Text style={{ color: colors.warning, fontSize: 11, lineHeight: 16 }}>
                    {oauthRuntime.blockReason}
                  </Text>
                ) : (
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    OAuth Redirect URI: {oauthRuntime.redirectUri}
                  </Text>
                )}
                {authNotice ? (
                  <Text style={{ color: colors.danger, fontSize: 11, lineHeight: 16 }}>
                    {authNotice}
                  </Text>
                ) : null}
              </View>
            )}
          </View>
          {syncingState.isSyncing || syncingState.total > 0 || syncingState.uploadedCount > 0 || syncingState.downloadedCount > 0 ? (() => {
            const pct =
              syncingState.total > 0
                ? Math.min(100, Math.round((syncingState.processed / syncingState.total) * 100))
                : syncingState.isSyncing
                  ? 35
                  : 100;
            return (
              <View style={{ marginTop: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                    {syncingState.phase}: {syncingState.currentItem || 'Up to date'}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    {pct}%
                  </Text>
                </View>
                <View style={{ height: 8, borderRadius: 999, backgroundColor: colors.surfaceMuted, overflow: 'hidden' }}>
                  <View style={{ width: `${pct}%`, height: '100%', backgroundColor: colors.primary }} />
                </View>
                <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
                  Processed: {syncingState.processed}/{syncingState.total} • Remaining: {syncingState.remaining} • Uploaded: {syncingState.uploadedCount} • Downloaded: {syncingState.downloadedCount} • Failed: {syncingState.failedCount}
                </Text>
              </View>
            );
          })() : null}
        </Card>

        {/* Sync Dashboard Metrics */}
        {summary ? (
          <Card>
            <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 10 }}>Synchronization Dashboard</Text>
            <View style={styles.statGrid}>
              <View style={[styles.statBox, { backgroundColor: colors.surfaceMuted }]}>
                <Text style={[styles.statNum, { color: colors.text }]}>{summary.pendingUploads}</Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Pending Uploads</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: colors.surfaceMuted }]}>
                <Text style={[styles.statNum, { color: colors.text }]}>{summary.pendingDownloads}</Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Pending Downloads</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: colors.surfaceMuted }]}>
                <Text style={[styles.statNum, { color: summary.failedOperations ? colors.danger : colors.text }]}>
                  {summary.failedOperations}
                </Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Failed Ops</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: colors.surfaceMuted }]}>
                <Text style={[styles.statNum, { color: summary.conflictCount ? colors.warning : colors.text }]}>
                  {summary.conflictCount}
                </Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Conflicts</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: colors.surfaceMuted }]}>
                <Text style={[styles.statNum, { color: colors.success }]}>{summary.totalSynchronizedRecords}</Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Synced Records</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: colors.surfaceMuted }]}>
                <Text style={[styles.statNum, { color: colors.primary, fontSize: 13 }]}>
                  {formatRelativeDate(summary.lastSuccessfulSync)}
                </Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Last Sync</Text>
              </View>
            </View>
          </Card>
        ) : null}

        {/* Conflict Resolution */}
        {conflicts.length > 0 ? (
          <>
            <SectionTitle title={`Conflicts Requiring Review (${conflicts.length})`} />
            {conflicts.map((c) => (
              <Card key={c.id} onPress={() => setActiveConflict(c)}>
                <Text style={{ color: colors.warning, fontWeight: '800', fontSize: 12 }}>CONFLICT DETECTED</Text>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15, marginTop: 2 }}>{c.title}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  Local: {formatRelativeDate(c.localUpdatedAt)} • Cloud: {formatRelativeDate(c.cloudUpdatedAt)}
                </Text>
              </Card>
            ))}
          </>
        ) : null}

        {/* Automatic Sync Preferences */}
        <Card>
          <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 8 }}>Sync Controls</Text>
          <View style={styles.switchRow}>
            <Text style={{ color: colors.text }}>Auto-Sync when online</Text>
            <Switch value={settings?.autoSyncEnabled ?? true} onValueChange={(v) => toggleSetting('autoSyncEnabled', v)} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: colors.text }}>Sync on Wi-Fi only</Text>
            <Switch value={settings?.syncWifiOnly ?? false} onValueChange={(v) => toggleSetting('syncWifiOnly', v)} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: colors.text }}>Sync on mobile data</Text>
            <Switch value={settings?.syncOnMobileData ?? true} onValueChange={(v) => toggleSetting('syncOnMobileData', v)} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: colors.danger, fontWeight: '600' }}>Pause Synchronization</Text>
            <Switch value={settings?.syncPaused ?? false} onValueChange={(v) => toggleSetting('syncPaused', v)} />
          </View>
        </Card>

        {/* Drive Folder Configuration */}
        <Card>
          <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 6 }}>Drive Root Folder Name</Text>
          <TextInput
            value={rootFolderName}
            onChangeText={setRootFolderName}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
          />
          <PrimaryButton
            title="Save Folder Name"
            variant="outline"
            style={{ marginTop: 8 }}
            onPress={async () => {
              await settingsRepo.updateSettings({ driveRootFolderName: rootFolderName.trim() || 'Sur Sangrah' });
              await refreshSettings();
              Alert.alert('Updated', 'Root Drive folder preference saved.');
            }}
          />
          {folders.length > 0 ? (
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 10 }}>
              Configured Folders ({folders.length}): {folders.map((f) => f.folderName).slice(0, 8).join(', ')}...
            </Text>
          ) : null}
        </Card>

        {/* Pending Queue */}
        {pendingOps.length > 0 ? (
          <>
            <SectionTitle title={`Offline Sync Queue (${pendingOps.length})`} />
            {pendingOps.slice(0, 10).map((op) => (
              <Card key={op.id}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>
                  {op.operationType} • {op.entityType}
                </Text>
                <Text style={{ color: op.lastError ? colors.danger : colors.textSecondary, fontSize: 12 }}>
                  Status: {op.status} {op.lastError ? `— ${op.lastError}` : ''}
                </Text>
              </Card>
            ))}
          </>
        ) : null}

        {/* Drive Content Search */}
        {account ? (
          <Card>
            <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 8 }}>Search Google Drive Files</Text>
            <SearchInput value={driveSearch} onChangeText={setDriveSearch} placeholder="File name on Drive..." onSubmitEditing={handleSearchDrive} />
            <PrimaryButton title="Search Drive" onPress={handleSearchDrive} style={{ marginTop: 8 }} />
            {driveResults.map((f) => (
              <View key={f.id} style={{ paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>{f.name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
                  {f.mimeType} • {formatBytes(Number(f.size || 0))} • {formatRelativeDate(f.modifiedTime)}
                </Text>
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>

      {/* Conflict Resolution Modal */}
      <Modal visible={Boolean(activeConflict)} animationType="slide" onRequestClose={() => setActiveConflict(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Resolve Sync Conflict"
            rightAction={
              <Pressable onPress={() => setActiveConflict(null)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          {activeConflict ? (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>{activeConflict.title}</Text>
              <Card>
                <Text style={{ color: colors.primary, fontWeight: '700' }}>LOCAL VERSION ({activeConflict.localUpdatedAt})</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>{activeConflict.localJson}</Text>
              </Card>
              <Card>
                <Text style={{ color: colors.indigo, fontWeight: '700' }}>CLOUD VERSION ({activeConflict.cloudUpdatedAt})</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>{activeConflict.cloudJson}</Text>
              </Card>
              <PrimaryButton
                title="Keep Local Version"
                onPress={async () => {
                  await syncEngine.resolveConflict(activeConflict, 'keep_local');
                  setActiveConflict(null);
                  load();
                }}
              />
              <PrimaryButton
                title="Keep Cloud Version"
                variant="secondary"
                onPress={async () => {
                  await syncEngine.resolveConflict(activeConflict, 'keep_cloud');
                  setActiveConflict(null);
                  load();
                  bumpRevision();
                }}
              />
              <PrimaryButton
                title="Save Both Versions (Keep Local + Duplicate Cloud)"
                variant="outline"
                onPress={async () => {
                  await syncEngine.resolveConflict(activeConflict, 'save_both');
                  setActiveConflict(null);
                  load();
                  bumpRevision();
                }}
              />
            </ScrollView>
          ) : null}
        </SafeAreaView>
      </Modal>
      {/* Quick Access Token Modal (Expo Go / Web Fallback) */}
      <Modal visible={tokenModal} transparent animationType="fade" onRequestClose={() => setTokenModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.tokenDialog, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 17 }}>
              Connect Google Drive via Token
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 18 }}>
              Google blocks exp:// redirect URIs in Expo Go (Error 400). Use the standalone IPA/APK build for 1-tap OAuth, OR paste a Google OAuth Access Token (scopes: drive.file + userinfo.email) generated from Google OAuth 2.0 Playground.
            </Text>
            <PrimaryButton
              title="Open OAuth 2.0 Playground"
              variant="outline"
              icon="open-outline"
              onPress={() =>
                WebBrowser.openBrowserAsync(
                  'https://developers.google.com/oauthplayground/#step1&scopes=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.file%20https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fuserinfo.email%20https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fuserinfo.profile'
                )
              }
            />
            <TextInput
              value={manualToken}
              onChangeText={setManualToken}
              placeholder="Paste ya29.... access token"
              placeholderTextColor={colors.textMuted}
              multiline
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, minHeight: 72 }]}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setTokenModal(false)} style={{ flex: 1 }} />
              <PrimaryButton
                title={connectingToken ? 'Connecting...' : 'Connect'}
                disabled={connectingToken || !manualToken.trim()}
                onPress={handleConnectWithToken}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  cloudBadge: { width: 50, height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statBox: { width: '31%', borderRadius: 10, padding: 10, alignItems: 'center' },
  statNum: { fontSize: 18, fontWeight: '800' },
  statLbl: { fontSize: 11, textAlign: 'center', marginTop: 2 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 15 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  tokenDialog: { width: '100%', maxWidth: 380, borderRadius: 16, padding: 18, gap: 12 },
});

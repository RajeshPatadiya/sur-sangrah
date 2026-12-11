import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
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
import { cloudApi } from '@/services/cloudApi';
import { googleDriveApi, type DriveFileMeta } from '@/services/googleDriveApi';
import {
  completeGoogleSignIn,
  connectWithAccessToken,
  consumeWebOAuthHashCallback,
  disconnectGoogleDrive,
  getGoogleOAuthRuntimeConfig,
  GOOGLE_DISCOVERY,
  hasDirectDriveReadScope,
  startWebGoogleImplicitSignIn,
} from '@/services/googleDriveAuth';
import { describeStorageMode } from '@/services/storageBackends/backendRegistry';
import { enableBackgroundSyncSchedule, syncEngine, type SyncProgressState } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { DriveAccount, DriveFolder, SyncConflict, SyncOperation } from '@/types/models';
import { confirmAction, showNotice } from '@/utils/confirmDialog';
import { formatBytes, formatRelativeDate } from '@/utils/format';

interface DriveSyncCenterContentProps {
  mode: 'admin' | 'user';
}

export function DriveSyncCenterContent({ mode }: DriveSyncCenterContentProps) {
  const { colors } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const currentUser = useAuthStore((s) => s.user);
  const globalSettings = useAuthStore((s) => s.globalSettings);
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const masterDrive = globalSettings?.masterDrive ?? null;

  const isAdminPanel = mode === 'admin';
  const isAdminRole = currentUser?.role === 'admin';
  const canEditMasterConfig =
    isAdminPanel ||
    Boolean(currentUser?.allowCustomStorage) ||
    Boolean(globalSettings?.allowPerUserCustomStorage);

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
  const [hasDirectReadScope, setHasDirectReadScope] = useState(true);
  const [serverOAuthConfigured, setServerOAuthConfigured] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<{
    tone: 'info' | 'success' | 'error';
    message: string;
  } | null>(null);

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
    const [acc, sum, flds, ops, confs, readScopeOk, caps] = await Promise.all([
      syncRepo.getDriveAccount(),
      syncRepo.getDashboardSummary(),
      syncRepo.listDriveFolders(),
      syncRepo.listPendingOperations(),
      syncRepo.listConflicts(),
      hasDirectDriveReadScope(),
      isAdminPanel ? cloudApi.adminGetDriveCapabilities().catch(() => null) : Promise.resolve(null),
    ]);
    setAccount(acc);
    setSummary(sum);
    setFolders(flds);
    setPendingOps(ops);
    setConflicts(confs);
    setHasDirectReadScope(readScopeOk);
    if (caps) {
      setServerOAuthConfigured(Boolean(caps.serverOAuthConfigured));
    }
  }, [isAdminPanel]);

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
          await refreshSession().catch(() => undefined);
          bumpRevision();
          await load();
          if (res.returnToPath && res.returnToPath.startsWith('/')) {
            router.replace(res.returnToPath as never);
          }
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
  }, [load, bumpRevision, refreshSession]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (response?.type === 'error') {
      showNotice(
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
          await refreshSession().catch(() => undefined);
          bumpRevision();
          load();
        })
        .catch((err) => {
          showNotice('Google Sign-In Error', err instanceof Error ? err.message : 'Unable to sign in.');
        });
    }
  }, [response, request?.codeVerifier, oauthRuntime.redirectUri, oauthRuntime.clientId, bumpRevision, load, refreshSession]);

  const handleConnect = async () => {
    setAuthNotice(null);
    if (isAdminPanel && serverOAuthConfigured) {
      try {
        const returnUrl =
          Platform.OS === 'web' && typeof window !== 'undefined'
            ? `${window.location.origin}/admin-panel/drive`
            : oauthRuntime.redirectUri;
        const res = await cloudApi.adminGetDriveOAuthStartUrl(returnUrl);
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.location.assign(res.authUrl);
          return;
        }
        await WebBrowser.openAuthSessionAsync(res.authUrl, returnUrl);
        await refreshSession().catch(() => undefined);
        await load();
        return;
      } catch {
        // Fallback to client OAuth flow below
      }
    }
    if (!oauthRuntime.canUseBrowserOAuth) {
      if (oauthRuntime.blockReason?.includes('Expo Go')) {
        setTokenModal(true);
      } else {
        const msg =
          oauthRuntime.blockReason ||
          'Set your Google Cloud OAuth 2.0 Client IDs in .env before connecting Google Drive.';
        setAuthNotice(msg);
        showNotice('Google OAuth Configuration Required', msg);
      }
      return;
    }
    if (Platform.OS === 'web') {
      try {
        startWebGoogleImplicitSignIn(oauthRuntime.redirectUri, {
          promptConsent: true,
          returnToPath: isAdminPanel ? '/admin-panel/drive' : '/drive',
        });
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
      await refreshSession().catch(() => undefined);
      bumpRevision();
      load();
      showNotice('Connected', 'Google Drive connected & synced to Central Cloud for all devices.');
    } catch (err) {
      showNotice('Token Connection Failed', err instanceof Error ? err.message : 'Invalid token.');
    } finally {
      setConnectingToken(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncFeedback({ tone: 'info', message: 'Starting synchronization...' });
    try {
      const res = await syncEngine.runSyncNow();
      if (!res.executed) {
        const msg = res.reason || 'Synchronization did not run.';
        setSyncFeedback({ tone: 'error', message: msg });
        showNotice('Sync Notice', msg);
      } else {
        const msg = `Uploaded: ${res.uploadedCount} • Downloaded: ${res.downloadedCount} • Conflicts: ${res.conflictCount} • Failed: ${res.failedCount}`;
        setSyncFeedback({
          tone: res.failedCount > 0 ? 'error' : 'success',
          message: res.reason ? `${msg}\n${res.reason}` : msg,
        });
        showNotice(
          'Sync Finished',
          `Uploaded: ${res.uploadedCount}\nDownloaded: ${res.downloadedCount}\nConflicts: ${res.conflictCount}\nFailed: ${res.failedCount}${res.reason ? `\n\n${res.reason}` : ''}`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed unexpectedly.';
      setSyncFeedback({ tone: 'error', message: msg });
      showNotice('Sync Failed', msg);
    } finally {
      await load();
      bumpRevision();
    }
  };

  const handleRetryFailedOps = async () => {
    const count = await syncRepo.retryFailedOperations();
    await load();
    if (count > 0) {
      setSyncFeedback({ tone: 'info', message: `Re-queued ${count} failed item(s). Running sync...` });
      await handleSyncNow();
    } else {
      showNotice('Queue Clean', 'No failed sync items to retry.');
    }
  };

  const handleClearFailedOps = async () => {
    const count = await syncRepo.clearFailedOperations();
    await load();
    setSyncFeedback({ tone: 'info', message: `Removed ${count} failed queue item(s).` });
  };

  const handleSearchDrive = async () => {
    if (!driveSearch.trim()) return;
    try {
      setDriveResults(await googleDriveApi.searchFiles(driveSearch.trim()));
    } catch (err) {
      showNotice('Drive Search', err instanceof Error ? err.message : 'Search failed.');
    }
  };

  const toggleSetting = async (
    key: 'autoSyncEnabled' | 'syncWifiOnly' | 'syncOnMobileData' | 'syncPaused',
    val: boolean
  ) => {
    await settingsRepo.updateSettings({ [key]: val });
    if (isAdminPanel) {
      const cloudKeyMap = {
        autoSyncEnabled: 'driveAutoSyncEnabled',
        syncWifiOnly: 'driveSyncWifiOnly',
        syncOnMobileData: 'driveSyncOnMobileData',
        syncPaused: 'driveSyncPaused',
      } as const;
      await cloudApi
        .adminUpdateMasterDriveConfig({ [cloudKeyMap[key]]: val })
        .catch(() => undefined);
      await refreshSession().catch(() => undefined);
    }
    await refreshSettings();
  };

  const folderRootDisplay = rootFolderName.trim() || 'Sur Sangrah';

  return (
    <View style={{ gap: 12 }}>
      {!isAdminPanel && isAdminRole ? (
        <Card onPress={() => router.push('/admin-panel/drive' as never)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '800' }}>
                ADMIN MASTER DRIVE CONSOLE AVAILABLE
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 11.5, marginTop: 2 }}>
                Manage Master Google Drive folders (PDF Books, Poster Assets, Taal Kit, Music) inside /admin-panel/drive.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.primary} />
          </View>
        </Card>
      ) : null}

      {isAdminPanel ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="folder-open" size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>
                Master Content Origin & Structured Folder Layout
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2, lineHeight: 17 }}>
                End-user PDF Books, Taal Kit audio/video, Master Music & Poster Studio assets are synced from this Master Google Drive folder hierarchy and filtered by each user&apos;s SaaS package / RBAC.
              </Text>
            </View>
          </View>
          <View style={styles.folderStructureBox}>
            <Text style={styles.folderLine}>
              ☁️ Cloud Broadcast: {masterDrive?.connected ? `Connected (${masterDrive.email}) — Live for Android, iOS & Web` : 'Not connected in Cloud D1 yet'}
            </Text>
            <Text style={styles.folderLine}>📁 {folderRootDisplay}/PDF Books — Inbuilt book reader catalog</Text>
            <Text style={styles.folderLine}>📁 {folderRootDisplay}/Posters/Poster Assets — Frames, Calligraphy & Clipart</Text>
            <Text style={styles.folderLine}>📁 {folderRootDisplay}/Taal Kit — Taal & Riyaz master audio/video loops</Text>
            <Text style={styles.folderLine}>📁 {folderRootDisplay}/Music Library — Master Bhajan & Classical MP3/MP4</Text>
            <Text style={styles.folderLine}>📁 {folderRootDisplay}/Backups — Encrypted JSON snapshots</Text>
          </View>
        </Card>
      ) : null}

      {!isAdminPanel && !canEditMasterConfig ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons
              name={masterDrive?.connected || account ? 'cloud-done' : 'cloud-offline'}
              size={24}
              color={masterDrive?.connected || account ? colors.success : colors.textMuted}
            />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>
                {masterDrive?.connected || account
                  ? `Connected via Cloud Admin (${masterDrive?.email || account?.email})`
                  : 'Managed Master Cloud & Drive Sync'}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2, lineHeight: 17 }}>
                {masterDrive?.connected || account
                  ? `Admin connected Google Drive (${masterDrive?.rootFolderName || folderRootDisplay}). Shared PDF Books, Poster Assets, Taal Kit & Music sync automatically on Android, iOS & Web per your SaaS plan.`
                  : `Your workspace receives shared catalogs from Admin configuration (${describeStorageMode(settings)}). Connect Drive in Admin Panel to make Drive files visible everywhere.`}
              </Text>
            </View>
          </View>
          {masterDrive?.connected || account ? (
            <PrimaryButton
              title={syncingState.isSyncing ? 'Syncing Master Data...' : 'Sync Master Drive & Cloud Now'}
              icon="sync"
              disabled={syncingState.isSyncing}
              onPress={handleSyncNow}
              style={{ marginTop: 12 }}
            />
          ) : null}
        </Card>
      ) : null}

      {canEditMasterConfig ? (
        <Card onPress={() => router.push((isAdminPanel ? '/admin-panel/storage' : '/settings/storage') as never)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800' }}>ACTIVE STORAGE ARCHITECTURE</Text>
              <Text style={{ color: colors.text, fontWeight: '700', marginTop: 2 }}>{describeStorageMode(settings)}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                Tap to configure Media Backend (PDF/Audio/Assets) vs Structured Database Backend
              </Text>
            </View>
            <Ionicons name="options-outline" size={20} color={colors.primary} />
          </View>
        </Card>
      ) : null}

      {/* Account Card */}
      {canEditMasterConfig ? (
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
                  : 'Local SQLite works offline. Connect Drive to sync Master & Cloud data.'}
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
                      await refreshSession().catch(() => undefined);
                      load();
                    }
                  }}
                  style={{ flex: 1 }}
                />
              </>
            ) : (
              <View style={{ flex: 1, gap: 8 }}>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <PrimaryButton title="Connect Google Drive" icon="logo-google" onPress={handleConnect} style={{ flex: 1 }} />
                  <PrimaryButton
                    title="Token Connect"
                    icon="key-outline"
                    variant="outline"
                    onPress={() => setTokenModal(true)}
                  />
                </View>
                {settings?.structuredDatabaseBackend !== 'local_sqlite_only' ? (
                  <PrimaryButton
                    title={syncingState.isSyncing ? 'Syncing Cloud...' : 'Sync Cloud Database Now'}
                    icon="sync"
                    variant="secondary"
                    disabled={syncingState.isSyncing}
                    onPress={handleSyncNow}
                  />
                ) : null}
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
          {account && !hasDirectReadScope ? (
            <View
              style={{
                marginTop: 12,
                padding: 12,
                borderRadius: 12,
                backgroundColor: `${colors.warning}1A`,
                borderWidth: 1,
                borderColor: `${colors.warning}50`,
                gap: 8,
              }}
            >
              <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '700', lineHeight: 17 }}>
                Your Drive connection does not include direct-upload read permission (drive.readonly). Files uploaded manually outside the app will fail with 403 until you re-authorize.
              </Text>
              <PrimaryButton
                title="Grant Direct Drive Read Access"
                icon="shield-checkmark-outline"
                variant="secondary"
                onPress={handleConnect}
              />
            </View>
          ) : null}
          {syncingState.isSyncing ||
          syncingState.total > 0 ||
          syncingState.phase !== 'Idle' ||
          Boolean(syncFeedback) ? (() => {
            const pct =
              syncingState.total > 0
                ? Math.min(100, Math.round((syncingState.processed / syncingState.total) * 100))
                : syncingState.isSyncing
                  ? 35
                  : 100;
            const barColor =
              syncingState.phase === 'Error' || syncFeedback?.tone === 'error'
                ? colors.danger
                : syncingState.phase === 'Completed'
                  ? colors.success
                  : colors.primary;
            return (
              <View
                style={{
                  marginTop: 12,
                  padding: 12,
                  borderRadius: 12,
                  backgroundColor: colors.surfaceMuted,
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Text style={{ color: barColor, fontSize: 12, fontWeight: '700', flex: 1, marginRight: 8 }}>
                    {syncingState.phase}: {syncingState.currentItem || syncFeedback?.message || 'Ready'}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '800' }}>
                    {pct}%
                  </Text>
                </View>
                <View style={{ height: 10, borderRadius: 999, backgroundColor: colors.border, overflow: 'hidden' }}>
                  <View style={{ width: `${pct}%`, height: '100%', backgroundColor: barColor }} />
                </View>
                <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 6 }}>
                  Processed: {syncingState.processed}/{syncingState.total} • Remaining: {syncingState.remaining} • Uploaded: {syncingState.uploadedCount} • Downloaded: {syncingState.downloadedCount} • Failed: {syncingState.failedCount}
                </Text>
                {syncingState.lastError ? (
                  <Text style={{ color: colors.danger, fontSize: 11, marginTop: 4 }}>
                    Error: {syncingState.lastError}
                  </Text>
                ) : syncFeedback && !syncingState.isSyncing ? (
                  <Text
                    style={{
                      color:
                        syncFeedback.tone === 'error'
                          ? colors.danger
                          : syncFeedback.tone === 'success'
                            ? colors.success
                            : colors.textSecondary,
                      fontSize: 11,
                      marginTop: 4,
                    }}
                  >
                    {syncFeedback.message}
                  </Text>
                ) : null}
              </View>
            );
          })() : null}
        </Card>
      ) : null}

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

      {/* Drive Folder Configuration (Admin / Custom Storage Only) */}
      {canEditMasterConfig ? (
        <Card>
          <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 6 }}>
            {isAdminPanel ? 'Master Drive Root Folder Name' : 'Drive Root Folder Name'}
          </Text>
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
              const nextRoot = rootFolderName.trim() || 'Sur Sangrah';
              await settingsRepo.updateSettings({ driveRootFolderName: nextRoot });
              if (isAdminPanel) {
                await cloudApi
                  .adminUpdateMasterDriveConfig({ rootFolderName: nextRoot })
                  .catch(() => undefined);
                await refreshSession().catch(() => undefined);
              }
              await refreshSettings();
              showNotice(
                'Updated',
                isAdminPanel
                  ? 'Master Drive root folder saved in Cloud D1 for all Android, iOS & Web apps.'
                  : 'Root Drive folder preference saved.'
              );
            }}
          />
          {folders.length > 0 ? (
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 10 }}>
              Configured Folders ({folders.length}): {folders.map((f) => f.folderName).slice(0, 8).join(', ')}...
            </Text>
          ) : null}
        </Card>
      ) : null}

      {/* Offline Sync Queue (always visible with Retry & Sync controls) */}
      <SectionTitle title={`Offline Sync Queue (${pendingOps.length})`} />
      <Card>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: pendingOps.length > 0 ? 10 : 0 }}>
          <PrimaryButton
            title={syncingState.isSyncing ? 'Syncing...' : 'Run Queue Sync'}
            icon="sync"
            disabled={syncingState.isSyncing}
            onPress={handleSyncNow}
            style={{ flex: 1 }}
          />
          {pendingOps.some((op) => op.status === 'failed') ? (
            <>
              <PrimaryButton
                title="Retry Failed"
                icon="refresh"
                variant="secondary"
                disabled={syncingState.isSyncing}
                onPress={handleRetryFailedOps}
              />
              <PrimaryButton
                title="Clear Failed"
                icon="trash-outline"
                variant="outline"
                disabled={syncingState.isSyncing}
                onPress={handleClearFailedOps}
              />
            </>
          ) : null}
        </View>

        {pendingOps.length === 0 ? (
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 8, lineHeight: 18 }}>
            No pending offline operations. Any Bhajan, PDF, Audio, Poster, or Event changes made offline queue here and upload automatically when online.
          </Text>
        ) : (
          pendingOps.slice(0, 25).map((op) => {
            let label = op.entityId;
            try {
              const parsed = JSON.parse(op.payloadJson) as { title?: string; name?: string; fileName?: string };
              label = parsed.title || parsed.name || parsed.fileName || op.entityId;
            } catch {
              // ignore malformed JSON
            }
            return (
              <View
                key={op.id}
                style={{
                  paddingVertical: 8,
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: colors.border,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', flex: 1 }}>
                    {op.operationType} • {op.entityType} ({label})
                  </Text>
                  <Text
                    style={{
                      color:
                        op.status === 'failed'
                          ? colors.danger
                          : op.status === 'in_progress'
                            ? colors.primary
                            : colors.warning,
                      fontSize: 11,
                      fontWeight: '800',
                    }}
                  >
                    {op.status.toUpperCase()}
                  </Text>
                </View>
                {op.lastError ? (
                  <Text style={{ color: colors.danger, fontSize: 11, marginTop: 2 }}>{op.lastError}</Text>
                ) : (
                  <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                    Queued {formatRelativeDate(op.createdAt)} • Target: {op.targetFolderKey || 'Cloud/Drive'}
                  </Text>
                )}
              </View>
            );
          })
        )}
      </Card>

      {/* Drive Content Search */}
      {account && canEditMasterConfig ? (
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

      {/* Quick Access Token Modal */}
      <Modal visible={tokenModal} transparent animationType="fade" onRequestClose={() => setTokenModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.tokenDialog, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 17 }}>
              Connect Google Drive via Token
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 18 }}>
              Google blocks exp:// redirect URIs in Expo Go (Error 400). Use the standalone IPA/APK build for 1-tap OAuth, OR paste a Google OAuth Access Token (scopes: drive.file + drive.readonly + userinfo.email) generated from Google OAuth 2.0 Playground.
            </Text>
            <PrimaryButton
              title="Open OAuth 2.0 Playground"
              variant="outline"
              icon="open-outline"
              onPress={() =>
                WebBrowser.openBrowserAsync(
                  'https://developers.google.com/oauthplayground/#step1&scopes=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.file%20https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.readonly%20https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fuserinfo.email%20https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fuserinfo.profile'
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
    </View>
  );
}

const styles = StyleSheet.create({
  cloudBadge: { width: 50, height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  folderStructureBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(99,102,241,0.06)',
    gap: 4,
  },
  folderLine: { fontSize: 11.5, color: '#334155', fontWeight: '600' },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statBox: { width: '31%', borderRadius: 10, padding: 10, alignItems: 'center' },
  statNum: { fontSize: 18, fontWeight: '800' },
  statLbl: { fontSize: 11, textAlign: 'center', marginTop: 2 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 15 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  tokenDialog: { width: '100%', maxWidth: 380, borderRadius: 16, padding: 18, gap: 12 },
});

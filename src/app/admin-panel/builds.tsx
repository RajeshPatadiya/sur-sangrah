import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { BuildActionModal, type BuildTargetPlatform } from '@/components/BuildActionModal';
import {
  ANISETTE_SERVER_PRESETS,
  DEFAULT_ABOUT_DEVELOPER_CONFIG,
  DEFAULT_IOS_DISTRIBUTION_CONFIG,
  parseAboutAndIosFromDeveloperJson,
  SELF_HOSTED_ANISETTE_DOCKER_CMD,
} from '@/config/aboutDeveloperConfig';
import { parseAdminDeveloperConfig } from '@/db/repositories/settingsRepo';
import { cloudApi, resolveCloudApiBaseUrl } from '@/services/cloudApi';
import { applyCentralGlobalSettings, useAuthStore } from '@/stores/useAuthStore';
import type {
  AdminAboutDeveloperConfig,
  AdminIosDistributionConfig,
  CloudAppRelease,
  CloudGlobalSettings,
} from '@/types/models';
import { confirmAction, showNotice } from '@/utils/confirmDialog';
import { openExternalUrl } from '@/utils/externalLinks';
import { formatRelativeDate } from '@/utils/format';
import { copyTextToClipboardOrShare } from '@/utils/platformFile';

export default function AdminPanelBuildsScreen() {
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const [releases, setReleases] = useState<CloudAppRelease[]>([]);
  const [actionsUrl, setActionsUrl] = useState('https://github.com/RajeshPatadiya/sur-sangrah/actions');
  const [publicBaseUrl, setPublicBaseUrl] = useState('https://sur-sangrah.patadiya-rajesh2013.workers.dev');
  const [globalSettings, setGlobalSettings] = useState<CloudGlobalSettings | null>(null);
  const [iosDist, setIosDist] = useState<AdminIosDistributionConfig>(DEFAULT_IOS_DISTRIBUTION_CONFIG);
  const [aboutApp, setAboutApp] = useState<AdminAboutDeveloperConfig>(DEFAULT_ABOUT_DEVELOPER_CONFIG);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [editModal, setEditModal] = useState<Partial<CloudAppRelease> | null>(null);
  const [actionTarget, setActionTarget] = useState<{
    platform: BuildTargetPlatform;
    release: CloudAppRelease;
  } | null>(null);

  const currentVersion = Constants.expoConfig?.version || '1.1.2';
  const currentBuildNum =
    Constants.expoConfig?.ios?.buildNumber ||
    String(Constants.expoConfig?.android?.versionCode || 4);

  const load = useCallback(async () => {
    try {
      const base = await resolveCloudApiBaseUrl();
      setPublicBaseUrl(base);
      const [res, boot] = await Promise.all([
        cloudApi.adminListReleases(),
        cloudApi.bootstrap().catch(() => null),
      ]);
      setReleases(res.releases);
      setActionsUrl(res.actionsUrl);
      if (boot?.globalSettings) {
        setGlobalSettings(boot.globalSettings);
        const parsed = parseAboutAndIosFromDeveloperJson(boot.globalSettings.developerConfigJson);
        setIosDist(parsed.iosDistribution);
        setAboutApp(parsed.aboutApp);
      }
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to load app releases.');
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const handleSyncGithub = async () => {
    setBusyMsg('Fetching Android APK & iOS IPA builds from GitHub Releases...');
    try {
      const res = await cloudApi.adminSyncGithubReleases();
      setReleases(res.releases);
      setBanner(`Synced ${res.syncedCount} GitHub release(s) into Cloud D1.`);
    } catch (err) {
      showNotice('GitHub Sync Failed', err instanceof Error ? err.message : 'Could not fetch GitHub releases.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSaveRelease = async () => {
    if (!editModal?.version?.trim()) {
      showNotice('Validation', 'App version is required (e.g. 1.1.0).');
      return;
    }
    setBusyMsg('Saving release record to Cloud D1...');
    try {
      const res = await cloudApi.adminSaveRelease({
        ...editModal,
        version: editModal.version.trim(),
      });
      setReleases(res.releases);
      setEditModal(null);
      setBanner(`Saved release v${editModal.version.trim()}.`);
    } catch (err) {
      showNotice('Save Failed', err instanceof Error ? err.message : 'Unable to save release.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleMarkLatest = async (rel: CloudAppRelease) => {
    setBusyMsg(`Setting v${rel.version} as Latest...`);
    try {
      const res = await cloudApi.adminSaveRelease({ ...rel, isLatest: true });
      setReleases(res.releases);
      setBanner(`v${rel.version} (Build #${rel.buildNumber}) is now the Latest public release.`);
    } catch (err) {
      showNotice('Update Failed', err instanceof Error ? err.message : 'Unable to set latest release.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleDeleteRelease = async (rel: CloudAppRelease) => {
    const ok = await confirmAction({
      title: `Remove Build v${rel.version} (#${rel.buildNumber})?`,
      message: 'Removes this build entry from the public download list (does not erase GitHub artifacts).',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!ok) return;
    const res = await cloudApi.adminDeleteRelease(rel.id);
    setReleases(res.releases);
    setBanner(`Removed build v${rel.version} from D1 registry.`);
  };

  const handleSaveIosDistribution = async () => {
    if (!globalSettings) {
      showNotice('Cloud Config Not Ready', 'Refresh once to load central global settings.');
      return;
    }
    setBusyMsg('Saving iOS Anisette & SideStore distribution settings...');
    try {
      const existingDev = parseAdminDeveloperConfig(globalSettings.developerConfigJson);
      const nextDevJson = JSON.stringify({
        ...existingDev,
        iosDistribution: iosDist,
      });
      const res = await cloudApi.adminUpdateGlobalSettings({
        ...globalSettings,
        developerConfigJson: nextDevJson,
      });
      setGlobalSettings(res.globalSettings);
      await applyCentralGlobalSettings(res.globalSettings);
      await refreshSession();
      setBanner('iOS Anisette server & SideStore repo settings saved to Cloud D1.');
    } catch (err) {
      showNotice('Save Failed', err instanceof Error ? err.message : 'Unable to save Anisette config.');
    } finally {
      setBusyMsg(null);
    }
  };

  const publicDownloadUrl = `${publicBaseUrl}/download`;
  const altStoreSourceUrl = `${publicBaseUrl}/api/releases/altstore-source.json`;
  const latestAndroidUrl = `${publicBaseUrl}/api/releases/latest/android`;
  const latestIosUrl = `${publicBaseUrl}/api/releases/latest/ios`;

  return (
    <AdminDashboardShell
      activeKey="builds"
      title="App Builds & Version Releases"
      subtitle={`Current App v${currentVersion} (Build #${currentBuildNum}) • Android APK & iOS IPA Hub`}
      onRefresh={load}
      busyMsg={busyMsg}
      statusBanner={banner}
    >
      {/* Shareable Public Download Link Card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Public End-User Download Page URL</Text>
        <Text style={styles.cardSub}>
          Share this single link with end-users to download the latest Android APK and iOS IPA builds without requiring admin access:
        </Text>
        <View style={styles.urlBox}>
          <Text selectable style={styles.urlText}>{publicDownloadUrl}</Text>
        </View>
        <View style={styles.btnRow}>
          <Pressable
            onPress={async () => {
              const mode = await copyTextToClipboardOrShare(publicDownloadUrl, 'Download Sur Sangrah');
              setBanner(mode === 'copied' ? 'Public download link copied to clipboard!' : 'Share sheet opened.');
            }}
            style={[styles.btn, styles.btnPrimary]}
          >
            <Ionicons name="copy-outline" size={15} color="#FFF" />
            <Text style={styles.btnPrimaryText}>Copy Public Download URL</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/download' as never)} style={styles.btn}>
            <Ionicons name="open-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.btnText}>Preview /download Page</Text>
          </Pressable>
          <Pressable onPress={() => void openExternalUrl(actionsUrl)} style={styles.btn}>
            <Ionicons name="logo-github" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.btnText}>GitHub Actions Builds</Text>
          </Pressable>
        </View>
        <Text style={styles.directHint}>
          Direct Always-Latest Redirects: Android: {latestAndroidUrl} • iOS: {latestIosUrl}
        </Text>
      </View>

      {/* iOS Anisette & Permanent Installation Configuration */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>iOS Permanent Install, Anisette v3 &amp; SideStore / TrollStore</Text>
        <Text style={styles.cardSub}>
          Configure the primary Anisette v3 server for SideStore/LiveContainer auto-refreshing, or host your own permanent Anisette v3 instance via Docker (Developer credits come from Admin Settings).
        </Text>

        <Text style={styles.lbl}>Quick Public Anisette v3 Presets</Text>
        <View style={styles.btnRow}>
          {ANISETTE_SERVER_PRESETS.map((preset) => (
            <Pressable
              key={preset.url}
              onPress={() => setIosDist((p) => ({ ...p, anisetteServerUrl: preset.url }))}
              style={[
                styles.smallBtn,
                iosDist.anisetteServerUrl === preset.url && {
                  backgroundColor: ADMIN_THEME.accentSoft,
                  borderColor: ADMIN_THEME.accent,
                },
              ]}
            >
              <Text style={styles.smallBtnText}>{preset.label}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.lbl}>Active Anisette v3 Server URL</Text>
        <TextInput
          value={iosDist.anisetteServerUrl}
          onChangeText={(v) => setIosDist((p) => ({ ...p, anisetteServerUrl: v }))}
          autoCapitalize="none"
          placeholder="https://ani.sidestore.io"
          style={styles.input}
        />

        <View style={[styles.rowBetween, { marginTop: 10 }]}>
          <Text style={{ fontWeight: '700', color: ADMIN_THEME.textPrimary, fontSize: 13 }}>
            Enable Public SideStore / AltStore Repo Feed
          </Text>
          <Switch
            value={iosDist.altStoreSourceEnabled}
            onValueChange={(v) => setIosDist((p) => ({ ...p, altStoreSourceEnabled: v }))}
          />
        </View>

        <View style={[styles.urlBox, { marginTop: 10 }]}>
          <Text style={{ color: ADMIN_THEME.textMuted, fontSize: 10.5, fontWeight: '800' }}>
            SIDESTORE / ALTSTORE SOURCE JSON (Developer Credit: {aboutApp.developerName || 'Sur Sangrah'})
          </Text>
          <Text selectable style={[styles.urlText, { marginTop: 2 }]}>{altStoreSourceUrl}</Text>
        </View>

        <View style={styles.btnRow}>
          <Pressable onPress={() => void handleSaveIosDistribution()} style={[styles.btn, styles.btnPrimary]}>
            <Ionicons name="save-outline" size={15} color="#FFF" />
            <Text style={styles.btnPrimaryText}>Save Anisette Config</Text>
          </Pressable>
          <Pressable
            onPress={async () => {
              setBusyMsg(`Testing Anisette server (${iosDist.anisetteServerUrl})...`);
              try {
                const probe = await cloudApi.checkAnisetteServer(iosDist.anisetteServerUrl);
                setBanner(
                  probe.reachable
                    ? `Anisette Online: ${probe.url} (HTTP ${probe.status || 200}, ${probe.latencyMs ?? 0}ms)`
                    : `Anisette Unreachable: ${probe.error || `HTTP ${probe.status || 0}`} — try another preset!`
                );
              } catch (err) {
                setBanner(err instanceof Error ? err.message : 'Anisette check failed.');
              } finally {
                setBusyMsg(null);
              }
            }}
            style={styles.btn}
          >
            <Ionicons name="pulse-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.btnText}>Test Anisette Server</Text>
          </Pressable>
          <Pressable
            onPress={async () => {
              const mode = await copyTextToClipboardOrShare(altStoreSourceUrl, 'SideStore Source URL');
              setBanner(mode === 'copied' ? 'SideStore / AltStore Source URL copied!' : 'Share sheet opened.');
            }}
            style={styles.btn}
          >
            <Ionicons name="copy-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.btnText}>Copy Source JSON</Text>
          </Pressable>
          <Pressable
            onPress={async () => {
              const mode = await copyTextToClipboardOrShare(
                SELF_HOSTED_ANISETTE_DOCKER_CMD,
                'Self-Hosted Anisette v3 Docker Command'
              );
              setBanner(
                mode === 'copied'
                  ? 'Self-hosted Anisette v3 Docker command copied!'
                  : 'Share sheet opened.'
              );
            }}
            style={styles.btn}
          >
            <Ionicons name="terminal-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.btnText}>Copy Docker Anisette Cmd</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/admin-panel/settings' as never)} style={styles.btn}>
            <Ionicons name="person-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.btnText}>Edit Developer Info</Text>
          </Pressable>
        </View>
      </View>

      {/* Sync & Add Controls */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Manage Android & iOS Releases ({releases.length})</Text>
            <Text style={styles.cardSub}>
              Every git tag (`v*`) builds Android & iOS in GitHub Actions with version tracking and commit changelogs.
            </Text>
          </View>
        </View>
        <View style={styles.btnRow}>
          <Pressable onPress={handleSyncGithub} style={[styles.btn, styles.btnPrimary]}>
            <Ionicons name="sync-outline" size={15} color="#FFF" />
            <Text style={styles.btnPrimaryText}>Sync from GitHub Releases</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              setEditModal({
                version: currentVersion,
                buildNumber: Number(currentBuildNum) || 2,
                tagName: `v${currentVersion}`,
                commitSha: '',
                commitMessage: '',
                changelog: '',
                androidUrl: '',
                iosUrl: '',
                releasePageUrl: `https://github.com/RajeshPatadiya/sur-sangrah/releases/tag/v${currentVersion}`,
                isLatest: true,
              })
            }
            style={styles.btn}
          >
            <Ionicons name="add-circle-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={styles.btnText}>Add / Register Build</Text>
          </Pressable>
        </View>
      </View>

      {/* Releases List */}
      {releases.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>No Releases Registered Yet</Text>
          <Text style={styles.cardSub}>
            Click &quot;Sync from GitHub Releases&quot; after the GitHub Actions Android/iOS workflow finishes publishing the APK & IPA release, or tap &quot;Add / Register Build&quot; to paste direct download links manually.
          </Text>
        </View>
      ) : (
        releases.map((rel) => (
          <View key={rel.id} style={[styles.card, rel.isLatest && styles.latestCard]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Text style={styles.relVersion}>
                    v{rel.version} • Build #{rel.buildNumber}
                  </Text>
                  {rel.isLatest ? (
                    <View style={styles.latestBadge}>
                      <Text style={styles.latestBadgeText}>LATEST</Text>
                    </View>
                  ) : null}
                  {rel.tagName ? (
                    <View style={styles.tagBadge}>
                      <Text style={styles.tagBadgeText}>{rel.tagName}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.relMeta}>
                  Published {formatRelativeDate(rel.createdAt)}
                  {rel.commitSha ? ` • Commit ${rel.commitSha}` : ''}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {!rel.isLatest ? (
                  <Pressable onPress={() => void handleMarkLatest(rel)} style={styles.smallBtn}>
                    <Text style={styles.smallBtnText}>Set Latest</Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => setEditModal(rel)} style={styles.smallBtn}>
                  <Text style={styles.smallBtnText}>Edit</Text>
                </Pressable>
                <Pressable
                  onPress={() => void handleDeleteRelease(rel)}
                  style={[styles.smallBtn, { borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }]}
                >
                  <Ionicons name="trash-outline" size={14} color="#DC2626" />
                </Pressable>
              </View>
            </View>

            <View style={styles.notesBox}>
              <Text style={styles.notesTitle}>{rel.commitMessage || `Release v${rel.version}`}</Text>
              {rel.changelog ? (
                <Text style={styles.notesBody}>{rel.changelog}</Text>
              ) : null}
            </View>

            <View style={styles.btnRow}>
              <Pressable
                onPress={() =>
                  rel.androidUrl
                    ? setActionTarget({ platform: 'android', release: rel })
                    : showNotice('No Android APK URL', 'Edit this build or sync after GitHub Actions finishes attaching the APK.')
                }
                style={[styles.btn, rel.androidUrl ? styles.androidBtn : styles.btnDisabled]}
              >
                <Ionicons name="logo-android" size={15} color={rel.androidUrl ? '#FFF' : ADMIN_THEME.textMuted} />
                <Text style={rel.androidUrl ? styles.btnPrimaryText : styles.btnMutedText}>
                  {rel.androidUrl ? 'Install / Download Android (.apk)' : 'Android APK Pending'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  rel.iosUrl
                    ? setActionTarget({ platform: 'ios', release: rel })
                    : showNotice('No iOS IPA URL', 'Edit this build or sync after GitHub Actions finishes attaching the IPA.')
                }
                style={[styles.btn, rel.iosUrl ? styles.iosBtn : styles.btnDisabled]}
              >
                <Ionicons name="logo-apple" size={15} color={rel.iosUrl ? '#FFF' : ADMIN_THEME.textMuted} />
                <Text style={rel.iosUrl ? styles.btnPrimaryText : styles.btnMutedText}>
                  {rel.iosUrl ? 'Install / Download iOS (.ipa)' : 'iOS IPA Pending'}
                </Text>
              </Pressable>
              {rel.releasePageUrl ? (
                <Pressable onPress={() => void openExternalUrl(rel.releasePageUrl)} style={styles.btn}>
                  <Ionicons name="document-text-outline" size={15} color={ADMIN_THEME.accent} />
                  <Text style={styles.btnText}>GitHub Release</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ))
      )}

      {/* Add / Edit Release Modal */}
      <Modal visible={Boolean(editModal)} transparent animationType="slide" onRequestClose={() => setEditModal(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Register / Edit App Release</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.lbl}>Version (e.g. 1.1.0)</Text>
              <TextInput
                value={editModal?.version ?? ''}
                onChangeText={(v) => setEditModal((p) => ({ ...(p || {}), version: v }))}
                style={styles.input}
              />
              <Text style={styles.lbl}>Build Number (versionCode / CFBundleVersion)</Text>
              <TextInput
                value={String(editModal?.buildNumber ?? '2')}
                onChangeText={(v) => setEditModal((p) => ({ ...(p || {}), buildNumber: Number(v) || 1 }))}
                keyboardType="numeric"
                style={styles.input}
              />
              <Text style={styles.lbl}>Git Tag (e.g. v1.1.0)</Text>
              <TextInput
                value={editModal?.tagName ?? ''}
                onChangeText={(v) => setEditModal((p) => ({ ...(p || {}), tagName: v }))}
                style={styles.input}
              />
              <Text style={styles.lbl}>Commit SHA (optional)</Text>
              <TextInput
                value={editModal?.commitSha ?? ''}
                onChangeText={(v) => setEditModal((p) => ({ ...(p || {}), commitSha: v }))}
                style={styles.input}
              />
              <Text style={styles.lbl}>Commit Title / Summary</Text>
              <TextInput
                value={editModal?.commitMessage ?? ''}
                onChangeText={(v) => setEditModal((p) => ({ ...(p || {}), commitMessage: v }))}
                placeholder="Cloud Master Drive, Admin Builds & Offline Bypass Removed"
                style={styles.input}
              />
              <Text style={styles.lbl}>Detailed Changelog / Git Commit Notes</Text>
              <TextInput
                value={editModal?.changelog ?? ''}
                onChangeText={(v) => setEditModal((p) => ({ ...(p || {}), changelog: v }))}
                multiline
                style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]}
              />
              <Text style={styles.lbl}>Android APK Direct Download URL</Text>
              <TextInput
                value={editModal?.androidUrl ?? ''}
                onChangeText={(v) => setEditModal((p) => ({ ...(p || {}), androidUrl: v }))}
                autoCapitalize="none"
                placeholder="https://github.com/RajeshPatadiya/sur-sangrah/releases/download/..."
                style={styles.input}
              />
              <Text style={styles.lbl}>iOS IPA Direct Download URL</Text>
              <TextInput
                value={editModal?.iosUrl ?? ''}
                onChangeText={(v) => setEditModal((p) => ({ ...(p || {}), iosUrl: v }))}
                autoCapitalize="none"
                placeholder="https://github.com/RajeshPatadiya/sur-sangrah/releases/download/..."
                style={styles.input}
              />
              <View style={[styles.rowBetween, { marginTop: 10 }]}>
                <Text style={{ fontWeight: '700', color: ADMIN_THEME.textPrimary }}>Mark as Latest Download</Text>
                <Switch
                  value={Boolean(editModal?.isLatest)}
                  onValueChange={(v) => setEditModal((p) => ({ ...(p || {}), isLatest: v }))}
                />
              </View>
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <Pressable onPress={() => setEditModal(null)} style={[styles.btn, { flex: 1, justifyContent: 'center' }]}>
                <Text style={styles.btnText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleSaveRelease()}
                style={[styles.btn, styles.btnPrimary, { flex: 1, justifyContent: 'center' }]}
              >
                <Text style={styles.btnPrimaryText}>Save Build</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <BuildActionModal
        visible={Boolean(actionTarget)}
        platform={actionTarget?.platform ?? 'ios'}
        release={actionTarget?.release ?? null}
        baseUrl={publicBaseUrl}
        iosDistribution={iosDist}
        aboutApp={aboutApp}
        onClose={() => setActionTarget(null)}
      />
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
  latestCard: { borderColor: ADMIN_THEME.emerald, borderWidth: 1.5 },
  cardTitle: { color: ADMIN_THEME.textPrimary, fontSize: 15, fontWeight: '800' },
  cardSub: { color: ADMIN_THEME.textSecondary, fontSize: 12, marginTop: 3, lineHeight: 17 },
  urlBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
  },
  urlText: { color: ADMIN_THEME.accent, fontWeight: '700', fontSize: 12.5 },
  directHint: { color: ADMIN_THEME.textMuted, fontSize: 11, marginTop: 10, lineHeight: 16 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
  },
  btnText: { color: ADMIN_THEME.accent, fontSize: 12.5, fontWeight: '700' },
  btnPrimary: { backgroundColor: ADMIN_THEME.accent, borderColor: ADMIN_THEME.accent },
  btnPrimaryText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  androidBtn: { backgroundColor: '#15803D', borderColor: '#15803D' },
  iosBtn: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  btnDisabled: { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' },
  btnMutedText: { color: ADMIN_THEME.textMuted, fontSize: 12, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  relVersion: { color: ADMIN_THEME.textPrimary, fontSize: 16, fontWeight: '900' },
  relMeta: { color: ADMIN_THEME.textSecondary, fontSize: 11.5, marginTop: 2 },
  latestBadge: { backgroundColor: ADMIN_THEME.emeraldSoft, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  latestBadgeText: { color: ADMIN_THEME.emerald, fontSize: 10, fontWeight: '900' },
  tagBadge: { backgroundColor: '#EEF2FF', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  tagBadgeText: { color: ADMIN_THEME.accent, fontSize: 10.5, fontWeight: '800' },
  smallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
  },
  smallBtnText: { color: ADMIN_THEME.accent, fontSize: 11.5, fontWeight: '700' },
  notesBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
  },
  notesTitle: { color: ADMIN_THEME.textPrimary, fontSize: 13, fontWeight: '700' },
  notesBody: { color: ADMIN_THEME.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 18 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.6)', justifyContent: 'center', alignItems: 'center', padding: 18 },
  modalBox: { width: '100%', maxWidth: 520, maxHeight: '88%', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18 },
  modalTitle: { color: ADMIN_THEME.textPrimary, fontSize: 17, fontWeight: '800', marginBottom: 8 },
  lbl: { color: ADMIN_THEME.textSecondary, fontSize: 11.5, fontWeight: '700', marginTop: 10, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: ADMIN_THEME.textPrimary,
  },
});

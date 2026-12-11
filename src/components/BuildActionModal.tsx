import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  ANISETTE_SERVER_PRESETS,
  DEFAULT_ABOUT_DEVELOPER_CONFIG,
  DEFAULT_IOS_DISTRIBUTION_CONFIG,
} from '@/config/aboutDeveloperConfig';
import { cloudApi } from '@/services/cloudApi';
import { useTheme } from '@/theme/ThemeProvider';
import type {
  AdminAboutDeveloperConfig,
  AdminIosDistributionConfig,
  CloudAppRelease,
} from '@/types/models';
import {
  buildReleaseActionUrls,
  detectClientDeviceOs,
  triggerBinaryDownload,
  triggerIosOtaInstall,
} from '@/utils/appReleaseLinks';
import { copyTextToClipboardOrShare } from '@/utils/platformFile';

export type BuildTargetPlatform = 'ios' | 'android';

interface BuildActionModalProps {
  visible: boolean;
  platform: BuildTargetPlatform;
  release: CloudAppRelease | null;
  baseUrl: string;
  iosDistribution?: AdminIosDistributionConfig | null;
  aboutApp?: AdminAboutDeveloperConfig | null;
  onClose: () => void;
}

export function BuildActionModal({
  visible,
  platform,
  release,
  baseUrl,
  iosDistribution,
  aboutApp,
  onClose,
}: BuildActionModalProps) {
  const { colors } = useTheme();
  const [statusState, setStatusState] = useState<{
    scope: string;
    note: string | null;
    androidTriedIos: boolean;
    selectedAnisette: string | null;
    anisetteProbe: string | null;
  }>({ scope: '', note: null, androidTriedIos: false, selectedAnisette: null, anisetteProbe: null });

  const deviceOs = useMemo(() => detectClientDeviceOs(), []);
  const urls = useMemo(() => buildReleaseActionUrls(baseUrl, release), [baseUrl, release]);
  const iosCfg = iosDistribution || DEFAULT_IOS_DISTRIBUTION_CONFIG;
  const aboutCfg = aboutApp || DEFAULT_ABOUT_DEVELOPER_CONFIG;
  const primaryAnisette = iosCfg.anisetteServerUrl || DEFAULT_IOS_DISTRIBUTION_CONFIG.anisetteServerUrl;

  const anisetteChoices = useMemo(() => {
    const list = [
      primaryAnisette,
      ...(iosCfg.backupAnisetteUrls || []),
      ...ANISETTE_SERVER_PRESETS.map((p) => p.url),
    ]
      .map((u) => u.trim())
      .filter(Boolean);
    return Array.from(new Set(list));
  }, [primaryAnisette, iosCfg.backupAnisetteUrls]);

  const currentScope = `${visible ? 'open' : 'closed'}:${platform}:${release?.id || 'latest'}`;
  const statusNote = statusState.scope === currentScope ? statusState.note : null;
  const androidTriedIos = statusState.scope === currentScope ? statusState.androidTriedIos : false;
  const anisetteUrl =
    (statusState.scope === currentScope && statusState.selectedAnisette) || primaryAnisette;
  const anisetteProbe = statusState.scope === currentScope ? statusState.anisetteProbe : null;

  const setStatusNote = (note: string | null) =>
    setStatusState((prev) => ({
      scope: currentScope,
      note,
      androidTriedIos: prev.scope === currentScope ? prev.androidTriedIos : false,
      selectedAnisette: prev.scope === currentScope ? prev.selectedAnisette : null,
      anisetteProbe: prev.scope === currentScope ? prev.anisetteProbe : null,
    }));

  const setAndroidTriedIos = (val: boolean) =>
    setStatusState((prev) => ({
      scope: currentScope,
      note: prev.scope === currentScope ? prev.note : null,
      androidTriedIos: val,
      selectedAnisette: prev.scope === currentScope ? prev.selectedAnisette : null,
      anisetteProbe: prev.scope === currentScope ? prev.anisetteProbe : null,
    }));

  const versionLabel = release ? `v${release.version} • Build #${release.buildNumber}` : 'Latest Release';
  const cleanVer = (release?.version || 'latest').replace(/[^a-zA-Z0-9._-]/g, '');

  const hasBinary = platform === 'ios' ? Boolean(release?.iosUrl || !release) : Boolean(release?.androidUrl || !release);
  const canFallbackAndroidFromIos = Boolean(release?.androidUrl || !release);

  const developerCredit =
    aboutCfg.allowDeveloperInfoReveal && aboutCfg.showDeveloperName && aboutCfg.developerName
      ? aboutCfg.developerName
      : null;

  const guardIosDevice = (actionLabel: string): boolean => {
    if (deviceOs === 'android') {
      setAndroidTriedIos(true);
      setStatusNote(
        `${actionLabel} runs on iPhone/iPad (iOS). You are currently on Android — tap "Install Android APK Instead" below or copy the link for an iPhone.`
      );
      return false;
    }
    return true;
  };

  const handleSideStoreInstall = async () => {
    setStatusNote(null);
    if (!guardIosDevice('SideStore (Anisette)')) return;
    try {
      await triggerIosOtaInstall(urls.sideStoreInstallUrl);
      setStatusNote(
        `Opening SideStore with Anisette (${anisetteUrl}). Tip: Pair SideStore with LiveContainer or StikJIT to keep apps auto-refreshed on-device with zero 7-day PC expiry!`
      );
    } catch {
      setStatusNote(
        `Could not open sidestore:// here. First install SideStore on iPhone (Settings -> Anisette Server -> ${anisetteUrl}), or tap Copy SideStore Source / Download .ipa.`
      );
    }
  };

  const handleTrollStoreInstall = async () => {
    setStatusNote(null);
    if (!guardIosDevice('TrollStore Permasign')) return;
    try {
      await triggerIosOtaInstall(urls.trollStoreInstallUrl);
      setStatusNote(
        'Opening TrollStore (apple-magnifier://install). On supported iOS 14.0–17.0 devices, TrollStore installs Sur Sangrah permanently with ZERO expiry!'
      );
    } catch {
      setStatusNote(
        'TrollStore (apple-magnifier://) is only available if TrollStore is installed on iOS 14.0–17.0. Otherwise use SideStore + Anisette or Add to Home Screen.'
      );
    }
  };

  const handlePermanentWebApp = () => {
    onClose();
    router.replace('/');
  };

  const handleScarletInstall = async () => {
    setStatusNote(null);
    if (!guardIosDevice('Scarlet')) return;
    try {
      await triggerIosOtaInstall(urls.scarletInstallUrl);
      setStatusNote('Opening Scarlet direct IPA installer on iPhone.');
    } catch {
      setStatusNote('Could not launch scarlet:// here. Download the .ipa file to import into Scarlet / Feather / ESign.');
    }
  };

  const handleAltStoreInstall = async () => {
    setStatusNote(null);
    if (!guardIosDevice('AltStore')) return;
    try {
      await triggerIosOtaInstall(urls.altStoreInstallUrl);
      setStatusNote('Opening AltStore to sign and install the .ipa.');
    } catch {
      setStatusNote('Could not open altstore:// here. Use Download .ipa and import into AltStore.');
    }
  };

  const handleDirectOtaOrAndroidInstall = async () => {
    setStatusNote(null);
    if (platform === 'android') {
      try {
        await triggerBinaryDownload(urls.androidDirectUrl, `SurSangrah-v${cleanVer}.apk`);
        setStatusNote(
          deviceOs === 'android'
            ? 'APK download started. Tap "Open" when Android finishes downloading to launch the App Installer.'
            : 'APK downloaded. Transfer it to an Android device (or open /download directly on your Android phone) to install.'
        );
      } catch {
        setStatusNote('Unable to start APK download automatically. Use Copy APK URL below.');
      }
      return;
    }

    if (!guardIosDevice('Direct Ad-Hoc OTA')) return;
    try {
      await triggerIosOtaInstall(urls.iosItmsInstallUrl);
      setStatusNote(
        deviceOs === 'ios'
          ? 'Apple Ad-Hoc OTA triggered. If iOS shows "Integrity could not be verified", use TrollStore, SideStore + Anisette, or Add to Home Screen instead.'
          : 'Sent itms-services:// request. Requires Ad-Hoc / Enterprise signed IPA.'
      );
    } catch {
      setStatusNote('Direct OTA scheme could not be launched on this browser.');
    }
  };

  const handleDownloadFilePress = async () => {
    setStatusNote(null);
    if (platform === 'ios') {
      const target = release?.id ? urls.iosDownloadUrl : urls.iosRawUrl;
      await triggerBinaryDownload(target, `SurSangrah-v${cleanVer}.ipa`);
      setStatusNote(
        `Downloading .ipa file. Import into SideStore (Anisette: ${anisetteUrl}), Feather, ESign, TrollStore, or Sideloadly.`
      );
      return;
    }
    const target = release?.id ? urls.androidDirectUrl : urls.androidRawUrl;
    await triggerBinaryDownload(target, `SurSangrah-v${cleanVer}.apk`);
    setStatusNote('Downloading .apk package. Open the downloaded file on Android to install.');
  };

  const handleTestAnisette = async () => {
    setStatusState((prev) => ({
      scope: currentScope,
      note: prev.scope === currentScope ? prev.note : null,
      androidTriedIos: prev.scope === currentScope ? prev.androidTriedIos : false,
      selectedAnisette: anisetteUrl,
      anisetteProbe: `Checking ${anisetteUrl}...`,
    }));
    try {
      const res = await cloudApi.checkAnisetteServer(anisetteUrl);
      setStatusState((prev) => ({
        scope: currentScope,
        note: prev.scope === currentScope ? prev.note : null,
        androidTriedIos: prev.scope === currentScope ? prev.androidTriedIos : false,
        selectedAnisette: anisetteUrl,
        anisetteProbe: res.reachable
          ? `Online • HTTP ${res.status || 200} (${res.latencyMs ?? 0}ms)`
          : `Unreachable (${res.error || `HTTP ${res.status || 0}`}) — switch to another Anisette mirror above`,
      }));
    } catch (err) {
      setStatusState((prev) => ({
        scope: currentScope,
        note: prev.scope === currentScope ? prev.note : null,
        androidTriedIos: prev.scope === currentScope ? prev.androidTriedIos : false,
        selectedAnisette: anisetteUrl,
        anisetteProbe: err instanceof Error ? err.message : 'Unable to test Anisette server.',
      }));
    }
  };

  const handleCopyAnisetteUrl = async () => {
    const mode = await copyTextToClipboardOrShare(anisetteUrl, 'Anisette Server URL');
    setStatusNote(
      mode === 'copied'
        ? `Anisette Server URL copied (${anisetteUrl}). Paste in SideStore Settings -> Anisette Server.`
        : 'Share sheet opened for Anisette URL.'
    );
  };

  const handleCopySourceUrl = async () => {
    const mode = await copyTextToClipboardOrShare(urls.altStoreSourceUrl, 'SideStore / AltStore Source URL');
    setStatusNote(
      mode === 'copied'
        ? 'SideStore / AltStore Source URL copied! Add under Sources in SideStore/AltStore/Feather/ESign.'
        : 'Share sheet opened.'
    );
  };

  const handleCopyInstallLink = async () => {
    const link = platform === 'ios' ? urls.sideStoreInstallUrl : urls.androidDirectUrl;
    const mode = await copyTextToClipboardOrShare(
      link,
      platform === 'ios' ? 'Sur Sangrah SideStore Install Link' : 'Sur Sangrah Android APK Link'
    );
    setStatusNote(mode === 'copied' ? 'Install link copied to clipboard.' : 'Share sheet opened.');
  };

  const handleAndroidFallbackInstall = async () => {
    await triggerBinaryDownload(urls.androidDirectUrl, `SurSangrah-v${cleanVer}.apk`);
    setStatusNote('Android APK download started. Tap Open / Install once the download finishes.');
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.headerRow}>
            <View style={[styles.iconBadge, { backgroundColor: platform === 'ios' ? '#0F172A18' : '#15803D18' }]}>
              <Ionicons
                name={platform === 'ios' ? 'logo-apple' : 'logo-android'}
                size={24}
                color={platform === 'ios' ? colors.text : '#15803D'}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                {platform === 'ios' ? 'iOS Build — Install or Download?' : 'Android Build — Install or Download?'}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 2 }}>
                Sur Sangrah {versionLabel}
                {developerCredit ? ` • ${developerCredit}` : ''}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close dialog">
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 500 }} showsVerticalScrollIndicator={false}>
            {platform === 'ios' ? (
              <View
                style={[
                  styles.signBadge,
                  urls.isUnsignedIpa
                    ? { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }
                    : { backgroundColor: '#DCFCE7', borderColor: '#16A34A' },
                ]}
              >
                <Ionicons
                  name={urls.isUnsignedIpa ? 'information-circle-outline' : 'shield-checkmark-outline'}
                  size={16}
                  color={urls.isUnsignedIpa ? '#B45309' : '#15803D'}
                />
                <Text
                  style={{
                    flex: 1,
                    fontSize: 11.5,
                    fontWeight: '700',
                    lineHeight: 16.5,
                    color: urls.isUnsignedIpa ? '#92400E' : '#166534',
                  }}
                >
                  {urls.isUnsignedIpa
                    ? 'No-Expiry / Permanent iOS Options: Use SideStore + Anisette (auto-refreshes free Apple ID on Wi-Fi), TrollStore (iOS 14–17.0 permanent), Feather/ESign (1-yr cert), or Safari Add to Home Screen (never expires).'
                    : 'Signed IPA: Supports direct Ad-Hoc OTA on UDID-registered iPhones, or SideStore (Anisette) / TrollStore / Permanent Web App.'}
                </Text>
              </View>
            ) : null}

            {!hasBinary ? (
              <Text style={[styles.noteBox, { color: '#B45309', backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}>
                No binary URL is attached to this release yet. Run or sync GitHub Actions first.
              </Text>
            ) : null}

            {statusNote ? (
              <View style={[styles.noteBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                <Text style={{ color: colors.text, fontSize: 12.2, lineHeight: 18 }}>{statusNote}</Text>
              </View>
            ) : null}

            <View style={{ gap: 9, marginTop: 10 }}>
              {platform === 'ios' ? (
                <>
                  {/* Active Anisette v3 Mirror Selector & Live Tester */}
                  <View style={[styles.anisetteBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                    <View style={styles.rowBetween}>
                      <Text style={{ color: colors.text, fontSize: 12, fontWeight: '800' }}>
                        Anisette v3 Server (for SideStore / AltStore)
                      </Text>
                      <Pressable onPress={() => void handleTestAnisette()}>
                        <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: '800' }}>
                          Test Online
                        </Text>
                      </Pressable>
                    </View>
                    <View style={styles.presetWrap}>
                      {anisetteChoices.map((u) => {
                        const selected = u === anisetteUrl;
                        return (
                          <Pressable
                            key={u}
                            onPress={() =>
                              setStatusState((prev) => ({
                                scope: currentScope,
                                note: prev.scope === currentScope ? prev.note : null,
                                androidTriedIos: prev.scope === currentScope ? prev.androidTriedIos : false,
                                selectedAnisette: u,
                                anisetteProbe: null,
                              }))
                            }
                            style={[
                              styles.presetChip,
                              {
                                backgroundColor: selected ? colors.primary : colors.surface,
                                borderColor: selected ? colors.primary : colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                color: selected ? '#FFFFFF' : colors.textSecondary,
                                fontSize: 11,
                                fontWeight: '700',
                              }}
                            >
                              {u.replace(/^https?:\/\//, '')}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    {anisetteProbe ? (
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '700',
                          color: anisetteProbe.startsWith('Online') ? '#15803D' : '#B45309',
                        }}
                      >
                        {anisetteProbe}
                      </Text>
                    ) : null}
                  </View>

                  <Text style={[styles.groupHdr, { color: colors.textMuted }]}>
                    PERMANENT &amp; AUTO-REFRESH OPTIONS (NO 7-DAY PC EXPIRY)
                  </Text>

                  <Pressable
                    onPress={() => void handleSideStoreInstall()}
                    style={[styles.primaryBtn, { backgroundColor: '#4F46E5' }]}
                  >
                    <Ionicons name="sparkles-outline" size={18} color="#FFFFFF" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.primaryBtnText}>Install via SideStore (Anisette v3)</Text>
                      <Text style={styles.primaryBtnSub}>
                        iOS 14–18+ • Free Apple ID • Auto-refreshes over Wi-Fi (+ LiveContainer support)
                      </Text>
                    </View>
                    <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                  </Pressable>

                  <Pressable
                    onPress={() => void handleTrollStoreInstall()}
                    style={[styles.primaryBtn, { backgroundColor: '#0F766E' }]}
                  >
                    <Ionicons name="infinite-outline" size={18} color="#FFFFFF" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.primaryBtnText}>Install Permanently via TrollStore</Text>
                      <Text style={styles.primaryBtnSub}>
                        iOS 14.0–17.0 • 100% Permanent (Zero expiry, zero Apple ID required)
                      </Text>
                    </View>
                    <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                  </Pressable>

                  <Pressable
                    onPress={handlePermanentWebApp}
                    style={[styles.primaryBtn, { backgroundColor: '#B45309' }]}
                  >
                    <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.primaryBtnText}>Permanent iPhone Home Screen App</Text>
                      <Text style={styles.primaryBtnSub}>
                        All iOS versions • Safari Share → Add to Home Screen (Never expires!)
                      </Text>
                    </View>
                    <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                  </Pressable>

                  <Text style={[styles.groupHdr, { color: colors.textMuted, marginTop: 4 }]}>
                    CUSTOM CERT / ENTERPRISE / SIDELOAD OPTIONS
                  </Text>

                  <Pressable
                    onPress={() => void handleDirectOtaOrAndroidInstall()}
                    style={[styles.primaryBtn, { backgroundColor: '#0F172A' }]}
                  >
                    <Ionicons name="phone-portrait-outline" size={18} color="#FFFFFF" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.primaryBtnText}>Direct Ad-Hoc / Enterprise OTA</Text>
                      <Text style={styles.primaryBtnSub}>
                        itms-services:// (Requires Paid Developer UDID or Enterprise cert — 1 year)
                      </Text>
                    </View>
                    <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                  </Pressable>

                  {androidTriedIos && canFallbackAndroidFromIos ? (
                    <Pressable
                      onPress={() => void handleAndroidFallbackInstall()}
                      style={[styles.primaryBtn, { backgroundColor: '#15803D' }]}
                    >
                      <Ionicons name="logo-android" size={18} color="#FFFFFF" />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.primaryBtnText}>Install Android APK Instead</Text>
                        <Text style={styles.primaryBtnSub}>
                          Direct APK installer for your current Android device
                        </Text>
                      </View>
                      <Ionicons name="download-outline" size={18} color="#FFFFFF" />
                    </Pressable>
                  ) : null}

                  <Pressable
                    onPress={() => void handleDownloadFilePress()}
                    style={[styles.secondaryBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
                  >
                    <Ionicons name="cloud-download-outline" size={18} color={colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Download Raw .ipa File</Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 11.5 }}>
                        For Feather / ESign (custom 1-yr cert), Sideloadly, SideStore, or TrollStore
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.utilityRow}>
                    <Pressable
                      onPress={() => void handleCopyAnisetteUrl()}
                      style={[styles.utilityBtn, { borderColor: colors.border }]}
                    >
                      <Ionicons name="server-outline" size={14} color={colors.primary} />
                      <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: '700' }}>
                        Copy Anisette URL
                      </Text>
                    </Pressable>

                    {iosCfg.altStoreSourceEnabled ? (
                      <Pressable
                        onPress={() => void handleCopySourceUrl()}
                        style={[styles.utilityBtn, { borderColor: colors.border }]}
                      >
                        <Ionicons name="albums-outline" size={14} color={colors.primary} />
                        <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: '700' }}>
                          Copy Repo Source
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      onPress={() => void handleScarletInstall()}
                      style={[styles.utilityBtn, { borderColor: colors.border }]}
                    >
                      <Ionicons name="flame-outline" size={14} color={colors.textSecondary} />
                      <Text style={{ color: colors.textSecondary, fontSize: 11.5, fontWeight: '700' }}>
                        Scarlet
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => void handleAltStoreInstall()}
                      style={[styles.utilityBtn, { borderColor: colors.border }]}
                    >
                      <Ionicons name="open-outline" size={14} color={colors.textSecondary} />
                      <Text style={{ color: colors.textSecondary, fontSize: 11.5, fontWeight: '700' }}>
                        AltStore
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => void handleCopyInstallLink()}
                      style={[styles.utilityBtn, { borderColor: colors.border }]}
                    >
                      <Ionicons name="copy-outline" size={14} color={colors.textSecondary} />
                      <Text style={{ color: colors.textSecondary, fontSize: 11.5, fontWeight: '700' }}>
                        Copy Link
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <>
                  <Pressable
                    onPress={() => void handleDirectOtaOrAndroidInstall()}
                    style={[styles.primaryBtn, { backgroundColor: '#15803D' }]}
                  >
                    <Ionicons name="phone-portrait-outline" size={18} color="#FFFFFF" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.primaryBtnText}>Install Directly on Android</Text>
                      <Text style={styles.primaryBtnSub}>
                        Downloads &amp; launches Android APK package installer (never expires)
                      </Text>
                    </View>
                    <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                  </Pressable>

                  <Pressable
                    onPress={() => void handleDownloadFilePress()}
                    style={[styles.secondaryBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
                  >
                    <Ionicons name="cloud-download-outline" size={18} color={colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Download .apk File</Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 11.5 }}>
                        Save raw APK installer file to device storage
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.utilityRow}>
                    <Pressable
                      onPress={() => void handleCopyInstallLink()}
                      style={[styles.utilityBtn, { borderColor: colors.border }]}
                    >
                      <Ionicons name="copy-outline" size={14} color={colors.primary} />
                      <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>Copy APK URL</Text>
                    </Pressable>
                  </View>
                </>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 500,
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16.5, fontWeight: '900' },
  closeBtn: { padding: 6 },
  signBadge: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  anisetteBox: {
    padding: 10,
    borderRadius: 11,
    borderWidth: 1,
    gap: 6,
  },
  presetWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  groupHdr: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginTop: 2,
  },
  noteBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  primaryBtnSub: { color: 'rgba(255,255,255,0.82)', fontSize: 11, marginTop: 2, lineHeight: 15 },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryBtnText: { fontSize: 13.5, fontWeight: '800' },
  utilityRow: { flexDirection: 'row', gap: 7, flexWrap: 'wrap', marginTop: 2 },
  utilityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
  },
});

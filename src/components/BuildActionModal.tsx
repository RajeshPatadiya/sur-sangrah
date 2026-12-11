import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DEFAULT_ABOUT_DEVELOPER_CONFIG,
  DEFAULT_IOS_DISTRIBUTION_CONFIG,
} from '@/config/aboutDeveloperConfig';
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
  }>({ scope: '', note: null, androidTriedIos: false });

  const deviceOs = useMemo(() => detectClientDeviceOs(), []);
  const urls = useMemo(() => buildReleaseActionUrls(baseUrl, release), [baseUrl, release]);
  const iosCfg = iosDistribution || DEFAULT_IOS_DISTRIBUTION_CONFIG;
  const aboutCfg = aboutApp || DEFAULT_ABOUT_DEVELOPER_CONFIG;
  const anisetteUrl = iosCfg.anisetteServerUrl || DEFAULT_IOS_DISTRIBUTION_CONFIG.anisetteServerUrl;

  const currentScope = `${visible ? 'open' : 'closed'}:${platform}:${release?.id || 'latest'}`;
  const statusNote = statusState.scope === currentScope ? statusState.note : null;
  const androidTriedIos = statusState.scope === currentScope ? statusState.androidTriedIos : false;

  const setStatusNote = (note: string | null) =>
    setStatusState((prev) => ({
      scope: currentScope,
      note,
      androidTriedIos: prev.scope === currentScope ? prev.androidTriedIos : false,
    }));

  const setAndroidTriedIos = (val: boolean) =>
    setStatusState((prev) => ({
      scope: currentScope,
      note: prev.scope === currentScope ? prev.note : null,
      androidTriedIos: val,
    }));

  const versionLabel = release ? `v${release.version} • Build #${release.buildNumber}` : 'Latest Release';
  const cleanVer = (release?.version || 'latest').replace(/[^a-zA-Z0-9._-]/g, '');

  const hasBinary = platform === 'ios' ? Boolean(release?.iosUrl || !release) : Boolean(release?.androidUrl || !release);
  const canFallbackAndroidFromIos = Boolean(release?.androidUrl || !release);

  const developerCredit =
    aboutCfg.allowDeveloperInfoReveal && aboutCfg.showDeveloperName && aboutCfg.developerName
      ? aboutCfg.developerName
      : null;

  const handleInstallPress = async () => {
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
        setStatusNote('Unable to start APK download automatically. Use Copy Direct Link below.');
      }
      return;
    }

    if (deviceOs === 'android') {
      setAndroidTriedIos(true);
      setStatusNote(
        'You are viewing from an Android device. Apple .ipa packages only install on iPhone/iPad — tap "Install Android APK Instead" below, or copy the SideStore / Ad-Hoc link for your iPhone.'
      );
      return;
    }

    try {
      await triggerIosOtaInstall(urls.iosItmsInstallUrl);
      setStatusNote(
        deviceOs === 'ios'
          ? 'Apple Ad-Hoc OTA installer triggered. Note: if iOS says "Integrity could not be verified", your device UDID requires an Ad-Hoc signed profile — use "Install via SideStore (Anisette)" below instead!'
          : 'Sent itms-services:// install request. Open /download on iPhone Safari, or use SideStore + Anisette below for free Apple ID signing.'
      );
    } catch {
      setStatusNote('Direct OTA scheme could not be launched on this browser. Try SideStore (Anisette) or Download .ipa.');
    }
  };

  const handleSideStoreInstall = async () => {
    setStatusNote(null);
    if (deviceOs === 'android') {
      setAndroidTriedIos(true);
      setStatusNote('SideStore (Anisette) runs on iPhone/iPad. Open /download in iPhone Safari or install the Android APK below.');
      return;
    }
    try {
      await triggerIosOtaInstall(urls.sideStoreInstallUrl);
      setStatusNote(
        `Opening SideStore to sign & install directly with Anisette (${anisetteUrl}). Make sure SideStore is installed and uses Anisette Server: ${anisetteUrl}.`
      );
    } catch {
      setStatusNote(
        `Could not open sidestore:// directly here. Download the .ipa or add Source URL inside SideStore on iPhone (Anisette: ${anisetteUrl}).`
      );
    }
  };

  const handleAltStoreInstall = async () => {
    setStatusNote(null);
    if (deviceOs === 'android') {
      setAndroidTriedIos(true);
      setStatusNote('AltStore runs on iPhone/iPad.');
      return;
    }
    try {
      await triggerIosOtaInstall(urls.altStoreInstallUrl);
      setStatusNote('Opening AltStore to sign and install the .ipa.');
    } catch {
      setStatusNote('Could not open altstore:// directly here. Use Download .ipa and import into AltStore.');
    }
  };

  const handleDownloadFilePress = async () => {
    setStatusNote(null);
    if (platform === 'ios') {
      const target = release?.id ? urls.iosDownloadUrl : urls.iosRawUrl;
      await triggerBinaryDownload(target, `SurSangrah-v${cleanVer}.ipa`);
      setStatusNote(
        `Downloading .ipa file. Open it in SideStore (Anisette: ${anisetteUrl}), AltStore, or Sideloadly to sign with your Apple ID and install cleanly without "Integrity not verified".`
      );
      return;
    }
    const target = release?.id ? urls.androidDirectUrl : urls.androidRawUrl;
    await triggerBinaryDownload(target, `SurSangrah-v${cleanVer}.apk`);
    setStatusNote('Downloading .apk package. Open the downloaded file on Android to install.');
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
        ? 'SideStore / AltStore Source URL copied! Add it under Sources in SideStore/AltStore.'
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

          <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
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
                  name={urls.isUnsignedIpa ? 'warning-outline' : 'shield-checkmark-outline'}
                  size={16}
                  color={urls.isUnsignedIpa ? '#B45309' : '#15803D'}
                />
                <Text
                  style={{
                    flex: 1,
                    fontSize: 11.8,
                    fontWeight: '700',
                    lineHeight: 17,
                    color: urls.isUnsignedIpa ? '#92400E' : '#166534',
                  }}
                >
                  {urls.isUnsignedIpa
                    ? 'Why "Integrity Not Verified" happens: Free/Unsigned IPAs cannot install via itms-services:// without a Paid Apple Developer UDID Ad-Hoc certificate. Use SideStore (Anisette) below to sign & install directly on iPhone using a free Apple ID!'
                    : 'Signed IPA: Supports direct Ad-Hoc OTA on UDID-registered iPhones, or SideStore (Anisette) for any personal Apple ID.'}
                </Text>
              </View>
            ) : null}

            <Text style={[styles.promptDesc, { color: colors.textSecondary }]}>
              {platform === 'ios'
                ? `Anisette Server: ${anisetteUrl}`
                : 'Choose Direct Install to open and install the .apk package on an Android device, or Download .apk to save the installer file.'}
            </Text>

            {!hasBinary ? (
              <Text style={[styles.noteBox, { color: '#B45309', backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}>
                No binary URL is attached to this release yet. Run or sync GitHub Actions first.
              </Text>
            ) : null}

            {statusNote ? (
              <View style={[styles.noteBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                <Text style={{ color: colors.text, fontSize: 12.5, lineHeight: 18 }}>{statusNote}</Text>
              </View>
            ) : null}

            <View style={{ gap: 10, marginTop: 12 }}>
              {platform === 'ios' ? (
                <>
                  <Pressable
                    onPress={() => void handleSideStoreInstall()}
                    style={[styles.primaryBtn, { backgroundColor: '#4F46E5' }]}
                  >
                    <Ionicons name="sparkles-outline" size={18} color="#FFFFFF" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.primaryBtnText}>Install via SideStore (Anisette)</Text>
                      <Text style={styles.primaryBtnSub}>
                        Signs .ipa on-device with your free Apple ID via Anisette (fixes Integrity Not Verified)
                      </Text>
                    </View>
                    <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                  </Pressable>

                  <Pressable
                    onPress={() => void handleInstallPress()}
                    style={[styles.primaryBtn, { backgroundColor: '#0F172A' }]}
                  >
                    <Ionicons name="phone-portrait-outline" size={18} color="#FFFFFF" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.primaryBtnText}>Direct Ad-Hoc OTA (itms-services)</Text>
                      <Text style={styles.primaryBtnSub}>
                        Works only when IPA is Ad-Hoc signed with your iPhone UDID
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
                      <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Download .ipa File</Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 11.5 }}>
                        Open manually in SideStore, AltStore, or Sideloadly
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
                          Copy SideStore Source
                        </Text>
                      </Pressable>
                    ) : null}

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
                    onPress={() => void handleInstallPress()}
                    style={[styles.primaryBtn, { backgroundColor: '#15803D' }]}
                  >
                    <Ionicons name="phone-portrait-outline" size={18} color="#FFFFFF" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.primaryBtnText}>Install Directly on Android</Text>
                      <Text style={styles.primaryBtnSub}>
                        Downloads &amp; launches Android APK package installer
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
    maxWidth: 490,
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
    marginBottom: 10,
  },
  promptDesc: { fontSize: 12.5, lineHeight: 18 },
  noteBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  primaryBtnSub: { color: 'rgba(255,255,255,0.82)', fontSize: 11.5, marginTop: 2 },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '800' },
  utilityRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 2 },
  utilityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
  },
});

import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/ThemeProvider';
import type { CloudAppRelease } from '@/types/models';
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
  onClose: () => void;
}

export function BuildActionModal({
  visible,
  platform,
  release,
  baseUrl,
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

    // iOS Ad-Hoc Direct OTA Install flow
    if (deviceOs === 'android') {
      setAndroidTriedIos(true);
      setStatusNote(
        'You are viewing from an Android device. Apple .ipa packages only install on iPhone/iPad — tap "Install Android APK Instead" below, or copy the iOS Ad-Hoc link for your iPhone.'
      );
      return;
    }

    try {
      await triggerIosOtaInstall(urls.iosItmsInstallUrl);
      setStatusNote(
        deviceOs === 'ios'
          ? 'Apple OTA installer triggered. Confirm "Install Sur Sangrah" in the popup and check your Home Screen.'
          : 'Sent itms-services:// install request. On desktop, copy the link or open this /download page in iPhone Safari for one-tap Ad-Hoc install.'
      );
    } catch {
      setStatusNote('Direct OTA scheme could not be launched on this browser. Open /download in iPhone Safari or download the .ipa file.');
    }
  };

  const handleDownloadFilePress = async () => {
    setStatusNote(null);
    if (platform === 'ios') {
      const target = release?.id ? urls.iosDownloadUrl : urls.iosRawUrl;
      await triggerBinaryDownload(target, `SurSangrah-v${cleanVer}.ipa`);
      setStatusNote(
        'Downloading .ipa file. You can install it with AltStore, SideStore, Sideloadly, or Apple Configurator.'
      );
      return;
    }
    const target = release?.id ? urls.androidDirectUrl : urls.androidRawUrl;
    await triggerBinaryDownload(target, `SurSangrah-v${cleanVer}.apk`);
    setStatusNote('Downloading .apk package. Open the downloaded file on Android to install.');
  };

  const handleForceIosOta = async () => {
    try {
      await triggerIosOtaInstall(urls.iosItmsInstallUrl);
    } catch {
      setStatusNote('Your browser blocked itms-services://. Open this page on iPhone Safari to trigger iOS Ad-Hoc install.');
    }
  };

  const handleCopyInstallLink = async () => {
    const link = platform === 'ios' ? urls.iosItmsInstallUrl : urls.androidDirectUrl;
    const mode = await copyTextToClipboardOrShare(
      link,
      platform === 'ios' ? 'Sur Sangrah iOS Ad-Hoc Install Link' : 'Sur Sangrah Android APK Link'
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
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close dialog">
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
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
                    fontSize: 12,
                    fontWeight: '700',
                    color: urls.isUnsignedIpa ? '#92400E' : '#166534',
                  }}
                >
                  {urls.isUnsignedIpa
                    ? 'Unsigned IPA build: Direct Ad-Hoc OTA requires Apple Ad-Hoc signing + UDID provisioning profile; otherwise use Download .ipa (AltStore / SideStore / Sideloadly).'
                    : 'Ad-Hoc OTA Ready: Served over HTTPS with Apple manifest.plist for direct install on registered iPhones/iPads.'}
                </Text>
              </View>
            ) : null}

            <Text style={[styles.promptDesc, { color: colors.textSecondary }]}>
              {platform === 'ios'
                ? 'Choose Direct Ad-Hoc Install to install straight onto an iPhone/iPad over Safari (itms-services), or Download .ipa to sideload manually.'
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
              <Pressable
                onPress={() => void handleInstallPress()}
                style={[styles.primaryBtn, { backgroundColor: platform === 'ios' ? '#0F172A' : '#15803D' }]}
              >
                <Ionicons name="phone-portrait-outline" size={18} color="#FFFFFF" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.primaryBtnText}>
                    {platform === 'ios' ? 'Install Directly (Ad-Hoc OTA)' : 'Install Directly on Android'}
                  </Text>
                  <Text style={styles.primaryBtnSub}>
                    {platform === 'ios'
                      ? 'Triggers Apple OTA manifest.plist installer (iPhone/iPad Safari)'
                      : 'Downloads & launches Android APK package installer'}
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
                  <Text style={[styles.secondaryBtnText, { color: colors.text }]}>
                    {platform === 'ios' ? 'Download .ipa File' : 'Download .apk File'}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 11.5 }}>
                    {platform === 'ios'
                      ? 'Save raw IPA file for AltStore, SideStore, Sideloadly or backup'
                      : 'Save raw APK installer file to device storage'}
                  </Text>
                </View>
              </Pressable>

              <View style={styles.utilityRow}>
                <Pressable
                  onPress={() => void handleCopyInstallLink()}
                  style={[styles.utilityBtn, { borderColor: colors.border }]}
                >
                  <Ionicons name="copy-outline" size={14} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                    {platform === 'ios' ? 'Copy iOS OTA Link' : 'Copy APK URL'}
                  </Text>
                </Pressable>

                {androidTriedIos ? (
                  <Pressable
                    onPress={() => void handleForceIosOta()}
                    style={[styles.utilityBtn, { borderColor: colors.border }]}
                  >
                    <Ionicons name="open-outline" size={14} color={colors.textSecondary} />
                    <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                      Open itms-services://
                    </Text>
                  </Pressable>
                ) : null}
              </View>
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
    maxWidth: 480,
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

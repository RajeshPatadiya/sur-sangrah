import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { QrCodeSvg } from '@/components/QrCodeSvg';
import { Card } from '@/components/ui';
import { buildUpiPaymentUri, parseAboutAndIosFromDeveloperJson } from '@/config/aboutDeveloperConfig';
import { APP_CONFIG } from '@/config/appConfig';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { AdminAboutDeveloperConfig } from '@/types/models';
import { openExternalUrl } from '@/utils/externalLinks';
import { copyTextToClipboardOrShare } from '@/utils/platformFile';

interface AboutDeveloperRevealCardProps {
  aboutConfigOverride?: AdminAboutDeveloperConfig | null;
  appNameOverride?: string;
}

export function AboutDeveloperRevealCard({
  aboutConfigOverride,
  appNameOverride,
}: AboutDeveloperRevealCardProps) {
  const { colors } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const globalSettings = useAuthStore((s) => s.globalSettings);

  const [tapCount, setTapCount] = useState(0);
  const [unlocked, setUnlocked] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const aboutApp = useMemo(() => {
    if (aboutConfigOverride) return aboutConfigOverride;
    return parseAboutAndIosFromDeveloperJson(
      globalSettings?.developerConfigJson || settings?.developerConfigJson
    ).aboutApp;
  }, [aboutConfigOverride, globalSettings?.developerConfigJson, settings?.developerConfigJson]);

  const appTitle = appNameOverride || globalSettings?.appName || settings?.appName || APP_CONFIG.defaultAppName;
  const installedVersion = Constants.expoConfig?.version || APP_CONFIG.appVersion;
  const installedBuild = Platform.select({
    ios: Constants.expoConfig?.ios?.buildNumber || APP_CONFIG.buildVersion,
    android: String(Constants.expoConfig?.android?.versionCode ?? APP_CONFIG.buildVersion),
    default: Constants.expoConfig?.ios?.buildNumber || APP_CONFIG.buildVersion,
  });
  const packageOrBundle =
    Platform.OS === 'ios'
      ? Constants.expoConfig?.ios?.bundleIdentifier || 'com.sursangrah.app'
      : Constants.expoConfig?.android?.package || 'com.sursangrah.app';
  const runtimeLabel =
    Platform.OS === 'web'
      ? 'Web App (PWA)'
      : Constants.executionEnvironment === ExecutionEnvironment.StoreClient
        ? `${Platform.OS === 'ios' ? 'iOS' : 'Android'} (Expo Go)`
        : `${Platform.OS === 'ios' ? 'iOS' : 'Android'} Native Build`;

  const requiredTaps = Math.max(3, aboutApp.developerTapCount || 7);
  const hasVisibleDevFields =
    aboutApp.allowDeveloperInfoReveal &&
    ((aboutApp.showDeveloperName && Boolean(aboutApp.developerName)) ||
      (aboutApp.showDeveloperEmail && Boolean(aboutApp.developerEmail)) ||
      (aboutApp.showDeveloperDonate && Boolean(aboutApp.donateUpiId)));

  const upiUri = useMemo(
    () =>
      aboutApp.donateUpiId
        ? buildUpiPaymentUri({
            upiId: aboutApp.donateUpiId,
            payeeName: aboutApp.developerName || appTitle,
            note: `Support ${appTitle}`,
          })
        : '',
    [aboutApp.donateUpiId, aboutApp.developerName, appTitle]
  );

  const handleBuildTap = () => {
    if (!hasVisibleDevFields) return;
    if (unlocked) return;
    const next = tapCount + 1;
    setTapCount(next);
    if (next >= requiredTaps) {
      setUnlocked(true);
    }
  };

  const remainingTaps = Math.max(0, requiredTaps - tapCount);

  return (
    <View style={{ gap: 12 }}>
      <Card>
        <View style={styles.topBrand}>
          <View style={[styles.logoTile, { backgroundColor: `${colors.primary}20` }]}>
            <Ionicons name="musical-notes" size={30} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.appName, { color: colors.text }]}>{appTitle}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 2 }}>
              {runtimeLabel} • {packageOrBundle}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={handleBuildTap}
          style={[
            styles.buildBox,
            { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
          ]}
          accessibilityLabel="Installed Build Version"
        >
          <View style={styles.buildRow}>
            <View>
              <Text style={[styles.buildLabel, { color: colors.textMuted }]}>INSTALLED BUILD</Text>
              <Text style={[styles.buildValue, { color: colors.text }]}>
                v{installedVersion} (Build #{installedBuild})
              </Text>
            </View>
            <View style={[styles.platformPill, { backgroundColor: `${colors.primary}18` }]}>
              <Ionicons
                name={
                  Platform.OS === 'ios'
                    ? 'logo-apple'
                    : Platform.OS === 'android'
                      ? 'logo-android'
                      : 'globe-outline'
                }
                size={14}
                color={colors.primary}
              />
              <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: '800' }}>
                {Platform.OS.toUpperCase()}
              </Text>
            </View>
          </View>
          {hasVisibleDevFields && !unlocked && tapCount >= 2 && remainingTaps > 0 ? (
            <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: '700', marginTop: 6 }}>
              Tap build version {remainingTaps} more time{remainingTaps === 1 ? '' : 's'} to view Developer Info
            </Text>
          ) : null}
          {unlocked ? (
            <Text style={{ color: colors.success, fontSize: 11.5, fontWeight: '700', marginTop: 6 }}>
              Developer mode unlocked
            </Text>
          ) : null}
        </Pressable>

        <Text style={[styles.descTitle, { color: colors.textMuted }]}>ABOUT THIS APPLICATION</Text>
        <Text style={[styles.descText, { color: colors.textSecondary }]}>
          {aboutApp.masterDescription}
        </Text>
      </Card>

      {unlocked && hasVisibleDevFields ? (
        <Card style={{ borderColor: colors.primary, borderWidth: 1.5 }}>
          <View style={styles.devHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="code-slash" size={18} color={colors.primary} />
              <Text style={[styles.devHeaderTitle, { color: colors.primary }]}>
                Developer Information
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setUnlocked(false);
                setTapCount(0);
                setFeedback(null);
              }}
            >
              <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '700' }}>Hide</Text>
            </Pressable>
          </View>

          <View style={{ gap: 10, marginTop: 10 }}>
            {aboutApp.showDeveloperName && aboutApp.developerName ? (
              <View style={[styles.infoRow, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                <Ionicons name="person-circle-outline" size={20} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>NAME</Text>
                  <Text selectable style={[styles.infoVal, { color: colors.text }]}>
                    {aboutApp.developerName}
                  </Text>
                </View>
              </View>
            ) : null}

            {aboutApp.showDeveloperEmail && aboutApp.developerEmail ? (
              <View style={[styles.infoRow, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                <Ionicons name="mail-outline" size={20} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>EMAIL</Text>
                  <Text selectable style={[styles.infoVal, { color: colors.text }]}>
                    {aboutApp.developerEmail}
                  </Text>
                </View>
                <Pressable
                  onPress={() => void openExternalUrl(`mailto:${aboutApp.developerEmail}`)}
                  style={[styles.iconChip, { borderColor: colors.border }]}
                >
                  <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: '700' }}>Email</Text>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    const m = await copyTextToClipboardOrShare(aboutApp.developerEmail, 'Developer Email');
                    setFeedback(m === 'copied' ? 'Email copied.' : 'Share sheet opened.');
                  }}
                  style={[styles.iconChip, { borderColor: colors.border }]}
                >
                  <Ionicons name="copy-outline" size={14} color={colors.textSecondary} />
                </Pressable>
              </View>
            ) : null}

            {aboutApp.showDeveloperDonate && aboutApp.donateUpiId ? (
              <View
                style={[
                  styles.donateBox,
                  { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="heart-outline" size={18} color={colors.primary} />
                  <Text style={[styles.infoVal, { color: colors.text, flex: 1 }]}>
                    {aboutApp.donateLabel || 'Donate (UPI)'}
                  </Text>
                </View>

                <View style={styles.qrCenter}>
                  <QrCodeSvg value={upiUri} size={172} />
                  <Text selectable style={[styles.upiIdText, { color: colors.text }]}>
                    UPI ID: {aboutApp.donateUpiId}
                  </Text>
                  {aboutApp.donateNote ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 11.5, textAlign: 'center' }}>
                      {aboutApp.donateNote}
                    </Text>
                  ) : null}
                </View>

                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <Pressable
                    onPress={() => void openExternalUrl(upiUri)}
                    style={[styles.donateBtn, { backgroundColor: colors.primary }]}
                  >
                    <Ionicons name="qr-code-outline" size={15} color="#FFFFFF" />
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 }}>
                      Pay with UPI App
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={async () => {
                      const m = await copyTextToClipboardOrShare(aboutApp.donateUpiId, 'UPI ID');
                      setFeedback(m === 'copied' ? 'UPI ID copied!' : 'Share sheet opened.');
                    }}
                    style={[styles.donateBtn, { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }]}
                  >
                    <Ionicons name="copy-outline" size={15} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12.5 }}>
                      Copy UPI ID
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {feedback ? (
              <Text style={{ color: colors.success, fontSize: 12, fontWeight: '700', textAlign: 'center' }}>
                {feedback}
              </Text>
            ) : null}
          </View>
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  topBrand: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logoTile: { width: 54, height: 54, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  appName: { fontSize: 19, fontWeight: '900' },
  buildBox: { marginTop: 14, padding: 12, borderRadius: 12, borderWidth: 1 },
  buildRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  buildLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  buildValue: { fontSize: 15.5, fontWeight: '800', marginTop: 2 },
  platformPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  descTitle: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, marginTop: 14, marginBottom: 4 },
  descText: { fontSize: 13, lineHeight: 20 },
  devHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  devHeaderTitle: { fontSize: 15, fontWeight: '900' },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 11,
    borderWidth: 1,
  },
  infoLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  infoVal: { fontSize: 14, fontWeight: '800', marginTop: 1 },
  iconChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  donateBox: { padding: 14, borderRadius: 12, borderWidth: 1, gap: 12 },
  qrCenter: { alignItems: 'center', gap: 8 },
  upiIdText: { fontSize: 14.5, fontWeight: '900', letterSpacing: 0.3 },
  donateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
});

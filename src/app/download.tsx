import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { BuildActionModal, type BuildTargetPlatform } from '@/components/BuildActionModal';
import { Card, PrimaryButton, SectionTitle } from '@/components/ui';
import { cloudApi, resolveCloudApiBaseUrl } from '@/services/cloudApi';
import { useTheme } from '@/theme/ThemeProvider';
import type { CloudAppRelease } from '@/types/models';
import { openExternalUrl } from '@/utils/externalLinks';
import { formatRelativeDate } from '@/utils/format';

export default function PublicAppDownloadScreen() {
  const { colors } = useTheme();
  const [loading, setLoading] = useState(true);
  const [latest, setLatest] = useState<CloudAppRelease | null>(null);
  const [releases, setReleases] = useState<CloudAppRelease[]>([]);
  const [actionsUrl, setActionsUrl] = useState('https://github.com/RajeshPatadiya/sur-sangrah/actions');
  const [baseUrl, setBaseUrl] = useState('https://sur-sangrah.patadiya-rajesh2013.workers.dev');
  const [actionTarget, setActionTarget] = useState<{
    platform: BuildTargetPlatform;
    release: CloudAppRelease | null;
  } | null>(null);

  const webAppVersion = Constants.expoConfig?.version || '1.1.0';

  const load = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setLoading(true);
    try {
      const resolvedBase = await resolveCloudApiBaseUrl();
      setBaseUrl(resolvedBase);
      const res = await cloudApi.listPublicReleases(forceRefresh);
      setLatest(res.latest);
      setReleases(res.releases);
      if (res.actionsUrl) setActionsUrl(res.actionsUrl);
    } catch {
      // Offline / Worker unavailable fallback
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => load(false));
  }, [load]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.heroCard}>
          <View style={[styles.logoCircle, { backgroundColor: `${colors.primary}20` }]}>
            <Ionicons name="musical-notes" size={34} color={colors.primary} />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>Download Sur Sangrah App</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Official Android APK &amp; iOS IPA installer for Bhajan, Santvani, Raag &amp; Prahar Studio
          </Text>
          <View style={styles.chipRow}>
            <View style={[styles.badge, { backgroundColor: `${colors.primary}18` }]}>
              <Text style={[styles.badgeTxt, { color: colors.primary }]}>
                Latest Version: v{latest?.version || webAppVersion}
              </Text>
            </View>
            {latest?.buildNumber ? (
              <View style={[styles.badge, { backgroundColor: `${colors.success}18` }]}>
                <Text style={[styles.badgeTxt, { color: colors.success }]}>
                  Build #{latest.buildNumber}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {loading ? (
          <Card>
            <View style={{ padding: 20, alignItems: 'center', gap: 10 }}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                Checking latest Android &amp; iOS builds...
              </Text>
            </View>
          </Card>
        ) : (
          <>
            <Card>
              <Text style={[styles.sectionHead, { color: colors.text }]}>
                Get Latest Release ({latest ? `v${latest.version}` : `v${webAppVersion}`})
              </Text>
              {latest?.commitMessage ? (
                <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13, marginTop: 4 }}>
                  {latest.commitMessage}
                </Text>
              ) : null}
              {latest?.changelog ? (
                <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 6, lineHeight: 18 }}>
                  {latest.changelog}
                </Text>
              ) : (
                <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 6, lineHeight: 18 }}>
                  Includes Cloud Master Google Drive sync, Admin Panel workflows, PDF Book reader, Raag &amp; 8-Prahar engine, and Poster Studio.
                </Text>
              )}

              <View style={{ gap: 10, marginTop: 14 }}>
                <PrimaryButton
                  title={
                    latest?.androidUrl
                      ? `Install / Download Android APK (v${latest.version})`
                      : 'Install / Download Latest Android APK'
                  }
                  icon="logo-android"
                  onPress={() => setActionTarget({ platform: 'android', release: latest })}
                />
                <PrimaryButton
                  title={
                    latest?.iosUrl
                      ? `Install / Download iOS IPA (v${latest.version})`
                      : 'Install / Download Latest iOS IPA'
                  }
                  icon="logo-apple"
                  variant="secondary"
                  onPress={() => setActionTarget({ platform: 'ios', release: latest })}
                />
              </View>

              <View style={[styles.guideBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                <Text style={[styles.guideTitle, { color: colors.text }]}>Quick Installation Guide</Text>
                <Text style={[styles.guideText, { color: colors.textSecondary }]}>
                  • <Text style={{ fontWeight: '700' }}>Android:</Text> Tap Android APK above → Choose Direct Install (or download `.apk`) and allow &ldquo;Install from this source&rdquo; if prompted.{'\n'}
                  • <Text style={{ fontWeight: '700' }}>iPhone / iPad:</Text> Tap iOS IPA above → Choose Direct Ad-Hoc Install in Safari (when signed Ad-Hoc), or Download `.ipa` for AltStore, SideStore, or Sideloadly.
                </Text>
              </View>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
                <Pressable
                  onPress={() => router.replace('/')}
                  style={[styles.linkPill, { borderColor: colors.border }]}
                >
                  <Ionicons name="globe-outline" size={15} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12.5 }}>Open Web App</Text>
                </Pressable>
                <Pressable
                  onPress={() => void load(true)}
                  style={[styles.linkPill, { borderColor: colors.border }]}
                >
                  <Ionicons name="refresh" size={15} color={colors.textSecondary} />
                  <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 12.5 }}>Refresh Builds</Text>
                </Pressable>
                {!latest?.androidUrl && !latest?.iosUrl ? (
                  <Pressable
                    onPress={() => void openExternalUrl(actionsUrl)}
                    style={[styles.linkPill, { borderColor: colors.border }]}
                  >
                    <Ionicons name="logo-github" size={15} color={colors.textSecondary} />
                    <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 12.5 }}>Build Status</Text>
                  </Pressable>
                ) : null}
              </View>
            </Card>

            {releases.length > 0 ? (
              <>
                <SectionTitle title={`All Build Releases (${releases.length})`} />
                {releases.map((rel) => (
                  <Card key={rel.id}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
                        v{rel.version} • Build #{rel.buildNumber} {rel.isLatest ? '(Latest)' : ''}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                        {formatRelativeDate(rel.createdAt)}
                      </Text>
                    </View>
                    {rel.commitMessage ? (
                      <Text style={{ color: colors.primary, fontSize: 12.5, fontWeight: '700', marginTop: 4 }}>
                        {rel.commitMessage}
                      </Text>
                    ) : null}
                    {rel.changelog ? (
                      <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 17 }}>
                        {rel.changelog}
                      </Text>
                    ) : null}
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                      {rel.androidUrl ? (
                        <Pressable
                          onPress={() => setActionTarget({ platform: 'android', release: rel })}
                          style={[styles.smallDlBtn, { backgroundColor: '#15803D' }]}
                        >
                          <Ionicons name="logo-android" size={14} color="#FFF" />
                          <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 12 }}>Android .apk</Text>
                        </Pressable>
                      ) : null}
                      {rel.iosUrl ? (
                        <Pressable
                          onPress={() => setActionTarget({ platform: 'ios', release: rel })}
                          style={[styles.smallDlBtn, { backgroundColor: '#0F172A' }]}
                        >
                          <Ionicons name="logo-apple" size={14} color="#FFF" />
                          <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 12 }}>iOS .ipa</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </Card>
                ))}
              </>
            ) : null}
          </>
        )}
      </ScrollView>

      <BuildActionModal
        visible={Boolean(actionTarget)}
        platform={actionTarget?.platform ?? 'ios'}
        release={actionTarget?.release ?? latest}
        baseUrl={baseUrl}
        onClose={() => setActionTarget(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 48, maxWidth: 720, alignSelf: 'center', width: '100%', gap: 12 },
  heroCard: { alignItems: 'center', paddingVertical: 14, gap: 6 },
  logoCircle: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  title: { fontSize: 22, fontWeight: '900', textAlign: 'center' },
  subtitle: { fontSize: 13, textAlign: 'center', lineHeight: 18, maxWidth: 480 },
  chipRow: { flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap', justifyContent: 'center' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeTxt: { fontSize: 12, fontWeight: '800' },
  sectionHead: { fontSize: 16, fontWeight: '800' },
  guideBox: { marginTop: 14, padding: 12, borderRadius: 12, borderWidth: 1, gap: 4 },
  guideTitle: { fontSize: 12.5, fontWeight: '800' },
  guideText: { fontSize: 12, lineHeight: 18 },
  linkPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  smallDlBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 },
});

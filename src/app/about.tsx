import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AboutDeveloperRevealCard } from '@/components/AboutDeveloperRevealCard';
import { AppHeader, Card, PrimaryButton } from '@/components/ui';
import { cloudApi } from '@/services/cloudApi';
import { useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { AdminAboutDeveloperConfig } from '@/types/models';

export default function AboutUsScreen() {
  const { colors } = useTheme();
  const globalSettings = useAuthStore((s) => s.globalSettings);
  const [publicAbout, setPublicAbout] = useState<AdminAboutDeveloperConfig | null>(null);
  const [publicAppName, setPublicAppName] = useState<string | undefined>(undefined);

  useEffect(() => {
    // Load public About metadata cleanly even if opened before login or from /download
    if (globalSettings?.developerConfigJson) return;
    cloudApi
      .listPublicReleases(false)
      .then((res) => {
        if (res.aboutApp) setPublicAbout(res.aboutApp);
        if (res.appName) setPublicAppName(res.appName);
      })
      .catch(() => undefined);
  }, [globalSettings?.developerConfigJson]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="About Sur Sangrah"
        subtitle="Installed Build, Master Info & Credits"
        showBack
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 44, maxWidth: 680, alignSelf: 'center', width: '100%', gap: 12 }}>
        <AboutDeveloperRevealCard
          aboutConfigOverride={globalSettings?.developerConfigJson ? null : publicAbout}
          appNameOverride={globalSettings?.appName || publicAppName}
        />

        <Card>
          <View style={{ gap: 10 }}>
            <PrimaryButton
              title="App Updates & Downloads (/download)"
              icon="cloud-download-outline"
              variant="secondary"
              onPress={() => router.push('/download' as never)}
            />
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

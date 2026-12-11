import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NotionHubContent } from '@/components/notion/NotionHubContent';
import { AppHeader } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

export default function NotionIntegrationHubScreen() {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="Notion Integration"
        subtitle="Personal Notion Workspace • Secure Backend"
        showBack
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <NotionHubContent mode="user" />
      </ScrollView>
    </SafeAreaView>
  );
}

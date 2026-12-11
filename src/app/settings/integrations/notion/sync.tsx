import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NotionSyncSettingsContent } from '@/components/notion/NotionSyncSettingsContent';
import { AppHeader } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

export default function NotionSyncSettingsScreen() {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader title="Notion Sync Settings" subtitle="Two-Way Sync & Conflicts" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <NotionSyncSettingsContent mode="user" />
      </ScrollView>
    </SafeAreaView>
  );
}

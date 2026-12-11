import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NotionImportCenterContent } from '@/components/notion/NotionImportCenterContent';
import { AppHeader } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

export default function NotionImportCenterScreen() {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="Notion Import Center"
        subtitle="Personal Workspace Import & Category Mapping"
        showBack
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <NotionImportCenterContent mode="user" />
      </ScrollView>
    </SafeAreaView>
  );
}

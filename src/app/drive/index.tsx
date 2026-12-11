import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DriveSyncCenterContent } from '@/components/DriveSyncCenterContent';
import { AppHeader } from '@/components/ui';
import { describeStorageMode } from '@/services/storageBackends/backendRegistry';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';

export default function GoogleDriveSyncScreen() {
  const { colors } = useTheme();
  const settings = useAppStore((s) => s.settings);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader title="Cloud Storage & Sync" subtitle={describeStorageMode(settings)} showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <DriveSyncCenterContent mode="user" />
      </ScrollView>
    </SafeAreaView>
  );
}

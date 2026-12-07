import React, { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Network from 'expo-network';
import {
  NotoSansGujarati_400Regular,
  NotoSansGujarati_600SemiBold,
  NotoSansGujarati_700Bold,
} from '@expo-google-fonts/noto-sans-gujarati';
import {
  NotoSerifGujarati_400Regular,
  NotoSerifGujarati_700Bold,
} from '@expo-google-fonts/noto-serif-gujarati';
import { NotoSansDevanagari_400Regular } from '@expo-google-fonts/noto-sans-devanagari';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { MiniAudioPlayer } from '@/components/MiniAudioPlayer';
import { PinLockGate } from '@/components/PinLockGate';
import { LoadingView } from '@/components/ui';
import { initializeDatabase } from '@/db/migrations';
import { activityRepo } from '@/db/repositories/activityRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { registerBackgroundSyncTask, syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

const queryClient = new QueryClient();

function AppShell() {
  const { isDark, colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <PinLockGate>
        <View style={{ flex: 1 }}>
          <Stack screenOptions={{ headerShown: false }} />
        </View>
        <MiniAudioPlayer />
      </PinLockGate>
    </View>
  );
}

export default function RootLayout() {
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const lockApp = useAppStore((s) => s.lockApp);
  const [dbReady, setDbReady] = useState(false);

  const [fontsLoaded] = useFonts({
    NotoSansGujarati_400Regular,
    NotoSansGujarati_600SemiBold,
    NotoSansGujarati_700Bold,
    NotoSerifGujarati_400Regular,
    NotoSerifGujarati_700Bold,
    NotoSansDevanagari_400Regular,
  });

  useEffect(() => {
    let mounted = true;
    (async () => {
      await initializeDatabase();
      await refreshSettings();
      registerBackgroundSyncTask();
      await activityRepo.log({ eventType: 'app_open', recordTitle: 'App Launch' });
      const settings = await settingsRepo.getSettings();
      await activityRepo.pruneOldLogs(settings.logRetentionDays);
      if (mounted) setDbReady(true);

      if (settings.autoSyncEnabled) {
        syncEngine.runSyncNow().catch(() => undefined);
      }
    })();

    // Auto-sync when connectivity returns
    const netSub = Network.addNetworkStateListener(async (state) => {
      if (state.isConnected && state.isInternetReachable) {
        const settings = await settingsRepo.getSettings().catch(() => null);
        if (settings?.autoSyncEnabled && !settings.syncPaused) {
          syncEngine.runSyncNow().catch(() => undefined);
        }
      }
    });

    const appSub = AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        lockApp();
      }
    });

    return () => {
      mounted = false;
      netSub.remove();
      appSub.remove();
    };
  }, [refreshSettings, lockApp]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ErrorBoundary>
            <ThemeProvider>
              {!dbReady || !fontsLoaded ? (
                <LoadingView label="Preparing Sur Sangrah studio..." />
              ) : (
                <AppShell />
              )}
            </ThemeProvider>
          </ErrorBoundary>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

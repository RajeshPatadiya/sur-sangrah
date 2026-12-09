import React, { useEffect, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Network from 'expo-network';
import * as SplashScreen from 'expo-splash-screen';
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
import { AnimatedMusicSplash } from '@/components/AnimatedMusicSplash';
import { CloudAuthGate } from '@/components/CloudAuthGate';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { MiniAudioPlayer } from '@/components/MiniAudioPlayer';
import { PinLockGate } from '@/components/PinLockGate';
import { initializeDatabase } from '@/db/migrations';
import { activityRepo } from '@/db/repositories/activityRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { consumeWebOAuthHashCallback } from '@/services/googleDriveAuth';
import { registerBackgroundSyncTask, syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

const queryClient = new QueryClient();
SplashScreen.preventAutoHideAsync().catch(() => undefined);

function AppShell() {
  const { isDark, colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <PinLockGate>
        <CloudAuthGate>
          <View style={{ flex: 1 }}>
            <Stack screenOptions={{ headerShown: false }} />
          </View>
          <MiniAudioPlayer />
        </CloudAuthGate>
      </PinLockGate>
    </View>
  );
}

export default function RootLayout() {
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const lockApp = useAppStore((s) => s.lockApp);
  const [dbReady, setDbReady] = useState(false);
  const [minSplashDone, setMinSplashDone] = useState(false);
  const [splashDismissed, setSplashDismissed] = useState(false);

  const [fontsLoaded] = useFonts({
    NotoSansGujarati_400Regular,
    NotoSansGujarati_600SemiBold,
    NotoSansGujarati_700Bold,
    NotoSerifGujarati_400Regular,
    NotoSerifGujarati_700Bold,
    NotoSansDevanagari_400Regular,
  });

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => undefined);
    const t = setTimeout(() => setMinSplashDone(true), 1250);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      await initializeDatabase();
      if (
        Platform.OS === 'web' &&
        typeof window !== 'undefined' &&
        !window.location.pathname.endsWith('/drive')
      ) {
        const oauthRes = await consumeWebOAuthHashCallback().catch(() => ({ handled: false }));
        if (oauthRes.handled) {
          setTimeout(() => router.replace('/drive'), 0);
        }
      }
      await refreshSettings();
      await useAuthStore.getState().initializeAuth().catch(() => undefined);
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
              {dbReady && fontsLoaded ? <AppShell /> : <View style={{ flex: 1, backgroundColor: '#09071B' }} />}
              {!splashDismissed ? (
                <AnimatedMusicSplash
                  ready={dbReady && fontsLoaded && minSplashDone}
                  appName={settings?.appName}
                  onFinish={() => setSplashDismissed(true)}
                />
              ) : null}
            </ThemeProvider>
          </ErrorBoundary>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

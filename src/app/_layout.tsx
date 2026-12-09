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

  const [fontsLoaded, fontError] = useFonts({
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
      try {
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
        await refreshSettings().catch(() => undefined);
        await useAuthStore.getState().initializeAuth().catch(() => undefined);
        try {
          registerBackgroundSyncTask();
        } catch {
          // Safe guard on restricted Android/tablet runtimes
        }
        await activityRepo.log({ eventType: 'app_open', recordTitle: 'App Launch' }).catch(() => undefined);
        const s = await settingsRepo.getSettings().catch(() => null);
        if (s) {
          await activityRepo.pruneOldLogs(s.logRetentionDays).catch(() => undefined);
          if (s.autoSyncEnabled && !s.syncPaused) {
            syncEngine.runSyncNow().catch(() => undefined);
          }
        }
      } catch (err) {
        console.warn('Startup initialization warning:', err);
      } finally {
        if (mounted) setDbReady(true);
      }
    })();

    // Auto-sync when connectivity returns
    let netSub: { remove: () => void } | null = null;
    try {
      netSub = Network.addNetworkStateListener(async (state) => {
        if (state.isConnected && state.isInternetReachable) {
          const s = await settingsRepo.getSettings().catch(() => null);
          if (s?.autoSyncEnabled && !s.syncPaused) {
            syncEngine.runSyncNow().catch(() => undefined);
          }
        }
      });
    } catch {
      // Network listener unavailable on some devices
    }

    const appSub = AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        lockApp();
      }
    });

    return () => {
      mounted = false;
      netSub?.remove();
      appSub.remove();
    };
  }, [refreshSettings, lockApp]);

  const shellReady = dbReady && (fontsLoaded || Boolean(fontError) || minSplashDone);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ErrorBoundary>
            <ThemeProvider>
              {shellReady ? <AppShell /> : <View style={{ flex: 1, backgroundColor: '#09071B' }} />}
              {!splashDismissed ? (
                <AnimatedMusicSplash
                  ready={shellReady && minSplashDone}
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

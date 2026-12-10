import React, { useEffect, useState } from 'react';
import { AppState, Platform, StatusBar as RNStatusBar, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, Stack } from 'expo-router';
import {
  setStatusBarStyle,
  StatusBar,
} from 'expo-status-bar';
import * as Network from 'expo-network';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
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
import { audioPlayerService } from '@/services/audioPlayerService';
import {
  addCrashBreadcrumb,
  installGlobalCrashHandlers,
  recordCrashReport,
} from '@/services/crashLogger';
import { consumeWebOAuthHashCallback } from '@/services/googleDriveAuth';
import { registerBackgroundSyncTask, syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

installGlobalCrashHandlers();

const queryClient = new QueryClient();
SplashScreen.preventAutoHideAsync().catch(() => undefined);

function AppShell() {
  const { isDark, colors } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const keepScreenAwake = settings?.keepScreenAwake !== false;

  useEffect(() => {
    const barStyle = isDark ? 'light' : 'dark';
    try {
      setStatusBarStyle(barStyle, true);
    } catch {
      // Edge-to-edge or web safe guard
    }
    if (Platform.OS !== 'web') {
      RNStatusBar.setBarStyle(isDark ? 'light-content' : 'dark-content', true);
      SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
    }
  }, [isDark, colors.background]);

  useEffect(() => {
    if (keepScreenAwake) {
      activateKeepAwakeAsync('sur-sangrah-global').catch(() => undefined);
    } else {
      deactivateKeepAwake('sur-sangrah-global').catch(() => undefined);
    }
    return () => {
      deactivateKeepAwake('sur-sangrah-global').catch(() => undefined);
    };
  }, [keepScreenAwake]);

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

function RootLayoutInner() {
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
    if (fontError) {
      recordCrashReport({ error: fontError, source: 'startup', isFatal: false });
    }
  }, [fontError]);

  useEffect(() => {
    addCrashBreadcrumb('RootLayout mounted');
    SplashScreen.hideAsync().catch(() => undefined);
    const t = setTimeout(() => setMinSplashDone(true), 1200);
    // Hard safety watchdog ensures AnimatedMusicSplash never traps Android phone/tablet screens
    const watchdog = setTimeout(() => {
      setDbReady(true);
      setMinSplashDone(true);
      setSplashDismissed(true);
    }, 3200);
    return () => {
      clearTimeout(t);
      clearTimeout(watchdog);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        addCrashBreadcrumb('Initializing SQLite DB');
        await initializeDatabase();
        addCrashBreadcrumb('SQLite DB initialized');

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

        await refreshSettings().catch((err) => {
          recordCrashReport({ error: err, source: 'startup', isFatal: false });
        });
        addCrashBreadcrumb('Settings hydrated');

        await useAuthStore
          .getState()
          .initializeAuth()
          .catch((err) => {
            recordCrashReport({ error: err, source: 'startup', isFatal: false });
          });
        addCrashBreadcrumb('Cloud auth initialized');

        try {
          registerBackgroundSyncTask();
        } catch (err) {
          recordCrashReport({ error: err, source: 'startup', isFatal: false });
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
        recordCrashReport({ error: err, source: 'startup', isFatal: false });
        console.warn('Startup initialization warning:', err);
      } finally {
        if (mounted) setDbReady(true);
      }
    })();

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
        const bgAllowed =
          audioPlayerService.getSnapshot().backgroundAudioEnabled &&
          useAppStore.getState().settings?.backgroundAudioEnabled !== false;
        if (!bgAllowed && audioPlayerService.getSnapshot().isPlaying) {
          audioPlayerService.pause();
        }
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

export default function RootLayout() {
  return (
    <ErrorBoundary>
      <RootLayoutInner />
    </ErrorBoundary>
  );
}

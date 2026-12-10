import { create } from 'zustand';
import {
  ALL_MODULE_KEYS,
  FULL_EFFECTIVE_PERMISSIONS,
} from '@/config/accessControl';
import { setActiveUserContext } from '@/utils/activeUserContext';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { cloudApi, loadCachedSession, saveCachedSession } from '@/services/cloudApi';
import { resolvePresetFromBackends, STORAGE_PRESETS } from '@/services/storageBackends/backendRegistry';
import { useAppStore } from '@/stores/useAppStore';
import type {
  AccessPackage,
  AppModuleKey,
  CloudAuthSession,
  CloudGlobalSettings,
  CloudUser,
  EffectivePermissions,
  PackageCapabilities,
} from '@/types/models';

interface AuthState {
  initialized: boolean;
  cloudConfigured: boolean;
  cloudReachable: boolean;
  offlineBypass: boolean;
  token: string | null;
  user: CloudUser | null;
  accessPackage: AccessPackage | null;
  effectivePermissions: EffectivePermissions;
  globalSettings: CloudGlobalSettings | null;
  authError: string | null;
  initializeAuth: () => Promise<void>;
  login: (
    identifier: string,
    password: string,
    source?: 'end_user_app' | 'admin_portal'
  ) => Promise<CloudAuthSession>;
  register: (params: {
    username: string;
    email: string;
    displayName: string;
    password: string;
    notes?: string;
  }) => Promise<CloudAuthSession>;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
  enableOfflineSetupBypass: () => void;
}

export async function applyCentralGlobalSettings(globalSettings: CloudGlobalSettings | null): Promise<void> {
  if (!globalSettings) return;
  try {
    const current = await settingsRepo.getSettings();
    const preset = STORAGE_PRESETS.find((p) => p.id === globalSettings.defaultStorageMode);
    const patch: Parameters<typeof settingsRepo.updateSettings>[0] = {
      appName: globalSettings.appName,
      themeMode: globalSettings.defaultThemeMode,
      accentPalette: globalSettings.defaultAccentColor,
      gujaratiFont: globalSettings.defaultGujaratiFont,
      fontSizeScale: globalSettings.defaultFontSizeScale,
      ...(globalSettings.defaultKeepScreenAwake !== undefined
        ? { keepScreenAwake: globalSettings.defaultKeepScreenAwake }
        : {}),
      ...(globalSettings.defaultBackgroundAudio !== undefined
        ? { backgroundAudioEnabled: globalSettings.defaultBackgroundAudio }
        : {}),
      ...(globalSettings.customThemeJson
        ? { customThemeJson: globalSettings.customThemeJson }
        : {}),
      ...(globalSettings.developerConfigJson && globalSettings.developerConfigJson !== '{}'
        ? { developerConfigJson: globalSettings.developerConfigJson }
        : {}),
    };

    const currentPreset = resolvePresetFromBackends(
      current.mediaStorageBackend,
      current.structuredDatabaseBackend
    );
    if (
      preset &&
      (currentPreset === 'google_drive_only' || currentPreset === 'central_cloud_only') &&
      globalSettings.defaultStorageMode.includes('central_cloud')
    ) {
      patch.mediaStorageBackend = preset.mediaBackend;
      patch.structuredDatabaseBackend = preset.dbBackend;
    }

    await settingsRepo.updateSettings(patch);
    await useAppStore.getState().refreshSettings();
  } catch {
    // Ignore when local DB not yet initialized
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  initialized: false,
  cloudConfigured: false,
  cloudReachable: false,
  offlineBypass: false,
  token: null,
  user: null,
  accessPackage: null,
  effectivePermissions: FULL_EFFECTIVE_PERMISSIONS,
  globalSettings: null,
  authError: null,

  initializeAuth: async () => {
    const cached = await loadCachedSession();
    if (cached) {
      set({
        token: cached.token,
        user: cached.user,
        accessPackage: cached.accessPackage,
        effectivePermissions: cached.effectivePermissions,
        globalSettings: cached.globalSettings,
      });
    }

    try {
      const boot = await cloudApi.bootstrap();
      set({
        cloudConfigured: boot.cloudConfigured,
        cloudReachable: true,
        globalSettings: boot.globalSettings ?? get().globalSettings,
      });
      if (boot.globalSettings) {
        await applyCentralGlobalSettings(boot.globalSettings);
      }

      if (boot.cloudConfigured && cached?.token) {
        try {
          const me = await cloudApi.getMe(cached.token);
          const nextSession: CloudAuthSession = {
            token: cached.token,
            user: me.user,
            accessPackage: me.accessPackage,
            effectivePermissions: me.effectivePermissions,
            globalSettings: me.globalSettings,
          };
          await saveCachedSession(nextSession);
          await applyCentralGlobalSettings(me.globalSettings);
          setActiveUserContext({
            user: me.user,
            accessPackage: me.accessPackage,
            effectivePermissions: me.effectivePermissions,
            globalSettings: me.globalSettings,
          });
          set({
            user: me.user,
            accessPackage: me.accessPackage,
            effectivePermissions: me.effectivePermissions,
            globalSettings: me.globalSettings,
            authError: null,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (msg.includes('401') || msg.toLowerCase().includes('expired')) {
            await saveCachedSession(null);
            setActiveUserContext({
              user: null,
              accessPackage: null,
              effectivePermissions: FULL_EFFECTIVE_PERMISSIONS,
            });
            set({
              token: null,
              user: null,
              accessPackage: null,
              effectivePermissions: FULL_EFFECTIVE_PERMISSIONS,
            });
          }
        }
      }
    } catch {
      // Offline: rely cleanly on cached session if available
      set({ cloudReachable: false });
    } finally {
      set({ initialized: true });
    }
  },

  login: async (identifier, password, source = 'end_user_app') => {
    const session = await cloudApi.login(identifier, password, source);
    await saveCachedSession(session);
    await applyCentralGlobalSettings(session.globalSettings);
    setActiveUserContext({
      user: session.user,
      accessPackage: session.accessPackage,
      effectivePermissions: session.effectivePermissions,
      globalSettings: session.globalSettings,
    });
    set({
      cloudConfigured: true,
      cloudReachable: true,
      offlineBypass: false,
      token: session.token,
      user: session.user,
      accessPackage: session.accessPackage,
      effectivePermissions: session.effectivePermissions,
      globalSettings: session.globalSettings,
      authError: null,
    });
    return session;
  },

  register: async (params) => {
    const session = await cloudApi.register(params);
    await saveCachedSession(session);
    await applyCentralGlobalSettings(session.globalSettings);
    setActiveUserContext({
      user: session.user,
      accessPackage: session.accessPackage,
      effectivePermissions: session.effectivePermissions,
      globalSettings: session.globalSettings,
    });
    set({
      cloudConfigured: true,
      cloudReachable: true,
      offlineBypass: false,
      token: session.token,
      user: session.user,
      accessPackage: session.accessPackage,
      effectivePermissions: session.effectivePermissions,
      globalSettings: session.globalSettings,
      authError: null,
    });
    return session;
  },

  refreshSession: async () => {
    const token = get().token;
    if (!token) {
      await get().initializeAuth();
      return;
    }
    const me = await cloudApi.getMe(token);
    const nextSession: CloudAuthSession = {
      token,
      user: me.user,
      accessPackage: me.accessPackage,
      effectivePermissions: me.effectivePermissions,
      globalSettings: me.globalSettings,
    };
    await saveCachedSession(nextSession);
    await applyCentralGlobalSettings(me.globalSettings);
    setActiveUserContext({
      user: me.user,
      accessPackage: me.accessPackage,
      effectivePermissions: me.effectivePermissions,
      globalSettings: me.globalSettings,
    });
    set({
      cloudConfigured: true,
      cloudReachable: true,
      user: me.user,
      accessPackage: me.accessPackage,
      effectivePermissions: me.effectivePermissions,
      globalSettings: me.globalSettings,
    });
  },

  logout: async () => {
    await saveCachedSession(null);
    setActiveUserContext({
      user: null,
      accessPackage: null,
      effectivePermissions: FULL_EFFECTIVE_PERMISSIONS,
    });
    set({
      token: null,
      user: null,
      accessPackage: null,
      effectivePermissions: FULL_EFFECTIVE_PERMISSIONS,
      authError: null,
    });
  },

  enableOfflineSetupBypass: () => set({ offlineBypass: true }),
}));

export function hasModuleAccess(
  user: CloudUser | null,
  permissions: EffectivePermissions,
  moduleKey: AppModuleKey
): boolean {
  if (!user) return true;
  if (user.role === 'admin') return true;
  if (user.status !== 'approved') return false;
  if (!(ALL_MODULE_KEYS as string[]).includes(moduleKey)) return false;
  return permissions.modules[moduleKey] === true;
}

export function canPerformCapability(
  user: CloudUser | null,
  permissions: EffectivePermissions,
  capability: keyof PackageCapabilities
): boolean {
  if (!user) return true;
  if (user.role === 'admin') return true;
  if (user.status !== 'approved') return false;
  return Boolean(permissions.capabilities[capability]);
}

export function isCategoryAccessible(
  user: CloudUser | null,
  permissions: EffectivePermissions,
  categoryId: string | null | undefined
): boolean {
  if (!user || user.role === 'admin') return true;
  if (permissions.allowedCategoryIds === 'all') return true;
  if (!categoryId) return true;
  return permissions.allowedCategoryIds.includes(categoryId);
}

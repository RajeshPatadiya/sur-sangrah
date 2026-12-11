import { create } from 'zustand';
import {
  ALL_MODULE_KEYS,
  FULL_EFFECTIVE_PERMISSIONS,
} from '@/config/accessControl';
import { setActiveUserContext } from '@/utils/activeUserContext';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { cloudApi, loadCachedSession, saveCachedSession } from '@/services/cloudApi';
import { getStoredTokens } from '@/services/googleDriveAuth';
import { STORAGE_PRESETS } from '@/services/storageBackends/backendRegistry';
import { nowIso } from '@/utils/id';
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

export async function applyCentralGlobalSettings(
  globalSettings: CloudGlobalSettings | null,
  currentUser?: CloudUser | null
): Promise<void> {
  if (!globalSettings) return;
  try {
    const preset = STORAGE_PRESETS.find((p) => p.id === globalSettings.defaultStorageMode);
    const hasPersonalStorageOverride = Boolean(
      globalSettings.allowPerUserCustomStorage && currentUser?.allowCustomStorage
    );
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

    if (!hasPersonalStorageOverride) {
      if (preset) {
        patch.mediaStorageBackend = preset.mediaBackend;
        patch.structuredDatabaseBackend = preset.dbBackend;
      }
      if (globalSettings.driveRootFolderName) {
        patch.driveRootFolderName = globalSettings.driveRootFolderName;
      }
      if (globalSettings.driveAutoSyncEnabled !== undefined) {
        patch.autoSyncEnabled = globalSettings.driveAutoSyncEnabled;
      }
      if (globalSettings.driveSyncWifiOnly !== undefined) {
        patch.syncWifiOnly = globalSettings.driveSyncWifiOnly;
      }
      if (globalSettings.driveSyncOnMobileData !== undefined) {
        patch.syncOnMobileData = globalSettings.driveSyncOnMobileData;
      }
      if (globalSettings.driveSyncPaused !== undefined) {
        patch.syncPaused = globalSettings.driveSyncPaused;
      }
    }

    try {
      await settingsRepo.updateSettings(patch);
    } catch {
      // Ignore settings update when settings seed row not yet created
    }

    // Hydrate Admin's cloud Master Google Drive status into local SQLite so Android/iOS/Web show Connected
    const localTokens = await getStoredTokens().catch(() => null);
    const md = globalSettings.masterDrive;
    if (!hasPersonalStorageOverride && (!localTokens || (currentUser?.role === 'admin' && md?.connected))) {
      const existingAcc = await syncRepo.getDriveAccount().catch(() => null);
      if (md?.connected) {
        await syncRepo.upsertDriveAccount({
          id: existingAcc && localTokens ? existingAcc.id : 'master-cloud-drive',
          email: md.email || existingAcc?.email || 'cloud-master-drive',
          displayName: md.displayName || md.email || 'Master Google Drive',
          photoUrl: md.photoUrl ?? null,
          connectedAt: md.connectedAt || existingAcc?.connectedAt || nowIso(),
          rootFolderId: md.rootFolderId ?? existingAcc?.rootFolderId ?? null,
          quotaLimitBytes: md.quotaLimitBytes ?? existingAcc?.quotaLimitBytes ?? null,
          quotaUsedBytes: md.quotaUsedBytes ?? existingAcc?.quotaUsedBytes ?? null,
          lastSyncedAt: md.lastSyncedAt ?? existingAcc?.lastSyncedAt ?? null,
        });
        for (const [logicalKey, cloudFolderId] of Object.entries(md.folderMap || {})) {
          if (!cloudFolderId) continue;
          const parts = logicalKey.split('.');
          await syncRepo.saveDriveFolder({
            logicalKey,
            folderName: parts[parts.length - 1] || logicalKey,
            parentLogicalKey: parts.length > 1 ? parts[0] : logicalKey === 'root' ? null : 'root',
            cloudFolderId,
            updatedAt: md.updatedAt || nowIso(),
          });
        }
      } else if (existingAcc?.id === 'master-cloud-drive') {
        await syncRepo.disconnectDriveAccount();
      }
    }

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
        setActiveUserContext({ user: get().user, globalSettings: boot.globalSettings });
        await applyCentralGlobalSettings(boot.globalSettings, get().user);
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
          setActiveUserContext({
            user: me.user,
            accessPackage: me.accessPackage,
            effectivePermissions: me.effectivePermissions,
            globalSettings: me.globalSettings,
          });
          await applyCentralGlobalSettings(me.globalSettings, me.user);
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
    setActiveUserContext({
      user: session.user,
      accessPackage: session.accessPackage,
      effectivePermissions: session.effectivePermissions,
      globalSettings: session.globalSettings,
    });
    await applyCentralGlobalSettings(session.globalSettings, session.user);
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
    setActiveUserContext({
      user: session.user,
      accessPackage: session.accessPackage,
      effectivePermissions: session.effectivePermissions,
      globalSettings: session.globalSettings,
    });
    await applyCentralGlobalSettings(session.globalSettings, session.user);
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
    setActiveUserContext({
      user: me.user,
      accessPackage: me.accessPackage,
      effectivePermissions: me.effectivePermissions,
      globalSettings: me.globalSettings,
    });
    await applyCentralGlobalSettings(me.globalSettings, me.user);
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

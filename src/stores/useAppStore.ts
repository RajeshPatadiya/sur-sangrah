import { create } from 'zustand';
import { APP_CONFIG } from '@/config/appConfig';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import type { AppSettings } from '@/types/models';

interface AppState {
  ready: boolean;
  settings: AppSettings | null;
  isLocked: boolean;
  dataRevision: number;
  refreshSettings: () => Promise<void>;
  bumpRevision: () => void;
  unlockApp: () => void;
  lockApp: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  ready: false,
  settings: null,
  isLocked: false,
  dataRevision: 0,

  refreshSettings: async () => {
    const settings = await settingsRepo.getSettings();
    set({
      ready: true,
      settings,
      isLocked: settings.appLockEnabled,
    });
  },

  bumpRevision: () => set((s) => ({ dataRevision: s.dataRevision + 1 })),
  unlockApp: () => set({ isLocked: false }),
  lockApp: () => set((s) => ({ isLocked: Boolean(s.settings?.appLockEnabled) })),
}));

export function getAppDisplayName(settings: AppSettings | null): string {
  return settings?.appName?.trim() || APP_CONFIG.defaultAppName;
}

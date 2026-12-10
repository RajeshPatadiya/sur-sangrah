import React, { createContext, useCallback, useContext, useState } from 'react';
import { useColorScheme } from 'react-native';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { getUserPlanSummary } from '@/services/planEntitlements';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import type { CustomThemeOverrides } from '@/types/models';
import { safeJsonParse } from '@/utils/format';
import { buildThemeColors, resolveGujaratiFontFamily, type ThemeColors } from './tokens';

interface ThemeContextValue {
  isDark: boolean;
  colors: ThemeColors;
  gujaratiFontRegular: string | undefined;
  gujaratiFontBold: string | undefined;
  fontScale: number;
  compact: boolean;
  allowUserThemeSwitch: boolean;
  isPremiumThemeLocked: boolean;
  customTheme: CustomThemeOverrides | null;
  toggleTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue>({
  isDark: false,
  colors: buildThemeColors(false, 'saffron'),
  gujaratiFontRegular: undefined,
  gujaratiFontBold: undefined,
  fontScale: 1,
  compact: false,
  allowUserThemeSwitch: true,
  isPremiumThemeLocked: false,
  customTheme: null,
  toggleTheme: async () => undefined,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const authUser = useAuthStore((s) => s.user);
  const authPkg = useAuthStore((s) => s.accessPackage);
  const authPerms = useAuthStore((s) => s.effectivePermissions);
  const authGlobal = useAuthStore((s) => s.globalSettings);
  const [overrideMode, setOverrideMode] = useState<'light' | 'dark' | null>(null);

  const planSummary = getUserPlanSummary(authUser, authPkg, authPerms, authGlobal);
  const rawCustomTheme = safeJsonParse<CustomThemeOverrides | null>(settings?.customThemeJson, null);
  const customTheme = planSummary.canUsePremiumTheme ? rawCustomTheme : null;
  const allowUserThemeSwitch = customTheme?.allowUserThemeSwitch !== false;

  const resolvedSettingMode = settings?.themeMode;
  const effectiveMode =
    overrideMode ??
    (resolvedSettingMode && resolvedSettingMode !== 'system'
      ? resolvedSettingMode
      : systemScheme === 'dark'
        ? 'dark'
        : 'light');
  const isDark = effectiveMode === 'dark';
  const accent = settings?.accentPalette ?? 'saffron';
  const colors = buildThemeColors(isDark, accent, customTheme);
  const fontPref = settings?.gujaratiFont ?? 'noto_sans';

  const toggleTheme = useCallback(async () => {
    const nextMode: 'light' | 'dark' = isDark ? 'light' : 'dark';
    setOverrideMode(nextMode);
    try {
      await settingsRepo.updateSettings({ themeMode: nextMode });
      await refreshSettings();
      setOverrideMode(null);
    } catch {
      // Keep immediate visual override if settings DB write is unavailable
    }
  }, [isDark, refreshSettings]);

  return (
    <ThemeContext.Provider
      value={{
        isDark,
        colors,
        gujaratiFontRegular: resolveGujaratiFontFamily(fontPref, 'regular'),
        gujaratiFontBold: resolveGujaratiFontFamily(fontPref, 'bold'),
        fontScale: settings?.fontSizeScale ?? 1,
        compact: settings?.layoutDensity === 'compact',
        allowUserThemeSwitch,
        isPremiumThemeLocked: !planSummary.canUsePremiumTheme,
        customTheme,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

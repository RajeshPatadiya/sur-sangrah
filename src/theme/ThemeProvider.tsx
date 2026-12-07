import React, { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';
import { useAppStore } from '@/stores/useAppStore';
import { buildThemeColors, resolveGujaratiFontFamily, type ThemeColors } from './tokens';

interface ThemeContextValue {
  isDark: boolean;
  colors: ThemeColors;
  gujaratiFontRegular: string | undefined;
  gujaratiFontBold: string | undefined;
  fontScale: number;
  compact: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({
  isDark: false,
  colors: buildThemeColors(false, 'saffron'),
  gujaratiFontRegular: undefined,
  gujaratiFontBold: undefined,
  fontScale: 1,
  compact: false,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const settings = useAppStore((s) => s.settings);

  const mode = settings?.themeMode ?? 'system';
  const isDark = mode === 'dark' || (mode === 'system' && systemScheme === 'dark');
  const accent = settings?.accentPalette ?? 'saffron';
  const colors = buildThemeColors(isDark, accent);
  const fontPref = settings?.gujaratiFont ?? 'noto_sans';

  return (
    <ThemeContext.Provider
      value={{
        isDark,
        colors,
        gujaratiFontRegular: resolveGujaratiFontFamily(fontPref, 'regular'),
        gujaratiFontBold: resolveGujaratiFontFamily(fontPref, 'bold'),
        fontScale: settings?.fontSizeScale ?? 1,
        compact: settings?.layoutDensity === 'compact',
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

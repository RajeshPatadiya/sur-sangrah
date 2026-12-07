import type { AccentPalette, GujaratiFontFamily } from '@/types/models';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  primary: string;
  primaryText: string;
  secondary: string;
  gold: string;
  indigo: string;
  saffron: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
  tabBar: string;
  tabInactive: string;
  badgeBg: string;
  badgeText: string;
}

export const ACCENT_PRESETS: Record<
  AccentPalette,
  { name: string; primaryLight: string; primaryDark: string; secondary: string; gold: string }
> = {
  saffron: {
    name: 'Warm Saffron & Gold',
    primaryLight: '#D97706',
    primaryDark: '#F59E0B',
    secondary: '#1E1B4B',
    gold: '#F59E0B',
  },
  indigo: {
    name: 'Deep Indigo Studio',
    primaryLight: '#312E81',
    primaryDark: '#818CF8',
    secondary: '#EA580C',
    gold: '#D97706',
  },
  crimson: {
    name: 'Temple Crimson',
    primaryLight: '#B91C1C',
    primaryDark: '#F87171',
    secondary: '#1E1B4B',
    gold: '#F59E0B',
  },
  teal: {
    name: 'Peacock Teal',
    primaryLight: '#0F766E',
    primaryDark: '#2DD4BF',
    secondary: '#1E1B4B',
    gold: '#F59E0B',
  },
};

export function buildThemeColors(isDark: boolean, accent: AccentPalette): ThemeColors {
  const preset = ACCENT_PRESETS[accent] || ACCENT_PRESETS.saffron;
  if (isDark) {
    return {
      background: '#0B0A1A',
      surface: '#14122D',
      surfaceElevated: '#1D1A3E',
      surfaceMuted: '#1A1736',
      text: '#F8FAFC',
      textSecondary: '#CBD5E1',
      textMuted: '#94A3B8',
      border: '#2D295E',
      primary: preset.primaryDark,
      primaryText: '#0B0A1A',
      secondary: '#F97316',
      gold: '#FBBF24',
      indigo: '#4338CA',
      saffron: '#FB923C',
      success: '#34D399',
      warning: '#FBBF24',
      danger: '#F87171',
      info: '#60A5FA',
      tabBar: '#100E24',
      tabInactive: '#64748B',
      badgeBg: 'rgba(245, 158, 11, 0.16)',
      badgeText: '#FCD34D',
    };
  }

  return {
    background: '#FBF9F5',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFDF8',
    surfaceMuted: '#F3EFE6',
    text: '#1E1B4B',
    textSecondary: '#475569',
    textMuted: '#64748B',
    border: '#E5DFD3',
    primary: preset.primaryLight,
    primaryText: '#FFFFFF',
    secondary: preset.secondary,
    gold: preset.gold,
    indigo: '#1E1B4B',
    saffron: '#EA580C',
    success: '#059669',
    warning: '#D97706',
    danger: '#DC2626',
    info: '#2563EB',
    tabBar: '#FFFFFF',
    tabInactive: '#94A3B8',
    badgeBg: '#FEF3C7',
    badgeText: '#92400E',
  };
}

export function resolveGujaratiFontFamily(pref: GujaratiFontFamily, weight: 'regular' | 'bold' = 'regular'): string | undefined {
  if (pref === 'system') return undefined;
  if (pref === 'noto_serif') {
    return weight === 'bold' ? 'NotoSerifGujarati_700Bold' : 'NotoSerifGujarati_400Regular';
  }
  return weight === 'bold' ? 'NotoSansGujarati_700Bold' : 'NotoSansGujarati_400Regular';
}

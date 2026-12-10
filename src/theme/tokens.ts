import type { AccentPalette, CustomThemeOverrides, GujaratiFontFamily } from '@/types/models';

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

export const ADMIN_CUSTOM_THEME_PRESETS: {
  id: string;
  label: string;
  description: string;
  overrides: CustomThemeOverrides;
}[] = [
  {
    id: 'royal_saffron',
    label: 'Royal Saffron Mandir',
    description: 'Warm parchment cream light mode & midnight indigo dark mode',
    overrides: { presetName: 'Royal Saffron Mandir', allowUserThemeSwitch: true },
  },
  {
    id: 'vrindavan_emerald',
    label: 'Vrindavan Emerald',
    description: 'Soft ivory-sage daylight & deep forest sanctuary dark mode',
    overrides: {
      presetName: 'Vrindavan Emerald',
      allowUserThemeSwitch: true,
      light: { background: '#F4FBF7', surface: '#FFFFFF', primary: '#047857', secondary: '#064E3B', gold: '#D97706' },
      dark: { background: '#061A14', surface: '#0B2920', primary: '#34D399', secondary: '#FBBF24', gold: '#FDE68A' },
    },
  },
  {
    id: 'dwarka_royal_blue',
    label: 'Dwarka Midnight Gold',
    description: 'Crisp porcelain daylight & royal cobalt evening look',
    overrides: {
      presetName: 'Dwarka Midnight Gold',
      allowUserThemeSwitch: true,
      light: { background: '#F5F7FF', surface: '#FFFFFF', primary: '#3730A3', secondary: '#B45309', gold: '#F59E0B' },
      dark: { background: '#070B1E', surface: '#101736', primary: '#818CF8', secondary: '#F97316', gold: '#FCD34D' },
    },
  },
  {
    id: 'kashi_crimson',
    label: 'Kashi Kumkum Ivory',
    description: 'Festive kumkum-vermilion accent with clean sunlit surfaces',
    overrides: {
      presetName: 'Kashi Kumkum Ivory',
      allowUserThemeSwitch: true,
      light: { background: '#FFF7F5', surface: '#FFFFFF', primary: '#BE123C', secondary: '#7C2D12', gold: '#F59E0B' },
      dark: { background: '#1A0A0F', surface: '#2B111A', primary: '#FB7185', secondary: '#F59E0B', gold: '#FDE047' },
    },
  },
];

function safeHex(val: string | undefined, fallback: string): string {
  if (!val) return fallback;
  const trimmed = val.trim();
  return /^#[0-9A-Fa-f]{3,8}$/.test(trimmed) ? trimmed : fallback;
}

export function buildThemeColors(
  isDark: boolean,
  accent: AccentPalette,
  custom?: CustomThemeOverrides | null
): ThemeColors {
  const preset = ACCENT_PRESETS[accent] || ACCENT_PRESETS.saffron;
  const ov = isDark ? custom?.dark : custom?.light;

  if (isDark) {
    return {
      background: safeHex(ov?.background, '#0B0A1A'),
      surface: safeHex(ov?.surface, '#14122D'),
      surfaceElevated: safeHex(ov?.surface, '#1D1A3E'),
      surfaceMuted: '#1A1736',
      text: safeHex(ov?.text, '#F8FAFC'),
      textSecondary: '#CBD5E1',
      textMuted: '#94A3B8',
      border: '#2D295E',
      primary: safeHex(ov?.primary, preset.primaryDark),
      primaryText: '#0B0A1A',
      secondary: safeHex(ov?.secondary, '#F97316'),
      gold: safeHex(ov?.gold, '#FBBF24'),
      indigo: '#4338CA',
      saffron: '#FB923C',
      success: '#34D399',
      warning: '#FBBF24',
      danger: '#F87171',
      info: '#60A5FA',
      tabBar: safeHex(ov?.surface, '#100E24'),
      tabInactive: '#64748B',
      badgeBg: 'rgba(245, 158, 11, 0.16)',
      badgeText: '#FCD34D',
    };
  }

  return {
    background: safeHex(ov?.background, '#FBF9F5'),
    surface: safeHex(ov?.surface, '#FFFFFF'),
    surfaceElevated: '#FFFDF8',
    surfaceMuted: '#F3EFE6',
    text: safeHex(ov?.text, '#1E1B4B'),
    textSecondary: '#475569',
    textMuted: '#64748B',
    border: '#E5DFD3',
    primary: safeHex(ov?.primary, preset.primaryLight),
    primaryText: '#FFFFFF',
    secondary: safeHex(ov?.secondary, preset.secondary),
    gold: safeHex(ov?.gold, preset.gold),
    indigo: '#1E1B4B',
    saffron: '#EA580C',
    success: '#059669',
    warning: '#D97706',
    danger: '#DC2626',
    info: '#2563EB',
    tabBar: safeHex(ov?.surface, '#FFFFFF'),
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

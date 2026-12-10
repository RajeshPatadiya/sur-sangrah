import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { Ionicons } from '@expo/vector-icons';
import { Chip, PrimaryButton } from '@/components/ui';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { cloudApi } from '@/services/cloudApi';
import { useAppStore } from '@/stores/useAppStore';
import { applyCentralGlobalSettings, useAuthStore } from '@/stores/useAuthStore';
import { ACCENT_PRESETS, ADMIN_CUSTOM_THEME_PRESETS, buildThemeColors } from '@/theme/tokens';
import type {
  AccentPalette,
  CloudGlobalSettings,
  CustomThemeOverrides,
  GujaratiFontFamily,
  ThemeMode,
  ThemePaletteCustomColors,
} from '@/types/models';
import { safeJsonParse } from '@/utils/format';

export default function AdminPanelThemeScreen() {
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const refreshSettings = useAppStore((s) => s.refreshSettings);

  const [globalForm, setGlobalForm] = useState<CloudGlobalSettings | null>(null);
  const [customTheme, setCustomTheme] = useState<CustomThemeOverrides>({ allowUserThemeSwitch: true });
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const boot = await cloudApi.bootstrap();
      if (boot.globalSettings) {
        setGlobalForm(boot.globalSettings);
        const parsed = safeJsonParse<Partial<CustomThemeOverrides> | null>(
          boot.globalSettings.customThemeJson,
          null
        );
        setCustomTheme({
          allowUserThemeSwitch: parsed?.allowUserThemeSwitch !== false,
          ...(parsed || {}),
          light: { ...(parsed?.light || {}) },
          dark: { ...(parsed?.dark || {}) },
        });
      } else {
        const local = await settingsRepo.getSettings();
        const parsed = safeJsonParse<Partial<CustomThemeOverrides> | null>(local.customThemeJson, null);
        setCustomTheme({
          allowUserThemeSwitch: parsed?.allowUserThemeSwitch !== false,
          ...(parsed || {}),
          light: { ...(parsed?.light || {}) },
          dark: { ...(parsed?.dark || {}) },
        });
      }
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Loaded local theme configuration');
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const activeAccent = globalForm?.defaultAccentColor || 'saffron';
  const previewLight = buildThemeColors(false, activeAccent, customTheme);
  const previewDark = buildThemeColors(true, activeAccent, customTheme);

  const updateLightColor = (key: keyof ThemePaletteCustomColors, val: string) => {
    setCustomTheme((prev) => ({
      ...prev,
      light: { ...prev.light, [key]: val },
    }));
  };

  const updateDarkColor = (key: keyof ThemePaletteCustomColors, val: string) => {
    setCustomTheme((prev) => ({
      ...prev,
      dark: { ...prev.dark, [key]: val },
    }));
  };

  const handlePublishTheme = async () => {
    setBusyMsg('Publishing custom theme globally to Android, iOS & Web...');
    const themeJson = JSON.stringify(customTheme);
    try {
      await settingsRepo.updateSettings({
        ...(globalForm
          ? {
              themeMode: globalForm.defaultThemeMode,
              accentPalette: globalForm.defaultAccentColor,
              gujaratiFont: globalForm.defaultGujaratiFont,
              fontSizeScale: globalForm.defaultFontSizeScale,
            }
          : {}),
        customThemeJson: themeJson,
      });
      await refreshSettings();
      if (globalForm) {
        const res = await cloudApi.adminUpdateGlobalSettings({
          ...globalForm,
          customThemeJson: themeJson,
        });
        setGlobalForm(res.globalSettings);
        await applyCentralGlobalSettings(res.globalSettings);
        await refreshSession();
      }
      setBanner('Custom App Theme saved & published globally.');
    } catch (err) {
      Alert.alert('Theme Save Error', err instanceof Error ? err.message : 'Unable to save theme');
    } finally {
      setBusyMsg(null);
    }
  };

  return (
    <AdminDashboardShell
      title="End-User App Theme Customization"
      subtitle="Full admin control over Light/Dark colors, presets, Gujarati fonts & user switch permission"
      onRefresh={load}
      busyMsg={busyMsg}
      statusBanner={banner}
    >
      {/* Live Dual Preview */}
      <View style={styles.noticeCard}>
        <Ionicons name="ribbon-outline" size={18} color={ADMIN_THEME.accent} />
        <Text style={styles.noticeText}>
          SaaS Theme Gating: Custom Premium Theme colors apply automatically for Admins and Paid/Active Plan users. Free Plan or expired users render with the standard Light/Dark theme until upgraded.
        </Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Live Theme Preview (Light & Dark)</Text>
        <View style={styles.previewRow}>
          {[
            { label: 'LIGHT MODE', c: previewLight },
            { label: 'DARK MODE', c: previewDark },
          ].map((box) => (
            <View
              key={box.label}
              style={[
                styles.previewBox,
                { backgroundColor: box.c.background, borderColor: box.c.border },
              ]}
            >
              <Text style={{ color: box.c.textMuted, fontSize: 10, fontWeight: '800' }}>{box.label}</Text>
              <View style={[styles.previewSurface, { backgroundColor: box.c.surface, borderColor: box.c.border }]}>
                <Text style={{ color: box.c.text, fontWeight: '800', fontSize: 13 }}>
                  {globalForm?.appName || 'Sur Sangrah'}
                </Text>
                <Text style={{ color: box.c.textSecondary, fontSize: 11, marginTop: 2 }}>
                  સંતવાણી • રાગ યમન
                </Text>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                  <View style={[styles.previewPill, { backgroundColor: box.c.primary }]}>
                    <Text style={{ color: box.c.primaryText, fontSize: 10, fontWeight: '800' }}>Primary</Text>
                  </View>
                  <View style={[styles.previewPill, { backgroundColor: box.c.secondary }]}>
                    <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>Secondary</Text>
                  </View>
                  <View style={[styles.previewDot, { backgroundColor: box.c.gold }]} />
                </View>
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* Curated Theme Presets */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>One-Tap Studio Theme Presets</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {ADMIN_CUSTOM_THEME_PRESETS.map((p) => {
              const selected = customTheme.presetName === p.overrides.presetName;
              return (
                <Pressable
                  key={p.id}
                  onPress={() =>
                    setCustomTheme((prev) => ({
                      ...p.overrides,
                      allowUserThemeSwitch: prev.allowUserThemeSwitch !== false,
                    }))
                  }
                  style={[
                    styles.presetTile,
                    selected && { borderColor: ADMIN_THEME.accent, backgroundColor: ADMIN_THEME.accentSoft },
                  ]}
                >
                  <Text style={{ color: ADMIN_THEME.textPrimary, fontWeight: '800', fontSize: 13 }}>
                    {p.label}
                  </Text>
                  <Text style={{ color: ADMIN_THEME.textSecondary, fontSize: 11, marginTop: 2 }}>
                    {p.description}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {/* Default Mode, Accent & Font */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Default Display & Typography Rules</Text>

        {globalForm ? (
          <>
            <Text style={styles.lbl}>Default Mode</Text>
            <View style={styles.rowWrap}>
              {(['system', 'light', 'dark'] as ThemeMode[]).map((m) => (
                <Chip
                  key={m}
                  label={m.toUpperCase()}
                  selected={globalForm.defaultThemeMode === m}
                  onPress={() => setGlobalForm({ ...globalForm, defaultThemeMode: m })}
                />
              ))}
            </View>

            <Text style={styles.lbl}>Base Accent Palette</Text>
            <View style={styles.rowWrap}>
              {(Object.keys(ACCENT_PRESETS) as AccentPalette[]).map((a) => (
                <Chip
                  key={a}
                  label={ACCENT_PRESETS[a].name}
                  selected={globalForm.defaultAccentColor === a}
                  onPress={() => setGlobalForm({ ...globalForm, defaultAccentColor: a })}
                />
              ))}
            </View>

            <Text style={styles.lbl}>Default Gujarati Font</Text>
            <View style={styles.rowWrap}>
              {(
                [
                  ['noto_sans', 'Noto Sans'],
                  ['noto_serif', 'Noto Serif'],
                  ['system', 'System'],
                ] as [GujaratiFontFamily, string][]
              ).map(([gf, lbl]) => (
                <Chip
                  key={gf}
                  label={lbl}
                  selected={globalForm.defaultGujaratiFont === gf}
                  onPress={() => setGlobalForm({ ...globalForm, defaultGujaratiFont: gf })}
                />
              ))}
            </View>

            <Text style={styles.lbl}>
              Default Font Scale ({(globalForm.defaultFontSizeScale ?? 1.0).toFixed(1)}x)
            </Text>
            <View style={styles.rowWrap}>
              {[0.9, 1.0, 1.1, 1.2].map((sc) => (
                <Chip
                  key={sc}
                  label={`${sc}x`}
                  selected={Math.abs((globalForm.defaultFontSizeScale ?? 1.0) - sc) < 0.05}
                  onPress={() => setGlobalForm({ ...globalForm, defaultFontSizeScale: sc })}
                />
              ))}
            </View>
          </>
        ) : null}

        <View style={styles.switchRow}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={{ color: ADMIN_THEME.textPrimary, fontWeight: '700', fontSize: 13 }}>
              Allow End Users to Toggle Light/Dark Theme
            </Text>
            <Text style={{ color: ADMIN_THEME.textMuted, fontSize: 11 }}>
              Disable to lock the end-user app strictly to the Admin-chosen theme.
            </Text>
          </View>
          <Switch
            value={customTheme.allowUserThemeSwitch !== false}
            onValueChange={(v) => setCustomTheme((p) => ({ ...p, allowUserThemeSwitch: v }))}
          />
        </View>
      </View>

      {/* Fine-grained Hex Palette Editors */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Custom Light Mode Hex Colors</Text>
        <View style={styles.colorGrid}>
          {(
            [
              ['background', 'Background', previewLight.background],
              ['surface', 'Card Surface', previewLight.surface],
              ['primary', 'Primary Brand', previewLight.primary],
              ['secondary', 'Secondary Accent', previewLight.secondary],
              ['text', 'Body Text', previewLight.text],
              ['gold', 'Gold Highlight', previewLight.gold],
            ] as [keyof ThemePaletteCustomColors, string, string][]
          ).map(([k, lbl, currentVal]) => (
            <View key={`lt_${k}`} style={styles.colorField}>
              <Text style={styles.colorLbl}>{lbl}</Text>
              <View style={styles.colorInputRow}>
                <View style={[styles.swatchBox, { backgroundColor: currentVal }]} />
                <TextInput
                  value={customTheme.light?.[k] ?? ''}
                  placeholder={currentVal}
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="none"
                  onChangeText={(v) => updateLightColor(k, v)}
                  style={styles.hexInput}
                />
              </View>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Custom Dark Mode Hex Colors</Text>
        <View style={styles.colorGrid}>
          {(
            [
              ['background', 'Background', previewDark.background],
              ['surface', 'Card Surface', previewDark.surface],
              ['primary', 'Primary Brand', previewDark.primary],
              ['secondary', 'Secondary Accent', previewDark.secondary],
              ['text', 'Body Text', previewDark.text],
              ['gold', 'Gold Highlight', previewDark.gold],
            ] as [keyof ThemePaletteCustomColors, string, string][]
          ).map(([k, lbl, currentVal]) => (
            <View key={`dk_${k}`} style={styles.colorField}>
              <Text style={styles.colorLbl}>{lbl}</Text>
              <View style={styles.colorInputRow}>
                <View style={[styles.swatchBox, { backgroundColor: currentVal }]} />
                <TextInput
                  value={customTheme.dark?.[k] ?? ''}
                  placeholder={currentVal}
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="none"
                  onChangeText={(v) => updateDarkColor(k, v)}
                  style={styles.hexInput}
                />
              </View>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
          <PrimaryButton
            title="Reset Hex Overrides"
            variant="outline"
            style={{ flex: 1 }}
            onPress={() =>
              setCustomTheme({
                presetName: 'Custom Reset',
                allowUserThemeSwitch: customTheme.allowUserThemeSwitch !== false,
              })
            }
          />
          <PrimaryButton
            title="Save & Publish Theme"
            icon="cloud-upload-outline"
            style={{ flex: 1.4 }}
            onPress={handlePublishTheme}
          />
        </View>
      </View>
    </AdminDashboardShell>
  );
}

const styles = StyleSheet.create({
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: ADMIN_THEME.accentSoft,
    borderWidth: 1,
    borderColor: ADMIN_THEME.accent,
    borderRadius: 12,
    padding: 12,
  },
  noticeText: { flex: 1, color: ADMIN_THEME.textPrimary, fontSize: 12, fontWeight: '600', lineHeight: 17 },
  card: {
    backgroundColor: ADMIN_THEME.cardBg,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    borderRadius: 14,
    padding: 14,
  },
  cardTitle: { color: ADMIN_THEME.textPrimary, fontSize: 15, fontWeight: '800' },
  lbl: { color: ADMIN_THEME.textSecondary, fontSize: 11.5, fontWeight: '700', marginTop: 12, marginBottom: 6 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  previewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  previewBox: { flex: 1, minWidth: 150, borderRadius: 12, borderWidth: 1, padding: 10 },
  previewSurface: { marginTop: 6, borderRadius: 10, borderWidth: 1, padding: 10 },
  previewPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  previewDot: { width: 20, height: 20, borderRadius: 10 },
  presetTile: {
    width: 190,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    borderRadius: 12,
    padding: 10,
    backgroundColor: '#F8FAFC',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: ADMIN_THEME.cardBorder,
  },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  colorField: { width: '48%', minWidth: 140 },
  colorLbl: { color: ADMIN_THEME.textSecondary, fontSize: 11, fontWeight: '700', marginBottom: 4 },
  colorInputRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatchBox: { width: 26, height: 26, borderRadius: 7, borderWidth: 1, borderColor: '#CBD5E1' },
  hexInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12.5,
    color: ADMIN_THEME.textPrimary,
    backgroundColor: '#F8FAFC',
  },
});

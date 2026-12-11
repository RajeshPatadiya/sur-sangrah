import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { useAuthStore } from '@/stores/useAuthStore';

export const ADMIN_THEME = {
  sidebarBg: '#0F172A',
  sidebarActiveBg: '#1E293B',
  sidebarBorder: '#1E293B',
  canvasBg: '#F1F5F9',
  cardBg: '#FFFFFF',
  cardBorder: '#E2E8F0',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  accent: '#2563EB',
  accentSoft: '#DBEAFE',
  emerald: '#059669',
  emeraldSoft: '#D1FAE5',
  amber: '#D97706',
  amberSoft: '#FEF3C7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
};

const NAV_ITEMS: {
  key: string;
  label: string;
  route: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'overview', label: 'Overview', route: '/admin-panel', icon: 'grid-outline' },
  { key: 'users', label: 'Users & Plans', route: '/admin-panel/users', icon: 'people-outline' },
  { key: 'packages', label: 'SaaS Packages', route: '/admin-panel/packages', icon: 'layers-outline' },
  { key: 'theme', label: 'Premium Theme', route: '/admin-panel/theme', icon: 'color-palette-outline' },
  { key: 'storage', label: 'Storage & DB', route: '/admin-panel/storage', icon: 'server-outline' },
  { key: 'drive', label: 'Drive & Sync', route: '/admin-panel/drive', icon: 'logo-google' },
  { key: 'integrations', label: 'Integrations', route: '/admin-panel/integrations', icon: 'git-network-outline' },
  { key: 'prahar', label: 'Prahar Time', route: '/admin-panel/prahar', icon: 'time-outline' },
  { key: 'raags', label: 'Raags Catalog', route: '/admin-panel/raags', icon: 'musical-notes-outline' },
  { key: 'poster-assets', label: 'Poster Assets', route: '/admin-panel/poster-assets', icon: 'images-outline' },
  { key: 'trash', label: 'Master Trash', route: '/admin-panel/trash', icon: 'trash-outline' },
  { key: 'settings', label: 'App Config', route: '/admin-panel/settings', icon: 'settings-outline' },
  { key: 'builds', label: 'App Builds', route: '/admin-panel/builds', icon: 'cloud-download-outline' },
  { key: 'developer', label: 'Developer', route: '/admin-panel/developer', icon: 'code-slash-outline' },
];

interface AdminDashboardShellProps {
  activeKey?: string;
  title: string;
  subtitle?: string;
  onRefresh?: () => void;
  busyMsg?: string | null;
  statusBanner?: string | null;
  children: React.ReactNode;
}

export function AdminDashboardShell({
  activeKey,
  title,
  subtitle,
  onRefresh,
  busyMsg,
  statusBanner,
  children,
}: AdminDashboardShellProps) {
  const { width } = useWindowDimensions();
  const isWide = width >= 820;
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const login = useAuthStore((s) => s.login);
  const logout = useAuthStore((s) => s.logout);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  if (!user || user.role !== 'admin' || user.status !== 'approved') {
    const handleAdminLogin = async () => {
      setAuthError(null);
      setSigningIn(true);
      try {
        const res = await login(identifier.trim(), password, 'admin_portal');
        if (res.user.role !== 'admin') {
          await logout();
          setAuthError('Administrator role required to access /admin-panel.');
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
      } finally {
        setSigningIn(false);
      }
    };

    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#0F172A' }} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.loginContainer}>
          <View style={styles.loginCard}>
            <View style={styles.loginBadge}>
              <Ionicons name="shield-checkmark" size={28} color="#38BDF8" />
            </View>
            <Text style={styles.loginTitle}>Sur Sangrah Admin Panel</Text>
            <Text style={styles.loginSub}>
              Isolated Administrator Console (`/admin-panel`) for Users, Packages, App Theme Customization, Raags, Drive Assets & Developer Controls.
            </Text>

            {user && user.role !== 'admin' ? (
              <View style={styles.warnBox}>
                <Text style={{ color: '#991B1B', fontSize: 12, fontWeight: '700' }}>
                  Currently signed in as end-user @{user.username}. Sign in with an Admin account below.
                </Text>
              </View>
            ) : null}

            <Text style={styles.fieldLbl}>Admin Email or Username</Text>
            <TextInput
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              placeholder="patadiya.rajesh2013@gmail.com"
              placeholderTextColor="#94A3B8"
              style={styles.loginInput}
            />

            <Text style={styles.fieldLbl}>Admin Password</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="••••••••"
              placeholderTextColor="#94A3B8"
              style={styles.loginInput}
            />

            {authError ? <Text style={styles.errText}>{authError}</Text> : null}

            <Pressable
              onPress={handleAdminLogin}
              disabled={signingIn}
              style={({ pressed }) => [styles.loginBtn, pressed && { opacity: 0.85 }]}
            >
              {signingIn ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Ionicons name="log-in-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.loginBtnText}>Sign In to Admin Panel</Text>
                </>
              )}
            </Pressable>

            <Pressable
              onPress={() => router.replace('/(tabs)' as never)}
              style={styles.backToAppBtn}
            >
              <Ionicons name="arrow-back" size={15} color="#475569" />
              <Text style={{ color: '#475569', fontWeight: '700', fontSize: 13 }}>
                Return to End-User Studio
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const normalizedPath = pathname.replace(/\/$/, '') || '/admin-panel';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: ADMIN_THEME.sidebarBg }} edges={['top', 'bottom']}>
      <View style={[styles.shellRoot, { flexDirection: isWide ? 'row' : 'column' }]}>
        {/* Sidebar (Wide Tablet / Desktop Web) OR Compact Top Nav (Mobile Phone) */}
        {isWide ? (
          <View style={styles.sidebar}>
            <View style={styles.brandBox}>
              <View style={styles.brandIcon}>
                <Ionicons name="shield-checkmark" size={20} color="#38BDF8" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={styles.brandTitle}>SUR ADMIN</Text>
                <Text numberOfLines={1} style={styles.brandSub}>@{user.username}</Text>
              </View>
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 10, paddingHorizontal: 10, gap: 4 }}>
              {NAV_ITEMS.map((item) => {
                const active = activeKey
                  ? item.key === activeKey
                  : normalizedPath === item.route ||
                    (item.route !== '/admin-panel' && normalizedPath.startsWith(`${item.route}/`));
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => router.replace(item.route as never)}
                    style={[
                      styles.sideNavItem,
                      active && { backgroundColor: ADMIN_THEME.accent },
                    ]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={18}
                      color={active ? '#FFFFFF' : '#94A3B8'}
                    />
                    <Text style={[styles.sideNavText, active && { color: '#FFFFFF', fontWeight: '800' }]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.sidebarFooter}>
              <Pressable
                onPress={() => router.replace('/(tabs)' as never)}
                style={styles.switchAppBtn}
              >
                <Ionicons name="musical-notes" size={16} color="#FCD34D" />
                <Text style={styles.switchAppText}>End-User App</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  await logout();
                  router.replace('/(tabs)' as never);
                }}
                style={styles.logoutBtn}
              >
                <Ionicons name="log-out-outline" size={16} color="#FCA5A5" />
                <Text style={{ color: '#FCA5A5', fontWeight: '700', fontSize: 12 }}>Sign Out</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.mobileNavHeader}>
            <View style={styles.mobileTopBar}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                <View style={styles.brandIconSm}>
                  <Ionicons name="shield-checkmark" size={16} color="#38BDF8" />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={styles.brandTitleSm}>Sur Sangrah Admin</Text>
                  <Text numberOfLines={1} style={styles.brandSubSm}>@{user.username} • /admin-panel</Text>
                </View>
              </View>
              <Pressable
                onPress={() => router.replace('/(tabs)' as never)}
                style={styles.mobileSwitchPill}
              >
                <Ionicons name="musical-notes" size={13} color="#FCD34D" />
                <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>App</Text>
              </Pressable>
              {onRefresh ? (
                <Pressable onPress={onRefresh} style={styles.mobileRefreshBtn}>
                  <Ionicons name="refresh" size={16} color="#E2E8F0" />
                </Pressable>
              ) : null}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 8, gap: 6 }}
            >
              {NAV_ITEMS.map((item) => {
                const active = activeKey
                  ? item.key === activeKey
                  : normalizedPath === item.route ||
                    (item.route !== '/admin-panel' && normalizedPath.startsWith(`${item.route}/`));
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => router.replace(item.route as never)}
                    style={[
                      styles.mobileTabChip,
                      active && { backgroundColor: ADMIN_THEME.accent, borderColor: ADMIN_THEME.accent },
                    ]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={14}
                      color={active ? '#FFFFFF' : '#94A3B8'}
                    />
                    <Text style={[styles.mobileTabText, active && { color: '#FFFFFF', fontWeight: '800' }]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Main Workspace Canvas */}
        <View style={styles.canvas}>
          <View style={styles.canvasHeader}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={styles.canvasTitle}>{title}</Text>
              {subtitle ? (
                <Text numberOfLines={1} style={styles.canvasSubtitle}>{subtitle}</Text>
              ) : null}
            </View>
            {isWide && onRefresh ? (
              <Pressable onPress={onRefresh} style={styles.desktopRefreshBtn}>
                <Ionicons name="refresh" size={16} color={ADMIN_THEME.accent} />
                <Text style={{ color: ADMIN_THEME.accent, fontWeight: '700', fontSize: 12 }}>Refresh</Text>
              </Pressable>
            ) : null}
          </View>

          {busyMsg ? (
            <View style={styles.busyBar}>
              <ActivityIndicator size="small" color={ADMIN_THEME.accent} />
              <Text style={{ color: ADMIN_THEME.accent, fontSize: 12, fontWeight: '700', flex: 1 }}>{busyMsg}</Text>
            </View>
          ) : statusBanner ? (
            <View style={styles.bannerBar}>
              <Ionicons name="information-circle" size={16} color="#0369A1" />
              <Text style={{ color: '#0C4A6E', fontSize: 12, fontWeight: '600', flex: 1 }}>{statusBanner}</Text>
            </View>
          ) : null}

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: isWide ? 22 : 12, paddingBottom: 48, gap: 12 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  shellRoot: { flex: 1, backgroundColor: ADMIN_THEME.canvasBg },
  sidebar: {
    width: 230,
    backgroundColor: ADMIN_THEME.sidebarBg,
    borderRightWidth: 1,
    borderRightColor: ADMIN_THEME.sidebarBorder,
  },
  brandBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: ADMIN_THEME.sidebarBorder,
  },
  brandIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: { color: '#F8FAFC', fontSize: 14, fontWeight: '900', letterSpacing: 0.6 },
  brandSub: { color: '#94A3B8', fontSize: 11 },
  sideNavItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  sideNavText: { color: '#CBD5E1', fontSize: 13.5, fontWeight: '600' },
  sidebarFooter: {
    padding: 12,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: ADMIN_THEME.sidebarBorder,
  },
  switchAppBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    paddingVertical: 9,
    borderRadius: 10,
  },
  switchAppText: { color: '#F8FAFC', fontWeight: '700', fontSize: 12 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(220,38,38,0.14)',
  },
  mobileNavHeader: {
    backgroundColor: ADMIN_THEME.sidebarBg,
    borderBottomWidth: 1,
    borderBottomColor: ADMIN_THEME.sidebarBorder,
  },
  mobileTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  brandIconSm: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitleSm: { color: '#F8FAFC', fontSize: 14, fontWeight: '800' },
  brandSubSm: { color: '#94A3B8', fontSize: 10.5 },
  mobileSwitchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#312E81',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  mobileRefreshBtn: {
    padding: 7,
    borderRadius: 9,
    backgroundColor: '#1E293B',
  },
  mobileTabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  mobileTabText: { color: '#CBD5E1', fontSize: 12, fontWeight: '600' },
  canvas: { flex: 1, backgroundColor: ADMIN_THEME.canvasBg },
  canvasHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: ADMIN_THEME.cardBg,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: ADMIN_THEME.cardBorder,
    gap: 10,
  },
  canvasTitle: { color: ADMIN_THEME.textPrimary, fontSize: 17, fontWeight: '800' },
  canvasSubtitle: { color: ADMIN_THEME.textMuted, fontSize: 11.5, marginTop: 1 },
  desktopRefreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: ADMIN_THEME.accentSoft,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  busyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: ADMIN_THEME.accentSoft,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  bannerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  loginContainer: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  loginCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 22,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 6,
  },
  loginBadge: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 12,
  },
  loginTitle: { fontSize: 20, fontWeight: '900', color: '#0F172A', textAlign: 'center' },
  loginSub: { fontSize: 12, color: '#64748B', textAlign: 'center', marginTop: 4, marginBottom: 16 },
  warnBox: { backgroundColor: '#FEE2E2', padding: 10, borderRadius: 10, marginBottom: 12 },
  fieldLbl: { fontSize: 11.5, fontWeight: '700', color: '#334155', marginBottom: 4, marginTop: 8 },
  loginInput: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  errText: { color: '#DC2626', fontSize: 12, fontWeight: '700', marginTop: 8 },
  loginBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2563EB',
    paddingVertical: 13,
    borderRadius: 12,
    marginTop: 16,
  },
  loginBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  backToAppBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
    paddingVertical: 8,
  },
});

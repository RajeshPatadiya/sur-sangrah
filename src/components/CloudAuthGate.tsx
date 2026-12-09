import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { matchModuleKeyForPathname, MODULE_CATALOG } from '@/config/accessControl';
import { syncEngine } from '@/services/syncEngine';
import { getAppDisplayName, useAppStore } from '@/stores/useAppStore';
import { hasModuleAccess, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';

export function CloudAuthGate({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const pathname = usePathname() || '/';
  const appSettings = useAppStore((s) => s.settings);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const initialized = useAuthStore((s) => s.initialized);
  const cloudConfigured = useAuthStore((s) => s.cloudConfigured);
  const offlineBypass = useAuthStore((s) => s.offlineBypass);
  const user = useAuthStore((s) => s.user);
  const accessPackage = useAuthStore((s) => s.accessPackage);
  const effectivePermissions = useAuthStore((s) => s.effectivePermissions);
  const globalSettings = useAuthStore((s) => s.globalSettings);
  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const logout = useAuthStore((s) => s.logout);
  const enableOfflineSetupBypass = useAuthStore((s) => s.enableOfflineSetupBypass);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (pathname.startsWith('/auth') || pathname.startsWith('/admin-portal')) {
    return <>{children}</>;
  }

  if (!initialized) {
    return (
      <View style={[styles.centerBox, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={{ color: colors.textSecondary, marginTop: 12, fontSize: 13 }}>
          Connecting to Central Cloud...
        </Text>
      </View>
    );
  }

  // If D1 is not bound yet (initial setup) or user chose offline local fallback when cloud is not enforced
  if (!cloudConfigured || offlineBypass) {
    return <>{children}</>;
  }

  const appTitle = globalSettings?.appName || getAppDisplayName(appSettings);
  const allowRegister = globalSettings?.allowSelfRegistration !== false;

  const handleSubmit = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        const session = await login(identifier.trim(), password, 'end_user_app');
        if (session.user.status === 'approved') {
          await syncEngine.runSyncNow().catch(() => undefined);
          bumpRevision();
        }
      } else {
        const session = await register({
          username: username.trim(),
          email: email.trim(),
          displayName: displayName.trim() || username.trim(),
          password,
          notes: notes.trim(),
        });
        if (session.user.status === 'approved') {
          await syncEngine.runSyncNow().catch(() => undefined);
          bumpRevision();
        } else {
          setInfo('Registration submitted! An Administrator must approve your account before login access.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.authScroll}>
            <View style={[styles.authCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.logoBadge, { backgroundColor: `${colors.primary}18` }]}>
                <Ionicons name="musical-notes" size={30} color={colors.primary} />
              </View>
              <Text style={[styles.authTitle, { color: colors.text }]}>{appTitle}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 4 }}>
                Sign in with your Cloud Account to access central settings, packages & data
              </Text>

              {globalSettings?.announcementBanner ? (
                <View style={[styles.noticeBanner, { backgroundColor: `${colors.primary}16`, borderColor: colors.primary }]}>
                  <Ionicons name="megaphone-outline" size={16} color={colors.primary} />
                  <Text style={{ color: colors.text, fontSize: 12, flex: 1 }}>
                    {globalSettings.announcementBanner}
                  </Text>
                </View>
              ) : null}

              {allowRegister ? (
                <View style={[styles.tabRow, { backgroundColor: colors.surfaceMuted }]}>
                  <Pressable
                    onPress={() => {
                      setMode('login');
                      setError(null);
                    }}
                    style={[
                      styles.tabBtn,
                      mode === 'login' ? { backgroundColor: colors.primary } : undefined,
                    ]}
                  >
                    <Text style={{ color: mode === 'login' ? '#FFF' : colors.textSecondary, fontWeight: '700' }}>
                      Sign In
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setMode('register');
                      setError(null);
                    }}
                    style={[
                      styles.tabBtn,
                      mode === 'register' ? { backgroundColor: colors.primary } : undefined,
                    ]}
                  >
                    <Text style={{ color: mode === 'register' ? '#FFF' : colors.textSecondary, fontWeight: '700' }}>
                      Request Access
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {mode === 'login' ? (
                <View style={{ width: '100%', gap: 10 }}>
                  <Text style={[styles.lbl, { color: colors.textSecondary }]}>Username or Email</Text>
                  <TextInput
                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                    value={identifier}
                    onChangeText={setIdentifier}
                    placeholder="username or email@example.com"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    keyboardType="email-address"
                  />
                  <Text style={[styles.lbl, { color: colors.textSecondary }]}>Password</Text>
                  <TextInput
                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Enter password"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry
                  />
                </View>
              ) : (
                <View style={{ width: '100%', gap: 10 }}>
                  <Text style={[styles.lbl, { color: colors.textSecondary }]}>Full Name</Text>
                  <TextInput
                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                    value={displayName}
                    onChangeText={setDisplayName}
                    placeholder="Your display name"
                    placeholderTextColor={colors.textMuted}
                  />
                  <Text style={[styles.lbl, { color: colors.textSecondary }]}>Username</Text>
                  <TextInput
                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                    value={username}
                    onChangeText={setUsername}
                    placeholder="e.g. ankit_bhajan"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                  />
                  <Text style={[styles.lbl, { color: colors.textSecondary }]}>Email Address</Text>
                  <TextInput
                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                    value={email}
                    onChangeText={setEmail}
                    placeholder="name@example.com"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    keyboardType="email-address"
                  />
                  <Text style={[styles.lbl, { color: colors.textSecondary }]}>Password (6+ chars)</Text>
                  <TextInput
                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Create password"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry
                  />
                  <Text style={[styles.lbl, { color: colors.textSecondary }]}>Note for Admin (optional)</Text>
                  <TextInput
                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                    value={notes}
                    onChangeText={setNotes}
                    placeholder="Purpose / group / requested modules"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
              )}

              {error ? <Text style={styles.errorTxt}>{error}</Text> : null}
              {info ? <Text style={[styles.infoTxt, { color: colors.primary }]}>{info}</Text> : null}

              <Pressable
                disabled={busy}
                onPress={handleSubmit}
                style={[styles.primaryBtn, { backgroundColor: colors.primary, opacity: busy ? 0.6 : 1 }]}
              >
                {busy ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.primaryBtnTxt}>
                    {mode === 'login' ? 'Sign In to Central Cloud' : 'Submit Registration Request'}
                  </Text>
                )}
              </Pressable>

              <Pressable onPress={enableOfflineSetupBypass} style={{ marginTop: 12 }}>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  Continue in Offline Local Mode
                </Text>
              </Pressable>

              <Pressable onPress={() => router.push('/admin-portal' as never)} style={{ marginTop: 10 }}>
                <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                  Master Admin Portal →
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // Account Approval Gate
  if (user.status !== 'approved') {
    const isPending = user.status === 'pending';
    return (
      <SafeAreaView style={[styles.centerBox, { backgroundColor: colors.background, padding: 24 }]}>
        <View style={[styles.authCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons
            name={isPending ? 'hourglass-outline' : 'ban-outline'}
            size={44}
            color={isPending ? colors.warning : colors.danger}
          />
          <Text style={[styles.authTitle, { color: colors.text, marginTop: 12 }]}>
            {isPending ? 'Pending Admin Approval' : `Account ${user.status}`}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 6 }}>
            {isPending
              ? `Hello ${user.displayName} (@${user.username}), your account is created and waiting for Admin approval & package assignment.`
              : `Account @${user.username} is currently ${user.status}. Please contact the Administrator.`}
          </Text>
          <Pressable
            disabled={busy}
            onPress={async () => {
              setBusy(true);
              setError(null);
              try {
                await refreshSession();
                await syncEngine.runSyncNow().catch(() => undefined);
                bumpRevision();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Unable to refresh status');
              } finally {
                setBusy(false);
              }
            }}
            style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 18 }]}
          >
            <Text style={styles.primaryBtnTxt}>
              {busy ? 'Checking...' : 'Check Approval Status'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => logout()}
            style={[styles.outlineBtn, { borderColor: colors.border, marginTop: 10 }]}
          >
            <Text style={{ color: colors.text, fontWeight: '700' }}>Sign Out</Text>
          </Pressable>
          {error ? <Text style={styles.errorTxt}>{error}</Text> : null}
        </View>
      </SafeAreaView>
    );
  }

  // Maintenance mode gate (Admins can still access)
  if (globalSettings?.maintenanceMode && user.role !== 'admin') {
    return (
      <SafeAreaView style={[styles.centerBox, { backgroundColor: colors.background, padding: 24 }]}>
        <View style={[styles.authCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="construct-outline" size={44} color={colors.warning} />
          <Text style={[styles.authTitle, { color: colors.text, marginTop: 12 }]}>
            Maintenance in Progress
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 6 }}>
            {globalSettings.announcementBanner ||
              'Central configuration is being updated by Admin. Please check back shortly.'}
          </Text>
          <Pressable
            onPress={() => refreshSession()}
            style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 18 }]}
          >
            <Text style={styles.primaryBtnTxt}>Refresh</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // Admin panel route protection
  if (pathname.startsWith('/admin') && user.role !== 'admin') {
    return (
      <SafeAreaView style={[styles.centerBox, { backgroundColor: colors.background, padding: 24 }]}>
        <View style={[styles.authCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="shield-outline" size={44} color={colors.danger} />
          <Text style={[styles.authTitle, { color: colors.text, marginTop: 10 }]}>Admin Access Only</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 6 }}>
            This section is restricted to Administrator accounts.
          </Text>
          <Pressable
            onPress={() => router.replace('/')}
            style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 16 }]}
          >
            <Text style={styles.primaryBtnTxt}>Back to Home</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // Package Module Route Guard
  const moduleKey = matchModuleKeyForPathname(pathname);
  if (moduleKey && !hasModuleAccess(user, effectivePermissions, moduleKey)) {
    const modMeta = MODULE_CATALOG.find((m) => m.key === moduleKey);
    return (
      <SafeAreaView style={[styles.centerBox, { backgroundColor: colors.background, padding: 24 }]}>
        <View style={[styles.authCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.warning} />
          <Text style={[styles.authTitle, { color: colors.text, marginTop: 10 }]}>
            Module Restricted
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 6 }}>
            &ldquo;{modMeta?.label || moduleKey}&rdquo; is not included in your assigned package (
            {accessPackage?.name || 'No Package'}). Contact Admin to upgrade your access package.
          </Text>
          <Pressable
            onPress={() => router.replace('/')}
            style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 16 }]}
          >
            <Text style={styles.primaryBtnTxt}>Return to Home</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  authScroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 18 },
  authCard: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
  },
  logoBadge: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  authTitle: { fontSize: 22, fontWeight: '800', textAlign: 'center' },
  noticeBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 12,
  },
  tabRow: {
    width: '100%',
    flexDirection: 'row',
    borderRadius: 10,
    padding: 4,
    marginTop: 14,
    marginBottom: 12,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  lbl: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  input: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  primaryBtn: {
    width: '100%',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 14,
  },
  primaryBtnTxt: { color: '#FFF', fontWeight: '800', fontSize: 14 },
  outlineBtn: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: 'center',
  },
  errorTxt: { color: '#DC2626', fontSize: 12, marginTop: 10, textAlign: 'center', fontWeight: '600' },
  infoTxt: { fontSize: 12, marginTop: 10, textAlign: 'center', fontWeight: '600' },
});

import React, { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { MODULE_CATALOG } from '@/config/accessControl';
import { DEFAULT_CLOUD_BASE_URL } from '@/config/appConfig';
import { DEFAULT_REMOTE_DB_CONFIG, settingsRepo } from '@/db/repositories/settingsRepo';
import { syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { hasModuleAccess, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { RemoteDatabaseConfig } from '@/types/models';
import { safeJsonParse } from '@/utils/format';

export default function CloudAccountScreen() {
  const { colors } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const cloudConfigured = useAuthStore((s) => s.cloudConfigured);
  const cloudReachable = useAuthStore((s) => s.cloudReachable);
  const user = useAuthStore((s) => s.user);
  const accessPackage = useAuthStore((s) => s.accessPackage);
  const effectivePermissions = useAuthStore((s) => s.effectivePermissions);
  const globalSettings = useAuthStore((s) => s.globalSettings);
  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const logout = useAuthStore((s) => s.logout);
  const initializeAuth = useAuthStore((s) => s.initializeAuth);

  const parsedRemote = safeJsonParse<RemoteDatabaseConfig>(
    settings?.remoteDbConfigJson,
    DEFAULT_REMOTE_DB_CONFIG
  );
  const [cloudUrl, setCloudUrl] = useState(parsedRemote.centralCloudUrl || DEFAULT_CLOUD_BASE_URL);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const saveUrl = async () => {
    const nextCfg: RemoteDatabaseConfig = { ...parsedRemote, centralCloudUrl: cloudUrl.trim() };
    await settingsRepo.updateSettings({ remoteDbConfigJson: JSON.stringify(nextCfg) });
    await refreshSettings();
    await initializeAuth();
    setStatusMsg('Central Cloud URL saved & checked.');
  };

  const handleAuth = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      if (mode === 'login') {
        const s = await login(identifier.trim(), password, 'end_user_app');
        if (s.user.status === 'approved') {
          await syncEngine.runSyncNow().catch(() => undefined);
          bumpRevision();
        }
        setStatusMsg(`Signed in as @${s.user.username} (${s.user.status}).`);
      } else {
        const s = await register({
          username: username.trim(),
          email: email.trim(),
          displayName: displayName.trim() || username.trim(),
          password,
        });
        setStatusMsg(
          s.user.status === 'approved'
            ? `Registered & approved as @${s.user.username}.`
            : 'Registered! Awaiting Admin approval.'
        );
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader title="Cloud Account & Access" subtitle="Central database, login & package" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <Card>
          <Text style={[styles.head, { color: colors.primary }]}>CENTRAL CLOUD CONNECTION</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
            Cloud API: {cloudReachable ? 'Online' : 'Offline'} • Cloudflare D1:{' '}
            {cloudConfigured ? 'Connected' : 'Not Bound Yet'}
          </Text>
          <TextInput
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 8 }]}
            value={cloudUrl}
            onChangeText={setCloudUrl}
            placeholder="https://sur-sangrah.patadiya-rajesh2013.workers.dev"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
          />
          <PrimaryButton title="Save & Reconnect Cloud" icon="cloud-done-outline" onPress={saveUrl} style={{ marginTop: 10 }} />
        </Card>

        {user ? (
          <>
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={[styles.badge, { backgroundColor: `${colors.primary}20` }]}>
                  <Ionicons
                    name={user.role === 'admin' ? 'shield-checkmark' : 'person'}
                    size={24}
                    color={colors.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>
                    {user.displayName} (@{user.username})
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                    {user.email} • Role: {user.role.toUpperCase()} • Status: {user.status.toUpperCase()}
                  </Text>
                  <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700', marginTop: 2 }}>
                    Package: {user.role === 'admin' ? 'Administrator (Full Access)' : accessPackage?.name || 'Unassigned'}
                  </Text>
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                <PrimaryButton
                  title="Refresh & Sync"
                  icon="sync"
                  onPress={async () => {
                    setBusy(true);
                    try {
                      await refreshSession();
                      await syncEngine.runSyncNow().catch(() => undefined);
                      bumpRevision();
                      setStatusMsg('Synced settings, package permissions & central records.');
                    } catch (err) {
                      setStatusMsg(err instanceof Error ? err.message : 'Sync failed');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  style={{ flex: 1 }}
                />
                <PrimaryButton
                  title="Sign Out"
                  variant="danger"
                  onPress={async () => {
                    await logout();
                    Alert.alert('Signed Out', 'You have been signed out from Central Cloud.');
                  }}
                  style={{ flex: 1 }}
                />
              </View>

              {user.role === 'admin' ? (
                <PrimaryButton
                  title="Open Admin Control Panel"
                  icon="shield"
                  variant="outline"
                  onPress={() => router.push('/admin' as never)}
                  style={{ marginTop: 10 }}
                />
              ) : null}
            </Card>

            <SectionTitle title="Your Package Access Permissions" />
            <Card>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 8 }}>
                Create/Edit: {effectivePermissions.capabilities.canCreateEdit ? 'Yes' : 'No'} • Delete:{' '}
                {effectivePermissions.capabilities.canDelete ? 'Yes' : 'No'} • Export:{' '}
                {effectivePermissions.capabilities.canExport ? 'Yes' : 'No'}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {MODULE_CATALOG.map((m) => {
                  const ok = hasModuleAccess(user, effectivePermissions, m.key);
                  return (
                    <View
                      key={m.key}
                      style={[
                        styles.permChip,
                        {
                          backgroundColor: ok ? `${colors.success}18` : `${colors.danger}12`,
                          borderColor: ok ? colors.success : colors.border,
                        },
                      ]}
                    >
                      <Text style={{ color: ok ? colors.success : colors.textMuted, fontSize: 11, fontWeight: '700' }}>
                        {ok ? '✓ ' : '✕ '}
                        {m.label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </Card>
          </>
        ) : (
          <Card>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              <Chip label="Sign In" selected={mode === 'login'} onPress={() => setMode('login')} />
              {globalSettings?.allowSelfRegistration !== false ? (
                <Chip label="Request Access" selected={mode === 'register'} onPress={() => setMode('register')} />
              ) : null}
            </View>
            {mode === 'login' ? (
              <>
                <TextInput
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                  value={identifier}
                  onChangeText={setIdentifier}
                  placeholder="Username or Email"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                />
                <TextInput
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 8 }]}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Password"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry
                />
              </>
            ) : (
              <>
                <TextInput
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Display Name"
                  placeholderTextColor={colors.textMuted}
                />
                <TextInput
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 8 }]}
                  value={username}
                  onChangeText={setUsername}
                  placeholder="Username"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                />
                <TextInput
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 8 }]}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="Email"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                />
                <TextInput
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 8 }]}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Password"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry
                />
              </>
            )}
            <PrimaryButton
              title={busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Register'}
              onPress={handleAuth}
              disabled={busy}
              style={{ marginTop: 12 }}
            />
          </Card>
        )}

        {busy ? <ActivityIndicator style={{ marginTop: 10 }} color={colors.primary} /> : null}
        {statusMsg ? (
          <Text style={{ color: colors.primary, fontSize: 12, textAlign: 'center', marginTop: 8, fontWeight: '600' }}>
            {statusMsg}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  head: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  badge: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  permChip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
});

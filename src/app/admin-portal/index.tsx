import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import AdminControlPanelScreen from '@/app/admin';
import { PrimaryButton } from '@/components/ui';
import { useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Dedicated Master Admin Portal route (`/admin-portal`) hosted on the same domain,
 * independent from the end-user login flow. Always allows Administrator sign-in
 * regardless of `allowAdminSelfLogin`, and grants seamless switching to the end-user studio.
 */
export default function MasterAdminPortalRoute() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const login = useAuthStore((s) => s.login);
  const logout = useAuthStore((s) => s.logout);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user?.role === 'admin' && user.status === 'approved') {
    return (
      <View style={{ flex: 1 }}>
        <AdminControlPanelScreen />
        <Pressable
          onPress={() => router.replace('/(tabs)' as never)}
          style={[styles.switchPill, { backgroundColor: colors.indigo }]}
        >
          <Ionicons name="musical-notes" size={14} color="#FCD34D" />
          <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>End-User App</Text>
        </Pressable>
      </View>
    );
  }

  const handlePortalLogin = async () => {
    setError(null);
    setBusy(true);
    try {
      const session = await login(identifier.trim(), password, 'admin_portal');
      if (session.user.role !== 'admin') {
        await logout();
        setError('This portal is restricted to Master Administrators only.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin portal sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#09071B' }}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.badge}>
            <Ionicons name="shield-checkmark" size={30} color="#FCD34D" />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>Sur Sangrah Master Admin Portal</Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>
            Separate domain route (`/admin-portal`) for centralized configuration, Access Packages, RBAC overrides, Raag/Prahar management, and Taal Kit curation.
          </Text>

          {user && user.role !== 'admin' ? (
            <View style={{ width: '100%', gap: 10, marginTop: 14 }}>
              <Text style={{ color: colors.warning, fontSize: 13, textAlign: 'center', fontWeight: '700' }}>
                Currently signed in as standard user @{user.username}. Sign out to enter with an Admin account.
              </Text>
              <PrimaryButton title="Sign Out Standard User" variant="danger" onPress={() => void logout()} />
            </View>
          ) : (
            <View style={{ width: '100%', gap: 10, marginTop: 14 }}>
              <Text style={[styles.lbl, { color: colors.textSecondary }]}>Admin Username or Email</Text>
              <TextInput
                value={identifier}
                onChangeText={setIdentifier}
                placeholder="Admin username or email"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
              />
              <Text style={[styles.lbl, { color: colors.textSecondary }]}>Admin Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Enter password"
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
              />
              {error ? <Text style={{ color: colors.danger, fontSize: 12, textAlign: 'center' }}>{error}</Text> : null}
              <Pressable
                disabled={busy}
                onPress={handlePortalLogin}
                style={[styles.loginBtn, { backgroundColor: colors.indigo, opacity: busy ? 0.65 : 1 }]}
              >
                {busy ? (
                  <ActivityIndicator color="#FCD34D" />
                ) : (
                  <Text style={{ color: '#FCD34D', fontWeight: '800', fontSize: 15 }}>
                    Sign In to Master Admin Portal
                  </Text>
                )}
              </Pressable>
            </View>
          )}

          <Pressable onPress={() => router.replace('/(tabs)' as never)} style={{ marginTop: 14 }}>
            <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
              ← Return to End-User App
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  card: { maxWidth: 440, width: '100%', alignSelf: 'center', borderRadius: 20, borderWidth: 1, padding: 22, alignItems: 'center' },
  badge: { width: 64, height: 64, borderRadius: 20, backgroundColor: '#1E1B4B', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  title: { fontSize: 20, fontWeight: '800', textAlign: 'center' },
  sub: { fontSize: 12, textAlign: 'center', marginTop: 6, lineHeight: 18 },
  lbl: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  loginBtn: { height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  switchPill: {
    position: 'absolute',
    bottom: 18,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    elevation: 4,
  },
});

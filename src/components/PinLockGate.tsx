import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import { computeChecksum } from '@/utils/id';
import { getSecureItem, setSecureItem } from '@/utils/secureStorage';
import { PrimaryButton } from './ui';

export const APP_PIN_SECURE_KEY = 'sur_sangrah_app_pin_hash';

export async function setAppPin(pin: string): Promise<void> {
  const hash = await computeChecksum(`sur-sangrah-pin:${pin}`);
  await setSecureItem(APP_PIN_SECURE_KEY, hash, 'local');
}

export async function verifyAppPin(pin: string): Promise<boolean> {
  const stored = await getSecureItem(APP_PIN_SECURE_KEY, 'local');
  if (!stored) return true;
  const candidate = await computeChecksum(`sur-sangrah-pin:${pin}`);
  return candidate === stored;
}

export function PinLockGate({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const isLocked = useAppStore((s) => s.isLocked);
  const settings = useAppStore((s) => s.settings);
  const unlockApp = useAppStore((s) => s.unlockApp);

  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  if (!isLocked) return <>{children}</>;

  const handleUnlockPin = async () => {
    const ok = await verifyAppPin(pin.trim());
    if (ok) {
      setPin('');
      setError('');
      unlockApp();
    } else {
      setError('Incorrect PIN. Please try again.');
    }
  };

  const handleBiometric = async () => {
    if (Platform.OS === 'web') {
      setError('Biometric authentication is unavailable on web.');
      return;
    }
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      if (!hasHardware) {
        setError('Biometric hardware is unavailable on this device.');
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Sur Sangrah',
      });
      if (res.success) {
        unlockApp();
      }
    } catch {
      setError('Biometric authentication failed.');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.badge, { backgroundColor: colors.indigo }]}>
        <Ionicons name="lock-closed" size={34} color={colors.gold} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{settings?.appName || 'Sur Sangrah'} Locked</Text>
      <Text style={{ color: colors.textSecondary, marginBottom: 16 }}>Enter your PIN or use biometrics</Text>
      <TextInput
        value={pin}
        onChangeText={setPin}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={8}
        placeholder="Enter PIN"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
      />
      {error ? <Text style={{ color: colors.danger, marginBottom: 10 }}>{error}</Text> : null}
      <View style={{ width: '100%', maxWidth: 280, gap: 10 }}>
        <PrimaryButton title="Unlock with PIN" icon="key" onPress={handleUnlockPin} />
        {settings?.biometricEnabled ? (
          <PrimaryButton title="Use Biometrics" icon="finger-print" variant="outline" onPress={handleBiometric} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  badge: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  title: { fontSize: 22, fontWeight: '800', marginBottom: 4 },
  input: {
    width: '100%',
    maxWidth: 280,
    borderWidth: 1,
    borderRadius: 12,
    padding: 13,
    fontSize: 18,
    textAlign: 'center',
    letterSpacing: 6,
    marginBottom: 12,
  },
});

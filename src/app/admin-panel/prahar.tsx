import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { raagRepo } from '@/db/repositories/raagRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { useAppStore } from '@/stores/useAppStore';
import type { Prahar } from '@/types/models';

export default function AdminPraharTimetableScreen() {
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [timezone, setTimezone] = useState(settings?.timezone || 'Asia/Kolkata');
  const [timeFormat, setTimeFormat] = useState<'12h' | '24h'>(
    settings?.timeFormat === '24h' ? '24h' : '12h'
  );
  const [prahars, setPrahars] = useState<Prahar[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = async () => {
    setPrahars(await raagRepo.listPrahars());
  };

  useEffect(() => {
    void Promise.resolve().then(load);
  }, []);

  const handleSaveClockSettings = async () => {
    await settingsRepo.updateSettings({
      timezone: timezone.trim() || 'Asia/Kolkata',
      timeFormat,
    });
    await refreshSettings();
    Alert.alert('Saved', `Prahar Timezone (${timezone}) & Format (${timeFormat.toUpperCase()}) saved.`);
  };

  const handleSavePrahar = async (p: Prahar) => {
    setSavingId(p.id);
    try {
      await raagRepo.updatePraharSchedule(p.id, {
        name: p.name,
        startTime24: p.startTime24,
        endTime24: p.endTime24,
      });
      bumpRevision();
      Alert.alert('Prahar Saved', `${p.name} timetable synced.`);
    } finally {
      setSavingId(null);
    }
  };

  const patchLocal = (id: string, patch: Partial<Prahar>) => {
    setPrahars((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  return (
    <AdminDashboardShell
      activeKey="prahar"
      title="Raag & 8-Prahar Timetable"
      subtitle="Master Timezone (Asia/Kolkata), Clock Format (12h/24h) & 8-Prahar Time Slots"
      onRefresh={load}
    >
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Text style={styles.sectionTitle}>Timezone & App Clock Display</Text>
          <Pressable onPress={() => router.push('/raag/timetable')} style={styles.hdrBtn}>
            <Ionicons name="eye-outline" size={15} color={ADMIN_THEME.accent} />
            <Text style={{ color: ADMIN_THEME.accent, fontWeight: '700', fontSize: 11.5 }}>Preview App View</Text>
          </Pressable>
        </View>
        <Text style={styles.lbl}>Default Prahar Timezone (IANA)</Text>
        <TextInput
          value={timezone}
          onChangeText={setTimezone}
          placeholder="Asia/Kolkata"
          style={styles.input}
        />
        <Text style={styles.lbl}>Global Time Display Format</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          {(['12h', '24h'] as const).map((fmt) => (
            <Pressable
              key={fmt}
              onPress={() => setTimeFormat(fmt)}
              style={[styles.chip, timeFormat === fmt && styles.chipActive]}
            >
              <Text style={[styles.chipText, timeFormat === fmt && { color: '#FFF' }]}>
                {fmt === '12h' ? '12-Hour (AM / PM)' : '24-Hour (HH:MM)'}
              </Text>
            </Pressable>
          ))}
        </View>
        <Pressable onPress={() => void handleSaveClockSettings()} style={[styles.primaryBtn, { marginTop: 12 }]}>
          <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 13 }}>Save Clock & Timezone</Text>
        </Pressable>
      </View>

      {prahars.map((p) => (
        <View key={p.id} style={styles.card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.sectionTitle}>
              Prahar #{p.indexNumber}: {p.gujaratiName || p.name}
            </Text>
            <Pressable
              onPress={() => void handleSavePrahar(p)}
              disabled={savingId === p.id}
              style={styles.saveSmallBtn}
            >
              <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 11 }}>
                {savingId === p.id ? 'Saving...' : 'Save Slot'}
              </Text>
            </Pressable>
          </View>
          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Text style={styles.lbl}>English Name</Text>
              <TextInput value={p.name} onChangeText={(v) => patchLocal(p.id, { name: v })} style={styles.input} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.lbl}>Gujarati Name</Text>
              <TextInput
                value={p.gujaratiName}
                onChangeText={(v) => patchLocal(p.id, { gujaratiName: v })}
                style={styles.input}
              />
            </View>
          </View>
          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Text style={styles.lbl}>Start (24h HH:mm)</Text>
              <TextInput
                value={p.startTime24}
                onChangeText={(v) => patchLocal(p.id, { startTime24: v })}
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.lbl}>End (24h HH:mm)</Text>
              <TextInput
                value={p.endTime24}
                onChangeText={(v) => patchLocal(p.id, { endTime24: v })}
                style={styles.input}
              />
            </View>
          </View>
        </View>
      ))}
    </AdminDashboardShell>
  );
}

const styles = StyleSheet.create({
  hdrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: ADMIN_THEME.accentSoft,
  },
  card: {
    backgroundColor: ADMIN_THEME.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    padding: 14,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: ADMIN_THEME.textPrimary },
  lbl: { fontSize: 11, fontWeight: '700', color: ADMIN_THEME.textSecondary, marginTop: 8 },
  input: {
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: ADMIN_THEME.textPrimary,
    marginTop: 4,
  },
  row2: { flexDirection: 'row', gap: 10, marginTop: 4 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ADMIN_THEME.cardBorder,
    backgroundColor: '#F8FAFC',
  },
  chipActive: { backgroundColor: ADMIN_THEME.accent, borderColor: ADMIN_THEME.accent },
  chipText: { fontSize: 12, fontWeight: '700', color: ADMIN_THEME.textSecondary },
  primaryBtn: {
    backgroundColor: ADMIN_THEME.accent,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveSmallBtn: {
    backgroundColor: ADMIN_THEME.accent,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
});

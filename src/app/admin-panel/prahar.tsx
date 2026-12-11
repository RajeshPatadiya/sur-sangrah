import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ADMIN_THEME, AdminDashboardShell } from '@/components/admin/AdminDashboardShell';
import { Chip, PrimaryButton } from '@/components/ui';
import { raagRepo } from '@/db/repositories/raagRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { getPraharDetailMeta } from '@/services/praharEngine';
import { useAppStore } from '@/stores/useAppStore';
import type { Prahar } from '@/types/models';
import { showNotice } from '@/utils/confirmDialog';

export default function AdminPraharTimetableScreen() {
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [timezone, setTimezone] = useState(settings?.timezone || 'Asia/Kolkata');
  const [timeFormat, setTimeFormat] = useState<'12h' | '24h'>(
    settings?.timeFormat === '24h' ? '24h' : '12h'
  );
  const [prahars, setPrahars] = useState<Prahar[]>([]);
  const [raagCounts, setRaagCounts] = useState<Record<string, number>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [prList, raagList, localSettings] = await Promise.all([
        raagRepo.listPrahars(),
        raagRepo.listRaags(),
        settingsRepo.getSettings().catch(() => null),
      ]);
      setPrahars(Array.isArray(prList) ? prList : []);
      const counts: Record<string, number> = {};
      for (const r of raagList || []) {
        if (r.praharId) counts[r.praharId] = (counts[r.praharId] || 0) + 1;
      }
      setRaagCounts(counts);
      if (localSettings) {
        setTimezone(localSettings.timezone || 'Asia/Kolkata');
        setTimeFormat(localSettings.timeFormat === '24h' ? '24h' : '12h');
      }
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to load Prahar timetable.');
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const handleSaveClockSettings = async () => {
    setBusyMsg('Saving Timezone & Global Clock Display...');
    try {
      const tz = timezone.trim() || 'Asia/Kolkata';
      await settingsRepo.updateSettings({
        timezone: tz,
        timeFormat,
      });
      await refreshSettings();
      bumpRevision();
      setBanner(`Prahar Timezone (${tz}) & Format (${timeFormat.toUpperCase()}) saved.`);
    } catch (err) {
      showNotice('Save Error', err instanceof Error ? err.message : 'Unable to save clock settings.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSavePrahar = async (p: Prahar) => {
    setSavingId(p.id);
    try {
      await raagRepo.updatePraharSchedule(p.id, {
        name: p.name,
        startTime24: p.startTime24,
        endTime24: p.endTime24,
        description: p.description,
      });
      bumpRevision();
      setBanner(`Updated "${p.name}" (${p.startTime24}–${p.endTime24}).`);
    } catch (err) {
      showNotice('Save Failed', err instanceof Error ? err.message : 'Unable to save Prahar slot.');
    } finally {
      setSavingId(null);
    }
  };

  const patchLocal = (id: string, patch: Partial<Prahar>) => {
    setPrahars((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const dayCount = prahars.filter((p) => getPraharDetailMeta(p, timeFormat).periodType === 'day').length;
  const nightCount = prahars.length - dayCount;

  return (
    <AdminDashboardShell
      activeKey="prahar"
      title="Raag & 8-Prahar Timetable"
      subtitle={`${dayCount} Day Prahars • ${nightCount} Night Prahars • ${timezone}`}
      onRefresh={load}
      busyMsg={busyMsg}
      statusBanner={banner}
    >
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Text style={styles.sectionTitle}>Timezone & App Clock Display</Text>
          <Pressable onPress={() => router.push('/raag/timetable' as never)} style={styles.hdrBtn}>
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
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
          <Chip label="12-Hour (AM / PM)" selected={timeFormat === '12h'} onPress={() => setTimeFormat('12h')} />
          <Chip label="24-Hour (00:00)" selected={timeFormat === '24h'} onPress={() => setTimeFormat('24h')} />
        </View>
        <View style={{ marginTop: 12 }}>
          <PrimaryButton title="Save Clock & Timezone" icon="time-outline" onPress={handleSaveClockSettings} />
        </View>
      </View>

      {prahars.map((p) => {
        const meta = getPraharDetailMeta(p, timeFormat);
        const isDay = meta.periodType === 'day';
        const raagCount = raagCounts[p.id] ?? 0;

        return (
          <View key={p.id} style={styles.card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>
                  Prahar #{p.indexNumber}: {p.gujaratiName || p.name}
                </Text>
                <Text style={{ color: ADMIN_THEME.textSecondary, fontSize: 12, marginTop: 2 }}>
                  {p.name} {p.timeOfDayLabel ? `• ${p.timeOfDayLabel}` : ''}
                </Text>
              </View>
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

            {/* Detailed Day / Night, Window & Duration Badges */}
            <View style={styles.metaBadgeRow}>
              <View
                style={[
                  styles.periodBadge,
                  { backgroundColor: isDay ? '#FEF3C7' : '#E0E7FF', borderColor: isDay ? '#F59E0B' : '#6366F1' },
                ]}
              >
                <Ionicons
                  name={isDay ? 'sunny' : 'moon'}
                  size={13}
                  color={isDay ? '#B45309' : '#3730A3'}
                />
                <Text style={{ color: isDay ? '#92400E' : '#312E81', fontSize: 11, fontWeight: '800' }}>
                  {meta.periodLabel}
                </Text>
              </View>

              <View style={styles.durationBadge}>
                <Ionicons name="time-outline" size={13} color={ADMIN_THEME.accent} />
                <Text style={{ color: ADMIN_THEME.accent, fontSize: 11, fontWeight: '800' }}>
                  {meta.formattedWindow} ({meta.durationLabel})
                </Text>
              </View>

              <View style={styles.raagBadge}>
                <Ionicons name="musical-notes-outline" size={12} color={ADMIN_THEME.emerald} />
                <Text style={{ color: ADMIN_THEME.emerald, fontSize: 11, fontWeight: '800' }}>
                  {raagCount} Raags
                </Text>
              </View>
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={styles.lbl}>English Name</Text>
                <TextInput
                  value={p.name || ''}
                  onChangeText={(v) => patchLocal(p.id, { name: v })}
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.lbl}>Gujarati Name</Text>
                <TextInput
                  value={p.gujaratiName || ''}
                  onChangeText={(v) => patchLocal(p.id, { gujaratiName: v })}
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={styles.lbl}>Start (24h HH:mm)</Text>
                <TextInput
                  value={p.startTime24 || ''}
                  onChangeText={(v) => patchLocal(p.id, { startTime24: v })}
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.lbl}>End (24h HH:mm)</Text>
                <TextInput
                  value={p.endTime24 || ''}
                  onChangeText={(v) => patchLocal(p.id, { endTime24: v })}
                  style={styles.input}
                />
              </View>
            </View>

            <Text style={styles.lbl}>Singing Mood & Recommended Raags Summary</Text>
            <TextInput
              value={p.description || ''}
              onChangeText={(v) => patchLocal(p.id, { description: v })}
              placeholder="Time mood and ideal raags..."
              style={styles.input}
            />
          </View>
        );
      })}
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
  metaBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
    marginBottom: 4,
  },
  periodBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  durationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: ADMIN_THEME.accentSoft,
  },
  raagBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#ECFDF5',
  },
  row2: { flexDirection: 'row', gap: 10, marginTop: 4 },
  saveSmallBtn: {
    backgroundColor: ADMIN_THEME.accent,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
});

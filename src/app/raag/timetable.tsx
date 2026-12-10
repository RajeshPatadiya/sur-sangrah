import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader, Card, Chip, PrimaryButton } from '@/components/ui';
import { raagRepo } from '@/db/repositories/raagRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Prahar } from '@/types/models';
import { showNotice } from '@/utils/confirmDialog';
import { formatClockRange } from '@/utils/format';

const TIMEZONES = ['Asia/Kolkata', 'America/New_York', 'Europe/London', 'Asia/Dubai', 'Australia/Sydney'];

export default function PraharTimetableScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [prahars, setPrahars] = useState<Prahar[]>([]);
  const [timezone, setTimezone] = useState(settings?.timezone || 'Asia/Kolkata');
  const [timeFormat, setTimeFormat] = useState<'12h' | '24h'>(settings?.timeFormat === '24h' ? '24h' : '12h');

  useEffect(() => {
    raagRepo.listPrahars().then(setPrahars);
  }, []);

  const updateRow = (index: number, field: 'startTime24' | 'endTime24', value: string) => {
    setPrahars((prev) => prev.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
  };

  const handleTimeFormatChange = async (mode: '12h' | '24h') => {
    setTimeFormat(mode);
    await settingsRepo.updateSettings({ timeFormat: mode });
    await refreshSettings();
    bumpRevision();
  };

  const handleSaveAll = async () => {
    await settingsRepo.updateSettings({ timezone, timeFormat });
    for (const p of prahars) {
      await raagRepo.updatePraharSchedule(p.id, {
        startTime24: p.startTime24,
        endTime24: p.endTime24,
      });
    }
    await refreshSettings();
    bumpRevision();
    showNotice('Saved', 'Prahar timetable, timezone, and global time format updated across the app.');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader title="Prahar Timetable" subtitle="Global Clock Format & 8-Prahar Schedule" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Card>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15, marginBottom: 6 }}>
            Global App Time Format (Whole App)
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            <Chip
              label="12-Hour (AM / PM)"
              selected={timeFormat === '12h'}
              onPress={() => handleTimeFormatChange('12h')}
            />
            <Chip
              label="24-Hour (00:00)"
              selected={timeFormat === '24h'}
              onPress={() => handleTimeFormatChange('24h')}
            />
          </View>

          <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 8 }}>Local Timezone</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {TIMEZONES.map((tz) => (
              <Chip key={tz} label={tz} selected={timezone === tz} onPress={() => setTimezone(tz)} />
            ))}
          </ScrollView>
          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 8 }}>
            Applies globally to Prahar cards, AI Picks, Event Calendar, and Timetable. Edit schedule slots in HH:MM below.
          </Text>
        </Card>

        {prahars.map((p, idx) => (
          <Card key={p.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontFamily: gujaratiFontBold, flex: 1 }}>
                {p.indexNumber}. {p.gujaratiName}
              </Text>
              <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '800' }}>
                {formatClockRange(p.startTime24, p.endTime24, timeFormat)}
              </Text>
            </View>
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 8 }}>{p.name}</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>Start (HH:MM 24h)</Text>
                <TextInput
                  value={p.startTime24}
                  onChangeText={(v) => updateRow(idx, 'startTime24', v)}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>End (HH:MM 24h)</Text>
                <TextInput
                  value={p.endTime24}
                  onChangeText={(v) => updateRow(idx, 'endTime24', v)}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                />
              </View>
            </View>
          </Card>
        ))}

        <PrimaryButton title="Save Timetable & Global Time Settings" icon="checkmark" onPress={handleSaveAll} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 10, padding: 9, fontSize: 14, marginTop: 4 },
});

import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { riyazRepo } from '@/db/repositories/riyazRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import {
  CHROMATIC_PITCHES,
  computeSaFrequencyHz,
  formatPitchBanner,
  tanpuraEngine,
  type TanpuraPattern,
  type TanpuraTimbre,
} from '@/services/tanpuraSynth';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { TanpuraPreset } from '@/types/models';

export default function TanpuraScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);

  const initialIdx = Math.max(
    0,
    CHROMATIC_PITCHES.findIndex((p) => p.western === (settings?.defaultSaNote || 'C'))
  );

  const [saIndex, setSaIndex] = useState(initialIdx);
  const [octave, setOctave] = useState(3);
  const [fineCents, setFineCents] = useState(0);
  const [pattern, setPattern] = useState<TanpuraPattern>('Sa-Pa');
  const [timbre, setTimbre] = useState<TanpuraTimbre>('classical_warm');
  const [volume, setVolume] = useState(settings?.defaultVolume ?? 0.85);
  const [playing, setPlaying] = useState(tanpuraEngine.isPlaying());
  const [presets, setPresets] = useState<TanpuraPreset[]>([]);
  const [presetName, setPresetName] = useState('');

  useEffect(() => {
    riyazRepo.listTanpuraPresets().then(setPresets);
  }, []);

  const currentHz = computeSaFrequencyHz(saIndex, octave, fineCents);
  const pitchBanner = formatPitchBanner(saIndex);

  const applyAndPlay = async (
    nextIdx = saIndex,
    nextOct = octave,
    nextCents = fineCents,
    nextPat = pattern,
    nextTimbre = timbre,
    nextVol = volume
  ) => {
    const pitchInfo = CHROMATIC_PITCHES[nextIdx];
    await settingsRepo.updateSettings({
      defaultSaNote: pitchInfo.western,
      defaultScale: `${pitchInfo.gujaratiLabel} (${pitchInfo.western})`,
      defaultTanpuraPitchHz: computeSaFrequencyHz(nextIdx, nextOct, nextCents),
    });
    await refreshSettings();

    if (playing) {
      await tanpuraEngine.start({
        saNoteIndex: nextIdx,
        octave: nextOct,
        fineCents: nextCents,
        pattern: nextPat,
        timbre: nextTimbre,
        volume: nextVol,
      });
    }
  };

  const togglePlay = async () => {
    if (playing) {
      tanpuraEngine.stop();
      setPlaying(false);
    } else {
      await tanpuraEngine.start({
        saNoteIndex: saIndex,
        octave,
        fineCents,
        pattern,
        timbre,
        volume,
      });
      setPlaying(true);
    }
  };

  const applyPreset = async (p: TanpuraPreset) => {
    setSaIndex(p.saNoteIndex);
    setOctave(p.octave);
    setFineCents(p.fineCents);
    setPattern(p.pattern);
    setTimbre(p.timbre);
    setVolume(p.volume);
    if (playing) {
      await tanpuraEngine.start({
        saNoteIndex: p.saNoteIndex,
        octave: p.octave,
        fineCents: p.fineCents,
        pattern: p.pattern,
        timbre: p.timbre,
        volume: p.volume,
      });
    }
  };

  const handleSavePreset = async () => {
    const name = presetName.trim() || `${pitchBanner} (${pattern})`;
    await riyazRepo.saveTanpuraPreset({
      name,
      saNoteIndex: saIndex,
      octave,
      fineCents,
      pattern,
      timbre,
      volume,
      genderPreset: 'custom',
    });
    setPresetName('');
    setPresets(await riyazRepo.listTanpuraPresets());
    Alert.alert('Preset Saved', `"${name}" saved for quick Riyaz recall.`);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader title="Tanpura Drone" subtitle="Synthesized Continuous Jawari Sound" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {/* Prominent Pitch Display */}
        <LinearGradient colors={['#1E1B4B', '#7C2D12']} style={styles.hero}>
          <Text style={styles.heroLabel}>ACTIVE SHRUTI / SA</Text>
          <Text style={[styles.heroPitch, { fontFamily: gujaratiFontBold }]}>{pitchBanner}</Text>
          <Text style={styles.heroSub}>
            {currentHz} Hz • Octave {octave} • {fineCents >= 0 ? `+${fineCents}` : fineCents} cents • {pattern}
          </Text>

          <Pressable
            onPress={togglePlay}
            style={[styles.playBtn, { backgroundColor: playing ? '#DC2626' : '#F59E0B' }]}
          >
            <Ionicons name={playing ? 'pause' : 'play'} size={28} color={playing ? '#FFFFFF' : '#1E1B4B'} />
            <Text style={[styles.playBtnText, { color: playing ? '#FFFFFF' : '#1E1B4B' }]}>
              {playing ? 'STOP TANPURA' : 'START TANPURA'}
            </Text>
          </Pressable>
        </LinearGradient>

        {/* 12 Chromatic Pitches */}
        <SectionTitle title="Select Sa (12 Chromatic Notes)" />
        <View style={styles.pitchGrid}>
          {CHROMATIC_PITCHES.map((p) => {
            const active = p.index === saIndex;
            return (
              <Pressable
                key={p.western}
                onPress={() => {
                  setSaIndex(p.index);
                  applyAndPlay(p.index);
                }}
                style={[
                  styles.pitchTile,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={{ color: active ? '#FFFFFF' : colors.text, fontWeight: '800', fontSize: 16 }}>
                  {p.western}
                </Text>
                <Text style={{ color: active ? '#FEF3C7' : colors.textSecondary, fontSize: 11, fontFamily: gujaratiFontBold }}>
                  {p.gujaratiLabel}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Fine Pitch, Octave, Pattern, Timbre */}
        <Card style={{ marginTop: 12 }}>
          <Text style={[styles.ctrlHeading, { color: colors.text }]}>Drone Pattern</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
            {(['Sa-Pa', 'Sa-Ma', 'Sa-Ni', 'Pa-Sa-Sa-Sa'] as TanpuraPattern[]).map((pat) => (
              <Chip
                key={pat}
                label={pat}
                selected={pattern === pat}
                onPress={() => {
                  setPattern(pat);
                  applyAndPlay(saIndex, octave, fineCents, pat);
                }}
              />
            ))}
          </ScrollView>

          <Text style={[styles.ctrlHeading, { color: colors.text, marginTop: 14 }]}>Sound Timbre Preset</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
            {(
              [
                ['classical_warm', 'Classical Warm'],
                ['deep_concert', 'Deep Concert'],
                ['bright_harmonium', 'Bright Resonance'],
              ] as [TanpuraTimbre, string][]
            ).map(([tId, label]) => (
              <Chip
                key={tId}
                label={label}
                selected={timbre === tId}
                onPress={() => {
                  setTimbre(tId);
                  applyAndPlay(saIndex, octave, fineCents, pattern, tId);
                }}
              />
            ))}
          </ScrollView>

          <View style={styles.rowBetween}>
            <View>
              <Text style={[styles.ctrlHeading, { color: colors.text }]}>Octave</Text>
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                {[2, 3, 4].map((oct) => (
                  <Chip
                    key={oct}
                    label={`Oct ${oct}`}
                    selected={octave === oct}
                    onPress={() => {
                      setOctave(oct);
                      applyAndPlay(saIndex, oct);
                    }}
                  />
                ))}
              </View>
            </View>
          </View>

          <View style={[styles.rowBetween, { marginTop: 14 }]}>
            <Text style={[styles.ctrlHeading, { color: colors.text }]}>
              Fine Tuning ({fineCents >= 0 ? `+${fineCents}` : fineCents} cents)
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                onPress={() => {
                  const next = Math.max(-50, fineCents - 5);
                  setFineCents(next);
                  applyAndPlay(saIndex, octave, next);
                }}
                style={[styles.stepBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <Text style={{ color: colors.text, fontWeight: '800' }}>-5c</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setFineCents(0);
                  applyAndPlay(saIndex, octave, 0);
                }}
                style={[styles.stepBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <Text style={{ color: colors.text, fontWeight: '700' }}>0</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  const next = Math.min(50, fineCents + 5);
                  setFineCents(next);
                  applyAndPlay(saIndex, octave, next);
                }}
                style={[styles.stepBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <Text style={{ color: colors.text, fontWeight: '800' }}>+5c</Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.rowBetween, { marginTop: 14 }]}>
            <Text style={[styles.ctrlHeading, { color: colors.text }]}>
              Drone Volume ({Math.round(volume * 100)}%)
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                onPress={() => {
                  const v = Math.max(0.1, Number((volume - 0.1).toFixed(2)));
                  setVolume(v);
                  tanpuraEngine.setVolume(v);
                }}
                style={[styles.stepBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <Ionicons name="volume-low" size={18} color={colors.text} />
              </Pressable>
              <Pressable
                onPress={() => {
                  const v = Math.min(1, Number((volume + 0.1).toFixed(2)));
                  setVolume(v);
                  tanpuraEngine.setVolume(v);
                }}
                style={[styles.stepBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <Ionicons name="volume-high" size={18} color={colors.text} />
              </Pressable>
            </View>
          </View>
        </Card>

        {/* Male / Female & Custom Presets */}
        <SectionTitle title="Male, Female & Saved Presets" />
        {presets.map((p) => (
          <Card key={p.id} onPress={() => applyPreset(p)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Text style={{ color: colors.text, fontWeight: '700', fontFamily: gujaratiFontBold }}>{p.name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {p.pattern} • Oct {p.octave} • {p.genderPreset.toUpperCase()}
                </Text>
              </View>
              <Ionicons name="play-circle" size={24} color={colors.primary} />
            </View>
          </Card>
        ))}

        <Card>
          <Text style={[styles.ctrlHeading, { color: colors.text, marginBottom: 6 }]}>Save Current Pitch as Preset</Text>
          <TextInput
            value={presetName}
            onChangeText={setPresetName}
            placeholder="Preset Name (e.g. Evening Stage C#)"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
          />
          <PrimaryButton title="Save Preset" icon="bookmark" onPress={handleSavePreset} style={{ marginTop: 8 }} />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 18, padding: 20, alignItems: 'center' },
  heroLabel: { color: '#FDE68A', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  heroPitch: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', marginTop: 6 },
  heroSub: { color: '#E2E8F0', fontSize: 13, marginTop: 4, marginBottom: 16 },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 26,
    paddingVertical: 14,
    borderRadius: 28,
  },
  playBtnText: { fontWeight: '800', fontSize: 15 },
  pitchGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pitchTile: {
    width: '23%',
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  ctrlHeading: { fontSize: 13, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 14 },
});

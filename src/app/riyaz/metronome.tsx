import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { riyazRepo } from '@/db/repositories/riyazRepo';
import {
  computeTapTempoBpm,
  metronomeEngine,
  type MetronomeSoundType,
  type TimeSignatureStr,
} from '@/services/metronomeEngine';
import { useTheme } from '@/theme/ThemeProvider';
import type { MetronomePreset } from '@/types/models';

const TIME_SIGNATURES: [TimeSignatureStr, number][] = [
  ['2/4', 2],
  ['3/4', 3],
  ['4/4', 4],
  ['6/8', 6],
  ['8/8', 8],
];

export default function MetronomeScreen() {
  const { colors } = useTheme();
  const [bpm, setBpm] = useState(90);
  const [timeSig, setTimeSig] = useState<TimeSignatureStr>('4/4');
  const [beatsPerBar, setBeatsPerBar] = useState(4);
  const [soundType, setSoundType] = useState<MetronomeSoundType>('tabla_dhin');
  const [accentFirst, setAccentFirst] = useState(true);
  const [haptics, setHaptics] = useState(true);
  const [volume, setVolume] = useState(0.9);
  const [running, setRunning] = useState(metronomeEngine.isRunning());
  const [activeBeat, setActiveBeat] = useState(0);
  const [presets, setPresets] = useState<MetronomePreset[]>([]);
  const [presetName, setPresetName] = useState('');

  const tapRef = useRef<number[]>([]);

  useEffect(() => {
    riyazRepo.listMetronomePresets().then(setPresets);
    return metronomeEngine.subscribe((beat, isRun) => {
      setActiveBeat(beat);
      setRunning(isRun);
    });
  }, []);

  const updateBpm = async (nextBpm: number) => {
    const clamped = Math.max(30, Math.min(240, nextBpm));
    setBpm(clamped);
    await metronomeEngine.updateConfig({ bpm: clamped });
  };

  const handleTapTempo = async () => {
    const now = Date.now();
    const history = tapRef.current.filter((t) => now - t < 2500);
    history.push(now);
    tapRef.current = history;
    const computed = computeTapTempoBpm(history, 30, 240);
    if (computed) {
      await updateBpm(computed);
    }
  };

  const togglePlay = async () => {
    if (running) {
      metronomeEngine.pause();
    } else {
      await metronomeEngine.start({
        bpm,
        beatsPerBar,
        timeSignature: timeSig,
        soundType,
        accentFirstBeat: accentFirst,
        volume,
        hapticsEnabled: haptics,
      });
    }
  };

  const handleSavePreset = async () => {
    const name = presetName.trim() || `${timeSig} @ ${bpm} BPM`;
    await riyazRepo.saveMetronomePreset({
      name,
      bpm,
      beatsPerBar,
      timeSignature: timeSig,
      soundType,
      accentFirstBeat: accentFirst,
      volume,
    });
    setPresetName('');
    setPresets(await riyazRepo.listMetronomePresets());
    Alert.alert('Saved', `Metronome preset "${name}" saved.`);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader title="Metronome & Taal" subtitle="Precision Beat • Tap Tempo • Haptics" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {/* Visual Beat Indicator & BPM Display */}
        <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
          <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '800' }}>{timeSig} • {soundType.replace('_', ' ').toUpperCase()}</Text>
          <Text style={{ color: colors.text, fontSize: 54, fontWeight: '800', marginVertical: 4 }}>{bpm}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 18 }}>BEATS PER MINUTE (BPM)</Text>

          <View style={styles.beatRow}>
            {Array.from({ length: beatsPerBar }, (_, i) => i + 1).map((b) => {
              const isCurrent = running && activeBeat === b;
              const isOne = b === 1 && accentFirst;
              return (
                <View
                  key={b}
                  style={[
                    styles.beatDot,
                    {
                      backgroundColor: isCurrent
                        ? isOne
                          ? '#EA580C'
                          : colors.primary
                        : colors.surfaceMuted,
                      borderColor: isOne ? '#EA580C' : colors.border,
                      transform: [{ scale: isCurrent ? 1.2 : 1 }],
                    },
                  ]}
                >
                  <Text style={{ color: isCurrent ? '#FFFFFF' : colors.textSecondary, fontWeight: '800' }}>{b}</Text>
                </View>
              );
            })}
          </View>

          <View style={styles.bpmButtons}>
            {[-5, -1, +1, +5].map((delta) => (
              <Pressable
                key={delta}
                onPress={() => updateBpm(bpm + delta)}
                style={[styles.bpmBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <Text style={{ color: colors.text, fontWeight: '800' }}>{delta > 0 ? `+${delta}` : delta}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.mainControls}>
            <PrimaryButton
              title={running ? 'Pause' : 'Start'}
              icon={running ? 'pause' : 'play'}
              onPress={togglePlay}
              style={{ flex: 1.3 }}
            />
            <PrimaryButton
              title="Tap Tempo"
              icon="hand-left"
              variant="secondary"
              onPress={handleTapTempo}
              style={{ flex: 1 }}
            />
            <Pressable
              onPress={() => metronomeEngine.reset()}
              style={[styles.resetBtn, { backgroundColor: colors.surfaceMuted }]}
              accessibilityLabel="Reset metronome"
            >
              <Ionicons name="refresh" size={20} color={colors.text} />
            </Pressable>
          </View>
        </Card>

        <Card>
          <Text style={[styles.label, { color: colors.text }]}>Time Signature</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
            {TIME_SIGNATURES.map(([sig, beats]) => (
              <Chip
                key={sig}
                label={sig}
                selected={timeSig === sig}
                onPress={async () => {
                  setTimeSig(sig);
                  setBeatsPerBar(beats);
                  await metronomeEngine.updateConfig({ timeSignature: sig, beatsPerBar: beats });
                }}
              />
            ))}
          </ScrollView>

          <Text style={[styles.label, { color: colors.text, marginTop: 14 }]}>Click Sound</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
            {(
              [
                ['tabla_dhin', 'Tabla Na/Dhin'],
                ['wooden_tok', 'Wooden Tok'],
                ['manjira_bell', 'Manjira Bell'],
                ['digital', 'Digital'],
              ] as [MetronomeSoundType, string][]
            ).map(([id, lbl]) => (
              <Chip
                key={id}
                label={lbl}
                selected={soundType === id}
                onPress={async () => {
                  setSoundType(id);
                  await metronomeEngine.updateConfig({ soundType: id });
                }}
              />
            ))}
          </ScrollView>

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
            <Chip
              label="Accent Beat 1"
              selected={accentFirst}
              onPress={async () => {
                const next = !accentFirst;
                setAccentFirst(next);
                await metronomeEngine.updateConfig({ accentFirstBeat: next });
              }}
            />
            <Chip
              label="Haptics"
              selected={haptics}
              onPress={async () => {
                const next = !haptics;
                setHaptics(next);
                await metronomeEngine.updateConfig({ hapticsEnabled: next });
              }}
            />
          </View>
        </Card>

        <SectionTitle title="Saved Tempo Presets" />
        {presets.map((p) => (
          <Card
            key={p.id}
            onPress={async () => {
              setBpm(p.bpm);
              setTimeSig(p.timeSignature);
              setBeatsPerBar(p.beatsPerBar);
              setSoundType(p.soundType);
              setAccentFirst(p.accentFirstBeat);
              setVolume(p.volume);
              await metronomeEngine.updateConfig({
                bpm: p.bpm,
                timeSignature: p.timeSignature,
                beatsPerBar: p.beatsPerBar,
                soundType: p.soundType,
                accentFirstBeat: p.accentFirstBeat,
                volume: p.volume,
              });
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{p.name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {p.bpm} BPM • {p.timeSignature} • {p.soundType.replace('_', ' ')}
                </Text>
              </View>
              <Ionicons name="play" size={18} color={colors.primary} />
            </View>
          </Card>
        ))}

        <Card>
          <TextInput
            value={presetName}
            onChangeText={setPresetName}
            placeholder="Preset Name (e.g. Fast Garba 128)"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
          />
          <PrimaryButton title="Save Tempo Preset" onPress={handleSavePreset} style={{ marginTop: 8 }} />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  beatRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginBottom: 18 },
  beatDot: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  bpmButtons: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  bpmBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  mainControls: { flexDirection: 'row', gap: 10, width: '100%' },
  resetBtn: { paddingHorizontal: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 13, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 14 },
});

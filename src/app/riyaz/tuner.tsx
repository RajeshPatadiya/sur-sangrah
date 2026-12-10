import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import {
  analyzeFrequencyAgainstHarmonium,
  clampBaseFrequencyHz,
  computeHarmoniumReedTable,
  detectHarmoniumTunerFromPcm,
  MAX_TUNER_BASE_HZ,
  MIN_TUNER_BASE_HZ,
  saNoteNameToIndex,
  TUNER_IN_TUNE_CENTS,
  TUNER_REFERENCE_PRESETS,
  type HarmoniumTemperament,
  type HarmoniumTunerReading,
} from '@/services/harmoniumTunerEngine';
import { CHROMATIC_PITCHES, harmoniumReferenceEngine } from '@/services/tanpuraSynth';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import { showNotice } from '@/utils/confirmDialog';

export default function HarmoniumTunerScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const refreshSettings = useAppStore((s) => s.refreshSettings);

  const initialSaIdx = saNoteNameToIndex(settings?.defaultSaNote || 'C');
  const [baseA4Hz, setBaseA4Hz] = useState<number>(settings?.tunerReferenceHz || 440);
  const [baseInput, setBaseInput] = useState<string>(String(settings?.tunerReferenceHz || 440));
  const [saNoteIndex, setSaNoteIndex] = useState<number>(initialSaIdx);
  const [octave, setOctave] = useState<number>(4);
  const [temperament, setTemperament] = useState<HarmoniumTemperament>('equal_12tet');

  const [listening, setListening] = useState(false);
  const [reading, setReading] = useState<HarmoniumTunerReading | null>(null);
  const [activeReedIdx, setActiveReedIdx] = useState<number | null>(null);
  const [testSweepHz, setTestSweepHz] = useState('');

  const webCtxRef = useRef<AudioContext | null>(null);
  const webStreamRef = useRef<MediaStream | null>(null);
  const webTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const baseA4Ref = useRef(baseA4Hz);
  const saIdxRef = useRef(saNoteIndex);
  const tempRef = useRef(temperament);

  useEffect(() => {
    baseA4Ref.current = baseA4Hz;
    saIdxRef.current = saNoteIndex;
    tempRef.current = temperament;
  }, [baseA4Hz, saNoteIndex, temperament]);

  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const recState = useAudioRecorderState(recorder, 140);

  const reedTable = useMemo(
    () => computeHarmoniumReedTable(saNoteIndex, octave, baseA4Hz, temperament),
    [saNoteIndex, octave, baseA4Hz, temperament]
  );

  const persistBaseHz = useCallback(
    async (hz: number) => {
      const clamped = clampBaseFrequencyHz(hz);
      setBaseA4Hz(clamped);
      setBaseInput(String(clamped));
      try {
        await settingsRepo.updateSettings({ tunerReferenceHz: clamped });
        await refreshSettings();
      } catch {
        // Non-fatal if DB write is throttled
      }
    },
    [refreshSettings]
  );

  const stopMic = useCallback(async () => {
    setListening(false);
    if (webTimerRef.current) {
      clearInterval(webTimerRef.current);
      webTimerRef.current = null;
    }
    if (webStreamRef.current) {
      webStreamRef.current.getTracks().forEach((t) => t.stop());
      webStreamRef.current = null;
    }
    if (webCtxRef.current) {
      await webCtxRef.current.close().catch(() => undefined);
      webCtxRef.current = null;
    }
    if (Platform.OS !== 'web' && recState.isRecording) {
      await recorder.stop().catch(() => undefined);
    }
  }, [recState.isRecording, recorder]);

  useEffect(() => {
    return () => {
      harmoniumReferenceEngine.stop();
      void stopMic();
    };
  }, [stopMic]);

  const toggleLiveTuner = async () => {
    if (listening) {
      await stopMic();
      return;
    }

    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 4096;
        source.connect(analyser);

        const buf = new Float32Array(analyser.fftSize);
        webCtxRef.current = ctx;
        webStreamRef.current = stream;
        setListening(true);

        webTimerRef.current = setInterval(() => {
          analyser.getFloatTimeDomainData(buf);
          const detected = detectHarmoniumTunerFromPcm(
            buf,
            ctx.sampleRate,
            saIdxRef.current,
            baseA4Ref.current,
            tempRef.current
          );
          if (detected && detected.confidence >= 0.42) {
            setReading(detected);
          }
        }, 65);
      } catch (err) {
        showNotice(
          'Microphone Access Needed',
          err instanceof Error ? err.message : 'Allow microphone permission in your browser to tune.'
        );
      }
      return;
    }

    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      showNotice('Permission Required', 'Allow microphone permission to measure live pitch.');
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    setListening(true);
  };

  const handlePlayReed = async (entry: (typeof reedTable)[number]) => {
    if (activeReedIdx === entry.noteIndex) {
      harmoniumReferenceEngine.stop();
      setActiveReedIdx(null);
      return;
    }
    setActiveReedIdx(entry.noteIndex);
    await harmoniumReferenceEngine.playNote(
      entry.noteIndex,
      entry.octave,
      () => setActiveReedIdx((curr) => (curr === entry.noteIndex ? null : curr)),
      baseA4Hz,
      temperament === 'just_shruti' ? entry.shrutiOffsetCents : 0
    );
  };

  const statusColor = !reading
    ? colors.textMuted
    : reading.status === 'in_tune'
    ? colors.success
    : reading.status === 'flat'
    ? '#3B82F6'
    : colors.danger;

  const meterPercent = reading ? Math.max(0, Math.min(100, ((reading.centsOff + 50) / 100) * 100)) : 50;
  const saInfo = CHROMATIC_PITCHES[saNoteIndex];
  const saTargetHz = reedTable[0]?.targetHz || 261.63;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title="Harmonium Digital Tuner"
        subtitle={`Base A4 = ${baseA4Hz} Hz • ${temperament === 'just_shruti' ? 'Just Shruti' : '12-TET'}`}
        rightAction={
          activeReedIdx !== null ? (
            <Pressable
              onPress={() => {
                harmoniumReferenceEngine.stop();
                setActiveReedIdx(null);
              }}
              style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: `${colors.danger}18` }}
            >
              <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 12 }}>Mute</Text>
            </Pressable>
          ) : null
        }
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Primary Live Cents Needle Display */}
        <Card style={{ alignItems: 'center', paddingVertical: 18 }}>
          <View style={styles.topStatsRow}>
            <View style={[styles.badgePill, { backgroundColor: `${colors.primary}18` }]}>
              <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 11 }}>
                Ref A4: {baseA4Hz} Hz
              </Text>
            </View>
            <View style={[styles.badgePill, { backgroundColor: `${colors.secondary}18` }]}>
              <Text style={{ color: colors.secondary, fontWeight: '800', fontSize: 11 }}>
                Sa: {saInfo.western} ({saTargetHz} Hz)
              </Text>
            </View>
          </View>

          <Text style={[styles.bigNote, { color: reading ? statusColor : colors.text }]}>
            {reading ? reading.noteWithOctave : listening ? 'Listening...' : 'Tap Start Mic'}
          </Text>
          <Text style={[styles.swaraSubtitle, { color: colors.text, fontFamily: gujaratiFontBold }]}>
            {reading
              ? `${reading.gujaratiSwara} (${reading.swaraShort}) • ${reading.gujaratiLabel}`
              : `${saInfo.gujaratiLabel} (${saInfo.indian}) Root`}
          </Text>

          <View style={styles.hzReadoutRow}>
            <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700' }}>
              Detected: {reading ? `${reading.detectedHz} Hz` : '— Hz'}
            </Text>
            <Text style={{ color: colors.textMuted }}>•</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700' }}>
              Target: {reading ? `${reading.targetHz} Hz` : `${saTargetHz} Hz`}
            </Text>
          </View>

          {/* Cents Deviation Meter (-50 to +50) */}
          <View style={styles.meterWrap}>
            <View style={[styles.meterTrack, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
              {/* Green ±5 cents center zone */}
              <View style={[styles.centerInTuneZone, { backgroundColor: `${colors.success}28` }]} />
              <View style={[styles.centerLine, { backgroundColor: colors.success }]} />
              <View
                style={[
                  styles.needleMarker,
                  {
                    left: `${meterPercent}%`,
                    backgroundColor: statusColor,
                  },
                ]}
              />
            </View>
            <View style={styles.meterScaleRow}>
              <Text style={{ color: '#3B82F6', fontSize: 11, fontWeight: '700' }}>-50¢ Flat</Text>
              <Text style={{ color: statusColor, fontSize: 13, fontWeight: '800' }}>
                {reading
                  ? `${reading.centsOff > 0 ? `+${reading.centsOff}` : reading.centsOff} cents (${
                      reading.status === 'in_tune'
                        ? 'IN TUNE ✓'
                        : reading.status === 'flat'
                        ? 'FLAT ↓'
                        : 'SHARP ↑'
                    })`
                  : `±${TUNER_IN_TUNE_CENTS}¢ Sweet Spot`}
              </Text>
              <Text style={{ color: colors.danger, fontSize: 11, fontWeight: '700' }}>+50¢ Sharp</Text>
            </View>
          </View>

          {Platform.OS !== 'web' && listening ? (
            <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 6 }}>
              Mic Input Level: {Math.round(recState.metering ?? -60)} dBFS • Real-time browser DSP works in Web/Chromium; tap Harmonium reeds below on mobile for ear-matching.
            </Text>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 14 }}>
            <PrimaryButton
              title={listening ? 'Stop Microphone' : 'Start Live Tuner Mic'}
              icon={listening ? 'stop-circle' : 'mic'}
              variant={listening ? 'secondary' : 'primary'}
              onPress={() => void toggleLiveTuner()}
              style={{ flex: 1 }}
            />
          </View>
        </Card>

        {/* Base Frequency Calibration (A4) */}
        <SectionTitle title="Base Reference Frequency (A4 Hz)" />
        <Card>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 10 }}>
            Change A4 base tuning standard to calibrate the meter and reference harmonium reeds ({MIN_TUNER_BASE_HZ}–{MAX_TUNER_BASE_HZ} Hz):
          </Text>
          <View style={styles.presetRow}>
            {TUNER_REFERENCE_PRESETS.map((p) => (
              <Pressable
                key={p.hz}
                onPress={() => void persistBaseHz(p.hz)}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: baseA4Hz === p.hz ? colors.primary : colors.surfaceMuted,
                    borderColor: baseA4Hz === p.hz ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={{ color: baseA4Hz === p.hz ? '#FFFFFF' : colors.text, fontWeight: '800', fontSize: 13 }}>
                  {p.label}
                </Text>
                <Text style={{ color: baseA4Hz === p.hz ? '#FDE68A' : colors.textMuted, fontSize: 10 }}>
                  {p.note}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.fineTuneRow}>
            <Pressable
              onPress={() => void persistBaseHz(baseA4Hz - 0.5)}
              style={[styles.stepBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
            >
              <Text style={{ color: colors.text, fontWeight: '800' }}>-0.5 Hz</Text>
            </Pressable>
            <TextInput
              value={baseInput}
              onChangeText={setBaseInput}
              keyboardType="decimal-pad"
              onBlur={() => {
                const parsed = Number(baseInput);
                if (!Number.isNaN(parsed)) void persistBaseHz(parsed);
                else setBaseInput(String(baseA4Hz));
              }}
              style={[styles.hzInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            />
            <Pressable
              onPress={() => {
                const parsed = Number(baseInput);
                if (!Number.isNaN(parsed)) void persistBaseHz(parsed);
              }}
              style={[styles.stepBtn, { backgroundColor: colors.secondary, borderColor: colors.secondary }]}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Apply</Text>
            </Pressable>
            <Pressable
              onPress={() => void persistBaseHz(baseA4Hz + 0.5)}
              style={[styles.stepBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
            >
              <Text style={{ color: colors.text, fontWeight: '800' }}>+0.5 Hz</Text>
            </Pressable>
          </View>

          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginTop: 12, marginBottom: 6 }}>
            Temperament Standard
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip
              label="12-TET Harmonium (Standard)"
              selected={temperament === 'equal_12tet'}
              onPress={() => setTemperament('equal_12tet')}
            />
            <Chip
              label="Shruti Just Intonation"
              selected={temperament === 'just_shruti'}
              onPress={() => setTemperament('just_shruti')}
            />
          </View>
        </Card>

        {/* Sa Root & Octave Selector + Interactive Reference Reed Table */}
        <SectionTitle title="Sa Root, Octave & Harmonium Reeds" />
        <Card>
          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>
            Select Tonic (Sa / સૂર)
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
              {CHROMATIC_PITCHES.map((p) => (
                <Chip
                  key={p.index}
                  label={`${p.western} (${p.gujaratiLabel})`}
                  selected={saNoteIndex === p.index}
                  onPress={() => setSaNoteIndex(p.index)}
                />
              ))}
            </View>
          </ScrollView>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
              Saptak / Octave (Tap reed to listen)
            </Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {[3, 4, 5].map((oct) => (
                <Chip
                  key={oct}
                  label={oct === 3 ? 'Mandra (3)' : oct === 4 ? 'Madhya (4)' : 'Taar (5)'}
                  selected={octave === oct}
                  onPress={() => setOctave(oct)}
                />
              ))}
            </View>
          </View>

          <View style={styles.reedGrid}>
            {reedTable.map((entry) => {
              const isDetected = reading?.noteIndex === entry.noteIndex;
              const isPlaying = activeReedIdx === entry.noteIndex;
              return (
                <Pressable
                  key={`${entry.semitoneFromSa}_${entry.noteIndex}`}
                  onPress={() => void handlePlayReed(entry)}
                  style={[
                    styles.reedCard,
                    {
                      backgroundColor: isPlaying
                        ? colors.primary
                        : isDetected
                        ? `${colors.success}18`
                        : entry.isBlackKey
                        ? colors.surfaceMuted
                        : colors.surface,
                      borderColor: isPlaying
                        ? colors.gold
                        : isDetected
                        ? colors.success
                        : colors.border,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ color: isPlaying ? '#FFFFFF' : colors.text, fontWeight: '900', fontSize: 14 }}>
                      {entry.westernNote}
                      {entry.octave}
                    </Text>
                    <Ionicons
                      name={isPlaying ? 'volume-high' : 'volume-medium-outline'}
                      size={14}
                      color={isPlaying ? '#FDE68A' : colors.textMuted}
                    />
                  </View>
                  <Text style={{ color: isPlaying ? '#FEF3C7' : colors.primary, fontWeight: '700', fontSize: 12, marginTop: 2 }}>
                    {entry.swaraShort} ({entry.gujaratiSwara})
                  </Text>
                  <Text style={{ color: isPlaying ? '#FDE68A' : colors.textSecondary, fontSize: 10 }}>
                    {entry.gujaratiLabel}
                  </Text>
                  <Text style={{ color: isPlaying ? '#FFFFFF' : colors.text, fontWeight: '800', fontSize: 12, marginTop: 4 }}>
                    {entry.targetHz.toFixed(2)} Hz
                  </Text>
                  {temperament === 'just_shruti' && entry.shrutiOffsetCents !== 0 ? (
                    <Text style={{ color: isPlaying ? '#FDE68A' : colors.textMuted, fontSize: 9 }}>
                      {entry.shrutiOffsetCents > 0 ? `+${entry.shrutiOffsetCents}` : entry.shrutiOffsetCents}¢ vs 12-TET
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Manual Frequency Verification Helper (Useful for External Strobe / Reference Check) */}
        <SectionTitle title="Test Exact Frequency Against Meter" />
        <Card>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput
              value={testSweepHz}
              onChangeText={setTestSweepHz}
              keyboardType="decimal-pad"
              placeholder={`Enter Hz (e.g. ${saTargetHz})`}
              placeholderTextColor={colors.textMuted}
              style={[styles.hzInput, { flex: 1, color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            />
            <PrimaryButton
              title="Measure Hz"
              icon="pulse"
              onPress={() => {
                const hz = Number(testSweepHz);
                const r = analyzeFrequencyAgainstHarmonium(hz, saNoteIndex, baseA4Hz, temperament, 1);
                if (!r) {
                  showNotice('Invalid Frequency', 'Enter a frequency between 45 and 1800 Hz.');
                  return;
                }
                setReading(r);
              }}
            />
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 14, gap: 10, paddingBottom: 44 },
  topStatsRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  badgePill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  bigNote: { fontSize: 38, fontWeight: '900', letterSpacing: -0.5 },
  swaraSubtitle: { fontSize: 15, fontWeight: '700', marginTop: 2 },
  hzReadoutRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  meterWrap: { width: '100%', marginTop: 14 },
  meterTrack: { height: 22, borderRadius: 11, borderWidth: 1, overflow: 'hidden', justifyContent: 'center', position: 'relative' },
  centerInTuneZone: { position: 'absolute', left: '45%', width: '10%', top: 0, bottom: 0 },
  centerLine: { position: 'absolute', left: '50%', marginLeft: -1, width: 2, top: 0, bottom: 0 },
  needleMarker: { position: 'absolute', width: 8, marginLeft: -4, top: 2, bottom: 2, borderRadius: 4 },
  meterScaleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  presetChip: { width: '48%', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  fineTuneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  stepBtn: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
  hzInput: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, textAlign: 'center', fontWeight: '800', fontSize: 14 },
  reedGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  reedCard: { width: '31.5%', minWidth: 96, borderRadius: 10, borderWidth: 1, padding: 8 },
});

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { PremiumUpgradeGate } from '@/components/PremiumUpgradeGate';
import { parseAdminDeveloperConfig } from '@/db/repositories/settingsRepo';
import { getUserPlanSummary } from '@/services/planEntitlements';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  analyzeUploadedAudioFile,
  detectPitchFromPcm,
  estimateBpmFromOnsets,
  estimateBpmFromPcm,
  getHarmoniumLabel,
  matchAudioSignatureToLibrary,
  type PitchAnalysisResult,
  type SongAudioFingerprint,
} from '@/services/audioAiAnalyzer';
import { getContextualAiSuggestions, type AiModuleSuggestionReport } from '@/services/aiSuggestionService';
import { audioPlayerService } from '@/services/audioPlayerService';
import { startLiveMicCapture, type LiveMicSession } from '@/services/liveMicCapture';
import { secureBackendCredentials } from '@/services/storageBackends/secureBackendCredentials';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';

const SA_ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export default function AiMusicStudioScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const { width } = useWindowDimensions();
  const isCompactPhone = width < 430;
  const settings = useAppStore((s) => s.settings);
  const authUser = useAuthStore((s) => s.user);
  const authPkg = useAuthStore((s) => s.accessPackage);
  const authPerms = useAuthStore((s) => s.effectivePermissions);
  const authGlobal = useAuthStore((s) => s.globalSettings);
  const planSummary = getUserPlanSummary(authUser, authPkg, authPerms, authGlobal);
  const devCfg = parseAdminDeveloperConfig(settings?.developerConfigJson);
  const aiAllowedByPlan = planSummary.canUseAi;
  const aiEnabledGlobally = devCfg.featureFlags.enableAiPitchFinder !== false;

  const [rootSa, setRootSa] = useState(settings?.defaultSaNote || 'C');
  const [liveListening, setLiveListening] = useState(false);
  const [livePitch, setLivePitch] = useState<PitchAnalysisResult | null>(null);
  const [liveBpm, setLiveBpm] = useState<number>(0);
  const [tapOnsets, setTapOnsets] = useState<number[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [fingerprint, setFingerprint] = useState<SongAudioFingerprint | null>(null);
  const [praharReport, setPraharReport] = useState<AiModuleSuggestionReport | null>(null);
  const [lyricHintInput, setLyricHintInput] = useState('');

  const [openAiKey, setOpenAiKey] = useState('');
  const [showKeyBox, setShowKeyBox] = useState(false);

  const micSessionRef = useRef<LiveMicSession | null>(null);
  const swaraHistRef = useRef<Record<string, number>>({});
  const sumHzRef = useRef(0);
  const pitchCountRef = useRef(0);
  const onsetTimesRef = useRef<number[]>([]);
  const prevRmsRef = useRef(0);
  const capturedPcmChunksRef = useRef<Float32Array[]>([]);
  const capturedSampleRateRef = useRef(44100);
  const rootSaRef = useRef(rootSa);

  useEffect(() => {
    rootSaRef.current = rootSa;
  }, [rootSa]);

  useEffect(() => {
    secureBackendCredentials.getOpenAiApiKey().then(setOpenAiKey).catch(() => undefined);
    getContextualAiSuggestions({ module: 'home' }).then(setPraharReport).catch(() => undefined);
  }, []);

  const stopMicSession = useCallback(async () => {
    const s = micSessionRef.current;
    micSessionRef.current = null;
    if (s) {
      await s.stop().catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    return () => {
      void stopMicSession();
    };
  }, [stopMicSession]);

  const handleToggleLiveListen = async () => {
    if (liveListening) {
      setLiveListening(false);
      await stopMicSession();
      setAnalyzing(true);
      try {
        const hist = { ...swaraHistRef.current };
        const avgHz =
          pitchCountRef.current > 0 ? sumHzRef.current / pitchCountRef.current : livePitch?.frequencyHz || 261.63;
        const dom = Object.entries(hist).sort((a, b) => b[1] - a[1])[0]?.[0] || livePitch?.pitchClass || rootSa;

        // If native/web PCM chunks were buffered, compute high-accuracy autocorrelation BPM too!
        let bpm = liveBpm || estimateBpmFromOnsets(onsetTimesRef.current) || 92;
        let bpmConf = 0.72;
        const chunks = capturedPcmChunksRef.current;
        if (chunks.length > 0 && (!liveBpm || liveBpm < 45)) {
          const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
          const merged = new Float32Array(totalLen);
          let off = 0;
          for (const c of chunks) {
            merged.set(c, off);
            off += c.length;
          }
          const bpmEst = estimateBpmFromPcm(merged, capturedSampleRateRef.current);
          bpm = bpmEst.bpm;
          bpmConf = bpmEst.confidence;
        }

        const matchRes = await matchAudioSignatureToLibrary({
          dominantPitchClass: dom,
          averageHz: avgHz,
          estimatedBpm: bpm,
          bpmConfidence: bpmConf,
          durationSeconds: Math.max(4, Math.round(pitchCountRef.current * 0.07)),
          swaraHistogram: Object.keys(hist).length > 0 ? hist : { [dom]: 1 },
          transcriptHint: lyricHintInput.trim() || undefined,
        });
        setFingerprint(matchRes);
      } catch (err) {
        Alert.alert('Analysis Error', err instanceof Error ? err.message : 'Unable to identify live singing.');
      } finally {
        setAnalyzing(false);
      }
      return;
    }

    // Start Live Mic Listening (Android, iOS & Web real-time PCM!)
    swaraHistRef.current = {};
    sumHzRef.current = 0;
    pitchCountRef.current = 0;
    onsetTimesRef.current = [];
    capturedPcmChunksRef.current = [];
    prevRmsRef.current = 0;
    setLiveBpm(0);
    setLivePitch(null);

    try {
      const baseRefHz = settings?.tunerReferenceHz || 440;
      const session = await startLiveMicCapture({
        bufferSize: 2048,
        intervalMs: 70,
        onPcmFrame: (samples, sampleRate, rms) => {
          capturedSampleRateRef.current = sampleRate;
          if (capturedPcmChunksRef.current.length < 90) {
            capturedPcmChunksRef.current.push(new Float32Array(samples));
          }
          const p = detectPitchFromPcm(samples, sampleRate, rootSaRef.current, baseRefHz);
          if (p) {
            setLivePitch(p);
            if (p.confidence >= 0.45) {
              swaraHistRef.current[p.pitchClass] = (swaraHistRef.current[p.pitchClass] || 0) + p.confidence;
              sumHzRef.current += p.frequencyHz;
              pitchCountRef.current += 1;
            }
          }
          const now = Date.now();
          if (rms - prevRmsRef.current > 0.025) {
            const last = onsetTimesRef.current[onsetTimesRef.current.length - 1] ?? 0;
            if (now - last > 240) {
              onsetTimesRef.current.push(now);
              const bpm = estimateBpmFromOnsets(onsetTimesRef.current);
              if (bpm) setLiveBpm(bpm);
            }
          }
          prevRmsRef.current = rms;
        },
      });
      micSessionRef.current = session;
      setLiveListening(true);
    } catch (err) {
      Alert.alert('Microphone Error', err instanceof Error ? err.message : 'Allow microphone permission.');
    }
  };

  const handleUploadAnalyze = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['audio/*', 'audio/mpeg', 'audio/wav', 'audio/mp4'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || res.assets.length === 0) return;

    setAnalyzing(true);
    try {
      const asset = res.assets[0];
      const fp = await analyzeUploadedAudioFile(asset.uri, asset.name);
      setFingerprint(fp);
    } catch (err) {
      Alert.alert('Audio Analysis Failed', err instanceof Error ? err.message : 'Unable to analyze uploaded audio.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleTapTempo = () => {
    const now = Date.now();
    const next = [...tapOnsets.filter((t) => now - t < 4000), now];
    setTapOnsets(next);
    const est = estimateBpmFromOnsets(next);
    if (est) setLiveBpm(est);
  };

  const handleMatchByLyricsOrTap = async () => {
    setAnalyzing(true);
    try {
      const dom = livePitch?.pitchClass || rootSa;
      const fp = await matchAudioSignatureToLibrary({
        dominantPitchClass: dom,
        averageHz: livePitch?.frequencyHz || 261.63,
        estimatedBpm: liveBpm || 92,
        bpmConfidence: 0.7,
        durationSeconds: 10,
        swaraHistogram: Object.keys(swaraHistRef.current).length ? swaraHistRef.current : { [dom]: 1 },
        transcriptHint: lyricHintInput.trim() || undefined,
      });
      setFingerprint(fp);
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="AI Music, Pitch & Song Studio"
        subtitle="Live Swara • Tempo BPM • Song Match • Prahar AI"
        showBack
        rightAction={
          <Pressable
            onPress={() => setShowKeyBox((v) => !v)}
            style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
            accessibilityLabel="ChatGPT / OpenAI Settings"
          >
            <Ionicons name="key-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 56 }}>
        {!aiEnabledGlobally ? (
          <Card>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
              AI Music & Pitch Studio Disabled by Admin
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 4 }}>
              Master Admin Developer Controls currently have AI Pitch & Song Finder disabled.
            </Text>
          </Card>
        ) : !aiAllowedByPlan ? (
          <PremiumUpgradeGate
            featureTitle="AI Music, Pitch & Song Finder"
            featureDescription="Live harmonium scale/pitch detection, real-time BPM tempo tracking, AI Prahar Bhajan curation, and audio song recognition require a Paid SaaS Plan."
          />
        ) : (
        <>
        {showKeyBox ? (
          <Card>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>
              Optional ChatGPT / OpenAI API Key
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 3 }}>
              All pitch, scale, BPM, Raag matching & Prahar suggestions work 100% offline. Adding your own OpenAI key enables Whisper vocal lyric recognition and ChatGPT program curation.
            </Text>
            <TextInput
              value={openAiKey}
              onChangeText={setOpenAiKey}
              placeholder="sk-..."
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 8 }]}
            />
            <PrimaryButton
              title="Save API Key Securely"
              onPress={async () => {
                await secureBackendCredentials.saveOpenAiApiKey(openAiKey);
                setShowKeyBox(false);
                Alert.alert('Saved', openAiKey.trim() ? 'OpenAI key saved securely on this device.' : 'OpenAI key cleared.');
              }}
              style={{ marginTop: 8 }}
            />
          </Card>
        ) : null}

        {/* Live Singing / Pitch / Scale / Tempo Meter */}
        <LinearGradient colors={['#1E1B4B', '#312E81', '#7C2D12']} style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.heroTag}>LIVE VOCAL & SONG LISTENER</Text>
              <Text numberOfLines={2} style={[styles.heroNote, isCompactPhone && { fontSize: 18 }]}>
                {livePitch
                  ? `${livePitch.noteName} • ${livePitch.swaraRelativeToSa}`
                  : liveListening
                    ? 'Listening to audio...'
                    : 'Tap Start Listening or Upload Track'}
              </Text>
              <Text numberOfLines={2} style={styles.heroSub}>
                {livePitch
                  ? `${livePitch.frequencyHz} Hz • ${livePitch.harmoniumLabel} (${livePitch.centsOff >= 0 ? `+${livePitch.centsOff}` : livePitch.centsOff} cents)`
                  : `Tonic Sa Reference: ${getHarmoniumLabel(rootSa)}`}
              </Text>
            </View>
            <View style={styles.bpmBox}>
              <Text style={styles.bpmLabel}>BPM</Text>
              <Text style={styles.bpmVal}>{liveBpm || '--'}</Text>
            </View>
          </View>

          <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '700', marginTop: 10 }}>
            Tonic / Sa Scale Reference
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
            {SA_ROOTS.map((n) => (
              <Chip
                key={n}
                label={n}
                selected={rootSa === n}
                color="#F59E0B"
                onPress={() => setRootSa(n)}
              />
            ))}
          </ScrollView>

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <PrimaryButton
              title={liveListening ? 'Stop & Identify Song' : 'Start Live Listen'}
              icon={liveListening ? 'stop-circle' : 'mic'}
              variant={liveListening ? 'danger' : 'primary'}
              onPress={handleToggleLiveListen}
              style={{ flex: 1, minWidth: 160 }}
            />
            <PrimaryButton
              title="Tap Beat"
              icon="pulse"
              variant="secondary"
              onPress={handleTapTempo}
            />
          </View>
        </LinearGradient>

        {/* Upload Song or Type Heard Lyrics to Match */}
        <Card>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
            Upload Audio / Identify Exact Song
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 3 }}>
            Upload an MP3/WAV/M4A file to detect its Scale, BPM & Raag, or type words you hear while listening live to locate exact lyrics & scale in your library.
          </Text>
          <TextInput
            value={lyricHintInput}
            onChangeText={setLyricHintInput}
            placeholder="Optional words / mukhda (e.g. પાયો જી, વૈષ્ણવ, Yaman)..."
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 8 }]}
          />
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <PrimaryButton
              title="Upload Audio to Analyze"
              icon="musical-notes"
              onPress={handleUploadAnalyze}
              style={{ flex: 1, minWidth: 170 }}
            />
            <PrimaryButton
              title="Find Song"
              icon="search"
              variant="outline"
              onPress={handleMatchByLyricsOrTap}
            />
          </View>
        </Card>

        {analyzing ? (
          <Card style={{ alignItems: 'center', paddingVertical: 20 }}>
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={{ color: colors.textSecondary, marginTop: 8 }}>Analyzing pitch spectrum, tempo BPM & library matches...</Text>
          </Card>
        ) : null}

        {/* Analysis & Identification Results */}
        {fingerprint ? (
          <>
            <SectionTitle title="Detected Musical Signature" />
            <Card>
              <View style={styles.sigGrid}>
                <View style={styles.sigCell}>
                  <Text style={styles.sigLbl}>Detected Scale</Text>
                  <Text style={[styles.sigVal, { color: colors.primary }]}>{fingerprint.harmoniumScale}</Text>
                </View>
                <View style={styles.sigCell}>
                  <Text style={styles.sigLbl}>Tempo / Laya</Text>
                  <Text style={[styles.sigVal, { color: colors.text }]}>
                    {fingerprint.estimatedBpm} BPM ({fingerprint.layaLabel})
                  </Text>
                </View>
                <View style={styles.sigCell}>
                  <Text style={styles.sigLbl}>Avg Frequency</Text>
                  <Text style={[styles.sigVal, { color: colors.text }]}>{fingerprint.averageHz} Hz</Text>
                </View>
                <View style={styles.sigCell}>
                  <Text style={styles.sigLbl}>Energy</Text>
                  <Text style={[styles.sigVal, { color: '#059669' }]}>{fingerprint.energyLevel}</Text>
                </View>
              </View>
              {fingerprint.topSwaras.length > 0 ? (
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 8, fontFamily: gujaratiFontBold }}>
                  Active Swaras: {fingerprint.topSwaras.join(' • ')}
                </Text>
              ) : null}
              {fingerprint.aiTranscript ? (
                <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
                  Audio Hint / Transcript: &ldquo;{fingerprint.aiTranscript}&rdquo;
                </Text>
              ) : null}
            </Card>

            <SectionTitle title={`Detected Song / Bhajan Matches (${fingerprint.matchedSongs.length})`} />
            {fingerprint.matchedSongs.map((m) => (
              <Card
                key={`${m.kind}:${m.id}`}
                onPress={() => {
                  if (m.kind === 'bhajan') router.push(`/bhajan/${m.id}` as never);
                  else if (m.kind === 'music_track' && m.track) void audioPlayerService.playTrack(m.track);
                  else if (m.kind === 'taal_kit_item') router.push('/taal-kit' as never);
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15, fontFamily: gujaratiFontBold }}>
                      {m.title}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>{m.subtitle}</Text>
                    <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700', marginTop: 3 }}>
                      {m.reasons.join(' • ')}
                    </Text>
                  </View>
                  <View style={[styles.scorePill, { backgroundColor: `${colors.success}20` }]}>
                    <Text style={{ color: colors.success, fontWeight: '900', fontSize: 12 }}>{m.score}%</Text>
                  </View>
                </View>
              </Card>
            ))}

            <SectionTitle title="Candidate Matching Raags" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
              {fingerprint.candidateRaags.map(({ raag, score, reason }) => (
                <Card
                  key={raag.id}
                  onPress={() => router.push(`/raag/${raag.id}` as never)}
                  style={{ width: 200, marginRight: 10 }}
                >
                  <Text style={{ color: colors.text, fontWeight: '800' }}>
                    {raag.name} ({raag.gujaratiName})
                  </Text>
                  <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700', marginTop: 2 }}>
                    {score}% match • {raag.praharName}
                  </Text>
                  <Text numberOfLines={2} style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
                    {reason}
                  </Text>
                </Card>
              ))}
            </ScrollView>
          </>
        ) : null}

        {/* Current Prahar AI Setlist Suggestions */}
        {praharReport ? (
          <>
            <SectionTitle
              title={praharReport.headline}
              actionLabel="AI Enrich"
              onAction={() =>
                getContextualAiSuggestions({ module: 'home', askOpenAi: true }).then(setPraharReport)
              }
            />
            <Card>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{praharReport.rationale}</Text>
              {praharReport.aiNote ? (
                <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600', marginTop: 8 }}>
                  {praharReport.aiNote}
                </Text>
              ) : null}
            </Card>
            {praharReport.recommendedBhajans.map(({ item, reason }) => (
              <Card key={item.id} onPress={() => router.push(`/bhajan/${item.id}` as never)}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15, fontFamily: gujaratiFontBold }}>
                  {item.title}
                </Text>
                <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700', marginTop: 3 }}>{reason}</Text>
              </Card>
            ))}
          </>
        ) : null}
        </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hdrBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  heroCard: { borderRadius: 18, padding: 16, marginBottom: 12 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  heroTag: { color: '#FCD34D', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  heroNote: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', marginTop: 4 },
  heroSub: { color: '#E2E8F0', fontSize: 12, marginTop: 2 },
  bpmBox: {
    width: 68,
    height: 68,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bpmLabel: { color: '#FDE68A', fontSize: 10, fontWeight: '800' },
  bpmVal: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  sigGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  sigCell: { width: '47%' },
  sigLbl: { fontSize: 11, color: '#64748B', fontWeight: '700' },
  sigVal: { fontSize: 14, fontWeight: '800', marginTop: 2 },
  scorePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
});

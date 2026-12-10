import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { router } from 'expo-router';
import { copyPickedFileToAppStorage } from '@/utils/platformFile';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { activityRepo } from '@/db/repositories/activityRepo';
import { riyazRepo, type RiyazStats } from '@/db/repositories/riyazRepo';
import { trashRepo } from '@/db/repositories/trashRepo';
import { audioPlayerService } from '@/services/audioPlayerService';
import { tanpuraEngine } from '@/services/tanpuraSynth';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { PracticeRecording, RiyazRoutine, RiyazSession } from '@/types/models';
import { confirmMoveToTrash } from '@/utils/confirmDialog';
import { formatDuration } from '@/utils/format';

export default function RiyazStudioScreen() {
  const { colors } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [routines, setRoutines] = useState<RiyazRoutine[]>([]);
  const [sessions, setSessions] = useState<RiyazSession[]>([]);
  const [recordings, setRecordings] = useState<PracticeRecording[]>([]);
  const [stats, setStats] = useState<RiyazStats | null>(null);

  const [activeTitle, setActiveTitle] = useState('Morning Swara & Alankar');
  const [focusType, setFocusType] = useState<RiyazRoutine['focusType']>('mixed');
  const [targetMinutes, setTargetMinutes] = useState(20);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [sessionNotes, setSessionNotes] = useState('');
  const [tanpuraOn, setTanpuraOn] = useState(tanpuraEngine.isPlaying());

  const [newRoutineTitle, setNewRoutineTitle] = useState('');

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder, 250);

  const load = useCallback(async () => {
    const [rList, sList, recList, st] = await Promise.all([
      riyazRepo.listRoutines(),
      riyazRepo.listSessions(20),
      riyazRepo.listRecordings(),
      riyazRepo.getStats(),
    ]);
    setRoutines(rList);
    setSessions(sList);
    setRecordings(recList);
    setStats(st);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  useEffect(() => {
    if (!timerRunning) return;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [timerRunning]);

  const handleCompleteSession = async () => {
    setTimerRunning(false);
    const secs = Math.max(elapsedSec, 60);
    const saved = await riyazRepo.logSession({
      title: activeTitle,
      focusType,
      durationSeconds: secs,
      targetMinutes,
      completed: true,
      tanpuraNote: settings?.defaultSaNote || 'C',
      metronomeBpm: settings?.defaultMetronomeBpm || 90,
      notes: sessionNotes,
    });
    await activityRepo.log({
      eventType: 'riyaz_complete',
      recordId: saved.id,
      recordTitle: saved.title,
      durationSeconds: secs,
    });
    setElapsedSec(0);
    setSessionNotes('');
    bumpRevision();
    load();
    Alert.alert('Riyaz Logged', `Completed ${formatDuration(secs)} of ${saved.title}.`);
  };

  const handleToggleRecording = async () => {
    if (recState.isRecording) {
      await recorder.stop();
      const uri = recorder.uri;
      if (uri) {
        const stored = await copyPickedFileToAppStorage('riyaz_recordings', `riyaz_${Date.now()}.m4a`, uri);
        await riyazRepo.saveRecording({
          title: `${activeTitle} (${new Date().toLocaleTimeString()})`,
          durationSeconds: Math.round((recState.durationMillis || 0) / 1000),
          localPath: stored.uri,
        });
        load();
      }
      return;
    }

    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Microphone Permission', 'Please allow microphone access to record Riyaz sessions.');
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader title="Riyaz Studio" subtitle="Planner • Timer • Recording • History" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {/* Active Practice Timer */}
        <Card style={{ alignItems: 'center', paddingVertical: 20 }}>
          <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12 }}>ACTIVE SESSION</Text>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 18, marginTop: 4 }}>{activeTitle}</Text>
          <Text style={{ color: colors.text, fontSize: 44, fontWeight: '800', marginVertical: 10 }}>
            {formatDuration(elapsedSec)}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 14 }}>
            Target: {targetMinutes} min • Default Sa: {settings?.defaultScale || 'C'}
          </Text>

          <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
            <PrimaryButton
              title={timerRunning ? 'Pause Timer' : 'Start Riyaz'}
              icon={timerRunning ? 'pause' : 'play'}
              onPress={() => setTimerRunning((v) => !v)}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              title="Complete & Log"
              icon="checkmark-done"
              variant="secondary"
              onPress={handleCompleteSession}
              style={{ flex: 1 }}
            />
          </View>

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, width: '100%' }}>
            <Chip
              label={tanpuraOn ? 'Tanpura: ON' : 'Tanpura: OFF'}
              selected={tanpuraOn}
              onPress={async () => {
                if (tanpuraOn) {
                  tanpuraEngine.stop();
                  setTanpuraOn(false);
                } else {
                  await tanpuraEngine.start({
                    saNoteIndex: 0,
                    octave: 3,
                    fineCents: 0,
                    pattern: 'Sa-Pa',
                    timbre: 'classical_warm',
                    volume: 0.85,
                  });
                  setTanpuraOn(true);
                }
              }}
            />
            <Chip label="Open Metronome" onPress={() => router.push('/riyaz/metronome')} />
            <Chip label="Raag Ref" onPress={() => router.push('/raag')} />
          </View>
        </Card>

        {/* Voice Practice Recorder */}
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>Voice Practice Recorder</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                {recState.isRecording
                  ? `Recording... ${formatDuration(Math.round((recState.durationMillis || 0) / 1000))}`
                  : 'Record vocal Alaap, Sargam, or Bhajan to review pitch & clarity'}
              </Text>
            </View>
            <Pressable
              onPress={handleToggleRecording}
              style={[styles.recBtn, { backgroundColor: recState.isRecording ? colors.danger : colors.primary }]}
            >
              <Ionicons name={recState.isRecording ? 'stop' : 'mic'} size={22} color="#FFFFFF" />
            </Pressable>
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 8 }}>
            Note: Any pitch/swara visual feedback in practice mode is an estimation helper, not studio-grade frequency analysis.
          </Text>
        </Card>

        {/* Practice Statistics */}
        {stats ? (
          <Card>
            <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 8 }}>Riyaz Statistics</Text>
            <View style={styles.statRow}>
              <Text style={{ color: colors.textSecondary }}>Total: {formatDuration(stats.totalSeconds)}</Text>
              <Text style={{ color: colors.textSecondary }}>Weekly: {formatDuration(stats.weeklySeconds)}</Text>
              <Text style={{ color: colors.textSecondary }}>Monthly: {formatDuration(stats.monthlySeconds)}</Text>
              <Text style={{ color: colors.primary, fontWeight: '700' }}>Streak: {stats.streakDays}d</Text>
            </View>
          </Card>
        ) : null}

        {/* Routines */}
        <SectionTitle title="Daily Riyaz Routines" />
        {routines.map((r) => (
          <Card
            key={r.id}
            onPress={() => {
              setActiveTitle(r.title);
              setFocusType(r.focusType);
              setTargetMinutes(r.targetMinutes);
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{r.title}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {r.focusType.toUpperCase()} • {r.targetMinutes} min • Sa {r.tanpuraPitch}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>Load</Text>
                <Pressable
                  onPress={async () => {
                    const ok = await confirmMoveToTrash(r.title);
                    if (!ok) return;
                    await trashRepo.moveToTrash('riyaz_routine', r.id);
                    bumpRevision();
                    load();
                  }}
                  style={{ padding: 4 }}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </Pressable>
              </View>
            </View>
          </Card>
        ))}

        <Card>
          <TextInput
            value={newRoutineTitle}
            onChangeText={setNewRoutineTitle}
            placeholder="Add Custom Routine (e.g. Vocal Warm-up 15m)"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
          />
          <PrimaryButton
            title="Create Routine"
            style={{ marginTop: 8 }}
            onPress={async () => {
              if (!newRoutineTitle.trim()) return;
              await riyazRepo.createRoutine({
                title: newRoutineTitle.trim(),
                focusType,
                targetMinutes,
              });
              setNewRoutineTitle('');
              load();
            }}
          />
        </Card>

        {/* Saved Practice Recordings */}
        {recordings.length > 0 ? (
          <>
            <SectionTitle title="Practice Recordings" />
            {recordings.map((rec) => (
              <Card
                key={rec.id}
                onPress={() =>
                  audioPlayerService.playTrack({
                    id: rec.id,
                    title: rec.title,
                    albumId: null,
                    albumName: 'Riyaz Recording',
                    category: 'Practice',
                    singer: 'Self',
                    instrument: 'Vocal',
                    raagId: null,
                    raagName: rec.raagName,
                    scaleSur: '',
                    taal: '',
                    tempoBpm: null,
                    durationSeconds: rec.durationSeconds,
                    mimeType: 'audio/mp4',
                    fileSizeBytes: 0,
                    localPath: rec.localPath,
                    coverUri: null,
                    isDownloaded: true,
                    isFavorite: false,
                    tags: [],
                    notes: rec.notes,
                    createdAt: rec.createdAt,
                    updatedAt: rec.updatedAt,
                    deletedAt: null,
                    version: 1,
                    syncStatus: 'pending',
                    cloudFileId: null,
                    cloudRevision: null,
                    checksum: null,
                  })
                }
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons name="play-circle" size={24} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: '700' }}>{rec.title}</Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      {formatDuration(rec.durationSeconds)} • Tap to play
                    </Text>
                  </View>
                  <Pressable
                    onPress={async () => {
                      const ok = await confirmMoveToTrash(rec.title);
                      if (!ok) return;
                      await trashRepo.moveToTrash('practice_recording', rec.id);
                      bumpRevision();
                      load();
                    }}
                    style={{ padding: 4 }}
                  >
                    <Ionicons name="trash-outline" size={18} color={colors.danger} />
                  </Pressable>
                </View>
              </Card>
            ))}
          </>
        ) : null}

        {/* History */}
        <SectionTitle title="Recent Riyaz History" />
        {sessions.slice(0, 6).map((s) => (
          <Card key={s.id}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{s.title}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              {formatDuration(s.durationSeconds)} • Sa: {s.tanpuraNote} • {new Date(s.practicedAt).toLocaleDateString()}
            </Text>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  recBtn: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 14 },
});

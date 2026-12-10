import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { AppHeader, Card, SectionTitle } from '@/components/ui';
import { riyazRepo, type RiyazStats } from '@/db/repositories/riyazRepo';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import { formatDuration } from '@/utils/format';

export default function RiyazTabScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const [stats, setStats] = useState<RiyazStats>({
    totalSeconds: 0,
    sessionsCount: 0,
    completedCount: 0,
    streakDays: 0,
    weeklySeconds: 0,
    monthlySeconds: 0,
  });

  useEffect(() => {
    riyazRepo.getStats().then(setStats);
  }, [dataRevision]);

  const tools: {
    title: string;
    guj: string;
    desc: string;
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    route: string;
  }[] = [
    {
      title: 'Tanpura Drone',
      guj: 'તાનપુરા',
      desc: '12 chromatic pitches, Hz/cents fine tuning, Sa-Pa / Sa-Ma, continuous synthesized loop',
      icon: 'radio',
      color: '#EA580C',
      route: '/riyaz/tanpura',
    },
    {
      title: 'Harmonium Digital Tuner',
      guj: 'હાર્મોનિયમ ટ્યુનર',
      desc: 'Live pitch & cents meter, custom base frequency (432/440/444 Hz), 12-TET & Shruti tuning',
      icon: 'options',
      color: '#059669',
      route: '/riyaz/tuner',
    },
    {
      title: 'Metronome & Taal',
      guj: 'તાલ / મેટ્રોનોમ',
      desc: 'BPM, Tap Tempo, 2/4 • 3/4 • 4/4 • 6/8 • 8/8, beat-1 accent, haptic pulse',
      icon: 'speedometer',
      color: '#DC2626',
      route: '/riyaz/metronome',
    },
    {
      title: 'Riyaz Studio',
      guj: 'રિયાઝ સ્ટુડિયો',
      desc: 'Daily planner, routines, timer, voice recorder, estimated pitch monitor & history',
      icon: 'school',
      color: '#4338CA',
      route: '/riyaz/studio',
    },
    {
      title: 'Artist Live Toolkit',
      guj: 'સ્ટેજ ટૂલકિટ',
      desc: 'One-hand stage launchpad, teleprompter, setlist duration & scale reference',
      icon: 'mic',
      color: '#0F766E',
      route: '/toolkit',
    },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader title="Riyaz & Practice" subtitle="Tanpura • Metronome • Daily Practice" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <LinearGradient colors={['#1E1B4B', '#4338CA']} style={styles.statsBanner}>
          <Text style={styles.bannerTitle}>Practice Summary</Text>
          <View style={styles.statsGrid}>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{stats.streakDays}d</Text>
              <Text style={styles.statLbl}>Streak</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{formatDuration(stats.weeklySeconds)}</Text>
              <Text style={styles.statLbl}>This Week</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{stats.completedCount}</Text>
              <Text style={styles.statLbl}>Sessions</Text>
            </View>
          </View>
        </LinearGradient>

        <SectionTitle title="Practice Instruments & Workspaces" />
        {tools.map((t) => (
          <Card key={t.route} onPress={() => router.push(t.route as never)}>
            <View style={styles.row}>
              <View style={[styles.iconBox, { backgroundColor: `${t.color}1A` }]}>
                <Ionicons name={t.icon} size={26} color={t.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.toolTitle, { color: colors.text, fontFamily: gujaratiFontBold }]}>
                  {t.title} • {t.guj}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 3, lineHeight: 17 }}>
                  {t.desc}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  statsBanner: { borderRadius: 16, padding: 16 },
  bannerTitle: { color: '#FDE68A', fontSize: 13, fontWeight: '800', marginBottom: 10, textTransform: 'uppercase' },
  statsGrid: { flexDirection: 'row', gap: 10 },
  statBox: { flex: 1, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 12, padding: 10, alignItems: 'center' },
  statVal: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  statLbl: { color: '#CBD5E1', fontSize: 11, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: { width: 50, height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  toolTitle: { fontSize: 16, fontWeight: '700' },
});

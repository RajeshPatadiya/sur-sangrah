import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { getCurrentPraharSnapshot, type PraharSnapshot } from '@/services/praharEngine';
import { CHROMATIC_PITCHES } from '@/services/tanpuraSynth';
import { useTheme } from '@/theme/ThemeProvider';
import type { Bhajan, PerformanceList } from '@/types/models';

export default function ArtistToolkitScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const [keepAwake, setKeepAwake] = useState(true);
  const [lists, setLists] = useState<PerformanceList[]>([]);
  const [favorites, setFavorites] = useState<Bhajan[]>([]);
  const [prahar, setPrahar] = useState<PraharSnapshot | null>(null);

  useEffect(() => {
    Promise.all([
      performanceRepo.listLists(),
      bhajanRepo.list({ favoritesOnly: true, limit: 6 }),
      getCurrentPraharSnapshot(),
    ]).then(([pl, favs, p]) => {
      setLists(pl);
      setFavorites(favs);
      setPrahar(p);
    });
  }, []);

  useEffect(() => {
    if (keepAwake) {
      activateKeepAwakeAsync('artist-toolkit').catch(() => undefined);
      return () => {
        deactivateKeepAwake('artist-toolkit');
      };
    }
  }, [keepAwake]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader
        title="Artist Live Toolkit"
        subtitle="Stage Controls • One-Handed Access"
        showBack
        rightAction={
          <Chip
            label={keepAwake ? 'Screen Awake' : 'Normal Sleep'}
            selected={keepAwake}
            onPress={() => setKeepAwake((v) => !v)}
          />
        }
      />

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {/* Quick Launch Row */}
        <View style={styles.quickGrid}>
          <PrimaryButton title="Tanpura" icon="radio" onPress={() => router.push('/riyaz/tanpura')} style={{ flex: 1 }} />
          <PrimaryButton title="Metronome" icon="speedometer" variant="secondary" onPress={() => router.push('/riyaz/metronome')} style={{ flex: 1 }} />
        </View>

        {prahar?.currentPrahar ? (
          <Card style={{ marginTop: 12 }}>
            <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800' }}>LIVE PRAHAR & RAAG REFERENCE</Text>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16, marginTop: 3, fontFamily: gujaratiFontBold }}>
              {prahar.currentPrahar.gujaratiName} ({prahar.formattedTime})
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
              Suggested: {prahar.recommendedRaags.map((r) => r.name).join(', ') || 'Any'} • Next in {prahar.remainingFormatted}
            </Text>
          </Card>
        ) : null}

        <SectionTitle title="Stage Performance Lists" />
        {lists.map((pl) => (
          <Card key={pl.id} onPress={() => router.push(`/performance/live/${pl.id}` as never)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '700', fontFamily: gujaratiFontBold }}>{pl.title}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  Est. {pl.estimatedMinutes} min • {pl.venue || pl.categoryName}
                </Text>
              </View>
              <View style={[styles.launchTag, { backgroundColor: colors.indigo }]}>
                <Ionicons name="mic" size={14} color={colors.gold} />
                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>Stage Mode</Text>
              </View>
            </View>
          </Card>
        ))}

        <SectionTitle title="Scale / Harmonium Sur Reference" />
        <Card>
          <View style={styles.scaleWrap}>
            {CHROMATIC_PITCHES.map((p) => (
              <View key={p.western} style={[styles.scaleBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                <Text style={{ color: colors.text, fontWeight: '800', fontSize: 13 }}>{p.western}</Text>
                <Text style={{ color: colors.primary, fontSize: 11, fontFamily: gujaratiFontBold }}>{p.gujaratiLabel}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>{p.baseHzOctave3} Hz</Text>
              </View>
            ))}
          </View>
        </Card>

        <SectionTitle title="Quick Stage Favorites (Teleprompter)" />
        {favorites.map((b) => (
          <Card key={b.id} onPress={() => router.push(`/bhajan/${b.id}` as never)}>
            <Text style={{ color: colors.text, fontWeight: '700', fontFamily: gujaratiFontBold }}>{b.title}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              {b.raagName || 'Bhajan'} • {b.scaleSur || 'Any Scale'}
            </Text>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  quickGrid: { flexDirection: 'row', gap: 10 },
  launchTag: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14 },
  scaleWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  scaleBox: { width: '23%', borderRadius: 8, borderWidth: 1, paddingVertical: 6, alignItems: 'center' },
});

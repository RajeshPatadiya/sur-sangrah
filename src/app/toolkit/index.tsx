import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { AppHeader, Card, Chip, PrimaryButton, SectionTitle } from '@/components/ui';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { getCurrentPraharSnapshot, type PraharSnapshot } from '@/services/praharEngine';
import {
  CHROMATIC_PITCHES,
  computeSaFrequencyHz,
  harmoniumReferenceEngine,
} from '@/services/tanpuraSynth';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Bhajan, PerformanceList } from '@/types/models';

export default function ArtistToolkitScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const { width } = useWindowDimensions();
  const isCompactPhone = width < 430;
  const innerCardWidth = Math.max(240, width - 56);
  const scaleCols = width < 380 ? 3 : width < 640 ? 4 : 6;
  const scaleBoxWidth = Math.floor((innerCardWidth - (scaleCols - 1) * 6) / scaleCols);
  const settings = useAppStore((s) => s.settings);
  const [keepAwake, setKeepAwake] = useState(true);
  const [lists, setLists] = useState<PerformanceList[]>([]);
  const [favorites, setFavorites] = useState<Bhajan[]>([]);
  const [prahar, setPrahar] = useState<PraharSnapshot | null>(null);
  const [harmoniumOctave, setHarmoniumOctave] = useState<number>(4);
  const [activeSurIndex, setActiveSurIndex] = useState<number | null>(null);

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

  useEffect(() => {
    return () => {
      harmoniumReferenceEngine.stop();
    };
  }, []);

  const handlePlaySur = async (noteIndex: number) => {
    setActiveSurIndex(noteIndex);
    const baseRefHz = settings?.tunerReferenceHz || 440;
    await harmoniumReferenceEngine.playNote(
      noteIndex,
      harmoniumOctave,
      () => {
        setActiveSurIndex((prev) => (prev === noteIndex ? null : prev));
      },
      baseRefHz
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="Artist Live Toolkit"
        subtitle="Stage Controls • Quick Access"
        showBack
        rightAction={
          <Chip
            label={isCompactPhone ? (keepAwake ? 'Awake' : 'Sleep') : keepAwake ? 'Screen Awake' : 'Normal Sleep'}
            selected={keepAwake}
            onPress={() => setKeepAwake((v) => !v)}
          />
        }
      />

      <ScrollView contentContainerStyle={{ padding: isCompactPhone ? 12 : 16, paddingBottom: 40 }}>
        {/* Quick Launch Row */}
        <View style={styles.quickGrid}>
          <PrimaryButton title="Tanpura" icon="radio" onPress={() => router.push('/riyaz/tanpura')} style={{ flex: 1, minWidth: isCompactPhone ? 102 : 110 }} />
          <PrimaryButton title="Metronome" icon="speedometer" variant="secondary" onPress={() => router.push('/riyaz/metronome')} style={{ flex: 1, minWidth: isCompactPhone ? 102 : 110 }} />
          <PrimaryButton title="Events" icon="calendar" variant="outline" onPress={() => router.push('/events' as never)} style={{ flex: 1, minWidth: isCompactPhone ? 102 : 110 }} />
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
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontFamily: gujaratiFontBold }}>{pl.title}</Text>
                <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12 }}>
                  Est. {pl.estimatedMinutes} min • {pl.venue || pl.categoryName}
                </Text>
              </View>
              <View style={[styles.launchTag, { backgroundColor: colors.indigo }]}>
                <Ionicons name="mic" size={14} color={colors.gold} />
                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>Stage</Text>
              </View>
            </View>
          </Card>
        ))}

        <SectionTitle
          title="Scale / Harmonium Sur Reference"
          actionLabel={activeSurIndex !== null ? 'Stop Tone' : undefined}
          onAction={
            activeSurIndex !== null
              ? () => {
                  harmoniumReferenceEngine.stop();
                  setActiveSurIndex(null);
                }
              : undefined
          }
        />
        <Card>
          <View style={{ gap: 8, marginBottom: 10 }}>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Tap any Sur key to hear Harmonium tone</Text>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {[3, 4, 5].map((oct) => (
                <Chip
                  key={oct}
                  label={oct === 3 ? 'Low (3)' : oct === 4 ? 'Mid (4)' : 'High (5)'}
                  selected={harmoniumOctave === oct}
                  onPress={() => setHarmoniumOctave(oct)}
                />
              ))}
            </View>
          </View>
          <View style={styles.scaleWrap}>
            {CHROMATIC_PITCHES.map((p) => {
              const isPlaying = activeSurIndex === p.index;
              const baseRefHz = settings?.tunerReferenceHz || 440;
              const hz = computeSaFrequencyHz(p.index, harmoniumOctave, 0, baseRefHz);
              return (
                <Pressable
                  key={p.western}
                  onPress={() => void handlePlaySur(p.index)}
                  accessibilityLabel={`Play harmonium ${p.western} ${p.gujaratiLabel}`}
                  style={[
                    styles.scaleBox,
                    {
                      width: scaleBoxWidth,
                      backgroundColor: isPlaying ? colors.primary : colors.surfaceMuted,
                      borderColor: isPlaying ? colors.gold : colors.border,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <Text style={{ color: isPlaying ? '#FFFFFF' : colors.text, fontWeight: '800', fontSize: 13 }}>
                      {p.western}
                    </Text>
                    <Ionicons
                      name={isPlaying ? 'volume-high' : 'volume-medium-outline'}
                      size={12}
                      color={isPlaying ? '#FDE68A' : colors.textMuted}
                    />
                  </View>
                  <Text style={{ color: isPlaying ? '#FDE68A' : colors.primary, fontSize: 11, fontFamily: gujaratiFontBold }}>
                    {p.gujaratiLabel}
                  </Text>
                  <Text style={{ color: isPlaying ? '#FFFBEB' : colors.textMuted, fontSize: 10 }}>{hz} Hz</Text>
                </Pressable>
              );
            })}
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
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  launchTag: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14 },
  scaleWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  scaleBox: { borderRadius: 8, borderWidth: 1, paddingVertical: 7, paddingHorizontal: 4, alignItems: 'center' },
});

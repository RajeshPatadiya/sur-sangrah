import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { AppHeader, Card, LoadingView, PrimaryButton, SectionTitle } from '@/components/ui';
import { activityRepo } from '@/db/repositories/activityRepo';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { favoriteRepo } from '@/db/repositories/favoriteRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import { trashRepo } from '@/db/repositories/trashRepo';
import { SEED_IDS } from '@/db/seed';
import { audioPlayerService } from '@/services/audioPlayerService';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Bhajan, MusicTrack, Raag } from '@/types/models';
import { confirmMoveToTrash } from '@/utils/confirmDialog';

export default function RaagDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, gujaratiFontBold } = useTheme();
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [raag, setRaag] = useState<Raag | null>(null);
  const [relatedBhajans, setRelatedBhajans] = useState<Bhajan[]>([]);
  const [relatedTracks, setRelatedTracks] = useState<MusicTrack[]>([]);
  const [riyazNotes, setRiyazNotes] = useState('');
  const [singingTime, setSingingTime] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    const r = await raagRepo.getRaagById(id);
    setRaag(r);
    if (r) {
      setRiyazNotes(r.riyazNotes);
      setSingingTime(r.singingTime);
      const [bList, mList] = await Promise.all([
        bhajanRepo.list({ raagId: r.id }),
        musicRepo.listTracks({ raagName: r.name }),
      ]);
      setRelatedBhajans(bList);
      setRelatedTracks(mList);
      await activityRepo.log({ eventType: 'raag_view', recordId: r.id, recordTitle: r.name });
    }
  }, [id]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  if (!raag) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <AppHeader title="Raag Details" showBack />
        <LoadingView />
      </SafeAreaView>
    );
  }

  const toggleFav = async () => {
    const updated = await raagRepo.createOrUpdateRaag({
      ...raag,
      isFavorite: !raag.isFavorite,
    });
    setRaag(updated);
    if (updated.isFavorite) {
      await favoriteRepo.addToGroup({
        groupId: SEED_IDS.favGroupRaags,
        targetType: 'raag',
        targetId: updated.id,
        title: `${updated.name} (${updated.gujaratiName})`,
        subtitle: `${updated.thaat} • ${updated.praharName}`,
      });
    }
    bumpRevision();
  };

  const saveEditablePrefs = async () => {
    const updated = await raagRepo.createOrUpdateRaag({
      ...raag,
      singingTime: singingTime.trim(),
      riyazNotes: riyazNotes.trim(),
    });
    setRaag(updated);
    bumpRevision();
    Alert.alert('Saved', 'Custom Raag timing and Riyaz notes updated.');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title={`${raag.name} • ${raag.gujaratiName}`}
        subtitle={`${raag.thaat} Thaat • ${raag.praharName}`}
        showBack
        rightAction={
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Pressable onPress={toggleFav} style={{ padding: 6 }}>
              <Ionicons
                name={raag.isFavorite ? 'heart' : 'heart-outline'}
                size={22}
                color={raag.isFavorite ? '#E11D48' : colors.text}
              />
            </Pressable>
            <Pressable
              onPress={async () => {
                const ok = await confirmMoveToTrash(raag.name);
                if (!ok) return;
                await trashRepo.moveToTrash('raag', raag.id);
                bumpRevision();
                router.back();
              }}
              style={{ padding: 6 }}
              accessibilityLabel="Move Raag to Trash"
            >
              <Ionicons name="trash-outline" size={21} color={colors.danger} />
            </Pressable>
          </View>
        }
      />

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Card>
          <Text style={[styles.subHead, { color: colors.primary }]}>CLASSICAL STRUCTURE</Text>
          <Text style={{ color: colors.text, fontWeight: '700', marginTop: 4 }}>Aaroh: {raag.aaroh || '—'}</Text>
          <Text style={{ color: colors.text, fontWeight: '700', marginTop: 4 }}>Avaroh: {raag.avaroh || '—'}</Text>
          <Text style={{ color: colors.primary, fontWeight: '700', marginTop: 4 }}>Pakad: {raag.pakad || '—'}</Text>
          <View style={styles.grid}>
            <Text style={{ color: colors.textSecondary }}>Thaat: {raag.thaat}</Text>
            <Text style={{ color: colors.textSecondary }}>Jaati: {raag.jaati}</Text>
            <Text style={{ color: colors.textSecondary }}>Vadi: {raag.vadi}</Text>
            <Text style={{ color: colors.textSecondary }}>Samvadi: {raag.samvadi}</Text>
            <Text style={{ color: colors.textSecondary }}>Mood: {raag.moodRasa}</Text>
            <Text style={{ color: colors.textSecondary }}>Prahar: {raag.praharName}</Text>
          </View>
          {raag.description ? (
            <Text style={{ color: colors.textSecondary, marginTop: 10, lineHeight: 19 }}>{raag.description}</Text>
          ) : null}
        </Card>

        <Card>
          <Text style={[styles.subHead, { color: colors.primary }]}>CUSTOM TRADITION & RIYAZ NOTES</Text>
          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
            Raag timings vary across gharanas and traditions; customize for your own preference:
          </Text>
          <TextInput
            value={singingTime}
            onChangeText={setSingingTime}
            placeholder="Preferred singing time"
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 8 }]}
          />
          <TextInput
            value={riyazNotes}
            onChangeText={setRiyazNotes}
            placeholder="Personal Riyaz & Alankar notes..."
            multiline
            style={[styles.input, { minHeight: 80, color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, marginTop: 8 }]}
          />
          <PrimaryButton title="Save Preferences" onPress={saveEditablePrefs} style={{ marginTop: 10 }} />
        </Card>

        <SectionTitle title={`Related Bhajans (${relatedBhajans.length})`} />
        {relatedBhajans.map((b) => (
          <Card key={b.id} onPress={() => router.push(`/bhajan/${b.id}` as never)}>
            <Text style={{ color: colors.text, fontWeight: '700', fontFamily: gujaratiFontBold }}>{b.title}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{b.poetWriter || b.scaleSur}</Text>
          </Card>
        ))}

        <SectionTitle title={`Related Audio Tracks (${relatedTracks.length})`} />
        {relatedTracks.map((t) => (
          <Card key={t.id} onPress={() => audioPlayerService.playTrack(t)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name="play-circle" size={24} color={colors.primary} />
              <View>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{t.title}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{t.singer || t.category}</Text>
              </View>
            </View>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  subHead: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 14 },
});

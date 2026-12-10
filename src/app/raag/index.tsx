import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { AppHeader, Card, Chip, EmptyState, PrimaryButton, SearchInput } from '@/components/ui';
import { raagRepo } from '@/db/repositories/raagRepo';
import { useAppStore } from '@/stores/useAppStore';
import { canPerformCapability, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Prahar, Raag, Thaat } from '@/types/models';

const PRAHAR_ICON_MAP: Record<string, keyof typeof Ionicons.glyphMap> = {
  sunrise: 'sunny-outline',
  sunny: 'sunny',
  'partly-sunny': 'partly-sunny',
  sunset: 'cloudy-night',
  moon: 'moon',
  sparkles: 'sparkles',
  star: 'star',
};

export default function RaagDatabaseScreen() {
  const { praharId: paramPraharId } = useLocalSearchParams<{ praharId?: string }>();
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const cloudUser = useAuthStore((s) => s.user);
  const perms = useAuthStore((s) => s.effectivePermissions);
  const canCreateEdit = cloudUser?.role === 'admin' || canPerformCapability(cloudUser, perms, 'canCreateEdit');

  const [raags, setRaags] = useState<Raag[]>([]);
  const [thaats, setThaats] = useState<Thaat[]>([]);
  const [prahars, setPrahars] = useState<Prahar[]>([]);
  const [search, setSearch] = useState('');
  const [thaatFilter, setThaatFilter] = useState('All');
  const [praharOverride, setPraharOverride] = useState<string | null>(null);
  const praharFilter = praharOverride ?? paramPraharId ?? 'All';
  const [moodFilter, setMoodFilter] = useState('All');
  const [favOnly, setFavOnly] = useState(false);
  const [createModal, setCreateModal] = useState(false);

  const [newName, setNewName] = useState('');
  const [newGuj, setNewGuj] = useState('');
  const [newThaat, setNewThaat] = useState('Kalyan');
  const [newAaroh, setNewAaroh] = useState('');
  const [newAvaroh, setNewAvaroh] = useState('');
  const [newPakad, setNewPakad] = useState('');
  const [newVadi, setNewVadi] = useState('');
  const [newSamvadi, setNewSamvadi] = useState('');

  const load = useCallback(async () => {
    const [rList, tList, pList] = await Promise.all([
      raagRepo.listRaags({
        search,
        thaat: thaatFilter,
        praharId: praharFilter,
        mood: moodFilter,
        favoritesOnly: favOnly,
      }),
      raagRepo.listThaats(),
      raagRepo.listPrahars(),
    ]);
    setRaags(rList);
    setThaats(tList);
    setPrahars(pList);
  }, [search, thaatFilter, praharFilter, moodFilter, favOnly]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  const handleSaveNewRaag = async () => {
    if (!newName.trim()) return;
    await raagRepo.createOrUpdateRaag({
      name: newName.trim(),
      gujaratiName: newGuj.trim(),
      thaat: newThaat,
      aaroh: newAaroh,
      avaroh: newAvaroh,
      pakad: newPakad,
      vadi: newVadi,
      samvadi: newSamvadi,
      praharId: praharFilter !== 'All' ? praharFilter : 'prahar-5',
      praharName:
        prahars.find((p) => p.id === (praharFilter !== 'All' ? praharFilter : 'prahar-5'))?.name ??
        'Pratham Prahar (Night)',
    });
    setCreateModal(false);
    setNewName('');
    setNewGuj('');
    bumpRevision();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="Raag & Prahar Database"
        subtitle="Editable Classical & Devotional Knowledge"
        showBack
        rightAction={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => router.push('/raag/timetable')}
              style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
              accessibilityLabel="Prahar Timetable"
            >
              <Ionicons name="time-outline" size={19} color={colors.primary} />
            </Pressable>
            {canCreateEdit ? (
              <Pressable
                onPress={() => setCreateModal(true)}
                style={[styles.hdrBtn, { backgroundColor: colors.primary }]}
                accessibilityLabel="Add Raag"
              >
                <Ionicons name="add" size={22} color="#FFFFFF" />
              </Pressable>
            ) : null}
          </View>
        }
      />

      <View style={{ padding: 14, gap: 8 }}>
        <SearchInput value={search} onChangeText={setSearch} placeholder="Search Raag, Thaat, Pakad, Mood..." />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chip label="Favorites" selected={favOnly} color="#E11D48" onPress={() => setFavOnly((v) => !v)} />
          <Chip label="All Thaats" selected={thaatFilter === 'All'} onPress={() => setThaatFilter('All')} />
          {thaats.map((t) => (
            <Chip key={t.id} label={t.name} selected={thaatFilter === t.name} onPress={() => setThaatFilter(t.name)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chip label="All Prahars" selected={praharFilter === 'All'} onPress={() => setPraharOverride('All')} />
          {prahars.map((p) => (
            <Chip
              key={p.id}
              label={p.timeOfDayLabel}
              selected={praharFilter === p.id}
              color={p.colorHex}
              onPress={() => setPraharOverride(p.id)}
            />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {['All', 'Devotional', 'Peaceful', 'Energetic', 'Majestic'].map((m) => (
            <Chip key={m} label={m === 'All' ? 'All Moods' : m} selected={moodFilter === m} onPress={() => setMoodFilter(m)} />
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={raags}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 40 }}
        ListEmptyComponent={
          <EmptyState icon="sparkles-outline" title="No Matching Raags" message="Adjust filters or add your own custom Raag entry." />
        }
        renderItem={({ item }) => (
          <Card onPress={() => router.push(`/raag/${item.id}` as never)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={[styles.raagIcon, { backgroundColor: `${item.colorHex}20` }]}>
                <Ionicons name={PRAHAR_ICON_MAP[item.iconKey] || 'musical-notes'} size={22} color={item.colorHex} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>
                    {item.name}
                  </Text>
                  <Text style={{ color: colors.primary, fontFamily: gujaratiFontBold, fontSize: 14 }}>
                    {item.gujaratiName}
                  </Text>
                  {item.isFavorite ? <Ionicons name="heart" size={14} color="#E11D48" /> : null}
                </View>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  Thaat: {item.thaat} • {item.praharName} ({item.singingTime})
                </Text>
                <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12, marginTop: 3 }}>
                  Vadi: {item.vadi} | Samvadi: {item.samvadi} • {item.moodRasa}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </Card>
        )}
      />

      <Modal visible={createModal} animationType="slide" onRequestClose={() => setCreateModal(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Add Custom Raag"
            rightAction={
              <Pressable onPress={() => setCreateModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
            <TextInput value={newName} onChangeText={setNewName} placeholder="Raag Name *" style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
            <TextInput value={newGuj} onChangeText={setNewGuj} placeholder="Gujarati Name" style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
            <TextInput value={newThaat} onChangeText={setNewThaat} placeholder="Thaat" style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
            <TextInput value={newVadi} onChangeText={setNewVadi} placeholder="Vadi" style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
            <TextInput value={newSamvadi} onChangeText={setNewSamvadi} placeholder="Samvadi" style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
            <TextInput value={newAaroh} onChangeText={setNewAaroh} placeholder="Aaroh (S R G M P D N S')" style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
            <TextInput value={newAvaroh} onChangeText={setNewAvaroh} placeholder="Avaroh (S' N D P M G R S)" style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
            <TextInput value={newPakad} onChangeText={setNewPakad} placeholder="Pakad" style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
            <PrimaryButton title="Save Raag" onPress={handleSaveNewRaag} />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hdrBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  raagIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  input: { borderWidth: 1, borderRadius: 10, padding: 11, fontSize: 15 },
});

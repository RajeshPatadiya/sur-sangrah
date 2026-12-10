import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { AppHeader, Chip, PrimaryButton, safeGoBack } from '@/components/ui';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import { saakhiRepo } from '@/db/repositories/saakhiRepo';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Category, Raag, SaakhiItem } from '@/types/models';

export default function BhajanEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { colors, gujaratiFontRegular } = useTheme();
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [categories, setCategories] = useState<Category[]>([]);
  const [raags, setRaags] = useState<Raag[]>([]);
  const [entryType, setEntryType] = useState<'bhajan' | 'santvani' | 'song'>('bhajan');
  const [title, setTitle] = useState('');
  const [alternateTitle, setAlternateTitle] = useState('');
  const [saakhiDoha, setSaakhiDoha] = useState('');
  const [linkedSaakhiId, setLinkedSaakhiId] = useState<string | null>(null);
  const [saakhiLibrary, setSaakhiLibrary] = useState<SaakhiItem[]>([]);
  const [saakhiPickerOpen, setSaakhiPickerOpen] = useState(false);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [gujaratiLyrics, setGujaratiLyrics] = useState('');
  const [hindiLyrics, setHindiLyrics] = useState('');
  const [otherLyrics, setOtherLyrics] = useState('');
  const [poetWriter, setPoetWriter] = useState('');
  const [singer, setSinger] = useState('');
  const [traditionalSource, setTraditionalSource] = useState('');
  const [raagName, setRaagName] = useState('');
  const [raagId, setRaagId] = useState<string | null>(null);
  const [thaat, setThaat] = useState('');
  const [prahar, setPrahar] = useState('');
  const [scaleSur, setScaleSur] = useState('');
  const [taal, setTaal] = useState('');
  const [laya, setLaya] = useState('');
  const [notes, setNotes] = useState('');
  const [tagsText, setTagsText] = useState('');

  useEffect(() => {
    Promise.all([categoryRepo.listCategories('bhajan'), raagRepo.listRaags(), saakhiRepo.list()]).then(
      ([cats, rList, sList]) => {
        setCategories(cats);
        setRaags(rList);
        setSaakhiLibrary(sList);
        if (!id && cats.length > 0) setCategoryId(cats[0].id);
      }
    );

    if (id) {
      bhajanRepo.getById(id).then((b) => {
        if (!b) return;
        setEntryType(b.entryType);
        setTitle(b.title);
        setAlternateTitle(b.alternateTitle);
        setSaakhiDoha(b.saakhiDoha ?? '');
        setLinkedSaakhiId(b.linkedSaakhiId ?? null);
        setCategoryId(b.categoryId);
        setGujaratiLyrics(b.gujaratiLyrics);
        setHindiLyrics(b.hindiLyrics);
        setOtherLyrics(b.otherLyrics);
        setPoetWriter(b.poetWriter);
        setSinger(b.singer);
        setTraditionalSource(b.traditionalSource);
        setRaagId(b.raagId);
        setRaagName(b.raagName);
        setThaat(b.thaat);
        setPrahar(b.prahar);
        setScaleSur(b.scaleSur);
        setTaal(b.taal);
        setLaya(b.laya);
        setNotes(b.notes);
        setTagsText(b.tags.join(', '));
      });
    }
  }, [id]);

  const handleSave = async () => {
    if (!title.trim()) return;
    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      entryType,
      title: title.trim(),
      alternateTitle: alternateTitle.trim(),
      saakhiDoha,
      linkedSaakhiId,
      categoryId,
      gujaratiLyrics,
      hindiLyrics,
      otherLyrics,
      poetWriter: poetWriter.trim(),
      singer: singer.trim(),
      traditionalSource: traditionalSource.trim(),
      raagId,
      raagName: raagName.trim(),
      thaat: thaat.trim(),
      prahar: prahar.trim(),
      scaleSur: scaleSur.trim(),
      taal: taal.trim(),
      laya: laya.trim(),
      notes: notes.trim(),
      tags,
    };

    if (id) {
      await bhajanRepo.update(id, payload);
    } else {
      await bhajanRepo.create(payload);
    }
    bumpRevision();
    safeGoBack('/(tabs)/library');
  };

  const fieldStyle = [
    styles.input,
    {
      color: colors.text,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      fontFamily: gujaratiFontRegular,
    },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title={id ? 'Edit Bhajan / Song' : 'New Bhajan / Song'}
        subtitle="Saved offline in SQLite • Auto-queued for Google Drive"
        showBack
      />
      <ScrollView contentContainerStyle={styles.form}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>Type</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['bhajan', 'santvani', 'song'] as const).map((t) => (
            <Chip key={t} label={t.toUpperCase()} selected={entryType === t} onPress={() => setEntryType(t)} />
          ))}
        </View>

        <Text style={[styles.label, { color: colors.textSecondary }]}>Title *</Text>
        <TextInput value={title} onChangeText={setTitle} placeholder="ભજનનું શીર્ષક / Title" placeholderTextColor={colors.textMuted} style={fieldStyle} />

        <Text style={[styles.label, { color: colors.textSecondary }]}>Alternate / Transliterated Title</Text>
        <TextInput value={alternateTitle} onChangeText={setAlternateTitle} placeholder="English or alternate title" placeholderTextColor={colors.textMuted} style={fieldStyle} />

        <Text style={[styles.label, { color: colors.textSecondary }]}>Category</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {categories.map((c) => (
            <Chip
              key={c.id}
              label={c.gujaratiName || c.name}
              selected={categoryId === c.id}
              color={c.color}
              onPress={() => setCategoryId(c.id)}
            />
          ))}
        </ScrollView>

        <Text style={[styles.label, { color: colors.textSecondary }]}>Opening Saakhi / Doha (Optional)</Text>
        <TextInput
          value={saakhiDoha}
          onChangeText={setSaakhiDoha}
          placeholder="પ્રારંભિક સાખી કે દુહો અહીં લખો..."
          placeholderTextColor={colors.textMuted}
          multiline
          style={[fieldStyle, { minHeight: 74, textAlignVertical: 'top' }]}
        />
        {saakhiLibrary.length > 0 ? (
          <PrimaryButton
            title={saakhiPickerOpen ? 'Hide Saakhi / Doha Picker' : 'Pick from Master Saakhi / Doha Library'}
            icon="bookmarks-outline"
            variant="outline"
            onPress={() => setSaakhiPickerOpen((v) => !v)}
          />
        ) : null}
        {saakhiPickerOpen ? (
          <View style={{ gap: 6, marginTop: 4 }}>
            {saakhiLibrary.slice(0, 12).map((s) => (
              <Pressable
                key={s.id}
                onPress={() => {
                  setSaakhiDoha(s.contentGujarati || s.contentHindi || s.contentOther);
                  setLinkedSaakhiId(s.id);
                  setSaakhiPickerOpen(false);
                }}
                style={{
                  padding: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: linkedSaakhiId === s.id ? colors.primary : colors.border,
                  backgroundColor: colors.surfaceMuted,
                }}
              >
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>
                  [{s.verseType.toUpperCase()}] {s.title}
                </Text>
                <Text numberOfLines={2} style={{ color: colors.textSecondary, fontSize: 11, marginTop: 2, fontFamily: gujaratiFontRegular }}>
                  {s.contentGujarati || s.contentHindi}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Text style={[styles.label, { color: colors.textSecondary }]}>Gujarati Lyrics</Text>
        <TextInput
          value={gujaratiLyrics}
          onChangeText={setGujaratiLyrics}
          placeholder="ગુજરાતી શબ્દો અહીં લખો..."
          placeholderTextColor={colors.textMuted}
          multiline
          style={[fieldStyle, { minHeight: 130, textAlignVertical: 'top' }]}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>Hindi Lyrics (Optional)</Text>
        <TextInput
          value={hindiLyrics}
          onChangeText={setHindiLyrics}
          placeholder="हिंदी शब्द..."
          placeholderTextColor={colors.textMuted}
          multiline
          style={[fieldStyle, { minHeight: 90, textAlignVertical: 'top' }]}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>Other Language Lyrics (Optional)</Text>
        <TextInput
          value={otherLyrics}
          onChangeText={setOtherLyrics}
          placeholder="English / Sanskrit / Regional..."
          placeholderTextColor={colors.textMuted}
          multiline
          style={[fieldStyle, { minHeight: 75, textAlignVertical: 'top' }]}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>Raag Association (Tap to Autofill)</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {raags.map((r) => (
            <Chip
              key={r.id}
              label={r.name}
              selected={raagId === r.id}
              onPress={() => {
                setRaagId(r.id);
                setRaagName(r.name);
                setThaat(r.thaat);
                setPrahar(r.praharName);
              }}
            />
          ))}
        </ScrollView>

        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Poet / Writer</Text>
            <TextInput value={poetWriter} onChangeText={setPoetWriter} placeholder="Narsinh Mehta..." placeholderTextColor={colors.textMuted} style={fieldStyle} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Singer</Text>
            <TextInput value={singer} onChangeText={setSinger} placeholder="Singer name" placeholderTextColor={colors.textMuted} style={fieldStyle} />
          </View>
        </View>

        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Scale / Sur</Text>
            <TextInput value={scaleSur} onChangeText={setScaleSur} placeholder="C# / કાળી 1" placeholderTextColor={colors.textMuted} style={fieldStyle} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Taal / Laya</Text>
            <TextInput value={taal} onChangeText={setTaal} placeholder="Kaharva / Dadra" placeholderTextColor={colors.textMuted} style={fieldStyle} />
          </View>
        </View>

        <Text style={[styles.label, { color: colors.textSecondary }]}>Tags (Comma separated)</Text>
        <TextInput value={tagsText} onChangeText={setTagsText} placeholder="Ramapir, Morning, Satsang" placeholderTextColor={colors.textMuted} style={fieldStyle} />

        <Text style={[styles.label, { color: colors.textSecondary }]}>Notes</Text>
        <TextInput value={notes} onChangeText={setNotes} placeholder="Performance or musical cues..." placeholderTextColor={colors.textMuted} multiline style={[fieldStyle, { minHeight: 75 }]} />

        <PrimaryButton title={id ? 'Save Changes' : 'Save Composition'} icon="checkmark-circle" onPress={handleSave} style={{ marginTop: 12 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  form: { padding: 16, gap: 8, paddingBottom: 60 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 6, textTransform: 'uppercase' },
  input: { borderWidth: 1, borderRadius: 10, padding: 11, fontSize: 15 },
  row2: { flexDirection: 'row', gap: 10 },
});

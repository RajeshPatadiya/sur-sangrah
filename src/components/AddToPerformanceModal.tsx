import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { performanceRepo } from '@/db/repositories/performanceRepo';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Bhajan, Category, PDFBook, PerformanceList } from '@/types/models';
import { Chip, PrimaryButton } from './ui';

type SourcePayload =
  | { kind: 'pdf_page'; pdfBook: PDFBook; pageNumber: number }
  | { kind: 'bhajan'; bhajan: Bhajan };

export function AddToPerformanceModal({
  visible,
  onClose,
  source,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  source: SourcePayload | null;
  onSaved?: (listId: string) => void;
}) {
  const { colors, gujaratiFontBold, gujaratiFontRegular } = useTheme();
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [lists, setLists] = useState<PerformanceList[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedListId, setSelectedListId] = useState<string>('');
  const [newListTitle, setNewListTitle] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('સંતવાણી');
  const [customTitle, setCustomTitle] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!visible || !source) return;
    let active = true;
    Promise.all([performanceRepo.listLists(), categoryRepo.listCategories('bhajan')]).then(
      ([pl, cats]) => {
        if (!active) return;
        setLists(pl);
        setCategories(cats);
        if (pl.length > 0) {
          setSelectedListId(pl[0].id);
          setMode('existing');
        } else {
          setMode('new');
        }
        if (source.kind === 'pdf_page') {
          setCustomTitle(`${source.pdfBook.title} — Page ${source.pageNumber}`);
        } else {
          setCustomTitle(source.bhajan.title);
        }
        setNotes('');
      }
    );
    return () => {
      active = false;
    };
  }, [visible, source]);

  if (!source) return null;

  const handleSave = async () => {
    let targetListId = selectedListId;
    if (mode === 'new' || !targetListId) {
      if (!newListTitle.trim()) return;
      const created = await performanceRepo.createList({
        title: newListTitle.trim(),
        categoryName: selectedCategory,
      });
      targetListId = created.id;
    }

    if (source.kind === 'pdf_page') {
      await performanceRepo.addPdfPageToPerformanceList({
        performanceListId: targetListId,
        pdfBookId: source.pdfBook.id,
        cloudFileId: source.pdfBook.cloudFileId,
        pdfTitle: source.pdfBook.title,
        pageNumber: source.pageNumber,
        customTitle: customTitle.trim() || `${source.pdfBook.title} (p.${source.pageNumber})`,
        categoryName: selectedCategory,
        notes: notes.trim(),
      });
    } else {
      await performanceRepo.addItem({
        performanceListId: targetListId,
        itemKind: source.bhajan.entryType,
        title: customTitle.trim() || source.bhajan.title,
        categoryName: selectedCategory,
        sourceLabel: source.bhajan.poetWriter || 'Bhajan Library',
        bhajanId: source.bhajan.id,
        musicTrackId: source.bhajan.musicTrackId,
        raagName: source.bhajan.raagName,
        prahar: source.bhajan.prahar,
        scaleSur: source.bhajan.scaleSur,
        notes: notes.trim(),
      });
    }

    bumpRevision();
    onSaved?.(targetListId);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text, fontFamily: gujaratiFontBold }]}>
              Add to Performance List
            </Text>
            <Pressable onPress={onClose}>
              <Ionicons name="close" size={22} color={colors.text} />
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 480 }} contentContainerStyle={{ gap: 12 }}>
            {source.kind === 'pdf_page' ? (
              <View style={[styles.sourceBanner, { backgroundColor: colors.badgeBg }]}>
                <Ionicons name="document-text" size={18} color={colors.badgeText} />
                <Text style={{ color: colors.badgeText, fontWeight: '700', flex: 1 }}>
                  {source.pdfBook.title} • Exact Page {source.pageNumber}
                </Text>
              </View>
            ) : null}

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Chip
                label="Existing List"
                selected={mode === 'existing'}
                onPress={() => setMode('existing')}
              />
              <Chip
                label="+ Create New List"
                selected={mode === 'new'}
                onPress={() => setMode('new')}
              />
            </View>

            {mode === 'existing' ? (
              <View style={{ gap: 6 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Select Performance List</Text>
                {lists.map((l) => (
                  <Pressable
                    key={l.id}
                    onPress={() => setSelectedListId(l.id)}
                    style={[
                      styles.listRow,
                      {
                        borderColor: selectedListId === l.id ? colors.primary : colors.border,
                        backgroundColor: colors.surfaceMuted,
                      },
                    ]}
                  >
                    <Ionicons
                      name={selectedListId === l.id ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={colors.primary}
                    />
                    <Text style={{ color: colors.text, fontWeight: '600', fontFamily: gujaratiFontRegular }}>
                      {l.title}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <View style={{ gap: 6 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>New Performance List Name</Text>
                <TextInput
                  value={newListTitle}
                  onChangeText={setNewListTitle}
                  placeholder="e.g. રામાપીર ભજન સંધ્યા"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                />
              </View>
            )}

            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {categories.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.gujaratiName || c.name}
                    selected={selectedCategory === (c.gujaratiName || c.name)}
                    onPress={() => setSelectedCategory(c.gujaratiName || c.name)}
                  />
                ))}
              </ScrollView>
            </View>

            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Custom Title</Text>
              <TextInput
                value={customTitle}
                onChangeText={setCustomTitle}
                placeholder="e.g. રામાપીરનું ભજન"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, fontFamily: gujaratiFontRegular },
                ]}
              />
            </View>

            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Stage Notes (Optional)</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Scale, tempo, intro remarks..."
                placeholderTextColor={colors.textMuted}
                multiline
                style={[
                  styles.input,
                  { minHeight: 68, color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted },
                ]}
              />
            </View>
          </ScrollView>

          <View style={styles.actions}>
            <PrimaryButton title="Cancel" variant="outline" onPress={onClose} style={{ flex: 1 }} />
            <PrimaryButton title="Save to List" icon="checkmark" onPress={handleSave} style={{ flex: 1.4 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
    gap: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: '700' },
  sourceBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10 },
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 10, borderWidth: 1 },
  input: { borderWidth: 1, borderRadius: 10, padding: 11, fontSize: 15 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
});

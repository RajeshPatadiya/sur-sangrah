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
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { AppHeader, Card, EmptyState, LoadingView, PrimaryButton } from '@/components/ui';
import { OwnerBadge } from '@/components/OwnerBadge';
import { canUserDeleteRecord, canUserModifyRecord } from '@/services/planEntitlements';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { saakhiRepo } from '@/db/repositories/saakhiRepo';
import { trashRepo } from '@/db/repositories/trashRepo';
import { canPerformCapability, useAuthStore } from '@/stores/useAuthStore';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Bhajan, SaakhiItem, SaakhiVerseType } from '@/types/models';
import { confirmMoveToTrash, showNotice } from '@/utils/confirmDialog';
import { copyTextToClipboardOrShare } from '@/utils/platformFile';

const VERSE_TYPES: { key: SaakhiVerseType | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'saakhi', label: 'Saakhi (સાખી)' },
  { key: 'doha', label: 'Doha (દુહો)' },
  { key: 'chhaand', label: 'Chhaand (છંદ)' },
  { key: 'soratha', label: 'Soratha (સોરઠો)' },
  { key: 'chopai', label: 'Chopai (ચોપાઈ)' },
];

export default function MasterSaakhiScreen() {
  const { colors, gujaratiFontRegular, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const user = useAuthStore((s) => s.user);
  const perms = useAuthStore((s) => s.effectivePermissions);
  const canCreateEdit = canPerformCapability(user, perms, 'canCreateEdit');
  const canDelete = canPerformCapability(user, perms, 'canDelete');

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<SaakhiItem[]>([]);
  const [bhajans, setBhajans] = useState<Bhajan[]>([]);
  const [verseFilter, setVerseFilter] = useState<SaakhiVerseType | 'all'>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [search, setSearch] = useState('');

  const [editorVisible, setEditorVisible] = useState(false);
  const [editingItem, setEditingItem] = useState<SaakhiItem | null>(null);
  const [verseType, setVerseType] = useState<SaakhiVerseType>('saakhi');
  const [title, setTitle] = useState('');
  const [contentGujarati, setContentGujarati] = useState('');
  const [contentHindi, setContentHindi] = useState('');
  const [contentOther, setContentOther] = useState('');
  const [meaningNotes, setMeaningNotes] = useState('');
  const [poetWriter, setPoetWriter] = useState('');
  const [raagName, setRaagName] = useState('');
  const [categoryLabel, setCategoryLabel] = useState('Santvani Saakhi');
  const [saving, setSaving] = useState(false);

  const [linkModalItem, setLinkModalItem] = useState<SaakhiItem | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([
      saakhiRepo.list({
        verseType: verseFilter === 'all' ? undefined : verseFilter,
        favoritesOnly,
        search,
      }),
      bhajanRepo.list(),
    ])
      .then(([list, bhajanList]) => {
        if (!active) return;
        setItems(list);
        setBhajans(bhajanList);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [verseFilter, favoritesOnly, search, dataRevision]);

  const openEditor = (item?: SaakhiItem) => {
    if (item) {
      setEditingItem(item);
      setVerseType(item.verseType);
      setTitle(item.title);
      setContentGujarati(item.contentGujarati);
      setContentHindi(item.contentHindi);
      setContentOther(item.contentOther);
      setMeaningNotes(item.meaningNotes);
      setPoetWriter(item.poetWriter);
      setRaagName(item.raagName);
      setCategoryLabel(item.categoryLabel);
    } else {
      setEditingItem(null);
      setVerseType(verseFilter === 'all' ? 'saakhi' : verseFilter);
      setTitle('');
      setContentGujarati('');
      setContentHindi('');
      setContentOther('');
      setMeaningNotes('');
      setPoetWriter('');
      setRaagName('');
      setCategoryLabel('Santvani Saakhi');
    }
    setEditorVisible(true);
  };

  const handleSave = async () => {
    if (!title.trim()) {
      showNotice('Title Required', 'Please enter a title for this Saakhi / Doha / Chhaand.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        verseType,
        title: title.trim(),
        contentGujarati,
        contentHindi,
        contentOther,
        meaningNotes,
        poetWriter,
        raagName,
        categoryLabel,
      };
      if (editingItem) {
        await saakhiRepo.update(editingItem.id, payload);
      } else {
        await saakhiRepo.create(payload);
      }
      bumpRevision();
      setEditorVisible(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: SaakhiItem) => {
    const ok = await confirmMoveToTrash(item.title);
    if (!ok) return;
    await trashRepo.moveToTrash('saakhi_item', item.id);
    bumpRevision();
  };

  const attachToBhajan = async (saakhi: SaakhiItem, bhajan: Bhajan) => {
    const verseText = saakhi.contentGujarati || saakhi.contentHindi || saakhi.contentOther || saakhi.title;
    await Promise.all([
      bhajanRepo.update(bhajan.id, {
        saakhiDoha: verseText,
        linkedSaakhiId: saakhi.id,
      }),
      saakhiRepo.update(saakhi.id, { linkedBhajanId: bhajan.id }),
    ]);
    bumpRevision();
    setLinkModalItem(null);
    showNotice('Linked', `Attached "${saakhi.title}" to "${bhajan.title}".`);
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title="Saakhi / Doha / Chhaand"
        subtitle={`${items.length} Classical Verses`}
        rightAction={
          canCreateEdit ? (
            <Pressable
              onPress={() => openEditor()}
              style={[styles.addBtn, { backgroundColor: colors.primary }]}
              accessibilityLabel="Add Saakhi or Doha"
            >
              <Ionicons name="add" size={20} color="#FFFFFF" />
            </Pressable>
          ) : null
        }
      />

      <View style={{ paddingHorizontal: 14, paddingTop: 10, gap: 10 }}>
        <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search Saakhi, Doha, Chhaand, Poet..."
            placeholderTextColor={colors.textMuted}
            style={{ flex: 1, color: colors.text, fontSize: 13 }}
          />
          <Pressable onPress={() => setFavoritesOnly((v) => !v)} style={{ padding: 4 }}>
            <Ionicons name={favoritesOnly ? 'heart' : 'heart-outline'} size={18} color={colors.danger} />
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 4 }}>
            {VERSE_TYPES.map((vt) => (
              <Pressable
                key={vt.key}
                onPress={() => setVerseFilter(vt.key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: verseFilter === vt.key ? colors.primary : colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={{ color: verseFilter === vt.key ? '#FFFFFF' : colors.text, fontWeight: '700', fontSize: 12 }}>
                  {vt.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </View>

      {loading ? (
        <LoadingView label="Loading Saakhi / Doha Master Library..." />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 48 }}>
          {items.length === 0 ? (
            <EmptyState
              icon="bookmarks-outline"
              title="No verses found"
              message="Add a Saakhi, Doha, Chhaand or adjust your filter."
            />
          ) : (
            items.map((item) => {
              const linkedBhajan = item.linkedBhajanId
                ? bhajans.find((b) => b.id === item.linkedBhajanId)
                : null;
              return (
                <Card key={item.id}>
                  <View style={styles.cardHeader}>
                    <View style={[styles.typeBadge, { backgroundColor: `${colors.primary}18` }]}>
                      <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 10 }}>
                        {item.verseType.toUpperCase()}
                      </Text>
                    </View>
                    <OwnerBadge ownerUserId={item.ownerUserId} compact />
                    <Text numberOfLines={1} style={{ flex: 1, color: colors.textSecondary, fontSize: 11, fontWeight: '600' }}>
                      {item.categoryLabel}
                    </Text>
                    <Pressable
                      onPress={() => void saakhiRepo.toggleFavorite(item.id).then(() => bumpRevision())}
                      style={{ padding: 4 }}
                    >
                      <Ionicons
                        name={item.isFavorite ? 'heart' : 'heart-outline'}
                        size={18}
                        color={item.isFavorite ? colors.danger : colors.textMuted}
                      />
                    </Pressable>
                  </View>

                  <Text style={[styles.itemTitle, { color: colors.text, fontFamily: gujaratiFontBold }]}>
                    {item.title}
                  </Text>

                  {item.contentGujarati ? (
                    <Text selectable style={[styles.verseBody, { color: colors.text, fontFamily: gujaratiFontRegular }]}>
                      {item.contentGujarati}
                    </Text>
                  ) : null}
                  {item.contentHindi ? (
                    <Text selectable style={[styles.verseBody, { color: colors.textSecondary }]}>
                      {item.contentHindi}
                    </Text>
                  ) : null}
                  {item.contentOther ? (
                    <Text selectable style={[styles.verseBody, { color: colors.textSecondary }]}>
                      {item.contentOther}
                    </Text>
                  ) : null}

                  <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 6 }}>
                    {item.poetWriter ? `Poet: ${item.poetWriter}` : ''}
                    {item.raagName ? ` • Raag: ${item.raagName}` : ''}
                  </Text>
                  {item.meaningNotes ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4, fontStyle: 'italic' }}>
                      {item.meaningNotes}
                    </Text>
                  ) : null}

                  {linkedBhajan ? (
                    <Pressable
                      onPress={() => router.push(`/bhajan/${linkedBhajan.id}` as never)}
                      style={[styles.linkedPill, { backgroundColor: `${colors.secondary}15` }]}
                    >
                      <Ionicons name="musical-notes" size={13} color={colors.secondary} />
                      <Text numberOfLines={1} style={{ color: colors.secondary, fontSize: 11, fontWeight: '700', flex: 1 }}>
                        Linked Bhajan: {linkedBhajan.title}
                      </Text>
                    </Pressable>
                  ) : null}

                  <View style={styles.actionsRow}>
                    <Pressable
                      onPress={() => {
                        const text = item.contentGujarati || item.contentHindi || item.contentOther || item.title;
                        void copyTextToClipboardOrShare(text, item.title).then((mode) => {
                          if (mode === 'copied') showNotice('Copied', `"${item.title}" copied to clipboard.`);
                        });
                      }}
                      style={[styles.smallBtn, { backgroundColor: colors.surfaceMuted }]}
                    >
                      <Ionicons name="copy-outline" size={14} color={colors.text} />
                      <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>Copy</Text>
                    </Pressable>
                    {canCreateEdit && canUserModifyRecord(user, item.ownerUserId, perms) ? (
                      <>
                        <Pressable
                          onPress={() => setLinkModalItem(item)}
                          style={[styles.smallBtn, { backgroundColor: `${colors.secondary}18` }]}
                        >
                          <Ionicons name="link" size={14} color={colors.secondary} />
                          <Text style={{ color: colors.secondary, fontSize: 11, fontWeight: '700' }}>Link Bhajan</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => openEditor(item)}
                          style={[styles.smallBtn, { backgroundColor: `${colors.primary}18` }]}
                        >
                          <Ionicons name="create-outline" size={14} color={colors.primary} />
                          <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>Edit</Text>
                        </Pressable>
                      </>
                    ) : null}
                    {canDelete && canUserDeleteRecord(user, item.ownerUserId, perms) ? (
                      <Pressable
                        onPress={() => handleDelete(item)}
                        style={[styles.smallBtn, { backgroundColor: `${colors.danger}15` }]}
                      >
                        <Ionicons name="trash-outline" size={14} color={colors.danger} />
                      </Pressable>
                    ) : null}
                  </View>
                </Card>
              );
            })
          )}
        </ScrollView>
      )}

      {/* Editor Modal */}
      <Modal visible={editorVisible} animationType="slide" onRequestClose={() => setEditorVisible(false)}>
        <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title={editingItem ? 'Edit Saakhi / Doha / Chhaand' : 'New Saakhi / Doha / Chhaand'}
            showHome={false}
            rightAction={
              <Pressable onPress={() => setEditorVisible(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <ScrollView contentContainerStyle={{ padding: 14, gap: 10 }}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Verse Type</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {VERSE_TYPES.filter((v) => v.key !== 'all').map((v) => (
                <Pressable
                  key={v.key}
                  onPress={() => setVerseType(v.key as SaakhiVerseType)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: verseType === v.key ? colors.primary : colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: verseType === v.key ? '#FFFFFF' : colors.text, fontWeight: '700', fontSize: 12 }}>
                    {v.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>Title *</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="e.g., સતગુરુ મહિમા સાખી"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface, fontFamily: gujaratiFontRegular }]}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>Gujarati Verse</Text>
            <TextInput
              value={contentGujarati}
              onChangeText={setContentGujarati}
              multiline
              placeholder="ગુજરાતી સાખી, દુહો અથવા છંદ..."
              placeholderTextColor={colors.textMuted}
              style={[styles.textArea, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface, fontFamily: gujaratiFontRegular }]}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>Hindi Verse (Optional)</Text>
            <TextInput
              value={contentHindi}
              onChangeText={setContentHindi}
              multiline
              placeholder="हिन्दी साखी / दोहा..."
              placeholderTextColor={colors.textMuted}
              style={[styles.textArea, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>English / Other Transliteration</Text>
            <TextInput
              value={contentOther}
              onChangeText={setContentOther}
              multiline
              placeholder="Optional Roman transliteration..."
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>Poet / Tradition</Text>
            <TextInput
              value={poetWriter}
              onChangeText={setPoetWriter}
              placeholder="e.g., Sant Kabir, Gangasati, Narsinh Mehta"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Suggested Raag</Text>
                <TextInput
                  value={raagName}
                  onChangeText={setRaagName}
                  placeholder="e.g., Bhairavi"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Category Label</Text>
                <TextInput
                  value={categoryLabel}
                  onChangeText={setCategoryLabel}
                  placeholder="Santvani Saakhi"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                />
              </View>
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>Meaning / Usage Notes</Text>
            <TextInput
              value={meaningNotes}
              onChangeText={setMeaningNotes}
              multiline
              placeholder="Meaning, context, or when to sing on stage..."
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />

            <PrimaryButton title={saving ? 'Saving...' : 'Save Verse'} icon="save" disabled={saving} onPress={() => void handleSave()} />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Attach to Bhajan Picker Modal */}
      <Modal visible={Boolean(linkModalItem)} animationType="slide" onRequestClose={() => setLinkModalItem(null)}>
        <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Attach Saakhi to Bhajan"
            subtitle={linkModalItem?.title}
            showHome={false}
            rightAction={
              <Pressable onPress={() => setLinkModalItem(null)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <ScrollView contentContainerStyle={{ padding: 14, gap: 8 }}>
            {bhajans.map((b) => (
              <Card key={b.id} onPress={() => linkModalItem && void attachToBhajan(linkModalItem, b)}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14, fontFamily: gujaratiFontBold }}>
                  {b.title}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 2 }}>
                  {b.entryType.toUpperCase()} {b.poetWriter ? `• ${b.poetWriter}` : ''}
                </Text>
              </Card>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  addBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, borderWidth: 1 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  itemTitle: { fontSize: 16, fontWeight: '800', marginBottom: 6 },
  verseBody: { fontSize: 15, lineHeight: 23, marginBottom: 4 },
  linkedPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, marginTop: 8 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  label: { fontSize: 12, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  textArea: { minHeight: 88, borderWidth: 1, borderRadius: 10, padding: 10, textAlignVertical: 'top', fontSize: 14, lineHeight: 22 },
});

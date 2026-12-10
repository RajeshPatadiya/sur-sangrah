import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader, Card, PrimaryButton } from '@/components/ui';
import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import {
  formatExtractedPdfExport,
  parseExtractedPdfTextToBhajans,
  type ExtractedPdfPage,
  type ParsedPdfBhajanCandidate,
} from '@/services/pdfBhajanSplitter';
import { canPerformCapability, useAuthStore } from '@/stores/useAuthStore';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { Category, PDFBook } from '@/types/models';
import { showNotice } from '@/utils/confirmDialog';
import { copyTextToClipboardOrShare, saveDocumentFile } from '@/utils/platformFile';
import type { PdfViewerRef } from './PdfViewer.types';

interface Props {
  visible: boolean;
  book: PDFBook;
  currentPage: number;
  totalPages: number;
  pdfRef: React.RefObject<PdfViewerRef | null>;
  isDrmLocked: boolean;
  onClose: () => void;
}

type ScopeMode = 'current' | 'range' | 'full';
type ExportFormat = 'txt' | 'md' | 'json' | 'csv';

export function PdfOcrImportModal({
  visible,
  book,
  currentPage,
  totalPages,
  pdfRef,
  isDrmLocked,
  onClose,
}: Props) {
  const { colors, gujaratiFontRegular } = useTheme();
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const cloudUser = useAuthStore((s) => s.user);
  const effectivePerms = useAuthStore((s) => s.effectivePermissions);
  const canExport = canPerformCapability(cloudUser, effectivePerms, 'canExport');
  const canCreateEdit = canPerformCapability(cloudUser, effectivePerms, 'canCreateEdit');

  const [scope, setScope] = useState<ScopeMode>('current');
  const [rangeStart, setRangeStart] = useState(String(currentPage));
  const [rangeEnd, setRangeEnd] = useState(String(Math.min(totalPages || currentPage + 4, currentPage + 4)));
  const [enableOcr, setEnableOcr] = useState(true);

  const [extracting, setExtracting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [pages, setPages] = useState<ExtractedPdfPage[]>([]);
  const [activeTab, setActiveTab] = useState<'text' | 'bhajans'>('text');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('txt');
  const [editedText, setEditedText] = useState('');

  const [categories, setCategories] = useState<Category[]>([]);
  const [candidates, setCandidates] = useState<ParsedPdfBhajanCandidate[]>([]);
  const [categoryMapByCandidate, setCategoryMapByCandidate] = useState<Record<string, string | null>>({});
  const [importedIds, setImportedIds] = useState<Record<string, boolean>>({});
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void categoryRepo.listCategories('bhajan').then((cats) => {
      if (!active) return;
      setCategories(cats);
      setRangeStart(String(currentPage));
      setRangeEnd(String(Math.min(Math.max(totalPages, currentPage), currentPage + 4)));
    });
    return () => {
      active = false;
    };
  }, [visible, currentPage, totalPages]);

  const slugToCategoryId = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.slug.toLowerCase(), c.id);
    }
    return map;
  }, [categories]);

  const runExtraction = async () => {
    if (!pdfRef.current) {
      showNotice('Open Book First', 'Load the PDF book page before running OCR extraction.');
      return;
    }

    let startPage = currentPage;
    let endPage = currentPage;
    if (scope === 'range') {
      startPage = Math.max(1, Number(rangeStart) || currentPage);
      endPage = Math.max(startPage, Number(rangeEnd) || startPage);
      if (totalPages > 0) endPage = Math.min(totalPages, endPage);
    } else if (scope === 'full') {
      startPage = 1;
      endPage = Math.max(1, totalPages || currentPage);
    }

    setExtracting(true);
    setProgressText(`Scanning page ${startPage}...`);
    try {
      const result = await pdfRef.current.extractPagesText({
        startPage,
        endPage,
        enableOcrFallback: enableOcr,
        onProgress: ({ page, total, ocrUsed }) => {
          setProgressText(
            `Processed page ${page} (${total} total)${ocrUsed ? ' • OCR active' : ''}...`
          );
        },
      });
      setPages(result);
      const formatted = formatExtractedPdfExport(result, book.title, 'txt');
      setEditedText(formatted.content);

      const split = parseExtractedPdfTextToBhajans(result, book.title);
      setCandidates(split);
      const defaultCatMap: Record<string, string | null> = {};
      for (const item of split) {
        defaultCatMap[item.id] =
          slugToCategoryId.get(item.suggestedCategorySlug.toLowerCase()) ||
          slugToCategoryId.get('bhajan') ||
          categories[0]?.id ||
          null;
      }
      setCategoryMapByCandidate(defaultCatMap);
      setImportedIds({});
      if (split.length > 0 && result.some((p) => p.text.trim().length > 0)) {
        showNotice(
          'Extraction Complete',
          `Extracted ${result.length} page(s) and separated ${split.length} individual Bhajan/Santvani block(s).`
        );
      }
    } catch (err) {
      showNotice('Extraction Failed', err instanceof Error ? err.message : 'Unable to extract PDF content.');
    } finally {
      setExtracting(false);
      setProgressText('');
    }
  };

  const reparseFromEditedText = () => {
    const manualPages: ExtractedPdfPage[] = [{ pageNumber: currentPage, text: editedText, ocrUsed: false }];
    const split = parseExtractedPdfTextToBhajans(manualPages, book.title);
    setCandidates(split);
    const defaultCatMap: Record<string, string | null> = {};
    for (const item of split) {
      defaultCatMap[item.id] =
        slugToCategoryId.get(item.suggestedCategorySlug.toLowerCase()) ||
        slugToCategoryId.get('bhajan') ||
        categories[0]?.id ||
        null;
    }
    setCategoryMapByCandidate(defaultCatMap);
    setActiveTab('bhajans');
  };

  const effectiveExportPages = useMemo<ExtractedPdfPage[]>(() => {
    if (pages.length === 1 && editedText.trim() && editedText !== formatExtractedPdfExport(pages, book.title, 'txt').content) {
      return [{ pageNumber: pages[0].pageNumber, text: editedText, ocrUsed: pages[0].ocrUsed }];
    }
    if (pages.length === 0 && editedText.trim()) {
      return [{ pageNumber: currentPage, text: editedText, ocrUsed: false }];
    }
    return pages;
  }, [pages, editedText, book.title, currentPage]);

  const handleCopyText = async () => {
    if (isDrmLocked || !canExport) {
      showNotice('DRM Protected', 'Copying/exporting content is disabled for DRM read-only access.');
      return;
    }
    const payload = formatExtractedPdfExport(effectiveExportPages, book.title, exportFormat);
    const mode = await copyTextToClipboardOrShare(payload.content, payload.fileName);
    if (mode === 'copied') {
      showNotice('Copied', `${exportFormat.toUpperCase()} content copied to clipboard.`);
    }
  };

  const handleExportFile = async () => {
    if (isDrmLocked || !canExport) {
      showNotice('Export Restricted', 'External file export requires non-DRM access or export permission.');
      return;
    }
    const payload = formatExtractedPdfExport(effectiveExportPages, book.title, exportFormat);
    const saved = await saveDocumentFile('exports', payload.fileName, payload.content, payload.mimeType);
    if (Platform.OS !== 'web') {
      await Share.share({
        title: payload.fileName,
        message: payload.content.slice(0, 4000),
        url: saved.uri,
      }).catch(() => undefined);
    }
    showNotice('Export Ready', `Saved "${payload.fileName}" (${payload.content.length} chars).`);
  };

  const updateCandidate = (id: string, patch: Partial<ParsedPdfBhajanCandidate>) => {
    setCandidates((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const importSingleCandidate = async (item: ParsedPdfBhajanCandidate) => {
    if (!canCreateEdit) {
      showNotice('Read-Only Access', 'Your active package does not allow importing new Bhajans.');
      return;
    }
    await bhajanRepo.create({
      entryType: item.entryType,
      title: item.title || `Bhajan Page ${item.pageNumber}`,
      saakhiDoha: item.saakhiDoha,
      gujaratiLyrics: item.lyrics,
      poetWriter: item.poetWriter,
      raagName: item.raagName,
      taal: item.taal,
      categoryId: categoryMapByCandidate[item.id] ?? null,
      linkedPdfBookId: book.id,
      linkedPdfPage: item.pageNumber,
      traditionalSource: book.title,
      tags: ['PDF Import'],
    });
    setImportedIds((prev) => ({ ...prev, [item.id]: true }));
    bumpRevision();
  };

  const importAllSelected = async () => {
    const queue = candidates.filter((c) => c.selected && !importedIds[c.id]);
    if (queue.length === 0) {
      showNotice('Nothing Selected', 'Select at least one unimported Bhajan block.');
      return;
    }
    if (!canCreateEdit) {
      showNotice('Read-Only Access', 'Your active package does not allow importing new Bhajans.');
      return;
    }
    setImporting(true);
    try {
      for (const item of queue) {
        await importSingleCandidate(item);
      }
      showNotice('Imported', `Imported ${queue.length} separated Bhajan(s) into your Library.`);
    } finally {
      setImporting(false);
    }
  };

  const selectedCount = candidates.filter((c) => c.selected && !importedIds[c.id]).length;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
        <AppHeader
          title="PDF OCR & Bhajan Splitter"
          subtitle={book.title}
          showHome={false}
          rightAction={
            <Pressable onPress={onClose} style={{ padding: 6 }} accessibilityLabel="Close OCR modal">
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
          }
        />

        <ScrollView contentContainerStyle={styles.scroll}>
          <Card>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>1. Extract / OCR Scope</Text>
            <View style={styles.chipRow}>
              {([
                { key: 'current', label: `Current (p.${currentPage})` },
                { key: 'range', label: 'Page Range' },
                { key: 'full', label: `Full Book (${totalPages || '?'})` },
              ] as { key: ScopeMode; label: string }[]).map((opt) => (
                <Pressable
                  key={opt.key}
                  onPress={() => setScope(opt.key)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: scope === opt.key ? colors.primary : colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: scope === opt.key ? '#FFFFFF' : colors.text, fontWeight: '700', fontSize: 12 }}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {scope === 'range' ? (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>From Page</Text>
                  <TextInput
                    value={rangeStart}
                    onChangeText={setRangeStart}
                    keyboardType="number-pad"
                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>To Page</Text>
                  <TextInput
                    value={rangeEnd}
                    onChangeText={setRangeEnd}
                    keyboardType="number-pad"
                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                  />
                </View>
              </View>
            ) : null}

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                  Enable Scanned Image OCR Fallback
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
                  Uses embedded PDF text offline first; runs OCR (Gujarati/Hindi/English) automatically if page is scanned.
                </Text>
              </View>
              <Switch value={enableOcr} onValueChange={setEnableOcr} trackColor={{ true: colors.primary }} />
            </View>

            <PrimaryButton
              title={extracting ? progressText || 'Extracting...' : 'Extract Content & Detect Bhajans'}
              icon="scan"
              disabled={extracting}
              onPress={() => void runExtraction()}
              style={{ marginTop: 10 }}
            />
          </Card>

          <View style={styles.tabRow}>
            <Pressable
              onPress={() => setActiveTab('text')}
              style={[
                styles.tabBtn,
                {
                  backgroundColor: activeTab === 'text' ? colors.primary : colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={{ color: activeTab === 'text' ? '#FFFFFF' : colors.text, fontWeight: '700', fontSize: 13 }}>
                Extracted Text & Export
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setActiveTab('bhajans')}
              style={[
                styles.tabBtn,
                {
                  backgroundColor: activeTab === 'bhajans' ? colors.primary : colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={{ color: activeTab === 'bhajans' ? '#FFFFFF' : colors.text, fontWeight: '700', fontSize: 13 }}>
                Separated Bhajans ({candidates.length})
              </Text>
            </Pressable>
          </View>

          {activeTab === 'text' ? (
            <Card>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>2. Extracted Text (Editable)</Text>
              <TextInput
                value={editedText}
                onChangeText={setEditedText}
                multiline
                placeholder="Extracted or pasted text appears here. You can edit before exporting or splitting into individual Bhajans..."
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.textArea,
                  {
                    color: colors.text,
                    borderColor: colors.border,
                    backgroundColor: colors.surfaceMuted,
                    fontFamily: gujaratiFontRegular,
                  },
                ]}
              />

              <Text style={[styles.label, { color: colors.textSecondary, marginTop: 12 }]}>Export Format</Text>
              <View style={styles.chipRow}>
                {(['txt', 'md', 'json', 'csv'] as ExportFormat[]).map((fmt) => (
                  <Pressable
                    key={fmt}
                    onPress={() => setExportFormat(fmt)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: exportFormat === fmt ? colors.secondary : colors.surfaceMuted,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: exportFormat === fmt ? '#FFFFFF' : colors.text, fontWeight: '700', fontSize: 12 }}>
                      .{fmt.toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <PrimaryButton title="Copy" icon="copy-outline" variant="outline" onPress={() => void handleCopyText()} style={{ flex: 1 }} />
                <PrimaryButton title={`Export .${exportFormat.toUpperCase()}`} icon="share-outline" variant="secondary" onPress={() => void handleExportFile()} style={{ flex: 1 }} />
              </View>
              <PrimaryButton
                title="Split Edited Text into Individual Bhajans"
                icon="git-branch-outline"
                onPress={reparseFromEditedText}
                style={{ marginTop: 8 }}
              />
            </Card>
          ) : (
            <View style={{ gap: 10 }}>
              {candidates.length === 0 ? (
                <Card>
                  <Text style={{ color: colors.textSecondary, textAlign: 'center', fontSize: 13 }}>
                    Run extraction above or paste text in the Extracted Text tab to detect individual separated Bhajans, Saakhi/Doha preludes & poets.
                  </Text>
                </Card>
              ) : (
                <>
                  <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>
                        {candidates.length} Separated Bhajan(s)
                      </Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
                        Edit title, Saakhi/Doha or category below, then import 1-by-1 or all selected.
                      </Text>
                    </View>
                    <PrimaryButton
                      title={importing ? 'Importing...' : `Import (${selectedCount})`}
                      icon="download"
                      disabled={importing || selectedCount === 0}
                      onPress={() => void importAllSelected()}
                    />
                  </Card>

                  {candidates.map((item, idx) => {
                    const isImported = Boolean(importedIds[item.id]);
                    const selectedCatId = categoryMapByCandidate[item.id] ?? null;
                    return (
                      <Card key={item.id}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                          <Pressable
                            onPress={() => updateCandidate(item.id, { selected: !item.selected })}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                          >
                            <Ionicons
                              name={item.selected ? 'checkbox' : 'square-outline'}
                              size={20}
                              color={item.selected ? colors.primary : colors.textMuted}
                            />
                            <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12 }}>
                              #{idx + 1} • Page {item.pageNumber}
                            </Text>
                          </Pressable>

                          <View style={{ flexDirection: 'row', gap: 6 }}>
                            {(['bhajan', 'santvani', 'song'] as const).map((t) => (
                              <Pressable
                                key={t}
                                onPress={() => updateCandidate(item.id, { entryType: t })}
                                style={[
                                  styles.miniChip,
                                  {
                                    backgroundColor: item.entryType === t ? colors.primary : colors.surfaceMuted,
                                    borderColor: colors.border,
                                  },
                                ]}
                              >
                                <Text style={{ color: item.entryType === t ? '#FFFFFF' : colors.textSecondary, fontSize: 10, fontWeight: '700' }}>
                                  {t}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        </View>

                        <Text style={[styles.label, { color: colors.textSecondary }]}>Title</Text>
                        <TextInput
                          value={item.title}
                          onChangeText={(title) => updateCandidate(item.id, { title })}
                          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, fontFamily: gujaratiFontRegular }]}
                        />

                        {categories.length > 0 ? (
                          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                            <View style={{ flexDirection: 'row', gap: 6 }}>
                              {categories.map((cat) => (
                                <Pressable
                                  key={cat.id}
                                  onPress={() =>
                                    setCategoryMapByCandidate((prev) => ({ ...prev, [item.id]: cat.id }))
                                  }
                                  style={[
                                    styles.miniChip,
                                    {
                                      backgroundColor: selectedCatId === cat.id ? colors.secondary : colors.surfaceMuted,
                                      borderColor: colors.border,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      color: selectedCatId === cat.id ? '#FFFFFF' : colors.text,
                                      fontSize: 11,
                                      fontWeight: '700',
                                    }}
                                  >
                                    {cat.name}
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          </ScrollView>
                        ) : null}

                        <Text style={[styles.label, { color: colors.textSecondary, marginTop: 8 }]}>
                          Opening Saakhi / Doha (Optional)
                        </Text>
                        <TextInput
                          value={item.saakhiDoha}
                          onChangeText={(saakhiDoha) => updateCandidate(item.id, { saakhiDoha })}
                          multiline
                          placeholder="Opening Saakhi or Doha before main lyrics..."
                          placeholderTextColor={colors.textMuted}
                          style={[
                            styles.smallTextArea,
                            { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, fontFamily: gujaratiFontRegular },
                          ]}
                        />

                        <Text style={[styles.label, { color: colors.textSecondary, marginTop: 8 }]}>Bhajan Lyrics</Text>
                        <TextInput
                          value={item.lyrics}
                          onChangeText={(lyrics) => updateCandidate(item.id, { lyrics })}
                          multiline
                          style={[
                            styles.lyricsArea,
                            { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted, fontFamily: gujaratiFontRegular },
                          ]}
                        />

                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, gap: 8 }}>
                          <Text numberOfLines={1} style={{ flex: 1, color: colors.textSecondary, fontSize: 11 }}>
                            Poet: {item.poetWriter || '—'} {item.raagName ? `• Raag: ${item.raagName}` : ''}
                          </Text>
                          <PrimaryButton
                            title={isImported ? 'Imported ✓' : 'Import 1-by-1'}
                            icon={isImported ? 'checkmark-circle' : 'add-circle'}
                            variant={isImported ? 'outline' : 'primary'}
                            disabled={isImported}
                            onPress={() => void importSingleCandidate(item)}
                          />
                        </View>
                      </Card>
                    );
                  })}
                </>
              )}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 14, gap: 12, paddingBottom: 32 },
  sectionTitle: { fontSize: 15, fontWeight: '800', marginBottom: 8 },
  label: { fontSize: 11, fontWeight: '700', marginBottom: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  miniChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, borderWidth: 1 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  textArea: { minHeight: 200, borderWidth: 1, borderRadius: 12, padding: 12, textAlignVertical: 'top', fontSize: 13, lineHeight: 20 },
  smallTextArea: { minHeight: 62, borderWidth: 1, borderRadius: 10, padding: 8, textAlignVertical: 'top', fontSize: 12, lineHeight: 18 },
  lyricsArea: { minHeight: 110, borderWidth: 1, borderRadius: 10, padding: 10, textAlignVertical: 'top', fontSize: 13, lineHeight: 20 },
});

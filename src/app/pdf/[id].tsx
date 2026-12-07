import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { getDocumentFileUri, localFileExists } from '@/utils/platformFile';
import { AddToPerformanceModal } from '@/components/AddToPerformanceModal';
import { PdfViewer, type PdfViewerRef } from '@/components/pdf/PdfViewer';
import { AppHeader, Card, LoadingView, PrimaryButton } from '@/components/ui';
import { activityRepo } from '@/db/repositories/activityRepo';
import { favoriteRepo } from '@/db/repositories/favoriteRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { SEED_IDS } from '@/db/seed';
import { googleDriveApi } from '@/services/googleDriveApi';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { PDFBook, PDFBookmark } from '@/types/models';

export default function PdfReaderScreen() {
  const { id, page } = useLocalSearchParams<{ id: string; page?: string }>();
  const { colors, gujaratiFontBold } = useTheme();
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const initialPage = Math.max(1, Number(page || 1) || 1);
  const pdfRef = useRef<PdfViewerRef>(null);

  const [book, setBook] = useState<PDFBook | null>(null);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [totalPages, setTotalPages] = useState(0);
  const [scale, setScale] = useState(1.0);
  const [fullscreen, setFullscreen] = useState(false);
  const [showThumbnails, setShowThumbnails] = useState(false);
  const [darkFilter, setDarkFilter] = useState(false);
  const [bookmarks, setBookmarks] = useState<PDFBookmark[]>([]);
  const [bookmarksModal, setBookmarksModal] = useState(false);
  const [jumpModal, setJumpModal] = useState(false);
  const [jumpInput, setJumpInput] = useState(String(initialPage));
  const [perfModalVisible, setPerfModalVisible] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const loadBook = useCallback(async () => {
    if (!id) return;
    const [b, bms] = await Promise.all([pdfRepo.getById(id), pdfRepo.listBookmarks(id)]);
    setBook(b);
    setBookmarks(bms);
    if (b) {
      const target = page ? Math.max(1, Number(page) || 1) : b.lastOpenedPage || 1;
      setCurrentPage(target);
      setTotalPages(b.pageCount || 0);
      await activityRepo.log({
        eventType: 'pdf_open',
        recordId: b.id,
        recordTitle: b.title,
        metadata: { page: target },
      });
    }
  }, [id, page]);

  useEffect(() => {
    void Promise.resolve().then(loadBook);
  }, [loadBook]);

  const jumpToPage = (targetPage: number) => {
    const clamped = totalPages > 0 ? Math.max(1, Math.min(totalPages, targetPage)) : Math.max(1, targetPage);
    setCurrentPage(clamped);
    pdfRef.current?.setPage(clamped);
    if (book) {
      pdfRepo.updateReadingProgress(book.id, clamped, totalPages || undefined).catch(() => undefined);
    }
  };

  const handleDownloadForOffline = async () => {
    if (!book?.cloudFileId) return;
    setDownloading(true);
    try {
      const destUri = getDocumentFileUri('pdf_books', `${book.id}.pdf`);
      const uri = await googleDriveApi.downloadFileToLocal(book.cloudFileId, destUri);
      const updated = await pdfRepo.updateBook(book.id, { localPath: uri, isDownloaded: true });
      setBook(updated);
      bumpRevision();
    } catch (err) {
      Alert.alert('Offline Download Error', err instanceof Error ? err.message : 'Unable to download PDF.');
    } finally {
      setDownloading(false);
    }
  };

  const handleBookmarkPage = async () => {
    if (!book) return;
    const bm = await pdfRepo.upsertBookmark({
      pdfBookId: book.id,
      pageNumber: currentPage,
      title: `${book.title} — Page ${currentPage}`,
      isFavorite: true,
    });
    await favoriteRepo.addToGroup({
      groupId: SEED_IDS.favGroupPdfPages,
      targetType: 'pdf_page',
      targetId: `${book.id}:${currentPage}`,
      title: `${book.title} (Page ${currentPage})`,
      subtitle: 'PDF Bookmark',
      meta: { pdfBookId: book.id, pageNumber: currentPage },
    });
    setBookmarks(await pdfRepo.listBookmarks(book.id));
    bumpRevision();
    Alert.alert('Bookmarked', `Saved bookmark for Page ${bm.pageNumber}.`);
  };

  if (!book) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <AppHeader title="PDF Reader" showBack />
        <LoadingView label="Opening book..." />
      </SafeAreaView>
    );
  }

  const hasLocalFile = localFileExists(book.localPath);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: darkFilter ? '#111827' : colors.background }} edges={['top', 'bottom']}>
      {!fullscreen ? (
        <AppHeader
          title={book.title}
          subtitle={`Page ${currentPage}${totalPages ? ` of ${totalPages}` : ''}`}
          showBack
          rightAction={
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Pressable onPress={handleBookmarkPage} style={{ padding: 6 }} accessibilityLabel="Bookmark page">
                <Ionicons name="bookmark-outline" size={21} color={colors.text} />
              </Pressable>
              <Pressable onPress={() => setBookmarksModal(true)} style={{ padding: 6 }} accessibilityLabel="View bookmarks">
                <Ionicons name="list" size={21} color={colors.text} />
              </Pressable>
              <Pressable onPress={() => setFullscreen(true)} style={{ padding: 6 }} accessibilityLabel="Fullscreen">
                <Ionicons name="expand-outline" size={21} color={colors.text} />
              </Pressable>
            </View>
          }
        />
      ) : (
        <Pressable onPress={() => setFullscreen(false)} style={styles.exitFsBtn}>
          <Ionicons name="contract" size={18} color="#FFFFFF" />
        </Pressable>
      )}

      {/* PDF Body */}
      <View style={{ flex: 1 }}>
        {!hasLocalFile ? (
          <View style={styles.offlinePrompt}>
            <Ionicons name="cloud-download-outline" size={48} color={colors.primary} />
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 17, marginTop: 12 }}>
              PDF Not Downloaded Offline
            </Text>
            <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 6, marginBottom: 16 }}>
              {book.cloudFileId
                ? `Target page ${currentPage} is ready. Download this PDF from Google Drive for offline reading.`
                : 'Local PDF file was not found at its saved path.'}
            </Text>
            {book.cloudFileId ? (
              <PrimaryButton
                title={downloading ? 'Downloading...' : 'Download for Offline Reading'}
                icon="cloud-download"
                disabled={downloading}
                onPress={handleDownloadForOffline}
              />
            ) : null}
          </View>
        ) : (
          <PdfViewer
            ref={pdfRef}
            uri={book.localPath!}
            page={currentPage}
            scale={scale}
            darkFilter={darkFilter}
            onLoadComplete={(numPages) => {
              setTotalPages(numPages);
              pdfRepo.updateReadingProgress(book.id, currentPage, numPages).catch(() => undefined);
              if (currentPage > 1) {
                setTimeout(() => pdfRef.current?.setPage(currentPage), 120);
              }
            }}
            onPageChanged={(pg, numPages) => {
              setCurrentPage(pg);
              if (numPages > 0) setTotalPages(numPages);
              pdfRepo.updateReadingProgress(book.id, pg, numPages > 0 ? numPages : undefined).catch(() => undefined);
              activityRepo.log({
                eventType: 'pdf_page',
                recordId: book.id,
                recordTitle: book.title,
                metadata: { page: pg },
              }).catch(() => undefined);
            }}
            onError={(err) => {
              Alert.alert('PDF Render Error', err.message || 'Unable to display PDF.');
            }}
            style={[styles.pdfCanvas, darkFilter ? { opacity: 0.88 } : null]}
          />
        )}
      </View>

      {/* Page Thumbnails Scrubber */}
      {showThumbnails && totalPages > 0 ? (
        <View style={[styles.thumbBar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={Array.from({ length: totalPages }, (_, i) => i + 1)}
            keyExtractor={(n) => String(n)}
            renderItem={({ item: pgNum }) => (
              <Pressable
                onPress={() => jumpToPage(pgNum)}
                style={[
                  styles.thumbTile,
                  {
                    backgroundColor: pgNum === currentPage ? colors.primary : colors.surfaceMuted,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={{ color: pgNum === currentPage ? '#FFFFFF' : colors.text, fontWeight: '700', fontSize: 12 }}>
                  p.{pgNum}
                </Text>
              </Pressable>
            )}
          />
        </View>
      ) : null}

      {/* Bottom Reader Bar + MOST IMPORTANT ACTION: Add to Performance List */}
      <View style={[styles.bottomBar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        <View style={styles.controlsRow}>
          <Pressable onPress={() => jumpToPage(currentPage - 1)} style={[styles.miniBtn, { backgroundColor: colors.surfaceMuted }]}>
            <Ionicons name="chevron-back" size={18} color={colors.text} />
          </Pressable>
          <Pressable
            onPress={() => {
              setJumpInput(String(currentPage));
              setJumpModal(true);
            }}
            style={[styles.pagePill, { backgroundColor: colors.surfaceMuted }]}
          >
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
              {currentPage} / {totalPages || '?'}
            </Text>
          </Pressable>
          <Pressable onPress={() => jumpToPage(currentPage + 1)} style={[styles.miniBtn, { backgroundColor: colors.surfaceMuted }]}>
            <Ionicons name="chevron-forward" size={18} color={colors.text} />
          </Pressable>
          <Pressable onPress={() => setScale((s) => Math.max(0.8, Number((s - 0.25).toFixed(2))))} style={[styles.miniBtn, { backgroundColor: colors.surfaceMuted }]}>
            <Ionicons name="remove" size={17} color={colors.text} />
          </Pressable>
          <Pressable onPress={() => setScale((s) => Math.min(3.0, Number((s + 0.25).toFixed(2))))} style={[styles.miniBtn, { backgroundColor: colors.surfaceMuted }]}>
            <Ionicons name="add" size={17} color={colors.text} />
          </Pressable>
          <Pressable onPress={() => setShowThumbnails((v) => !v)} style={[styles.miniBtn, { backgroundColor: showThumbnails ? colors.badgeBg : colors.surfaceMuted }]}>
            <Ionicons name="grid-outline" size={17} color={colors.primary} />
          </Pressable>
          <Pressable onPress={() => setDarkFilter((v) => !v)} style={[styles.miniBtn, { backgroundColor: darkFilter ? colors.indigo : colors.surfaceMuted }]}>
            <Ionicons name="contrast" size={17} color={darkFilter ? '#FCD34D' : colors.text} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => setPerfModalVisible(true)}
          style={[styles.addPerfBtn, { backgroundColor: colors.primary }]}
        >
          <Ionicons name="mic" size={18} color="#FFFFFF" />
          <Text style={[styles.addPerfText, { fontFamily: gujaratiFontBold }]}>
            Add Page {currentPage} to Performance List
          </Text>
        </Pressable>
      </View>

      {/* Go To Page Modal */}
      <Modal visible={jumpModal} transparent animationType="fade" onRequestClose={() => setJumpModal(false)}>
        <View style={styles.backdrop}>
          <View style={[styles.dialog, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>Go to Page</Text>
            <TextInput
              value={jumpInput}
              onChangeText={setJumpInput}
              keyboardType="number-pad"
              autoFocus
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setJumpModal(false)} style={{ flex: 1 }} />
              <PrimaryButton
                title="Jump"
                onPress={() => {
                  const n = Number(jumpInput);
                  if (!Number.isNaN(n) && n >= 1) jumpToPage(n);
                  setJumpModal(false);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Bookmarks Modal */}
      <Modal visible={bookmarksModal} animationType="slide" onRequestClose={() => setBookmarksModal(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="PDF Bookmarks"
            rightAction={
              <Pressable onPress={() => setBookmarksModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <FlatList
            data={bookmarks}
            keyExtractor={(b) => b.id}
            contentContainerStyle={{ padding: 14 }}
            renderItem={({ item }) => (
              <Card
                onPress={() => {
                  jumpToPage(item.pageNumber);
                  setBookmarksModal(false);
                }}
              >
                <Text style={{ color: colors.text, fontWeight: '700' }}>{item.title}</Text>
                <Text style={{ color: colors.primary, fontSize: 12 }}>Jump to Page {item.pageNumber}</Text>
              </Card>
            )}
          />
        </SafeAreaView>
      </Modal>

      {/* Add PDF Page to Performance List Bottom Sheet */}
      <AddToPerformanceModal
        visible={perfModalVisible}
        onClose={() => setPerfModalVisible(false)}
        source={{ kind: 'pdf_page', pdfBook: book, pageNumber: currentPage }}
        onSaved={() => {
          Alert.alert('Saved', `Page ${currentPage} of "${book.title}" added to Performance List.`);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  pdfCanvas: { flex: 1, width: '100%' },
  offlinePrompt: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  exitFsBtn: {
    position: 'absolute',
    top: 46,
    right: 16,
    zIndex: 20,
    backgroundColor: 'rgba(30,27,75,0.85)',
    padding: 10,
    borderRadius: 20,
  },
  thumbBar: { paddingVertical: 8, paddingHorizontal: 10, borderTopWidth: 1 },
  thumbTile: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    marginRight: 6,
  },
  bottomBar: { padding: 10, gap: 8, borderTopWidth: 1 },
  controlsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  miniBtn: { padding: 8, borderRadius: 8 },
  pagePill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  addPerfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 12,
  },
  addPerfText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 320, borderRadius: 16, padding: 18, gap: 12 },
  input: { borderWidth: 1, borderRadius: 10, padding: 11, fontSize: 16, textAlign: 'center' },
});

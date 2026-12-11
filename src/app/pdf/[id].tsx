import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { deleteLocalFileIfExists, getDocumentFileUri, localFileExists } from '@/utils/platformFile';
import { showNotice } from '@/utils/confirmDialog';
import { AddToPerformanceModal } from '@/components/AddToPerformanceModal';
import { PdfOcrImportModal } from '@/components/pdf/PdfOcrImportModal';
import { PdfViewer, type PdfViewerRef } from '@/components/pdf/PdfViewer';
import { AppHeader, Card, LoadingView, PrimaryButton, safeGoHome } from '@/components/ui';
import { activityRepo } from '@/db/repositories/activityRepo';
import { favoriteRepo } from '@/db/repositories/favoriteRepo';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { SEED_IDS } from '@/db/seed';
import { DriveAccessScopeError, googleDriveApi, isDriveReadScopeErrorMessage } from '@/services/googleDriveApi';
import { hasDirectDriveReadScope, startWebGoogleImplicitSignIn } from '@/services/googleDriveAuth';
import { useAppStore } from '@/stores/useAppStore';
import { canPerformCapability, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { PDFBook, PDFBookmark } from '@/types/models';

export default function PdfReaderScreen() {
  const { id, page } = useLocalSearchParams<{ id: string; page?: string }>();
  const { colors, gujaratiFontBold } = useTheme();
  const insets = useSafeAreaInsets();
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const initialPage = Math.max(1, Number(page || 1) || 1);
  const pdfRef = useRef<PdfViewerRef>(null);

  const [book, setBook] = useState<PDFBook | null>(null);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [totalPages, setTotalPages] = useState(0);
  const [scale, setScale] = useState(1.0);
  const [fullscreen, setFullscreen] = useState(false);
  const [fsOverlayVisible, setFsOverlayVisible] = useState(false);
  const [showThumbnails, setShowThumbnails] = useState(false);
  const [darkFilter, setDarkFilter] = useState(false);
  const [bookmarks, setBookmarks] = useState<PDFBookmark[]>([]);
  const [bookmarksModal, setBookmarksModal] = useState(false);
  const [jumpModal, setJumpModal] = useState(false);
  const [jumpInput, setJumpInput] = useState(String(initialPage));
  const [streamedUri, setStreamedUri] = useState<string | null>(null);
  const [readerError, setReaderError] = useState<string | null>(null);
  const [viewerRetryKey, setViewerRetryKey] = useState(0);
  const autoStreamTriedRef = useRef(false);

  const cloudUser = useAuthStore((s) => s.user);
  const effectivePerms = useAuthStore((s) => s.effectivePermissions);
  const canDownloadDrm = canPerformCapability(cloudUser, effectivePerms, 'canDownloadMedia');
  const canViewDrm = canPerformCapability(cloudUser, effectivePerms, 'canViewDrmContent');
  const [perfModalVisible, setPerfModalVisible] = useState(false);
  const [ocrModalVisible, setOcrModalVisible] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<{
    message: string;
    needsDriveReadScope: boolean;
  } | null>(null);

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

  const handleDownloadForOffline = useCallback(async (streamOnly = false, fromAuto = false) => {
    if (!book?.cloudFileId) return;
    if (!streamOnly && book.isDrmProtected && !canDownloadDrm) {
      streamOnly = true;
    }
    setDownloading(true);
    setDownloadError(null);
    try {
      const destUri = getDocumentFileUri('pdf_books', `${book.id}.pdf`);
      const uri = await googleDriveApi.downloadFileToLocal(book.cloudFileId, destUri);
      setStreamedUri(uri);
      setReaderError(null);
      setViewerRetryKey((k) => k + 1);
      if (!streamOnly) {
        const updated = await pdfRepo.updateBook(book.id, { localPath: uri, isDownloaded: true });
        setBook(updated);
        bumpRevision();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open PDF from Drive.';
      const hasRead = await hasDirectDriveReadScope().catch(() => false);
      const needsScope =
        err instanceof DriveAccessScopeError || isDriveReadScopeErrorMessage(msg) || !hasRead;
      setDownloadError({ message: msg, needsDriveReadScope: needsScope });
      if (!fromAuto) {
        showNotice('Google Drive Access Error', msg);
      }
    } finally {
      setDownloading(false);
    }
  }, [book, bumpRevision, canDownloadDrm]);

  useEffect(() => {
    if (!book || autoStreamTriedRef.current) return;
    if (localFileExists(book.localPath) || !book.cloudFileId) return;
    autoStreamTriedRef.current = true;
    const streamOnly = Boolean(book.isDrmProtected && !canDownloadDrm);
    void Promise.resolve().then(() => handleDownloadForOffline(streamOnly, true));
  }, [book, canDownloadDrm, handleDownloadForOffline]);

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
    showNotice('Bookmarked', `Saved bookmark for Page ${bm.pageNumber}.`);
  };

  if (!book) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <AppHeader title="PDF Reader" showBack />
        <LoadingView label="Opening book..." />
      </SafeAreaView>
    );
  }

  if (book.isDrmProtected && !canViewDrm) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <AppHeader title={book.title} subtitle="DRM Restricted" showBack />
        <View style={styles.offlinePrompt}>
          <Ionicons name="lock-closed" size={44} color={colors.warning} />
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 17, marginTop: 12 }}>
            DRM Protected Content
          </Text>
          <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 6 }}>
            Your current Access Package does not include permission to view DRM-protected PDF books. Ask Admin to enable DRM access.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const activeUri = localFileExists(book.localPath) ? book.localPath! : streamedUri;
  const isDrmLocked = Boolean(book.isDrmProtected && !canDownloadDrm);

  const renderControlsCluster = () => (
    <>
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

      <View
        style={[
          styles.bottomBar,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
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
          <Pressable
            onPress={() => setOcrModalVisible(true)}
            style={[styles.miniBtn, { backgroundColor: `${colors.primary}18` }]}
            accessibilityLabel="OCR and Extract Bhajans"
          >
            <Ionicons name="scan-outline" size={17} color={colors.primary} />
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
    </>
  );

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: fullscreen ? '#0F0C1D' : darkFilter ? '#111827' : colors.background }}
      edges={fullscreen ? [] : ['top', 'bottom']}
    >
      {!fullscreen ? (
        <AppHeader
          title={book.title}
          subtitle={`Page ${currentPage}${totalPages ? ` of ${totalPages}` : ''}${isDrmLocked ? ' • DRM Read-Only' : ''}`}
          showBack
          rightAction={
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Pressable onPress={handleBookmarkPage} style={{ padding: 6 }} accessibilityLabel="Bookmark page">
                <Ionicons name="bookmark-outline" size={21} color={colors.text} />
              </Pressable>
              <Pressable onPress={() => setBookmarksModal(true)} style={{ padding: 6 }} accessibilityLabel="View bookmarks">
                <Ionicons name="list" size={21} color={colors.text} />
              </Pressable>
              <Pressable
                onPress={() => {
                  setFullscreen(true);
                  setFsOverlayVisible(false);
                }}
                style={{ padding: 6 }}
                accessibilityLabel="Fullscreen"
              >
                <Ionicons name="expand-outline" size={21} color={colors.text} />
              </Pressable>
            </View>
          }
        />
      ) : null}

      {/* PDF Body */}
      <View style={{ flex: 1 }}>
        {!activeUri ? (
          <View style={styles.offlinePrompt}>
            <Ionicons name="cloud-download-outline" size={48} color={colors.primary} />
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 17, marginTop: 12 }}>
              {downloading ? 'Loading Book...' : isDrmLocked ? 'Stream Protected Book' : 'PDF Not Downloaded Offline'}
            </Text>
            <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 6, marginBottom: 16 }}>
              {book.cloudFileId
                ? isDrmLocked
                  ? `Page ${currentPage} will stream directly inside the reader (DRM Read-Only).`
                  : `Target page ${currentPage} is ready. Open or download this PDF from Google Drive.`
                : 'Uploaded PDF file could not be located at its local storage URI. Re-upload or sync via Google Drive.'}
            </Text>
            {book.cloudFileId ? (
              <PrimaryButton
                title={downloading ? 'Loading...' : isDrmLocked ? 'Stream Book In-App' : 'Download & Open Book'}
                icon="cloud-download"
                disabled={downloading}
                onPress={() => void handleDownloadForOffline(isDrmLocked, false)}
              />
            ) : null}
            {downloadError ? (
              <View
                style={{
                  marginTop: 14,
                  padding: 12,
                  borderRadius: 12,
                  backgroundColor: `${colors.danger}16`,
                  borderWidth: 1,
                  borderColor: `${colors.danger}40`,
                  maxWidth: 440,
                  gap: 10,
                }}
              >
                <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '700', textAlign: 'center', lineHeight: 18 }}>
                  {downloadError.message}
                </Text>
                {downloadError.needsDriveReadScope ? (
                  <PrimaryButton
                    title="Grant Drive Read Access & Retry"
                    icon="logo-google"
                    variant="secondary"
                    onPress={() => {
                      if (Platform.OS === 'web') {
                        try {
                          startWebGoogleImplicitSignIn(undefined, {
                            promptConsent: true,
                            returnToPath: `/pdf/${book.id}?page=${currentPage}`,
                          });
                        } catch (err) {
                          showNotice(
                            'Google Drive Reconnect',
                            err instanceof Error ? err.message : 'Open Cloud Storage & Sync to reconnect Google Drive.'
                          );
                        }
                      } else {
                        router.push('/drive' as never);
                      }
                    }}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
        ) : readerError ? (
          <View style={styles.offlinePrompt}>
            <Ionicons name="alert-circle-outline" size={48} color={colors.danger} />
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 17, marginTop: 12, textAlign: 'center' }}>
              Could Not Open PDF Book
            </Text>
            <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 6, marginBottom: 16 }}>
              {readerError}
            </Text>
            <View style={{ gap: 10, width: '100%', maxWidth: 320 }}>
              <PrimaryButton
                title="Retry Inbuilt Book Reader"
                icon="refresh"
                onPress={() => {
                  setReaderError(null);
                  setViewerRetryKey((k) => k + 1);
                }}
              />
              {book.cloudFileId ? (
                <PrimaryButton
                  title={downloading ? 'Re-downloading...' : 'Clear Cache & Re-download'}
                  icon="cloud-download"
                  variant="secondary"
                  disabled={downloading}
                  onPress={async () => {
                    if (book.localPath) {
                      deleteLocalFileIfExists(book.localPath);
                    }
                    setReaderError(null);
                    setStreamedUri(null);
                    const updated = await pdfRepo.updateBook(book.id, { localPath: null, isDownloaded: false });
                    setBook(updated);
                    await handleDownloadForOffline(isDrmLocked, false);
                  }}
                />
              ) : null}
              {Platform.OS !== 'web' && !isDrmLocked ? (
                <PrimaryButton
                  title="Open in Device PDF Viewer"
                  icon="open-outline"
                  variant="outline"
                  onPress={async () => {
                    try {
                      // eslint-disable-next-line @typescript-eslint/no-require-imports
                      const { File } = require('expo-file-system') as typeof import('expo-file-system');
                      await new File(activeUri).preview({ title: book.title, mimeType: 'application/pdf' });
                    } catch (previewErr) {
                      showNotice(
                        'System Viewer Unavailable',
                        previewErr instanceof Error ? previewErr.message : 'Unable to hand off PDF to device viewer.'
                      );
                    }
                  }}
                />
              ) : null}
            </View>
          </View>
        ) : (
          <PdfViewer
            key={`${book.id}_${viewerRetryKey}`}
            ref={pdfRef}
            uri={activeUri}
            page={currentPage}
            scale={scale}
            darkFilter={darkFilter}
            drmProtected={isDrmLocked}
            onTapCenter={() => {
              if (fullscreen) {
                setFsOverlayVisible((v) => !v);
              } else {
                setFullscreen(true);
                setFsOverlayVisible(false);
              }
            }}
            onLoadComplete={(numPages) => {
              setReaderError(null);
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
              const msg = err.message || 'Unable to display PDF.';
              setReaderError(msg);
              showNotice('PDF Render Error', msg);
            }}
            style={[styles.pdfCanvas, darkFilter ? { opacity: 0.88 } : null]}
          />
        )}

        {fullscreen && !fsOverlayVisible ? (
          <Pressable
            onPress={() => setFsOverlayVisible(true)}
            style={styles.fsTripleDotBtn}
            accessibilityLabel="Book Reader Options"
          >
            <Ionicons name="ellipsis-vertical" size={20} color="#FCD34D" />
          </Pressable>
        ) : null}

        {fullscreen && fsOverlayVisible ? (
          <>
            <View style={[styles.fsTopOverlay, { backgroundColor: 'rgba(15, 12, 29, 0.92)' }]}>
              <Pressable
                onPress={() => {
                  setFullscreen(false);
                  setFsOverlayVisible(false);
                }}
                style={styles.fsIconBtn}
              >
                <Ionicons name="contract" size={18} color="#FFFFFF" />
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>
                  {book.title}
                </Text>
                <Text style={{ color: '#FCD34D', fontSize: 11 }}>
                  Page {currentPage} of {totalPages || '?'} • Tap book to hide controls
                </Text>
              </View>
              <Pressable onPress={() => setOcrModalVisible(true)} style={styles.fsIconBtn} accessibilityLabel="OCR & Extract">
                <Ionicons name="scan-outline" size={18} color="#FCD34D" />
              </Pressable>
              <Pressable onPress={handleBookmarkPage} style={styles.fsIconBtn} accessibilityLabel="Bookmark page">
                <Ionicons name="bookmark-outline" size={18} color="#FFFFFF" />
              </Pressable>
              <Pressable onPress={() => setBookmarksModal(true)} style={styles.fsIconBtn} accessibilityLabel="Bookmarks">
                <Ionicons name="list" size={18} color="#FFFFFF" />
              </Pressable>
              <Pressable onPress={safeGoHome} style={styles.fsIconBtn} accessibilityLabel="Home">
                <Ionicons name="home-outline" size={18} color="#FCD34D" />
              </Pressable>
              <Pressable onPress={() => setFsOverlayVisible(false)} style={styles.fsIconBtn} accessibilityLabel="Hide controls">
                <Ionicons name="close" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
            <View style={styles.fsBottomOverlay}>{renderControlsCluster()}</View>
          </>
        ) : null}
      </View>

      {/* Page Thumbnails Scrubber */}
      {!fullscreen ? renderControlsCluster() : null}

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
          showNotice('Saved', `Page ${currentPage} of "${book.title}" added to Performance List.`);
        }}
      />

      <PdfOcrImportModal
        visible={ocrModalVisible}
        book={book}
        currentPage={currentPage}
        totalPages={totalPages}
        pdfRef={pdfRef}
        isDrmLocked={isDrmLocked}
        onClose={() => setOcrModalVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  pdfCanvas: { flex: 1, width: '100%' },
  offlinePrompt: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  fsTripleDotBtn: {
    position: 'absolute',
    top: 38,
    right: 14,
    zIndex: 25,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 12, 29, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(252, 211, 77, 0.35)',
  },
  fsTopOverlay: {
    position: 'absolute',
    top: 34,
    left: 12,
    right: 12,
    zIndex: 30,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fsIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fsBottomOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 30,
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

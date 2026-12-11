import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import {
  copyPickedFileToAppStorage,
  deleteLocalFileIfExists,
  getDocumentFileUri,
  localFileExists,
} from '@/utils/platformFile';
import { AppHeader, Card, Chip, EmptyState, PrimaryButton, SearchInput } from '@/components/ui';
import { OwnerBadge } from '@/components/OwnerBadge';
import { canUserDeleteRecord } from '@/services/planEntitlements';
import { confirmMoveToTrash, showNotice } from '@/utils/confirmDialog';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { googleDriveApi, type DriveFileMeta } from '@/services/googleDriveApi';
import { canUseCloudMasterDriveRelay } from '@/services/googleDriveAuth';
import { syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { canPerformCapability, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { PDFBook } from '@/types/models';
import { formatBytes } from '@/utils/format';

const BOOK_CATS = ['All', 'Bhajan Books', 'Santvani Books', 'Raag Books', 'Other Books'];

export default function PdfBooksLibraryScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const cloudUser = useAuthStore((s) => s.user);
  const effectivePerms = useAuthStore((s) => s.effectivePermissions);
  const isAdmin = cloudUser?.role === 'admin';
  const canCreateEdit = isAdmin || canPerformCapability(cloudUser, effectivePerms, 'canCreateEdit');
  const canDelete = isAdmin || canPerformCapability(cloudUser, effectivePerms, 'canDelete');
  const canDownloadMedia = isAdmin || canPerformCapability(cloudUser, effectivePerms, 'canDownloadMedia');
  const canViewDrm = isAdmin || canPerformCapability(cloudUser, effectivePerms, 'canViewDrmContent');

  const [books, setBooks] = useState<PDFBook[]>([]);
  const [menuBook, setMenuBook] = useState<PDFBook | null>(null);
  const [renameDrm, setRenameDrm] = useState(false);
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('All');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [driveModal, setDriveModal] = useState(false);
  const [drivePdfs, setDrivePdfs] = useState<DriveFileMeta[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveFilter, setDriveFilter] = useState('');
  const [renameBook, setRenameBook] = useState<PDFBook | null>(null);
  const [renameTitle, setRenameTitle] = useState('');

  const load = useCallback(async () => {
    const allBooks = await pdfRepo.listBooks(search, cat);
    setBooks(canViewDrm ? allBooks : allBooks.filter((b) => !b.isDrmProtected));
  }, [search, cat, canViewDrm]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  const handleImportDevicePdf = async () => {
    if (!canCreateEdit) {
      showNotice('Read-Only Package', 'Your current Access Package does not allow uploading new PDFs.');
      return;
    }
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });
      if (res.canceled || res.assets.length === 0) return;

      const asset = res.assets[0];
      const safeName = asset.name || `book_${Date.now()}.pdf`;
      const stored = await copyPickedFileToAppStorage('pdf_books', `${Date.now()}_${safeName}`, asset.uri, asset.size);
      if (!localFileExists(stored.uri)) {
        throw new Error('Could not save PDF copy into app document storage.');
      }

      const title = safeName.replace(/\.pdf$/i, '');
      const created = await pdfRepo.createBook({
        title,
        fileName: safeName,
        bookCategory: cat === 'All' ? 'Bhajan Books' : cat,
        fileSizeBytes: stored.size,
        localPath: stored.uri,
      });
      bumpRevision();
      router.push(`/pdf/${created.id}?page=1` as never);
    } catch (err) {
      showNotice('PDF Import Failed', err instanceof Error ? err.message : 'Unable to import selected PDF file.');
    }
  };

  const loadDrivePdfListing = useCallback(async () => {
    setDriveLoading(true);
    setDriveError(null);
    try {
      const [account, relayReady] = await Promise.all([
        syncRepo.getDriveAccount(),
        canUseCloudMasterDriveRelay().catch(() => false),
      ]);
      const connected = Boolean(account || relayReady);
      setDriveConnected(connected);
      if (!connected) {
        setDrivePdfs([]);
        setDriveError('Google Drive is not connected yet. Connect your Drive account first to sync and browse PDFs.');
        return;
      }

      const isPdfFile = (f: DriveFileMeta) =>
        f.mimeType === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');

      let files: DriveFileMeta[] = [];
      let searchErr: unknown = null;
      try {
        files = await googleDriveApi.searchFiles('.pdf');
      } catch (err) {
        searchErr = err;
      }

      if (files.length === 0) {
        try {
          const folders = await syncRepo.listDriveFolders();
          const pdfFolderIds = folders
            .filter((fld) => fld.logicalKey.startsWith('pdfBooks') || fld.logicalKey === 'root')
            .map((fld) => fld.cloudFolderId)
            .filter(Boolean);
          const uniqueIds = Array.from(new Set(pdfFolderIds));
          if (uniqueIds.length > 0) {
            const perFolder = await Promise.all(
              uniqueIds.map((fid) => googleDriveApi.listFilesInFolder(fid).catch(() => []))
            );
            const merged = new Map<string, DriveFileMeta>();
            for (const item of perFolder.flat()) {
              if (isPdfFile(item)) merged.set(item.id, item);
            }
            files = Array.from(merged.values());
          }
        } catch {
          // Keep original search error if folder scan fails
        }
      }

      if (files.length === 0 && searchErr) {
        throw searchErr;
      }
      setDrivePdfs(files.filter(isPdfFile));
    } catch (err) {
      setDrivePdfs([]);
      setDriveError(
        err instanceof Error ? err.message : 'Unable to fetch PDFs from Google Drive. Check your Drive connection.'
      );
    } finally {
      setDriveLoading(false);
    }
  }, []);

  const handleBrowseDrivePdfs = async () => {
    setDriveModal(true);
    await loadDrivePdfListing();
  };

  const handleSyncDriveFolders = async () => {
    setDriveSyncing(true);
    setDriveError(null);
    try {
      const res = await syncEngine.runSyncNow({ bypassNetworkCheck: true });
      bumpRevision();
      await load();
      await loadDrivePdfListing();
      if (!res.executed && res.reason) {
        setDriveError(res.reason);
      } else {
        showNotice(
          'Drive Folders Synced',
          `Discovered/downloaded ${res.downloadedCount} item(s) and uploaded ${res.uploadedCount} item(s). Remote PDFs show a cloud icon and cache offline once opened.`
        );
      }
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Drive sync failed.');
    } finally {
      setDriveSyncing(false);
    }
  };

  const handleImportDrivePdf = async (f: DriveFileMeta) => {
    if (!canCreateEdit) {
      showNotice('Read-Only Package', 'Your current Access Package does not allow importing new Drive PDFs.');
      return;
    }
    const existing = books.find((b) => b.cloudFileId === f.id);
    if (existing) {
      setDriveModal(false);
      router.push(`/pdf/${existing.id}?page=${existing.lastOpenedPage}` as never);
      return;
    }
    const created = await pdfRepo.createBook({
      title: f.name.replace(/\.pdf$/i, ''),
      fileName: f.name,
      bookCategory: cat === 'All' ? 'Bhajan Books' : cat,
      fileSizeBytes: Number(f.size || 0),
      cloudFileId: f.id,
      localPath: null,
    });
    setDriveModal(false);
    bumpRevision();
    showNotice('Linked from Drive', `"${created.title}" added with cloud badge. Tap it once to open & cache offline.`);
  };

  const handleDownloadOffline = async (book: PDFBook) => {
    if (!book.cloudFileId) return;
    if (book.isDrmProtected && !canDownloadMedia) {
      showNotice(
        'DRM Read-Only PDF',
        'This PDF book is DRM protected. Open it in the inbuilt reader instead of downloading offline copies unless Admin grants Download permission.'
      );
      return;
    }
    setDownloadingId(book.id);
    try {
      const destUri = getDocumentFileUri('pdf_books', `${book.id}.pdf`);
      const localUri = await googleDriveApi.downloadFileToLocal(book.cloudFileId, destUri);
      await pdfRepo.updateBook(book.id, { localPath: localUri, isDownloaded: true });
      bumpRevision();
    } catch (err) {
      showNotice('Download Failed', err instanceof Error ? err.message : 'Unable to download PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleBookMenu = (book: PDFBook) => {
    setMenuBook(book);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <AppHeader
        title="PDF Books"
        subtitle="Bhajan, Santvani & Raag Books"
        showBack
        rightAction={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={handleBrowseDrivePdfs}
              style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
              accessibilityLabel="Google Drive PDFs & Sync"
            >
              <Ionicons name="cloud-download-outline" size={19} color={colors.primary} />
            </Pressable>
            {canCreateEdit ? (
              <Pressable
                onPress={handleImportDevicePdf}
                style={[styles.hdrBtn, { backgroundColor: colors.primary }]}
                accessibilityLabel="Import Device PDF"
              >
                <Ionicons name="add" size={22} color="#FFFFFF" />
              </Pressable>
            ) : null}
          </View>
        }
      />

      <View style={{ padding: 14, gap: 10 }}>
        <SearchInput value={search} onChangeText={setSearch} placeholder="Search PDF books, authors..." />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {BOOK_CATS.map((c) => (
            <Chip key={c} label={c} selected={cat === c} onPress={() => setCat(c)} />
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={books}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 40 }}
        ListEmptyComponent={
          <EmptyState
            icon="document-text-outline"
            title="No PDF Books Yet"
            message="Import a PDF Bhajan or Santvani book from device storage or Google Drive, read offline, and add individual pages directly to Performance Lists."
            actionTitle={canCreateEdit ? 'Import Device PDF' : undefined}
            onAction={canCreateEdit ? handleImportDevicePdf : undefined}
          />
        }
        renderItem={({ item }) => {
          const isOfflineReady = Boolean(item.isDownloaded && localFileExists(item.localPath));
          const isRemoteCloud = Boolean(item.cloudFileId && !isOfflineReady);
          return (
            <Card onPress={() => router.push(`/pdf/${item.id}?page=${item.lastOpenedPage}` as never)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={[styles.pdfIcon, { backgroundColor: `${colors.saffron}1C` }]}>
                  <Ionicons name="document-text" size={26} color={colors.saffron} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 15, fontFamily: gujaratiFontBold }}>
                    {item.title}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                    {item.bookCategory} • {formatBytes(item.fileSizeBytes)}
                    {item.pageCount > 0 ? ` • Page ${item.lastOpenedPage}/${item.pageCount}` : ''}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 5, flexWrap: 'wrap' }}>
                    {downloadingId === item.id ? (
                      <View style={[styles.badge, { backgroundColor: `${colors.primary}20`, flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                        <Ionicons name="cloud-download-outline" size={12} color={colors.primary} />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>Caching Offline...</Text>
                      </View>
                    ) : isOfflineReady ? (
                      <View style={[styles.badge, { backgroundColor: `${colors.success}20`, flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                        <Ionicons name="checkmark-circle" size={12} color={colors.success} />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.success }}>Offline Ready</Text>
                      </View>
                    ) : isRemoteCloud ? (
                      <View style={[styles.badge, { backgroundColor: `${colors.primary}18`, flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                        <Ionicons name="cloud-outline" size={12} color={colors.primary} />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>Cloud • Tap to Open & Cache</Text>
                      </View>
                    ) : (
                      <View style={[styles.badge, { backgroundColor: colors.surfaceMuted, flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                        <Ionicons name="document-outline" size={12} color={colors.textMuted} />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textMuted }}>Metadata Only</Text>
                      </View>
                    )}
                    <OwnerBadge ownerUserId={item.ownerUserId} compact />
                    {item.isDrmProtected ? (
                      <View style={[styles.badge, { backgroundColor: `${colors.warning}20` }]}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.warning }}>DRM Read-Only</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
                {isRemoteCloud && (!item.isDrmProtected || canDownloadMedia) ? (
                  <Pressable
                    onPress={() => handleDownloadOffline(item)}
                    style={{ padding: 6 }}
                    accessibilityLabel="Download PDF for offline reading"
                  >
                    <Ionicons name="cloud-download-outline" size={20} color={colors.primary} />
                  </Pressable>
                ) : null}
                <Pressable onPress={() => handleBookMenu(item)} style={{ padding: 6 }}>
                  <Ionicons name="ellipsis-vertical" size={19} color={colors.textMuted} />
                </Pressable>
              </View>
            </Card>
          );
        }}
      />

      {/* Google Drive PDF Picker & Sync Modal */}
      <Modal visible={driveModal} animationType="slide" onRequestClose={() => setDriveModal(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Google Drive PDFs"
            subtitle="Sync folders or import PDFs"
            rightAction={
              <Pressable onPress={() => setDriveModal(false)} style={{ padding: 6 }}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <View style={{ padding: 14, gap: 10 }}>
            <SearchInput
              value={driveFilter}
              onChangeText={setDriveFilter}
              placeholder="Filter Drive PDFs by name..."
            />
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <PrimaryButton
                title={driveSyncing ? 'Syncing Drive Folders...' : 'Sync Drive Folders Now'}
                icon="sync"
                disabled={driveSyncing}
                onPress={handleSyncDriveFolders}
                style={{ flex: 1 }}
              />
              {!driveConnected ? (
                <PrimaryButton
                  title="Connect Drive"
                  icon="logo-google"
                  variant="secondary"
                  onPress={() => {
                    setDriveModal(false);
                    router.push('/drive' as never);
                  }}
                />
              ) : (
                <PrimaryButton
                  title={driveLoading ? 'Refreshing...' : 'Refresh List'}
                  icon="refresh"
                  variant="outline"
                  disabled={driveLoading}
                  onPress={loadDrivePdfListing}
                />
              )}
            </View>
            {driveError ? (
              <View style={{ padding: 10, borderRadius: 10, backgroundColor: `${colors.danger}18` }}>
                <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>{driveError}</Text>
              </View>
            ) : null}
          </View>
          <FlatList
            data={drivePdfs.filter((f) =>
              !driveFilter.trim() ? true : f.name.toLowerCase().includes(driveFilter.trim().toLowerCase())
            )}
            keyExtractor={(f) => f.id}
            contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 32 }}
            ListEmptyComponent={
              <EmptyState
                icon={driveConnected ? 'cloud-outline' : 'cloud-offline-outline'}
                title={driveLoading ? 'Scanning Google Drive...' : driveConnected ? 'No Matching PDFs on Drive' : 'Google Drive Not Connected'}
                message={
                  driveConnected
                    ? 'Upload PDF files into your Sur Sangrah Drive folder (or Root/PDF Books), then tap "Sync Drive Folders Now".'
                    : 'Connect your Google Drive account in Cloud Storage & Sync to browse and sync PDFs.'
                }
                actionTitle={!driveConnected ? 'Go to Cloud Storage & Sync' : undefined}
                onAction={!driveConnected ? () => { setDriveModal(false); router.push('/drive' as never); } : undefined}
              />
            }
            renderItem={({ item }) => {
              const linked = books.find((b) => b.cloudFileId === item.id);
              return (
                <Card onPress={() => handleImportDrivePdf(item)}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontWeight: '700' }}>{item.name}</Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                        {formatBytes(Number(item.size || 0))} • {linked ? 'Already in Library (Tap to Open)' : 'Tap to Add to Library'}
                      </Text>
                    </View>
                    <Ionicons
                      name={linked ? 'checkmark-circle' : 'cloud-download-outline'}
                      size={20}
                      color={linked ? colors.success : colors.primary}
                    />
                  </View>
                </Card>
              );
            }}
          />
        </SafeAreaView>
      </Modal>

      {/* Triple-Dot Action Sheet Modal (Works on Web, Tablet & Mobile) */}
      <Modal
        visible={Boolean(menuBook)}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuBook(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setMenuBook(null)}>
          <Pressable style={[styles.sheetCard, { backgroundColor: colors.surface }]} onPress={() => undefined}>
            <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>
              {menuBook?.title}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 6 }}>
              {menuBook?.bookCategory} • {formatBytes(menuBook?.fileSizeBytes ?? 0)}
              {menuBook?.isDrmProtected ? ' • DRM Protected' : ''}
            </Text>

            <PrimaryButton
              title="Open Inbuilt Book Reader"
              icon="book-outline"
              onPress={() => {
                if (!menuBook) return;
                const b = menuBook;
                setMenuBook(null);
                router.push(`/pdf/${b.id}?page=${b.lastOpenedPage}` as never);
              }}
            />

            {canCreateEdit && menuBook ? (
              <PrimaryButton
                title="Rename / Configure DRM"
                icon="create-outline"
                variant="outline"
                onPress={() => {
                  const b = menuBook;
                  setMenuBook(null);
                  setRenameBook(b);
                  setRenameTitle(b.title);
                  setRenameDrm(Boolean(b.isDrmProtected));
                }}
              />
            ) : null}

            {menuBook?.isDownloaded && menuBook?.cloudFileId ? (
              <PrimaryButton
                title="Remove Local Cache (Keep Cloud)"
                icon="cloud-done-outline"
                variant="outline"
                onPress={async () => {
                  const b = menuBook;
                  setMenuBook(null);
                  deleteLocalFileIfExists(b.localPath);
                  await pdfRepo.removeLocalCache(b.id);
                  bumpRevision();
                }}
              />
            ) : menuBook?.cloudFileId ? (
              menuBook.isDrmProtected && !canDownloadMedia ? (
                <PrimaryButton
                  title="DRM Read-Only (Stream In-App)"
                  icon="lock-closed-outline"
                  variant="outline"
                  onPress={() => {
                    const b = menuBook;
                    setMenuBook(null);
                    router.push(`/pdf/${b.id}?page=${b.lastOpenedPage}` as never);
                  }}
                />
              ) : (
                <PrimaryButton
                  title="Download Offline"
                  icon="cloud-download-outline"
                  variant="outline"
                  onPress={async () => {
                    const b = menuBook;
                    setMenuBook(null);
                    await handleDownloadOffline(b);
                  }}
                />
              )
            ) : null}

            {canDelete && menuBook && canUserDeleteRecord(cloudUser, menuBook.ownerUserId, effectivePerms) ? (
              <PrimaryButton
                title="Move to Master Trash Bin"
                icon="trash-outline"
                variant="danger"
                onPress={async () => {
                  const b = menuBook;
                  setMenuBook(null);
                  const ok = await confirmMoveToTrash(b.title);
                  if (!ok) return;
                  await pdfRepo.softDeleteBook(b.id);
                  bumpRevision();
                }}
              />
            ) : null}

            <PrimaryButton title="Cancel" variant="outline" onPress={() => setMenuBook(null)} />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Rename / DRM Modal */}
      <Modal
        visible={Boolean(renameBook)}
        transparent
        animationType="fade"
        onShow={() => setRenameDrm(Boolean(renameBook?.isDrmProtected))}
        onRequestClose={() => setRenameBook(null)}
      >
        <View style={styles.backdrop}>
          <View style={[styles.dialog, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 17 }}>Edit PDF Book</Text>
            <TextInput
              value={renameTitle}
              onChangeText={setRenameTitle}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ color: colors.text, fontWeight: '600', fontSize: 13 }}>DRM Read-Only Content</Text>
              <Switch value={renameDrm} onValueChange={setRenameDrm} trackColor={{ true: colors.primary }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setRenameBook(null)} style={{ flex: 1 }} />
              <PrimaryButton
                title="Save"
                onPress={async () => {
                  if (renameBook && renameTitle.trim() && canCreateEdit) {
                    await pdfRepo.updateBook(renameBook.id, {
                      title: renameTitle.trim(),
                      isDrmProtected: renameDrm,
                    });
                    bumpRevision();
                  }
                  setRenameBook(null);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hdrBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pdfIcon: { width: 48, height: 56, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 360, borderRadius: 16, padding: 18, gap: 12 },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end', padding: 12 },
  sheetCard: { borderRadius: 20, padding: 18, gap: 8, maxWidth: 520, width: '100%', alignSelf: 'center' },
  input: { borderWidth: 1, borderRadius: 10, padding: 11, fontSize: 15 },
});

import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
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
import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import {
  copyPickedFileToAppStorage,
  deleteLocalFileIfExists,
  getDocumentFileUri,
} from '@/utils/platformFile';
import { AppHeader, Card, Chip, EmptyState, PrimaryButton, SearchInput } from '@/components/ui';
import { pdfRepo } from '@/db/repositories/pdfRepo';
import { googleDriveApi, type DriveFileMeta } from '@/services/googleDriveApi';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { PDFBook } from '@/types/models';
import { formatBytes } from '@/utils/format';

const BOOK_CATS = ['All', 'Bhajan Books', 'Santvani Books', 'Raag Books', 'Other Books'];

export default function PdfBooksLibraryScreen() {
  const { colors, gujaratiFontBold } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);

  const [books, setBooks] = useState<PDFBook[]>([]);
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('All');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [driveModal, setDriveModal] = useState(false);
  const [drivePdfs, setDrivePdfs] = useState<DriveFileMeta[]>([]);
  const [renameBook, setRenameBook] = useState<PDFBook | null>(null);
  const [renameTitle, setRenameTitle] = useState('');

  const load = useCallback(async () => {
    setBooks(await pdfRepo.listBooks(search, cat));
  }, [search, cat]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, dataRevision]);

  const handleImportDevicePdf = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });
    if (res.canceled || res.assets.length === 0) return;

    const asset = res.assets[0];
    const safeName = asset.name || `book_${Date.now()}.pdf`;
    const stored = await copyPickedFileToAppStorage('pdf_books', `${Date.now()}_${safeName}`, asset.uri, asset.size);

    const title = safeName.replace(/\.pdf$/i, '');
    await pdfRepo.createBook({
      title,
      fileName: safeName,
      bookCategory: cat === 'All' ? 'Bhajan Books' : cat,
      fileSizeBytes: stored.size,
      localPath: stored.uri,
    });
    bumpRevision();
  };

  const handleBrowseDrivePdfs = async () => {
    try {
      const files = await googleDriveApi.searchFiles('.pdf');
      setDrivePdfs(files.filter((f) => f.mimeType === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')));
      setDriveModal(true);
    } catch (err) {
      Alert.alert(
        'Google Drive',
        err instanceof Error ? err.message : 'Connect your Google Drive account first to browse Drive PDFs.'
      );
    }
  };

  const handleImportDrivePdf = async (f: DriveFileMeta) => {
    await pdfRepo.createBook({
      title: f.name.replace(/\.pdf$/i, ''),
      fileName: f.name,
      bookCategory: cat === 'All' ? 'Bhajan Books' : cat,
      fileSizeBytes: Number(f.size || 0),
      cloudFileId: f.id,
      localPath: null,
    });
    setDriveModal(false);
    bumpRevision();
  };

  const handleDownloadOffline = async (book: PDFBook) => {
    if (!book.cloudFileId) return;
    setDownloadingId(book.id);
    try {
      const destUri = getDocumentFileUri('pdf_books', `${book.id}.pdf`);
      const localUri = await googleDriveApi.downloadFileToLocal(book.cloudFileId, destUri);
      await pdfRepo.updateBook(book.id, { localPath: localUri, isDownloaded: true });
      bumpRevision();
    } catch (err) {
      Alert.alert('Download Failed', err instanceof Error ? err.message : 'Unable to download PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleBookMenu = (book: PDFBook) => {
    Alert.alert(book.title, 'PDF Options', [
      {
        text: 'Open Reader',
        onPress: () => router.push(`/pdf/${book.id}?page=${book.lastOpenedPage}` as never),
      },
      {
        text: 'Rename Book',
        onPress: () => {
          setRenameBook(book);
          setRenameTitle(book.title);
        },
      },
      book.isDownloaded && book.cloudFileId
        ? {
            text: 'Remove Local Download (Keep Cloud)',
            onPress: async () => {
              deleteLocalFileIfExists(book.localPath);
              await pdfRepo.removeLocalCache(book.id);
              bumpRevision();
            },
          }
        : book.cloudFileId
          ? { text: 'Download Offline', onPress: () => handleDownloadOffline(book) }
          : { text: 'Offline Copy Only', onPress: () => undefined },
      {
        text: 'Delete Book',
        style: 'destructive',
        onPress: () => {
          Alert.alert('Confirm Delete', `Delete "${book.title}"?`, [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                await pdfRepo.softDeleteBook(book.id);
                if (book.cloudFileId) {
                  await googleDriveApi.deleteFile(book.cloudFileId).catch(() => undefined);
                }
                bumpRevision();
              },
            },
          ]);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader
        title="PDF Books"
        subtitle="Bhajan, Santvani & Raag Books"
        showBack
        rightAction={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={handleBrowseDrivePdfs}
              style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
              accessibilityLabel="Import from Google Drive"
            >
              <Ionicons name="cloud-download-outline" size={19} color={colors.primary} />
            </Pressable>
            <Pressable
              onPress={handleImportDevicePdf}
              style={[styles.hdrBtn, { backgroundColor: colors.primary }]}
              accessibilityLabel="Import Device PDF"
            >
              <Ionicons name="add" size={22} color="#FFFFFF" />
            </Pressable>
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
            actionTitle="Import Device PDF"
            onAction={handleImportDevicePdf}
          />
        }
        renderItem={({ item }) => (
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
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 5 }}>
                  <View style={[styles.badge, { backgroundColor: item.isDownloaded ? `${colors.success}20` : colors.surfaceMuted }]}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: item.isDownloaded ? colors.success : colors.textMuted }}>
                      {downloadingId === item.id ? 'Downloading...' : item.isDownloaded ? 'Offline Cached' : 'Cloud Only'}
                    </Text>
                  </View>
                </View>
              </View>
              <Pressable onPress={() => handleBookMenu(item)} style={{ padding: 6 }}>
                <Ionicons name="ellipsis-vertical" size={19} color={colors.textMuted} />
              </Pressable>
            </View>
          </Card>
        )}
      />

      {/* Google Drive PDF Picker Modal */}
      <Modal visible={driveModal} animationType="slide" onRequestClose={() => setDriveModal(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Google Drive PDFs"
            rightAction={
              <Pressable onPress={() => setDriveModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <FlatList
            data={drivePdfs}
            keyExtractor={(f) => f.id}
            contentContainerStyle={{ padding: 14 }}
            ListEmptyComponent={<EmptyState icon="cloud-outline" title="No PDFs Found on Drive" message="No PDF files matched in your Google Drive." />}
            renderItem={({ item }) => (
              <Card onPress={() => handleImportDrivePdf(item)}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{item.name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{formatBytes(Number(item.size || 0))}</Text>
              </Card>
            )}
          />
        </SafeAreaView>
      </Modal>

      {/* Rename Modal */}
      <Modal visible={Boolean(renameBook)} transparent animationType="fade" onRequestClose={() => setRenameBook(null)}>
        <View style={styles.backdrop}>
          <View style={[styles.dialog, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 17 }}>Rename PDF Book</Text>
            <TextInput
              value={renameTitle}
              onChangeText={setRenameTitle}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setRenameBook(null)} style={{ flex: 1 }} />
              <PrimaryButton
                title="Save"
                onPress={async () => {
                  if (renameBook && renameTitle.trim()) {
                    await pdfRepo.updateBook(renameBook.id, { title: renameTitle.trim() });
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
  input: { borderWidth: 1, borderRadius: 10, padding: 11, fontSize: 15 },
});

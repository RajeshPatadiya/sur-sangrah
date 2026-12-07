import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { PrimaryButton } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { hasNativeViewManager, isRunningInExpoGo } from '@/utils/expoRuntime';
import type { PdfViewerProps, PdfViewerRef } from './PdfViewer.types';

export type { PdfViewerProps, PdfViewerRef };

type NativePdfModule = {
  default: React.ComponentType<any>;
};

let cachedNativePdf: React.ComponentType<any> | null | undefined;

function resolveNativePdfComponent(): React.ComponentType<any> | null {
  if (cachedNativePdf !== undefined) return cachedNativePdf;
  if (isRunningInExpoGo() || !hasNativeViewManager('RNPDFPdfView')) {
    cachedNativePdf = null;
    return null;
  }
  try {
    // Lazy require avoids loading react-native-pdf / blob-util internals inside Expo Go
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-pdf') as NativePdfModule;
    cachedNativePdf = mod?.default ?? null;
  } catch {
    cachedNativePdf = null;
  }
  return cachedNativePdf;
}

export const PdfViewer = forwardRef<PdfViewerRef, PdfViewerProps>(function NativePdfViewer(
  { uri, page, scale, style, onLoadComplete, onPageChanged, onError },
  ref
) {
  const { colors } = useTheme();
  const innerRef = useRef<{ setPage: (pageNumber: number) => void } | null>(null);
  const NativePdf = useMemo(() => resolveNativePdfComponent(), []);

  useImperativeHandle(ref, () => ({
    setPage: (pageNumber: number) => {
      innerRef.current?.setPage(pageNumber);
    },
  }));

  const handleOpenExternal = async () => {
    try {
      if (uri.startsWith('http://') || uri.startsWith('https://')) {
        await WebBrowser.openBrowserAsync(uri);
        return;
      }
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          UTI: 'com.adobe.pdf',
          mimeType: 'application/pdf',
          dialogTitle: 'Open PDF Document',
        });
      } else {
        Alert.alert('Unavailable', 'External PDF viewer is not available on this device.');
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Unable to open PDF externally.');
      onError?.(error);
    }
  };

  if (!NativePdf) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }, style]}>
        <View style={[styles.iconBadge, { backgroundColor: colors.surfaceMuted }]}>
          <Ionicons name="document-text" size={44} color={colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>
          Expo Go PDF Reader (Page {page})
        </Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Embedded native PDF rendering uses react-native-pdf in Development/Release builds. In Expo Go, open this book in iOS QuickLook / system viewer while still bookmarking pages or adding exact pages to Performance Lists below.
        </Text>
        <View style={styles.actions}>
          <PrimaryButton
            title="Open in System PDF Viewer"
            icon="open-outline"
            onPress={handleOpenExternal}
          />
          <View style={styles.stepperRow}>
            <PrimaryButton
              title="Prev Page"
              icon="chevron-back"
              variant="outline"
              onPress={() => onPageChanged?.(Math.max(1, page - 1), 0)}
            />
            <PrimaryButton
              title="Next Page"
              icon="chevron-forward"
              variant="outline"
              onPress={() => onPageChanged?.(page + 1, 0)}
            />
          </View>
        </View>
      </View>
    );
  }

  return (
    <NativePdf
      ref={innerRef}
      source={{ uri, cache: true }}
      page={page}
      scale={scale}
      minScale={0.75}
      maxScale={3.5}
      enableAntialiasing
      enableDoubleTapZoom
      onLoadComplete={(numPages: number) => onLoadComplete?.(numPages)}
      onPageChanged={(pg: number, numPages: number) => onPageChanged?.(pg, numPages)}
      onError={(err: unknown) => onError?.(err instanceof Error ? err : new Error(String(err)))}
      style={style}
    />
  );
});

const styles = StyleSheet.create({
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  iconBadge: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center' },
  title: { fontWeight: '700', fontSize: 17, marginTop: 14, textAlign: 'center' },
  subtitle: { textAlign: 'center', marginTop: 8, fontSize: 13, lineHeight: 19, maxWidth: 340 },
  actions: { width: '100%', maxWidth: 320, marginTop: 18, gap: 10 },
  stepperRow: { flexDirection: 'row', gap: 10, justifyContent: 'center' },
});

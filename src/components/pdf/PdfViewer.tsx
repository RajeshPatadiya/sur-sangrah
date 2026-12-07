import React, { forwardRef, useImperativeHandle } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/ThemeProvider';
import type { PdfViewerProps, PdfViewerRef } from './PdfViewer.types';

export type { PdfViewerProps, PdfViewerRef };

/**
 * Web / SSR fallback for PDF viewing so Metro never bundles native-only
 * `react-native-pdf` internals (`codegenNativeComponent`) into web builds.
 */
export const PdfViewer = forwardRef<PdfViewerRef, PdfViewerProps>(function WebPdfViewer(
  { uri, page, style },
  ref
) {
  const { colors } = useTheme();

  useImperativeHandle(ref, () => ({
    setPage: () => {
      // Browser PDF frame handles navigation natively when embedded
    },
  }));

  const isWebRenderable =
    typeof window !== 'undefined' &&
    (uri.startsWith('http://') ||
      uri.startsWith('https://') ||
      uri.startsWith('blob:') ||
      uri.startsWith('data:'));

  if (isWebRenderable) {
    const src = `${uri}#page=${page}`;
    return (
      <View style={[styles.container, style]}>
        {React.createElement('iframe', {
          src,
          title: 'PDF Viewer',
          style: { width: '100%', height: '100%', border: 'none' },
        })}
      </View>
    );
  }

  return (
    <View style={[styles.fallback, style]}>
      <Ionicons name="document-text" size={48} color={colors.primary} />
      <Text style={[styles.title, { color: colors.text }]}>
        PDF Reader (Page {page})
      </Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
        Native offline PDF rendering (`react-native-pdf`) runs in Android & iOS Development Builds.
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%' },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  title: { fontWeight: '700', fontSize: 16, marginTop: 10 },
  subtitle: { textAlign: 'center', marginTop: 6, fontSize: 13 },
});

import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { getPdfBookViewerHtml } from './pdfBookHtml';
import type { PdfViewerProps, PdfViewerRef } from './PdfViewer.types';

export type { PdfViewerProps, PdfViewerRef };

/**
 * Web inbuilt PDF Book Reader rendered via PDF.js inside an interactive srcDoc iframe
 * with 3D Previous/Next page-turn animations and page telemetry.
 */
export const PdfViewer = forwardRef<PdfViewerRef, PdfViewerProps>(function WebPdfViewer(
  { uri, page, scale, darkFilter = false, style, onLoadComplete, onPageChanged, onError },
  ref
) {
  const { colors } = useTheme();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [frameReady, setFrameReady] = useState(false);

  const initialPageRef = useRef(page);
  const initialScaleRef = useRef(scale);
  const initialDarkRef = useRef(darkFilter);
  const onLoadCompleteRef = useRef(onLoadComplete);
  const onPageChangedRef = useRef(onPageChanged);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onLoadCompleteRef.current = onLoadComplete;
    onPageChangedRef.current = onPageChanged;
    onErrorRef.current = onError;
  }, [onLoadComplete, onPageChanged, onError]);

  const isWebRenderable =
    typeof window !== 'undefined' &&
    (uri.startsWith('http://') ||
      uri.startsWith('https://') ||
      uri.startsWith('blob:') ||
      uri.startsWith('data:'));

  useEffect(() => {
    if (!isWebRenderable) return;
    let active = true;
    getPdfBookViewerHtml(initialPageRef.current, initialScaleRef.current, initialDarkRef.current)
      .then((markup) => {
        if (active) setHtml(markup);
      })
      .catch((err) => {
        onErrorRef.current?.(err instanceof Error ? err : new Error('Failed to load PDF reader.'));
      });
    return () => {
      active = false;
    };
  }, [isWebRenderable]);

  useEffect(() => {
    if (!isWebRenderable || typeof window === 'undefined') return;
    const onMessage = (ev: MessageEvent) => {
      try {
        const msg = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
        if (!msg || !msg.type) return;
        if (msg.type === 'ready') {
          setFrameReady(true);
          iframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ type: 'loadUrl', url: uri, page: initialPageRef.current }),
            '*'
          );
        } else if (msg.type === 'loaded' && typeof msg.numPages === 'number') {
          onLoadCompleteRef.current?.(msg.numPages);
        } else if (msg.type === 'pageChanged' && typeof msg.page === 'number') {
          onPageChangedRef.current?.(msg.page, msg.numPages ?? 0);
        } else if (msg.type === 'error') {
          onErrorRef.current?.(new Error(msg.message || 'Unable to display PDF.'));
        }
      } catch {
        // Ignore unrelated window messages
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isWebRenderable, uri]);

  useEffect(() => {
    if (!frameReady) return;
    iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ type: 'setPage', page }), '*');
  }, [page, frameReady]);

  useEffect(() => {
    if (!frameReady) return;
    iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ type: 'setScale', scale }), '*');
  }, [scale, frameReady]);

  useEffect(() => {
    if (!frameReady) return;
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ type: 'setDarkFilter', darkFilter }),
      '*'
    );
  }, [darkFilter, frameReady]);

  useImperativeHandle(ref, () => ({
    setPage: (pageNumber: number) => {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ type: 'setPage', page: pageNumber }),
        '*'
      );
    },
  }));

  if (!isWebRenderable) {
    return (
      <View style={[styles.fallback, style]}>
        <Ionicons name="document-text" size={48} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>
          PDF Reader (Page {page})
        </Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Device-local file paths open on iOS/Android; import via browser picker on Web to read inline.
        </Text>
      </View>
    );
  }

  if (!html) {
    return (
      <View style={[styles.container, style]}>
        <LoadingView label="Preparing book reader..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, style]}>
      {React.createElement('iframe', {
        ref: iframeRef,
        srcDoc: html,
        title: 'Sur Sangrah Book Reader',
        style: { width: '100%', height: '100%', border: 'none' },
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%', backgroundColor: '#1B1726' },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  title: { fontWeight: '700', fontSize: 16, marginTop: 10 },
  subtitle: { textAlign: 'center', marginTop: 6, fontSize: 13 },
});

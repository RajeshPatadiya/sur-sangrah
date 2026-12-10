import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import type { ExtractedPdfPage } from '@/services/pdfBhajanSplitter';
import { getPdfBookViewerHtml } from './pdfBookHtml';
import type { ExtractPdfOptions, PdfViewerProps, PdfViewerRef } from './PdfViewer.types';

export type { ExtractPdfOptions, PdfViewerProps, PdfViewerRef };

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Web inbuilt PDF Book Reader rendered via PDF.js inside an interactive srcDoc iframe
 * with 3D Previous/Next page-turn animations and page telemetry.
 */
export const PdfViewer = forwardRef<PdfViewerRef, PdfViewerProps>(function WebPdfViewer(
  { uri, page, scale, darkFilter = false, drmProtected = false, style, onLoadComplete, onPageChanged, onTapCenter, onError },
  ref
) {
  const { colors } = useTheme();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [frameReady, setFrameReady] = useState(false);

  const initialPageRef = useRef(page);
  const initialScaleRef = useRef(scale);
  const initialDarkRef = useRef(darkFilter);
  const pendingExtractRef = useRef(
    new Map<
      string,
      {
        resolve: (pages: ExtractedPdfPage[]) => void;
        reject: (err: Error) => void;
        onProgress?: ExtractPdfOptions['onProgress'];
      }
    >()
  );
  const onLoadCompleteRef = useRef(onLoadComplete);
  const onPageChangedRef = useRef(onPageChanged);
  const onTapCenterRef = useRef(onTapCenter);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onLoadCompleteRef.current = onLoadComplete;
    onPageChangedRef.current = onPageChanged;
    onTapCenterRef.current = onTapCenter;
    onErrorRef.current = onError;
  }, [onLoadComplete, onPageChanged, onTapCenter, onError]);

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

  const pushPdfToIframe = useCallback(async () => {
    if (!frameReady || !uri) return;
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      if (uri.startsWith('data:')) {
        const b64 = uri.split(',')[1] || '';
        win.postMessage(JSON.stringify({ type: 'loadBase64', base64: b64, page: initialPageRef.current }), '*');
        return;
      }
      if (uri.startsWith('blob:')) {
        const resp = await fetch(uri);
        const buf = await resp.arrayBuffer();
        const b64 = arrayBufferToBase64(buf);
        win.postMessage(JSON.stringify({ type: 'loadBase64', base64: b64, page: initialPageRef.current }), '*');
        return;
      }
      const targetUrl =
        uri.startsWith('/') && typeof window !== 'undefined' ? `${window.location.origin}${uri}` : uri;
      win.postMessage(JSON.stringify({ type: 'loadUrl', url: targetUrl, page: initialPageRef.current }), '*');
    } catch (err) {
      onErrorRef.current?.(err instanceof Error ? err : new Error('Unable to load uploaded PDF document.'));
    }
  }, [frameReady, uri]);

  useEffect(() => {
    if (!isWebRenderable || typeof window === 'undefined') return;
    const onMessage = (ev: MessageEvent) => {
      try {
        const msg = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
        if (!msg || !msg.type) return;
        if (msg.type === 'ready') {
          setFrameReady(true);
        } else if (msg.type === 'loaded' && typeof msg.numPages === 'number') {
          onLoadCompleteRef.current?.(msg.numPages);
        } else if (msg.type === 'pageChanged' && typeof msg.page === 'number') {
          onPageChangedRef.current?.(msg.page, msg.numPages ?? 0);
        } else if (msg.type === 'tapCenter') {
          onTapCenterRef.current?.();
        } else if (msg.type === 'extractProgress' && msg.requestId) {
          const pending = pendingExtractRef.current.get(String(msg.requestId));
          pending?.onProgress?.({
            page: Number(msg.page || 1),
            total: Number(msg.total || 1),
            ocrUsed: Boolean(msg.ocrUsed),
          });
        } else if (msg.type === 'extractResult' && msg.requestId) {
          const pending = pendingExtractRef.current.get(String(msg.requestId));
          if (pending) {
            pendingExtractRef.current.delete(String(msg.requestId));
            if (msg.error) {
              pending.reject(new Error(String(msg.error)));
            } else {
              pending.resolve(Array.isArray(msg.pages) ? (msg.pages as ExtractedPdfPage[]) : []);
            }
          }
        } else if (msg.type === 'error') {
          onErrorRef.current?.(new Error(msg.message || 'Unable to display PDF.'));
        }
      } catch {
        // Ignore unrelated window messages
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isWebRenderable]);

  useEffect(() => {
    void pushPdfToIframe();
  }, [pushPdfToIframe]);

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

  useEffect(() => {
    if (!frameReady) return;
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ type: 'setDrmProtected', drmProtected: Boolean(drmProtected) }),
      '*'
    );
  }, [drmProtected, frameReady]);

  useImperativeHandle(ref, () => ({
    setPage: (pageNumber: number) => {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ type: 'setPage', page: pageNumber }),
        '*'
      );
    },
    extractPagesText: (options?: ExtractPdfOptions) => {
      const win = iframeRef.current?.contentWindow;
      if (!win || !frameReady) {
        return Promise.reject(new Error('Open the PDF document first before extracting text.'));
      }
      const requestId = `ext_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      return new Promise<ExtractedPdfPage[]>((resolve, reject) => {
        pendingExtractRef.current.set(requestId, {
          resolve,
          reject,
          onProgress: options?.onProgress,
        });
        win.postMessage(
          JSON.stringify({
            type: 'extractPages',
            requestId,
            startPage: options?.startPage,
            endPage: options?.endPage,
            enableOcr: options?.enableOcrFallback ?? true,
          }),
          '*'
        );
      });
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

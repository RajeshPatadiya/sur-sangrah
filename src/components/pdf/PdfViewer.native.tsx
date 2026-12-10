import type { ComponentProps, Ref } from 'react';
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { File } from 'expo-file-system';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { LoadingView } from '@/components/ui';
import type { ExtractedPdfPage } from '@/services/pdfBhajanSplitter';
import { getPdfBookViewerHtml } from './pdfBookHtml';
import type { ExtractPdfOptions, PdfViewerProps, PdfViewerRef } from './PdfViewer.types';

export type { ExtractPdfOptions, PdfViewerProps, PdfViewerRef };

interface WebViewHandle {
  injectJavaScript(script: string): void;
}

const NativeWebView = WebView as unknown as React.ComponentType<
  Omit<ComponentProps<typeof View>, 'ref'> & {
    ref?: Ref<WebViewHandle>;
    originWhitelist?: string[];
    source: { html: string; baseUrl?: string };
    javaScriptEnabled?: boolean;
    domStorageEnabled?: boolean;
    allowFileAccess?: boolean;
    scalesPageToFit?: boolean;
    bounces?: boolean;
    onMessage?: (event: WebViewMessageEvent) => void;
  }
>;

const BASE64_CHUNK_LEN = 256 * 1024;

export const PdfViewer = forwardRef<PdfViewerRef, PdfViewerProps>(function NativeBookPdfViewer(
  { uri, page, scale, darkFilter = false, drmProtected = false, style, onLoadComplete, onPageChanged, onTapCenter, onError },
  ref
) {
  const webViewRef = useRef<WebViewHandle>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [viewerReady, setViewerReady] = useState(false);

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

  useEffect(() => {
    let active = true;
    getPdfBookViewerHtml(initialPageRef.current, initialScaleRef.current, initialDarkRef.current)
      .then((markup) => {
        if (active) setHtml(markup);
      })
      .catch((err) => {
        onErrorRef.current?.(
          err instanceof Error ? err : new Error('Failed to initialize inbuilt PDF reader.')
        );
      });
    return () => {
      active = false;
    };
  }, []);

  useImperativeHandle(ref, () => ({
    setPage: (pageNumber: number) => {
      if (!viewerReady) return;
      webViewRef.current?.injectJavaScript(`window.__setPage(${Number(pageNumber) || 1}); true;`);
    },
    extractPagesText: (options?: ExtractPdfOptions) => {
      if (!viewerReady || !webViewRef.current) {
        return Promise.reject(new Error('Open the PDF document first before extracting text.'));
      }
      const requestId = `ext_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const startPage = Number(options?.startPage || 0);
      const endPage = Number(options?.endPage || 0);
      const enableOcr = Boolean(options?.enableOcrFallback ?? true);
      return new Promise<ExtractedPdfPage[]>((resolve, reject) => {
        pendingExtractRef.current.set(requestId, {
          resolve,
          reject,
          onProgress: options?.onProgress,
        });
        webViewRef.current?.injectJavaScript(
          `window.__extractPages(${JSON.stringify(requestId)}, ${startPage}, ${endPage}, ${enableOcr}); true;`
        );
      });
    },
  }));

  const pushPdfIntoWebView = useCallback(async () => {
    try {
      if (uri.startsWith('http://') || uri.startsWith('https://')) {
        webViewRef.current?.injectJavaScript(
          `window.__loadPdfUrl(${JSON.stringify(uri)}, ${Number(initialPageRef.current) || 1}); true;`
        );
        return;
      }

      let b64 = '';
      if (uri.startsWith('data:')) {
        b64 = uri.split(',')[1] || '';
      } else {
        try {
          b64 = await new File(uri).base64();
        } catch {
          const resp = await fetch(uri);
          const buf = await resp.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = '';
          const step = 0x8000;
          for (let i = 0; i < bytes.length; i += step) {
            binary += String.fromCharCode(...bytes.subarray(i, i + step));
          }
          b64 = btoa(binary);
        }
      }

      webViewRef.current?.injectJavaScript('window.__startPdfChunks(); true;');
      for (let i = 0; i < b64.length; i += BASE64_CHUNK_LEN) {
        const chunk = b64.slice(i, i + BASE64_CHUNK_LEN);
        webViewRef.current?.injectJavaScript(
          `window.__pushPdfChunk(${JSON.stringify(chunk)}); true;`
        );
      }
      webViewRef.current?.injectJavaScript(
        `window.__finishPdfLoad(${Number(initialPageRef.current) || 1}); true;`
      );
    } catch (err) {
      onErrorRef.current?.(err instanceof Error ? err : new Error('Unable to read local PDF file.'));
    }
  }, [uri]);

  useEffect(() => {
    if (viewerReady) {
      void pushPdfIntoWebView();
    }
  }, [viewerReady, pushPdfIntoWebView]);

  useEffect(() => {
    if (!viewerReady) return;
    webViewRef.current?.injectJavaScript(`window.__setPage(${Number(page) || 1}); true;`);
  }, [page, viewerReady]);

  useEffect(() => {
    if (!viewerReady) return;
    webViewRef.current?.injectJavaScript(`window.__setScale(${Number(scale) || 1}); true;`);
  }, [scale, viewerReady]);

  useEffect(() => {
    if (!viewerReady) return;
    webViewRef.current?.injectJavaScript(`window.__setDarkFilter(${Boolean(darkFilter)}); true;`);
  }, [darkFilter, viewerReady]);

  useEffect(() => {
    if (!viewerReady) return;
    webViewRef.current?.injectJavaScript(`window.__setDrmProtected(${Boolean(drmProtected)}); true;`);
  }, [drmProtected, viewerReady]);

  const handleMessage = (ev: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(ev.nativeEvent.data) as {
        type: string;
        requestId?: string;
        page?: number;
        total?: number;
        ocrUsed?: boolean;
        pages?: ExtractedPdfPage[];
        error?: string;
        numPages?: number;
        message?: string;
      };
      if (msg.type === 'ready') {
        setViewerReady(true);
      } else if (msg.type === 'loaded' && typeof msg.numPages === 'number') {
        onLoadCompleteRef.current?.(msg.numPages);
      } else if (msg.type === 'pageChanged' && typeof msg.page === 'number') {
        onPageChangedRef.current?.(msg.page, msg.numPages ?? 0);
      } else if (msg.type === 'tapCenter') {
        onTapCenterRef.current?.();
      } else if (msg.type === 'extractProgress' && msg.requestId) {
        const pending = pendingExtractRef.current.get(msg.requestId);
        pending?.onProgress?.({
          page: msg.page || 1,
          total: msg.total || 1,
          ocrUsed: Boolean(msg.ocrUsed),
        });
      } else if (msg.type === 'extractResult' && msg.requestId) {
        const pending = pendingExtractRef.current.get(msg.requestId);
        if (pending) {
          pendingExtractRef.current.delete(msg.requestId);
          if (msg.error) {
            pending.reject(new Error(msg.error));
          } else {
            pending.resolve(Array.isArray(msg.pages) ? msg.pages : []);
          }
        }
      } else if (msg.type === 'error') {
        onErrorRef.current?.(new Error(msg.message || 'Unable to display PDF page.'));
      }
    } catch {
      // Ignore unrelated WebView console messages
    }
  };

  if (!html) {
    return (
      <View style={[styles.container, style]}>
        <LoadingView label="Opening inbuilt PDF book reader..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, style]}>
      <NativeWebView
        ref={webViewRef}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://localhost/' }}
        javaScriptEnabled
        domStorageEnabled
        allowFileAccess
        scalesPageToFit={false}
        bounces={false}
        onMessage={handleMessage}
        style={styles.webview}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%', backgroundColor: '#1B1726' },
  webview: { flex: 1, backgroundColor: '#1B1726' },
});

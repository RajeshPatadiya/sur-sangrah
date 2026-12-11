import type { ComponentProps, Ref } from 'react';
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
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
    source: { html: string; baseUrl?: string } | { uri: string };
    javaScriptEnabled?: boolean;
    domStorageEnabled?: boolean;
    allowFileAccess?: boolean;
    allowFileAccessFromFileURLs?: boolean;
    allowUniversalAccessFromFileURLs?: boolean;
    allowingReadAccessToURL?: string;
    scalesPageToFit?: boolean;
    bounces?: boolean;
    onMessage?: (event: WebViewMessageEvent) => void;
    onLoadEnd?: () => void;
    onError?: (ev: { nativeEvent?: { description?: string } }) => void;
    onRenderProcessGone?: () => void;
    onContentProcessDidTerminate?: () => void;
  }
>;

const BASE64_CHUNK_LEN = 48 * 1024;
const READER_HTML_FILENAME = 'sur_sangrah_pdf_reader_v3.html';

function uint8ToBase64(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    out += chars[b0 >> 2];
    out += chars[((b0 & 3) << 4) | (b1 >> 4)];
    out += has1 ? chars[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += has2 ? chars[b2 & 63] : '=';
  }
  return out;
}

function hasPdfSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 5) return false;
  const limit = Math.min(bytes.byteLength - 4, 1024);
  for (let i = 0; i <= limit; i += 1) {
    if (
      bytes[i] === 0x25 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46 &&
      bytes[i + 4] === 0x2d
    ) {
      return true;
    }
  }
  return false;
}

function ensureViewerCacheDir(): Directory {
  const dir = new Directory(Paths.cache, 'pdf_viewer');
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

export const PdfViewer = forwardRef<PdfViewerRef, PdfViewerProps>(function NativeBookPdfViewer(
  { uri, page, scale, darkFilter = false, drmProtected = false, style, onLoadComplete, onPageChanged, onTapCenter, onError },
  ref
) {
  const webViewRef = useRef<WebViewHandle>(null);
  const [viewerSource, setViewerSource] = useState<
    { kind: 'file'; uri: string; readAccessDir: string } | { kind: 'html'; html: string } | null
  >(null);
  const [viewerReady, setViewerReady] = useState(false);

  const initialPageRef = useRef(page);
  const initialScaleRef = useRef(scale);
  const initialDarkRef = useRef(darkFilter);
  const viewerReadyRef = useRef(false);
  const mountedRef = useRef(true);
  const activePushIdRef = useRef(0);
  const cachedBytesRef = useRef<{ uri: string; b64: string } | null>(null);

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
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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
        if (!active) return;
        try {
          const dir = ensureViewerCacheDir();
          const htmlFile = new File(dir, READER_HTML_FILENAME);
          htmlFile.create({ intermediates: true, overwrite: true });
          htmlFile.writeSync(markup);
          setViewerSource({ kind: 'file', uri: htmlFile.uri, readAccessDir: dir.uri });
        } catch {
          setViewerSource({ kind: 'html', html: markup });
        }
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
      if (!viewerReadyRef.current) return;
      webViewRef.current?.injectJavaScript(`window.__setPage(${Number(pageNumber) || 1}); true;`);
    },
    extractPagesText: (options?: ExtractPdfOptions) => {
      if (!viewerReadyRef.current || !webViewRef.current) {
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

  const readValidatedPdfBase64 = useCallback(async (sourceUri: string): Promise<string> => {
    if (cachedBytesRef.current?.uri === sourceUri && cachedBytesRef.current.b64) {
      return cachedBytesRef.current.b64;
    }

    if (sourceUri.startsWith('data:')) {
      const b64 = (sourceUri.split(',')[1] || '').replace(/\s+/g, '');
      if (!b64) throw new Error('Embedded PDF data is empty.');
      cachedBytesRef.current = { uri: sourceUri, b64 };
      return b64;
    }

    let bytes: Uint8Array | null = null;
    try {
      bytes = await new File(sourceUri).bytes();
    } catch {
      const resp = await fetch(sourceUri);
      bytes = new Uint8Array(await resp.arrayBuffer());
    }

    if (!bytes || bytes.byteLength === 0) {
      throw new Error('PDF file on device is empty (0 bytes). Please re-download or re-import.');
    }
    if (!hasPdfSignature(bytes)) {
      throw new Error('Downloaded or selected file is not a valid PDF document (missing %PDF header).');
    }

    const b64 = uint8ToBase64(bytes);
    cachedBytesRef.current = { uri: sourceUri, b64 };
    return b64;
  }, []);

  const streamBase64ToWebView = useCallback(
    async (sourceUri: string, pushId: number) => {
      try {
        const b64 = await readValidatedPdfBase64(sourceUri);
        if (!mountedRef.current || activePushIdRef.current !== pushId) return;

        webViewRef.current?.injectJavaScript('window.__startPdfChunks(); true;');
        await new Promise((r) => setTimeout(r, 16));

        for (let i = 0; i < b64.length; i += BASE64_CHUNK_LEN) {
          if (!mountedRef.current || activePushIdRef.current !== pushId) return;
          const chunk = b64.slice(i, i + BASE64_CHUNK_LEN);
          webViewRef.current?.injectJavaScript(
            `window.__pushPdfChunk(${JSON.stringify(chunk)}); true;`
          );
          await new Promise((r) => setTimeout(r, 12));
        }

        if (!mountedRef.current || activePushIdRef.current !== pushId) return;
        webViewRef.current?.injectJavaScript(
          `window.__finishPdfLoad(${Number(initialPageRef.current) || 1}); true;`
        );
      } catch (err) {
        if (!mountedRef.current || activePushIdRef.current !== pushId) return;
        onErrorRef.current?.(err instanceof Error ? err : new Error('Unable to read local PDF file.'));
      }
    },
    [readValidatedPdfBase64]
  );

  const pushPdfIntoWebView = useCallback(async () => {
    const pushId = ++activePushIdRef.current;
    try {
      if (uri.startsWith('http://') || uri.startsWith('https://')) {
        webViewRef.current?.injectJavaScript(
          `window.__loadPdfUrl(${JSON.stringify(uri)}, ${Number(initialPageRef.current) || 1}); true;`
        );
        return;
      }

      // Fast path when WebView is loaded from Paths.cache/pdf_viewer/: stage doc into same dir for zero-IPC XHR
      if (viewerSource?.kind === 'file' && !uri.startsWith('data:')) {
        try {
          const viewerDir = ensureViewerCacheDir();
          const stagedFile = new File(viewerDir, 'active_book.pdf');
          const srcFile = new File(uri);
          if (!srcFile.exists) {
            throw new Error('Local PDF file not found on device.');
          }
          const bytes = await srcFile.bytes();
          if (!bytes || bytes.byteLength === 0) {
            throw new Error('Local PDF file is empty (0 bytes).');
          }
          if (!hasPdfSignature(bytes)) {
            throw new Error('This file is not a valid PDF document (missing %PDF header).');
          }
          cachedBytesRef.current = { uri, b64: '' };
          stagedFile.create({ intermediates: true, overwrite: true });
          stagedFile.writeSync(bytes);
          if (!mountedRef.current || activePushIdRef.current !== pushId) return;
          webViewRef.current?.injectJavaScript(
            `window.__loadPdfFileUrl("active_book.pdf", ${Number(initialPageRef.current) || 1}); true;`
          );
          return;
        } catch (stageErr) {
          if (
            stageErr instanceof Error &&
            (stageErr.message.includes('not found') ||
              stageErr.message.includes('0 bytes') ||
              stageErr.message.includes('valid PDF'))
          ) {
            throw stageErr;
          }
          // Fall through to paced base64 streaming
        }
      }

      await streamBase64ToWebView(uri, pushId);
    } catch (err) {
      if (!mountedRef.current || activePushIdRef.current !== pushId) return;
      onErrorRef.current?.(err instanceof Error ? err : new Error('Unable to read local PDF file.'));
    }
  }, [uri, viewerSource, streamBase64ToWebView]);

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

  const handleLoadEnd = () => {
    if (viewerReadyRef.current) return;
    webViewRef.current?.injectJavaScript('window.__pingReady && window.__pingReady(); true;');
    setTimeout(() => {
      if (mountedRef.current && !viewerReadyRef.current) {
        webViewRef.current?.injectJavaScript('window.__pingReady && window.__pingReady(); true;');
      }
    }, 450);
  };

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
        viewerReadyRef.current = true;
        setViewerReady(true);
      } else if (msg.type === 'needBase64Fallback') {
        const pushId = activePushIdRef.current;
        void streamBase64ToWebView(uri, pushId);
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

  if (!viewerSource) {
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
        source={
          viewerSource.kind === 'file'
            ? { uri: viewerSource.uri }
            : { html: viewerSource.html, baseUrl: 'https://localhost/' }
        }
        allowingReadAccessToURL={viewerSource.kind === 'file' ? viewerSource.readAccessDir : undefined}
        javaScriptEnabled
        domStorageEnabled
        allowFileAccess
        allowFileAccessFromFileURLs
        allowUniversalAccessFromFileURLs
        scalesPageToFit={false}
        bounces={false}
        onLoadEnd={handleLoadEnd}
        onError={(ev) => {
          onErrorRef.current?.(
            new Error(ev?.nativeEvent?.description || 'WebView failed to load PDF reader.')
          );
        }}
        onRenderProcessGone={() => {
          onErrorRef.current?.(new Error('PDF WebView process restarted due to memory pressure. Tap Retry to reopen.'));
        }}
        onContentProcessDidTerminate={() => {
          onErrorRef.current?.(new Error('iOS PDF WebView process terminated. Tap Retry to reopen.'));
        }}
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

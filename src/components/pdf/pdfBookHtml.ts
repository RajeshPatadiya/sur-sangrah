import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import { readFileTextCrossPlatform } from '@/utils/platformFile';

let cachedHtmlPromise: Promise<string> | null = null;

async function loadAssetText(moduleId: number): Promise<string> {
  const asset = Asset.fromModule(moduleId);
  await asset.downloadAsync();
  const candidates = Array.from(
    new Set(
      (Platform.OS === 'web'
        ? [asset.uri, asset.localUri]
        : [asset.localUri, asset.uri]
      ).filter((u): u is string => Boolean(u && u.trim()))
    )
  );
  let lastErr: unknown = null;
  for (const uri of candidates) {
    try {
      const txt = await readFileTextCrossPlatform(uri);
      if (txt && txt.length > 0) return txt;
    } catch (err) {
      lastErr = err;
    }
    try {
      const res = await fetch(uri);
      if (res.ok) {
        const txt = await res.text();
        if (txt && txt.length > 0) return txt;
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Unable to load bundled PDF.js engine asset.');
}

/**
 * Builds a 100% offline, self-contained HTML5 PDF Book Reader powered by PDF.js
 * with 3D book-page-turn animations (Previous / Next page curl, swipe & tap).
 */
export async function getPdfBookViewerHtml(initialPage: number, initialScale: number, darkFilter: boolean): Promise<string> {
  if (!cachedHtmlPromise) {
    cachedHtmlPromise = (async () => {
      const [workerScript, pdfScript] = await Promise.all([
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        loadAssetText(require('../../../assets/pdfjs/pdf.worker.min.txt') as number),
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        loadAssetText(require('../../../assets/pdfjs/pdf.min.txt') as number),
      ]);

      return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=yes" />
  <style>
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html, body {
      margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden;
      background: #1B1726; font-family: -apple-system, BlinkMacSystemFont, sans-serif;
      user-select: none; -webkit-user-select: none;
    }
    body.dark-reading #book-container { filter: invert(0.9) hue-rotate(180deg); }
    #stage {
      position: relative; width: 100%; height: 100%;
      display: flex; align-items: center; justify-content: center;
      perspective: 1800px; overflow: hidden; padding: 10px;
    }
    #book-container {
      position: relative; display: flex; align-items: center; justify-content: center;
      max-width: 100%; max-height: 100%;
      transform-style: preserve-3d;
    }
    #page-frame {
      position: relative; background: #FFFDF7; border-radius: 4px 10px 10px 4px;
      box-shadow: -4px 0 12px rgba(0,0,0,0.35), 0 14px 36px rgba(0,0,0,0.45), inset 14px 0 22px -12px rgba(90,65,30,0.22);
      overflow: auto; max-width: calc(100vw - 20px); max-height: calc(100vh - 20px);
    }
    canvas#pdf-canvas { display: block; margin: 0 auto; }
    #flip-overlay {
      position: absolute; inset: 0; pointer-events: none;
      transform-origin: left center; backface-visibility: hidden;
      border-radius: 4px 10px 10px 4px; overflow: hidden; opacity: 0;
      box-shadow: 0 12px 32px rgba(0,0,0,0.45);
      background: #FFFDF7;
    }
    #flip-overlay canvas { width: 100%; height: 100%; display: block; }
    #flip-overlay::after {
      content: ''; position: absolute; inset: 0;
      background: linear-gradient(90deg, rgba(0,0,0,0.18) 0%, rgba(255,255,255,0.25) 18%, rgba(0,0,0,0.04) 60%, rgba(0,0,0,0.24) 100%);
    }
    @keyframes flipNext {
      0% { opacity: 1; transform: rotateY(0deg) scaleX(1); }
      45% { opacity: 0.9; transform: rotateY(-54deg) scaleX(0.97); }
      100% { opacity: 0; transform: rotateY(-112deg) scaleX(0.92); }
    }
    @keyframes flipPrev {
      0% { opacity: 0.9; transform: rotateY(-108deg) scaleX(0.93); }
      55% { opacity: 0.96; transform: rotateY(-36deg) scaleX(0.98); }
      100% { opacity: 1; transform: rotateY(0deg) scaleX(1); }
    }
    .anim-next { animation: flipNext 0.44s cubic-bezier(0.22, 0.61, 0.36, 1) forwards; }
    .anim-prev { animation: flipPrev 0.44s cubic-bezier(0.22, 0.61, 0.36, 1) forwards; }
    .tap-zone {
      position: absolute; top: 0; bottom: 0; width: 18%; z-index: 10;
      display: flex; align-items: center; justify-content: center;
      opacity: 0; transition: opacity 0.2s;
    }
    .tap-zone:active { opacity: 1; }
    #tap-prev { left: 0; }
    #tap-next { right: 0; }
    .zone-pill {
      width: 34px; height: 34px; border-radius: 17px;
      background: rgba(30,27,75,0.68); color: #FCD34D;
      display: flex; align-items: center; justify-content: center;
      font-size: 18px; font-weight: 800;
    }
    #loader {
      position: absolute; inset: 0; display: flex; flex-direction: column;
      align-items: center; justify-content: center; color: #FDE68A;
      background: rgba(27,23,38,0.92); z-index: 30; font-size: 14px; text-align: center; padding: 24px;
    }
    .hidden { display: none !important; }
  </style>
</head>
<body class="${darkFilter ? 'dark-reading' : ''}">
  <div id="stage">
    <div id="book-container">
      <div id="page-frame">
        <canvas id="pdf-canvas"></canvas>
      </div>
      <div id="flip-overlay"><canvas id="flip-canvas"></canvas></div>
    </div>
    <div id="tap-prev" class="tap-zone"><div class="zone-pill">‹</div></div>
    <div id="tap-next" class="tap-zone"><div class="zone-pill">›</div></div>
    <div id="loader">Opening PDF Book...</div>
  </div>
  <script>
    if (typeof window.structuredClone !== 'function') {
      window.structuredClone = function (val) {
        if (val === null || typeof val !== 'object') return val;
        if (val instanceof Uint8Array) return new Uint8Array(val);
        if (val instanceof ArrayBuffer) return val.slice(0);
        if (Array.isArray(val)) return val.map(window.structuredClone);
        var out = {};
        for (var k in val) {
          if (Object.prototype.hasOwnProperty.call(val, k)) {
            out[k] = window.structuredClone(val[k]);
          }
        }
        return out;
      };
    }
  </script>
  <script>${workerScript}</script>
  <script>${pdfScript}</script>
  <script>
    (function () {
      var pdfDoc = null;
      var currentPage = ${Math.max(1, initialPage)};
      var currentScale = ${Math.max(0.75, initialScale)};
      var totalPages = 0;
      var isRendering = false;
      var isDrm = false;
      var queuedPage = null;
      var lastFlipDir = 0;
      var base64Chunks = [];
      var loadEpoch = 0;

      var canvas = document.getElementById('pdf-canvas');
      var ctx = canvas.getContext('2d');
      var flipOverlay = document.getElementById('flip-overlay');
      var flipCanvas = document.getElementById('flip-canvas');
      var flipCtx = flipCanvas.getContext('2d');
      var loader = document.getElementById('loader');

      function emit(payload) {
        var msg = JSON.stringify(payload);
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(msg);
        } else if (window.parent && window.parent !== window) {
          window.parent.postMessage(msg, '*');
        }
      }

      function failViewer(msg) {
        var text = msg || 'Unable to display PDF.';
        loader.classList.remove('hidden');
        loader.textContent = text;
        emit({ type: 'error', message: text });
      }

      window.addEventListener('error', function (ev) {
        if (ev && ev.message && !pdfDoc) {
          failViewer('PDF Reader error: ' + ev.message);
        }
      });
      window.addEventListener('unhandledrejection', function (ev) {
        var reason = ev && ev.reason;
        var msg = reason && reason.message ? reason.message : String(reason || '');
        if (msg && !pdfDoc) {
          failViewer('PDF Reader error: ' + msg);
        }
      });

      function snapshotForFlip() {
        if (!canvas.width || !canvas.height) return false;
        flipCanvas.width = canvas.width;
        flipCanvas.height = canvas.height;
        flipCtx.drawImage(canvas, 0, 0);
        return true;
      }

      function triggerFlipAnimation(dir) {
        if (!dir) return;
        flipOverlay.classList.remove('anim-next', 'anim-prev');
        void flipOverlay.offsetWidth;
        flipOverlay.classList.add(dir > 0 ? 'anim-next' : 'anim-prev');
        setTimeout(function () {
          flipOverlay.classList.remove('anim-next', 'anim-prev');
        }, 440);
      }

      function renderPage(num, flipDir) {
        if (!pdfDoc) return;
        if (isRendering) {
          queuedPage = { num: num, dir: flipDir || 0 };
          return;
        }
        isRendering = true;
        var hasSnap = flipDir ? snapshotForFlip() : false;

        pdfDoc.getPage(num).then(function (pageObj) {
          var baseVp = pageObj.getViewport({ scale: 1 });
          var availW = Math.max(240, window.innerWidth - 24);
          var availH = Math.max(300, window.innerHeight - 24);
          var fitScale = Math.min(availW / baseVp.width, availH / baseVp.height);
          var cssScale = fitScale * currentScale;
          var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
          var viewport = pageObj.getViewport({ scale: cssScale * dpr });

          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.style.width = Math.floor(viewport.width / dpr) + 'px';
          canvas.style.height = Math.floor(viewport.height / dpr) + 'px';

          return pageObj.render({ canvasContext: ctx, viewport: viewport }).promise;
        }).then(function () {
          loader.classList.add('hidden');
          if (hasSnap && flipDir) triggerFlipAnimation(flipDir);
          emit({ type: 'pageChanged', page: num, numPages: totalPages });
          isRendering = false;
          if (queuedPage) {
            var next = queuedPage;
            queuedPage = null;
            renderPage(next.num, next.dir);
          }
        }).catch(function (err) {
          isRendering = false;
          loader.textContent = 'Unable to render PDF page: ' + (err && err.message ? err.message : String(err));
          emit({ type: 'error', message: err && err.message ? err.message : String(err) });
        });
      }

      function hasPdfMagicHeader(bytes) {
        if (!bytes || bytes.length < 5) return false;
        var limit = Math.min(bytes.length - 4, 1024);
        for (var i = 0; i <= limit; i++) {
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

      function openPdfSource(sourceObj) {
        var myEpoch = ++loadEpoch;
        loader.classList.remove('hidden');
        loader.textContent = 'Opening PDF Book...';
        try {
          if (!window.pdfjsLib || !window.pdfjsLib.getDocument) {
            failViewer('PDF rendering engine failed to initialize in WebView.');
            return;
          }
          if (sourceObj && sourceObj.data) {
            var bytes = sourceObj.data;
            if (!bytes.length || !hasPdfMagicHeader(bytes)) {
              failViewer('This file is empty or not a valid PDF document. Please re-download from Cloud or re-import.');
              return;
            }
          }
          if (window.pdfjsLib.GlobalWorkerOptions) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = '';
          }
          var opts = {};
          for (var k in sourceObj) {
            if (Object.prototype.hasOwnProperty.call(sourceObj, k)) opts[k] = sourceObj[k];
          }
          opts.disableAutoFetch = true;
          opts.disableStream = true;
          opts.isEvalSupported = false;

          window.pdfjsLib.getDocument(opts).promise.then(function (doc) {
            if (myEpoch !== loadEpoch) return;
            pdfDoc = doc;
            totalPages = doc.numPages;
            currentPage = Math.max(1, Math.min(totalPages, currentPage));
            loader.textContent = 'Rendering Page ' + currentPage + ' of ' + totalPages + '...';
            emit({ type: 'loaded', numPages: totalPages });
            renderPage(currentPage, 0);
          }).catch(function (err) {
            if (myEpoch !== loadEpoch) return;
            failViewer('Unable to open PDF: ' + (err && err.message ? err.message : String(err)));
          });
        } catch (err) {
          failViewer('Unable to open PDF: ' + (err && err.message ? err.message : String(err)));
        }
      }

      window.__pingReady = function () {
        emit({ type: 'ready' });
      };
      window.__startPdfChunks = function () {
        base64Chunks = [];
        loader.classList.remove('hidden');
        loader.textContent = 'Loading PDF Book...';
      };
      window.__pushPdfChunk = function (chunk) {
        if (typeof chunk === 'string' && chunk.length > 0) {
          base64Chunks.push(chunk);
        }
      };
      window.__finishPdfLoad = function (startPage) {
        try {
          if (typeof startPage === 'number' && startPage >= 1) currentPage = startPage;
          var rawB64 = base64Chunks.join('').replace(/\\s+/g, '');
          base64Chunks = [];
          if (!rawB64) {
            failViewer('PDF file is empty or could not be read from device storage.');
            return;
          }
          var binStr = atob(rawB64);
          var len = binStr.length;
          var bytes = new Uint8Array(len);
          for (var i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);
          openPdfSource({ data: bytes });
        } catch (err) {
          base64Chunks = [];
          failViewer('Unable to decode PDF data: ' + (err && err.message ? err.message : String(err)));
        }
      };
      window.__loadPdfFileUrl = function (fileUrl, startPage) {
        try {
          if (typeof startPage === 'number' && startPage >= 1) currentPage = startPage;
          loader.classList.remove('hidden');
          loader.textContent = 'Opening PDF Book...';
          var xhr = new XMLHttpRequest();
          xhr.open('GET', fileUrl, true);
          xhr.responseType = 'arraybuffer';
          xhr.onload = function () {
            if ((xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300)) && xhr.response && xhr.response.byteLength > 0) {
              openPdfSource({ data: new Uint8Array(xhr.response) });
            } else {
              emit({ type: 'needBase64Fallback', reason: 'xhr_status_' + xhr.status });
            }
          };
          xhr.onerror = function () {
            emit({ type: 'needBase64Fallback', reason: 'xhr_error' });
          };
          xhr.send();
        } catch (err) {
          emit({ type: 'needBase64Fallback', reason: err && err.message ? err.message : 'xhr_exception' });
        }
      };
      window.__loadPdfUrl = function (url, startPage) {
        if (typeof startPage === 'number' && startPage >= 1) currentPage = startPage;
        openPdfSource({ url: url });
      };
      window.__setPage = function (pg) {
        if (!pdfDoc || !totalPages) { currentPage = pg; return; }
        var target = Math.max(1, Math.min(totalPages, pg));
        if (target === currentPage) return;
        lastFlipDir = target > currentPage ? 1 : -1;
        currentPage = target;
        renderPage(currentPage, lastFlipDir);
      };
      window.__setScale = function (sc) {
        var next = Math.max(0.75, Math.min(3.5, Number(sc) || 1));
        if (Math.abs(next - currentScale) < 0.01) return;
        currentScale = next;
        renderPage(currentPage, 0);
      };
      window.__setDarkFilter = function (dark) {
        document.body.classList.toggle('dark-reading', Boolean(dark));
      };
      window.__setDrmProtected = function (drm) {
        isDrm = Boolean(drm);
      };

      document.addEventListener('contextmenu', function (e) {
        if (isDrm) e.preventDefault();
      });
      document.addEventListener('dragstart', function (e) {
        if (isDrm) e.preventDefault();
      });

      function goPrev() {
        if (currentPage > 1) window.__setPage(currentPage - 1);
      }
      function goNext() {
        if (totalPages > 0 && currentPage < totalPages) window.__setPage(currentPage + 1);
      }

      document.getElementById('tap-prev').addEventListener('click', function (e) {
        e.stopPropagation();
        goPrev();
      });
      document.getElementById('tap-next').addEventListener('click', function (e) {
        e.stopPropagation();
        goNext();
      });

      var touchStartX = 0;
      var touchStartY = 0;
      var lastTapSentAt = 0;
      function emitCenterTap() {
        var now = Date.now();
        if (now - lastTapSentAt < 250) return;
        lastTapSentAt = now;
        emit({ type: 'tapCenter' });
      }
      document.addEventListener('touchstart', function (e) {
        if (e.touches && e.touches.length === 1) {
          touchStartX = e.touches[0].clientX;
          touchStartY = e.touches[0].clientY;
        }
      }, { passive: true });
      document.addEventListener('touchend', function (e) {
        if (!e.changedTouches || e.changedTouches.length !== 1) return;
        var dx = e.changedTouches[0].clientX - touchStartX;
        var dy = e.changedTouches[0].clientY - touchStartY;
        if (currentScale <= 1.25 && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0) goNext();
          else goPrev();
          return;
        }
        var target = e.target;
        var inZone = target && target.closest && target.closest('.tap-zone');
        if (!inZone && Math.abs(dx) < 10 && Math.abs(dy) < 10) {
          emitCenterTap();
        }
      }, { passive: true });

      document.getElementById('stage').addEventListener('click', function (e) {
        var target = e.target;
        if (target && target.closest && target.closest('.tap-zone')) return;
        emitCenterTap();
      });

      window.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') goNext();
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') goPrev();
        else if (isDrm && (e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'p')) {
          e.preventDefault();
        }
      });

      var resizeTimer = null;
      window.addEventListener('resize', function () {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
          if (pdfDoc && totalPages > 0) renderPage(currentPage, 0);
        }, 120);
      });

      function reconstructPageLines(textContent) {
        var items = (textContent && textContent.items ? textContent.items : []).filter(function (it) {
          return typeof it.str === 'string' && it.str.length > 0;
        });
        if (!items.length) return '';
        var rows = [];
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          var tr = it.transform || [1, 0, 0, 1, 0, 0];
          var x = Number(tr[4] || 0);
          var y = Number(tr[5] || 0);
          var placed = false;
          for (var r = 0; r < rows.length; r++) {
            if (Math.abs(rows[r].y - y) <= 4.5) {
              rows[r].cells.push({ x: x, str: it.str, hasEOL: Boolean(it.hasEOL) });
              placed = true;
              break;
            }
          }
          if (!placed) {
            rows.push({ y: y, cells: [{ x: x, str: it.str, hasEOL: Boolean(it.hasEOL) }] });
          }
        }
        rows.sort(function (a, b) { return b.y - a.y; });
        return rows.map(function (row) {
          row.cells.sort(function (a, b) { return a.x - b.x; });
          return row.cells.map(function (c) { return c.str; }).join(' ').replace(/\\s+/g, ' ').trim();
        }).filter(Boolean).join('\\n');
      }

      var tesseractLoadPromise = null;
      function loadTesseract() {
        if (window.Tesseract) return Promise.resolve(window.Tesseract);
        if (tesseractLoadPromise) return tesseractLoadPromise;
        tesseractLoadPromise = new Promise(function (resolve, reject) {
          var s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
          var timer = setTimeout(function () {
            reject(new Error('OCR engine load timed out (check internet connection).'));
          }, 12000);
          s.onload = function () {
            clearTimeout(timer);
            resolve(window.Tesseract);
          };
          s.onerror = function () {
            clearTimeout(timer);
            reject(new Error('Unable to load OCR engine offline.'));
          };
          document.head.appendChild(s);
        });
        return tesseractLoadPromise;
      }

      function ocrRenderPage(pageObj) {
        return loadTesseract().then(function (Tesseract) {
          var vp = pageObj.getViewport({ scale: 2.0 });
          var ocrCanvas = document.createElement('canvas');
          ocrCanvas.width = Math.floor(vp.width);
          ocrCanvas.height = Math.floor(vp.height);
          var ocrCtx = ocrCanvas.getContext('2d');
          return pageObj.render({ canvasContext: ocrCtx, viewport: vp }).promise.then(function () {
            var dataUrl = ocrCanvas.toDataURL('image/png');
            return Tesseract.recognize(dataUrl, 'guj+hin+eng').then(function (res) {
              ocrCanvas.width = 0;
              ocrCanvas.height = 0;
              return res && res.data && res.data.text ? String(res.data.text).trim() : '';
            });
          });
        });
      }

      window.__extractPages = function (requestId, startPage, endPage, enableOcr) {
        if (!pdfDoc) {
          emit({ type: 'extractResult', requestId: requestId, error: 'PDF document is not loaded yet.' });
          return;
        }
        var from = Math.max(1, Number(startPage) || 1);
        var to = Math.min(totalPages || 1, Math.max(from, Number(endPage) || totalPages || from));
        var results = [];
        var chain = Promise.resolve();
        for (var p = from; p <= to; p++) {
          (function (pageNum) {
            chain = chain.then(function () {
              return pdfDoc.getPage(pageNum).then(function (pageObj) {
                return pageObj.getTextContent().then(function (tc) {
                  var text = reconstructPageLines(tc);
                  if (text.trim().length >= 8) {
                    results.push({ pageNumber: pageNum, text: text, ocrUsed: false });
                    emit({ type: 'extractProgress', requestId: requestId, page: pageNum, total: to - from + 1, ocrUsed: false });
                    return;
                  }
                  if (!enableOcr) {
                    results.push({ pageNumber: pageNum, text: text.trim(), ocrUsed: false });
                    emit({ type: 'extractProgress', requestId: requestId, page: pageNum, total: to - from + 1, ocrUsed: false });
                    return;
                  }
                  return ocrRenderPage(pageObj).then(function (ocrText) {
                    results.push({ pageNumber: pageNum, text: ocrText, ocrUsed: Boolean(ocrText) });
                    emit({ type: 'extractProgress', requestId: requestId, page: pageNum, total: to - from + 1, ocrUsed: true });
                  }).catch(function () {
                    results.push({ pageNumber: pageNum, text: text.trim(), ocrUsed: false });
                    emit({ type: 'extractProgress', requestId: requestId, page: pageNum, total: to - from + 1, ocrUsed: false });
                  });
                });
              });
            });
          })(p);
        }
        chain.then(function () {
          emit({ type: 'extractResult', requestId: requestId, pages: results });
        }).catch(function (err) {
          emit({ type: 'extractResult', requestId: requestId, error: err && err.message ? err.message : String(err) });
        });
      };

      window.addEventListener('message', function (ev) {
        try {
          var data = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
          if (!data || !data.type) return;
          if (data.type === 'loadUrl') window.__loadPdfUrl(data.url, data.page);
          else if (data.type === 'loadBase64') {
            window.__startPdfChunks();
            window.__pushPdfChunk(data.base64);
            window.__finishPdfLoad(data.page);
          } else if (data.type === 'setPage') window.__setPage(data.page);
          else if (data.type === 'setScale') window.__setScale(data.scale);
          else if (data.type === 'setDarkFilter') window.__setDarkFilter(data.darkFilter);
          else if (data.type === 'setDrmProtected') window.__setDrmProtected(data.drmProtected);
          else if (data.type === 'extractPages') {
            window.__extractPages(data.requestId, data.startPage, data.endPage, Boolean(data.enableOcr));
          }
        } catch (err) {}
      });

      emit({ type: 'ready' });
    })();
  </script>
</body>
</html>`;
    })().catch((err) => {
      cachedHtmlPromise = null;
      throw err;
    });
  }
  return await cachedHtmlPromise;
}

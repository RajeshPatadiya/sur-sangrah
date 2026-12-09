import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import { readFileTextCrossPlatform } from '@/utils/platformFile';

let cachedHtmlPromise: Promise<string> | null = null;

async function loadAssetText(moduleId: number): Promise<string> {
  const asset = Asset.fromModule(moduleId);
  await asset.downloadAsync();
  const uri = Platform.OS === 'web' ? asset.uri : asset.localUri || asset.uri;
  return await readFileTextCrossPlatform(uri);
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

      function openPdfSource(sourceObj) {
        loader.classList.remove('hidden');
        loader.textContent = 'Opening PDF Book...';
        if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = '';
        }
        window.pdfjsLib.getDocument(sourceObj).promise.then(function (doc) {
          pdfDoc = doc;
          totalPages = doc.numPages;
          currentPage = Math.max(1, Math.min(totalPages, currentPage));
          emit({ type: 'loaded', numPages: totalPages });
          renderPage(currentPage, 0);
        }).catch(function (err) {
          loader.textContent = 'Unable to open PDF: ' + (err && err.message ? err.message : String(err));
          emit({ type: 'error', message: err && err.message ? err.message : String(err) });
        });
      }

      window.__startPdfChunks = function () {
        base64Chunks = [];
      };
      window.__pushPdfChunk = function (chunk) {
        base64Chunks.push(chunk);
      };
      window.__finishPdfLoad = function (startPage) {
        if (typeof startPage === 'number' && startPage >= 1) currentPage = startPage;
        var b64 = base64Chunks.join('');
        base64Chunks = [];
        var binStr = atob(b64);
        var len = binStr.length;
        var bytes = new Uint8Array(len);
        for (var i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);
        openPdfSource({ data: bytes });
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
        } catch (err) {}
      });

      emit({ type: 'ready' });
    })();
  </script>
</body>
</html>`;
    })();
  }
  return await cachedHtmlPromise;
}

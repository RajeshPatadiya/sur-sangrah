import * as Print from 'expo-print';
import {
  buildPosterPrintHtml,
  type PosterSnapshotRequest,
  type PosterSnapshotResult,
} from './posterCapture.shared';

export type { PosterSnapshotRequest, PosterSnapshotResult };

async function loadDomImage(uri: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = uri;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Web high-resolution HTML5 Canvas exporter rendering gradient, backdrop/cutout images,
 * glow halos, borders, and Gujarati/English typography to PNG/JPEG download,
 * with `expo-print` PDF fallback.
 */
export async function capturePosterSnapshot(req: PosterSnapshotRequest): Promise<PosterSnapshotResult> {
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = req.width;
      canvas.height = req.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const grad = ctx.createLinearGradient(0, 0, req.width, req.height);
        grad.addColorStop(0, req.gradient[0] || '#1E1B4B');
        grad.addColorStop(1, req.gradient[1] || '#7C2D12');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, req.width, req.height);

        const scaleRatio = req.width / 320;
        const ordered = [...req.layers]
          .filter((l) => l.visible)
          .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

        for (const layer of ordered) {
          const lx = (layer.x / 100) * req.width;
          const ly = (layer.y / 100) * req.height;
          const lw = (layer.width / 100) * req.width;
          const lh = (layer.height / 100) * req.height;

          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity ?? 1));
          if (layer.rotation) {
            ctx.translate(lx + lw / 2, ly + lh / 2);
            ctx.rotate((layer.rotation * Math.PI) / 180);
            ctx.translate(-(lx + lw / 2), -(ly + lh / 2));
          }

          if (layer.type === 'border') {
            ctx.strokeStyle = layer.strokeColor || '#FCD34D';
            ctx.lineWidth = (layer.strokeWidth || 2) * scaleRatio;
            drawRoundedRectPath(ctx, lx, ly, lw, lh, 12 * scaleRatio);
            ctx.stroke();
          } else if (layer.type === 'shape') {
            ctx.fillStyle = layer.fillColor || 'rgba(255,255,255,0.12)';
            ctx.strokeStyle = layer.strokeColor || '#FCD34D';
            ctx.lineWidth = (layer.strokeWidth || 1) * scaleRatio;
            if (layer.shapeKind === 'circle') {
              ctx.beginPath();
              ctx.ellipse(lx + lw / 2, ly + lh / 2, lw / 2, lh / 2, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            } else {
              drawRoundedRectPath(ctx, lx, ly, lw, lh, 14 * scaleRatio);
              ctx.fill();
              ctx.stroke();
            }
          } else if (layer.type === 'image' && layer.imageUri) {
            const img = await loadDomImage(layer.imageUri);
            if (img) {
              const isCircle = layer.cropMode === 'circle' || layer.cropMode === 'cutout_glow';
              if (layer.faceGlowRadius && isCircle) {
                ctx.shadowColor = layer.faceGlowColor || '#FCD34D';
                ctx.shadowBlur = layer.faceGlowRadius * scaleRatio;
              }
              ctx.save();
              if (isCircle) {
                ctx.beginPath();
                ctx.ellipse(lx + lw / 2, ly + lh / 2, lw / 2, lh / 2, 0, 0, Math.PI * 2);
                ctx.clip();
              } else if (layer.cropMode === 'arch') {
                drawRoundedRectPath(ctx, lx, ly, lw, lh, Math.min(lw, lh) * 0.45);
                ctx.clip();
              }
              ctx.drawImage(img, lx, ly, lw, lh);
              ctx.restore();

              if (layer.cropMode === 'cutout_glow' || layer.faceGlowRadius) {
                ctx.strokeStyle = layer.faceGlowColor || '#FCD34D';
                ctx.lineWidth = 2.5 * scaleRatio;
                ctx.beginPath();
                ctx.ellipse(lx + lw / 2, ly + lh / 2, lw / 2, lh / 2, 0, 0, Math.PI * 2);
                ctx.stroke();
              }
            }
          } else if ((layer.type === 'text' || layer.type === 'watermark') && layer.text) {
            const pxSize = Math.round((layer.fontSize || 18) * scaleRatio);
            const italic =
              layer.fontStyle === 'italic' ||
              layer.fontFamily === 'gujarati_calligraphy' ||
              layer.fontFamily === 'english_calligraphy'
                ? 'italic '
                : '';
            const family =
              layer.fontFamily === 'english_calligraphy' ||
              layer.fontFamily === 'gujarati_calligraphy' ||
              layer.fontFamily === 'noto_serif_gujarati' ||
              layer.fontFamily === 'system_serif'
                ? '"Noto Serif Gujarati", Georgia, serif'
                : '"Noto Sans Gujarati", system-ui, sans-serif';
            ctx.font = `${italic}700 ${pxSize}px ${family}`;
            ctx.fillStyle = layer.color || '#FFFFFF';
            ctx.textAlign = layer.align === 'left' ? 'left' : layer.align === 'right' ? 'right' : 'center';
            if (layer.textShadowColor) {
              ctx.shadowColor = layer.textShadowColor;
              ctx.shadowBlur = (layer.textShadowRadius || 5) * scaleRatio;
            }
            const lines = layer.text.split('\n');
            const lineHeight = pxSize * 1.25;
            const totalTextH = lines.length * lineHeight;
            const startY = ly + Math.max(pxSize, (lh - totalTextH) / 2 + pxSize * 0.85);
            const anchorX =
              layer.align === 'left' ? lx : layer.align === 'right' ? lx + lw : lx + lw / 2;
            lines.forEach((line, idx) => {
              ctx.fillText(line, anchorX, startY + idx * lineHeight, lw);
            });
          }
          ctx.restore();
        }

        const mime = req.format === 'jpg' ? 'image/jpeg' : 'image/png';
        const dataUrl = canvas.toDataURL(mime, 0.94);
        const link = document.createElement('a');
        link.href = dataUrl;
        const safeName = (req.title || 'sur_sangrah_poster').replace(/[^a-zA-Z0-9_-]+/g, '_');
        link.download = `${safeName}.${req.format}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return { kind: 'printed', fileUri: dataUrl };
      }
    } catch {
      // Fall through cleanly to expo-print
    }
  }

  const html = buildPosterPrintHtml(req);
  await Print.printAsync({ html });
  return { kind: 'printed' };
}

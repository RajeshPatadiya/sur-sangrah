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
 * Web high-resolution HTML5 Canvas exporter rendering gradients, backdrop/cutout images,
 * filters, glow halos, shapes, social badges, QR codes, text pill/outlines, and
 * Gujarati/English typography to PNG/JPEG download, with `expo-print` fallback.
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
          ctx.translate(lx + lw / 2, ly + lh / 2);
          if (layer.rotation) {
            ctx.rotate((layer.rotation * Math.PI) / 180);
          }
          if (layer.flipX || layer.flipY) {
            ctx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
          }
          ctx.translate(-(lx + lw / 2), -(ly + lh / 2));

          if (layer.type === 'border') {
            ctx.strokeStyle = layer.strokeColor || '#FCD34D';
            ctx.lineWidth = (layer.strokeWidth || 2) * scaleRatio;
            drawRoundedRectPath(ctx, lx, ly, lw, lh, 12 * scaleRatio);
            ctx.stroke();
          } else if (layer.type === 'shape') {
            ctx.fillStyle = layer.fillColor || 'rgba(255,255,255,0.12)';
            ctx.strokeStyle = layer.strokeColor || '#FCD34D';
            ctx.lineWidth = (layer.strokeWidth || 1.5) * scaleRatio;
            if (layer.shapeKind === 'circle') {
              ctx.beginPath();
              ctx.ellipse(lx + lw / 2, ly + lh / 2, lw / 2, lh / 2, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            } else {
              const rad =
                layer.shapeKind === 'pill'
                  ? Math.min(lw, lh) / 2
                  : layer.shapeKind === 'arch_frame'
                    ? Math.min(lw, lh) * 0.45
                    : 14 * scaleRatio;
              drawRoundedRectPath(ctx, lx, ly, lw, lh, rad);
              ctx.fill();
              ctx.stroke();
            }
          } else if (layer.type === 'social_badge') {
            drawRoundedRectPath(ctx, lx, ly, lw, lh, lh / 2);
            ctx.fillStyle = layer.fillColor || 'rgba(15,23,42,0.85)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.35)';
            ctx.lineWidth = 1.2 * scaleRatio;
            ctx.stroke();
            const label = layer.socialHandleText || layer.text || layer.socialPlatform || 'Social';
            const px = Math.round(11 * scaleRatio);
            ctx.font = `700 ${px}px "Noto Sans Gujarati", system-ui, sans-serif`;
            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'center';
            ctx.fillText(label, lx + lw / 2, ly + lh / 2 + px * 0.35, lw - 12 * scaleRatio);
          } else if (layer.type === 'qr') {
            drawRoundedRectPath(ctx, lx, ly, lw, lh, 8 * scaleRatio);
            ctx.fillStyle = layer.fillColor || '#FFFFFF';
            ctx.fill();
            ctx.fillStyle = layer.color || '#0F172A';
            const side = Math.min(lw, lh) * 0.8;
            const ox = lx + (lw - side) / 2;
            const oy = ly + (lh - side) / 2;
            const cell = side / 7;
            for (let r = 0; r < 7; r++) {
              for (let c = 0; c < 7; c++) {
                if ((r + c) % 2 === 0 || (r < 2 && c < 2) || (r < 2 && c > 4) || (r > 4 && c < 2)) {
                  ctx.fillRect(ox + c * cell, oy + r * cell, cell * 0.85, cell * 0.85);
                }
              }
            }
          } else if (layer.type === 'image' && layer.imageUri) {
            const img = await loadDomImage(layer.imageUri);
            if (img) {
              const isCircle = layer.cropMode === 'circle' || layer.cropMode === 'cutout_glow';
              if (layer.faceGlowRadius && isCircle) {
                ctx.shadowColor = layer.faceGlowColor || '#FCD34D';
                ctx.shadowBlur = layer.faceGlowRadius * scaleRatio;
              }
              if (layer.cropMode === 'polaroid') {
                drawRoundedRectPath(ctx, lx, ly, lw, lh, 6 * scaleRatio);
                ctx.fillStyle = '#F8FAFC';
                ctx.fill();
              }
              ctx.save();
              if (isCircle) {
                ctx.beginPath();
                ctx.ellipse(lx + lw / 2, ly + lh / 2, lw / 2, lh / 2, 0, 0, Math.PI * 2);
                ctx.clip();
              } else if (layer.cropMode === 'arch') {
                drawRoundedRectPath(ctx, lx, ly, lw, lh, Math.min(lw, lh) * 0.45);
                ctx.clip();
              } else if (layer.cropMode === 'rounded' || layer.cropMode === 'hexagon') {
                drawRoundedRectPath(ctx, lx, ly, lw, lh, 18 * scaleRatio);
                ctx.clip();
              }
              const pad = layer.cropMode === 'polaroid' ? 6 * scaleRatio : 0;
              ctx.drawImage(img, lx + pad, ly + pad, lw - pad * 2, lh - pad * (layer.cropMode === 'polaroid' ? 3.5 : 2));
              if (layer.photoFilter === 'warm_gold') {
                ctx.fillStyle = 'rgba(245,158,11,0.22)';
                ctx.fillRect(lx, ly, lw, lh);
              } else if (layer.photoFilter === 'sepia') {
                ctx.fillStyle = 'rgba(120,53,15,0.34)';
                ctx.fillRect(lx, ly, lw, lh);
              } else if (layer.photoFilter === 'bw_tribute') {
                ctx.fillStyle = 'rgba(15,23,42,0.45)';
                ctx.fillRect(lx, ly, lw, lh);
              }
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
            if (layer.textBackgroundColor) {
              drawRoundedRectPath(
                ctx,
                lx,
                ly,
                lw,
                lh,
                (layer.textBackgroundRadius ?? 10) * scaleRatio
              );
              ctx.fillStyle = layer.textBackgroundColor;
              ctx.fill();
            }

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
            const weight = layer.fontWeight || '700';
            ctx.font = `${italic}${weight} ${pxSize}px ${family}`;
            ctx.fillStyle = layer.color || '#FFFFFF';
            ctx.textAlign = layer.align === 'left' ? 'left' : layer.align === 'right' ? 'right' : 'center';
            if (layer.textShadowColor) {
              ctx.shadowColor = layer.textShadowColor;
              ctx.shadowBlur = (layer.textShadowRadius || 5) * scaleRatio;
            }
            const lines = layer.text.split('\n');
            const lineHeight = pxSize * (layer.lineHeightMultiplier || 1.24);
            const totalTextH = lines.length * lineHeight;
            const startY = ly + Math.max(pxSize, (lh - totalTextH) / 2 + pxSize * 0.85);
            const anchorX =
              layer.align === 'left' ? lx + 6 * scaleRatio : layer.align === 'right' ? lx + lw - 6 * scaleRatio : lx + lw / 2;
            lines.forEach((line, idx) => {
              if (layer.textStrokeColor && (layer.textStrokeWidth ?? 0) > 0) {
                ctx.strokeStyle = layer.textStrokeColor;
                ctx.lineWidth = (layer.textStrokeWidth || 1.5) * scaleRatio;
                ctx.strokeText(line, anchorX, startY + idx * lineHeight, lw);
              }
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

import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';
import type { PosterLayer } from '@/types/models';

export interface PosterSnapshotRequest {
  canvasRef: RefObject<ComponentRef<typeof View> | null>;
  format: 'png' | 'jpg';
  width: number;
  height: number;
  title: string;
  gradient: [string, string];
  layers: PosterLayer[];
}

export type PosterSnapshotResult =
  | { kind: 'image'; tempUri: string }
  | { kind: 'printed'; fileUri?: string };

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPosterPrintHtml(req: PosterSnapshotRequest): string {
  const layerHtml = req.layers
    .filter((l) => l.visible && l.text)
    .map(
      (l) =>
        `<div style="position:absolute;left:${l.x}%;top:${l.y}%;width:${l.width}%;text-align:${
          l.align || 'center'
        };color:${l.color || '#ffffff'};font-size:${l.fontSize || 18}px;opacity:${
          l.opacity
        };white-space:pre-line;font-weight:700;">${escapeHtml(l.text || '')}</div>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8" /><title>${escapeHtml(req.title)}</title></head>
  <body style="margin:0;padding:24px;display:flex;justify-content:center;background:#111827;font-family:sans-serif;">
    <div style="position:relative;width:420px;height:${Math.round(
      (420 * req.height) / req.width
    )}px;border-radius:16px;overflow:hidden;background:linear-gradient(135deg, ${
      req.gradient[0]
    }, ${req.gradient[1]});">
      ${layerHtml}
    </div>
  </body>
</html>`;
}

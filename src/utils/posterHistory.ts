import type { PosterFormatId, PosterLayer } from '@/types/models';
import { generateUUID } from '@/utils/id';

export interface PosterSnapshotState {
  layers: PosterLayer[];
  gradient: [string, string];
  formatId: PosterFormatId;
}

export interface PosterHistoryState {
  past: PosterSnapshotState[];
  present: PosterSnapshotState;
  future: PosterSnapshotState[];
}

const MAX_HISTORY_STEPS = 40;

export function createPosterHistory(initial: PosterSnapshotState): PosterHistoryState {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function pushPosterHistory(
  history: PosterHistoryState,
  nextPresent: PosterSnapshotState
): PosterHistoryState {
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY_STEPS),
    present: nextPresent,
    future: [],
  };
}

export function undoPosterHistory(history: PosterHistoryState): PosterHistoryState {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future].slice(0, MAX_HISTORY_STEPS),
  };
}

export function redoPosterHistory(history: PosterHistoryState): PosterHistoryState {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY_STEPS),
    present: next,
    future: history.future.slice(1),
  };
}

export function duplicatePosterLayer(layer: PosterLayer, nextZIndex: number): PosterLayer {
  return {
    ...layer,
    id: generateUUID(),
    name: `${layer.name} (Copy)`,
    x: Math.min(86, Number((layer.x + 4).toFixed(1))),
    y: Math.min(88, Number((layer.y + 4).toFixed(1))),
    locked: false,
    zIndex: nextZIndex,
  };
}

export function alignPosterLayer(
  layer: PosterLayer,
  mode: 'center_h' | 'center_v' | 'left' | 'right' | 'top' | 'bottom'
): Partial<PosterLayer> {
  switch (mode) {
    case 'center_h':
      return { x: Number(((100 - layer.width) / 2).toFixed(2)) };
    case 'center_v':
      return { y: Number(((100 - layer.height) / 2).toFixed(2)) };
    case 'left':
      return { x: 4 };
    case 'right':
      return { x: Math.max(0, Number((96 - layer.width).toFixed(2))) };
    case 'top':
      return { y: 4 };
    case 'bottom':
      return { y: Math.max(0, Number((96 - layer.height).toFixed(2))) };
  }
}

export function snapLayerCoordinate(
  x: number,
  y: number,
  w: number,
  h: number,
  snapEnabled?: boolean
): { x: number; y: number } {
  if (!snapEnabled) return { x, y };
  let sx = Math.round(x * 2) / 2;
  let sy = Math.round(y * 2) / 2;
  const cx = sx + w / 2;
  const cy = sy + h / 2;
  if (Math.abs(cx - 50) < 2.2) sx = Number((50 - w / 2).toFixed(2));
  if (Math.abs(cy - 50) < 2.2) sy = Number((50 - h / 2).toFixed(2));
  if (Math.abs(sx - 5) < 1.8) sx = 5;
  if (Math.abs(sy - 5) < 1.8) sy = 5;
  return { x: sx, y: sy };
}

jest.mock('expo-crypto', () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  randomUUID: () => require('crypto').randomUUID(),
  digestStringAsync: async (_alg: string, input: string) =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('crypto').createHash('sha256').update(input).digest('hex'),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));

import type { PosterLayer } from '@/types/models';
import {
  alignPosterLayer,
  createPosterHistory,
  duplicatePosterLayer,
  pushPosterHistory,
  redoPosterHistory,
  snapLayerCoordinate,
  undoPosterHistory,
} from '@/utils/posterHistory';

const SAMPLE_LAYER: PosterLayer = {
  id: 'layer-1',
  type: 'text',
  name: 'Headline',
  x: 20,
  y: 25,
  width: 60,
  height: 12,
  rotation: 0,
  opacity: 1,
  visible: true,
  zIndex: 2,
  text: 'ભવ્ય સંતવાણી',
  fontSize: 22,
};

describe('posterHistory & studio transform helpers', () => {
  it('supports undo, redo, and truncates future history on new edit', () => {
    let hist = createPosterHistory({
      layers: [SAMPLE_LAYER],
      gradient: ['#1E1B4B', '#7C2D12'],
      formatId: 'ig_portrait',
    });

    hist = pushPosterHistory(hist, {
      ...hist.present,
      layers: [{ ...SAMPLE_LAYER, rotation: 15 }],
    });
    hist = pushPosterHistory(hist, {
      ...hist.present,
      layers: [{ ...SAMPLE_LAYER, rotation: 30 }],
    });

    expect(hist.present.layers[0].rotation).toBe(30);
    expect(hist.past).toHaveLength(2);

    hist = undoPosterHistory(hist);
    expect(hist.present.layers[0].rotation).toBe(15);
    expect(hist.future).toHaveLength(1);

    hist = redoPosterHistory(hist);
    expect(hist.present.layers[0].rotation).toBe(30);
    expect(hist.future).toHaveLength(0);

    hist = undoPosterHistory(hist);
    hist = pushPosterHistory(hist, {
      ...hist.present,
      gradient: ['#0F172A', '#312E81'],
    });
    expect(hist.future).toHaveLength(0);
    expect(hist.present.gradient[0]).toBe('#0F172A');
  });

  it('duplicates layers safely and aligns/snaps coordinates cleanly', () => {
    const dup = duplicatePosterLayer({ ...SAMPLE_LAYER, locked: true }, 9);
    expect(dup.id).not.toBe(SAMPLE_LAYER.id);
    expect(dup.locked).toBe(false);
    expect(dup.zIndex).toBe(9);
    expect(dup.x).toBe(24);
    expect(dup.y).toBe(29);

    const centeredH = alignPosterLayer(SAMPLE_LAYER, 'center_h');
    expect(centeredH.x).toBe(20);

    const snapped = snapLayerCoordinate(21.2, 44.3, 60, 12, true);
    expect(snapped.x).toBe(20);
  });
});

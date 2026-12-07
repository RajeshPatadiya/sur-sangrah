import * as Print from 'expo-print';
import { hasNativeModule } from '@/utils/expoRuntime';
import {
  buildPosterPrintHtml,
  type PosterSnapshotRequest,
  type PosterSnapshotResult,
} from './posterCapture.shared';

export type { PosterSnapshotRequest, PosterSnapshotResult };

type ViewShotModule = {
  captureRef: (
    viewRef: unknown,
    options?: {
      format?: 'png' | 'jpg' | 'webm' | 'raw';
      quality?: number;
      width?: number;
      height?: number;
    }
  ) => Promise<string>;
};

function loadCaptureRef(): ViewShotModule['captureRef'] | null {
  if (!hasNativeModule('RNViewShot')) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-view-shot') as ViewShotModule;
    return typeof mod?.captureRef === 'function' ? mod.captureRef : null;
  } catch {
    return null;
  }
}

/**
 * Captures the poster canvas using `react-native-view-shot` when linked (Expo Go +
 * native builds), or falls back cleanly to an offline `expo-print` PDF export.
 */
export async function capturePosterSnapshot(req: PosterSnapshotRequest): Promise<PosterSnapshotResult> {
  const captureRef = loadCaptureRef();
  if (captureRef && req.canvasRef.current) {
    const tempUri = await captureRef(req.canvasRef, {
      format: req.format,
      quality: 0.95,
      width: req.width,
      height: req.height,
    });
    return { kind: 'image', tempUri };
  }

  const html = buildPosterPrintHtml(req);
  const { uri } = await Print.printToFileAsync({ html });
  return { kind: 'printed', fileUri: uri };
}

import * as Print from 'expo-print';
import {
  buildPosterPrintHtml,
  type PosterSnapshotRequest,
  type PosterSnapshotResult,
} from './posterCapture.shared';

export type { PosterSnapshotRequest, PosterSnapshotResult };

/**
 * Web fallback for poster export: prints/saves via browser `expo-print`
 * without pulling native-only `react-native-view-shot`.
 */
export async function capturePosterSnapshot(req: PosterSnapshotRequest): Promise<PosterSnapshotResult> {
  const html = buildPosterPrintHtml(req);
  await Print.printAsync({ html });
  return { kind: 'printed' };
}

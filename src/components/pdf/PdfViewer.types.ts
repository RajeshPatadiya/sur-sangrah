import type { StyleProp, ViewStyle } from 'react-native';
import type { ExtractedPdfPage } from '@/services/pdfBhajanSplitter';

export interface ExtractPdfOptions {
  startPage?: number;
  endPage?: number;
  enableOcrFallback?: boolean;
  onProgress?: (info: { page: number; total: number; ocrUsed: boolean }) => void;
}

export interface PdfViewerRef {
  setPage(pageNumber: number): void;
  extractPagesText(options?: ExtractPdfOptions): Promise<ExtractedPdfPage[]>;
}

export interface PdfViewerProps {
  uri: string;
  page: number;
  scale: number;
  darkFilter?: boolean;
  drmProtected?: boolean;
  style?: StyleProp<ViewStyle>;
  onLoadComplete?: (numberOfPages: number) => void;
  onPageChanged?: (page: number, numberOfPages: number) => void;
  onTapCenter?: () => void;
  onError?: (error: Error) => void;
}

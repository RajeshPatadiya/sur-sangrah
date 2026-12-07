import type { StyleProp, ViewStyle } from 'react-native';

export interface PdfViewerRef {
  setPage(pageNumber: number): void;
}

export interface PdfViewerProps {
  uri: string;
  page: number;
  scale: number;
  darkFilter?: boolean;
  style?: StyleProp<ViewStyle>;
  onLoadComplete?: (numberOfPages: number) => void;
  onPageChanged?: (page: number, numberOfPages: number) => void;
  onError?: (error: Error) => void;
}

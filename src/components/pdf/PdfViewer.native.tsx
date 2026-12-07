import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import Pdf, { type PdfRef } from 'react-native-pdf';
import type { PdfViewerProps, PdfViewerRef } from './PdfViewer.types';

export type { PdfViewerProps, PdfViewerRef };

export const PdfViewer = forwardRef<PdfViewerRef, PdfViewerProps>(function NativePdfViewer(
  { uri, page, scale, style, onLoadComplete, onPageChanged, onError },
  ref
) {
  const innerRef = useRef<PdfRef>(null);

  useImperativeHandle(ref, () => ({
    setPage: (pageNumber: number) => {
      innerRef.current?.setPage(pageNumber);
    },
  }));

  return (
    <Pdf
      ref={innerRef}
      source={{ uri, cache: true }}
      page={page}
      scale={scale}
      minScale={0.75}
      maxScale={3.5}
      enableAntialiasing
      enableDoubleTapZoom
      onLoadComplete={(numPages) => onLoadComplete?.(numPages)}
      onPageChanged={(pg, numPages) => onPageChanged?.(pg, numPages)}
      onError={(err) => onError?.(err instanceof Error ? err : new Error(String(err)))}
      style={style}
    />
  );
});

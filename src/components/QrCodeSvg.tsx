import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import QRCode from 'qrcode';
import Svg, { Path, Rect } from 'react-native-svg';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  fgColor?: string;
  bgColor?: string;
}

/**
 * Pure cross-platform scannable QR code rendered via react-native-svg + qrcode matrix.
 */
export function QrCodeSvg({
  value,
  size = 180,
  fgColor = '#0F172A',
  bgColor = '#FFFFFF',
}: QrCodeSvgProps) {
  const qrGeometry = useMemo(() => {
    const clean = (value || '').trim() || 'upi://pay';
    const qr = QRCode.create(clean, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const quiet = 2;
    const total = count + quiet * 2;
    const segments: string[] = [];

    for (let r = 0; r < count; r += 1) {
      let c = 0;
      while (c < count) {
        if (data[r * count + c]) {
          const start = c;
          while (c < count && data[r * count + c]) {
            c += 1;
          }
          const runLen = c - start;
          segments.push(`M${start + quiet},${r + quiet}h${runLen}v1h-${runLen}z`);
        } else {
          c += 1;
        }
      }
    }

    return { total, pathData: segments.join('') };
  }, [value]);

  return (
    <View style={[styles.wrap, { width: size, height: size, backgroundColor: bgColor }]}>
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${qrGeometry.total} ${qrGeometry.total}`}
      >
        <Rect x={0} y={0} width={qrGeometry.total} height={qrGeometry.total} fill={bgColor} />
        <Path d={qrGeometry.pathData} fill={fgColor} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
});

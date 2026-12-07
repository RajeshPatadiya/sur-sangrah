import React from 'react';
import Svg, { Circle, Ellipse, Line, Path, Polygon, Rect } from 'react-native-svg';
import type { PosterLayer } from '@/types/models';

export function PosterMotifSvg({
  motifId,
  color = '#FCD34D',
  size = 48,
}: {
  motifId: NonNullable<PosterLayer['motifId']>;
  color?: string;
  size?: number;
}) {
  switch (motifId) {
    case 'jyot_diya':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Path d="M32 6 C38 16, 38 24, 32 30 C26 24, 26 16, 32 6 Z" fill="#FDE047" />
          <Path d="M32 13 C35 19, 35 24, 32 27 C29 24, 29 19, 32 13 Z" fill="#EA580C" />
          <Path d="M12 36 C16 50, 48 50, 52 36 Z" fill={color} />
          <Ellipse cx="32" cy="36" rx="20" ry="4" fill="#F59E0B" />
        </Svg>
      );
    case 'harmonium':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Rect x="8" y="18" width="48" height="30" rx="4" fill="none" stroke={color} strokeWidth="3" />
          <Rect x="13" y="24" width="38" height="14" fill={color} opacity={0.25} />
          <Line x1="18" y1="24" x2="18" y2="38" stroke={color} strokeWidth="2" />
          <Line x1="25" y1="24" x2="25" y2="38" stroke={color} strokeWidth="2" />
          <Line x1="32" y1="24" x2="32" y2="38" stroke={color} strokeWidth="2" />
          <Line x1="39" y1="24" x2="39" y2="38" stroke={color} strokeWidth="2" />
          <Line x1="46" y1="24" x2="46" y2="38" stroke={color} strokeWidth="2" />
          <Circle cx="20" cy="43" r="2" fill={color} />
          <Circle cx="32" cy="43" r="2" fill={color} />
          <Circle cx="44" cy="43" r="2" fill={color} />
        </Svg>
      );
    case 'tabla':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Ellipse cx="21" cy="24" rx="13" ry="6" fill={color} opacity={0.85} />
          <Path d="M8 24 L12 48 C15 52, 27 52, 30 48 L34 24" fill="none" stroke={color} strokeWidth="3" />
          <Circle cx="21" cy="24" r="4.5" fill="#1E1B4B" />
          <Ellipse cx="46" cy="27" rx="10" ry="5" fill={color} opacity={0.85} />
          <Path d="M36 27 L39 48 C42 52, 50 52, 53 48 L56 27" fill="none" stroke={color} strokeWidth="3" />
          <Circle cx="46" cy="27" r="3.5" fill="#1E1B4B" />
        </Svg>
      );
    case 'manjira':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Circle cx="24" cy="34" r="14" fill="none" stroke={color} strokeWidth="3" />
          <Circle cx="24" cy="34" r="4" fill={color} />
          <Circle cx="42" cy="30" r="14" fill="none" stroke={color} strokeWidth="3" />
          <Circle cx="42" cy="30" r="4" fill={color} />
        </Svg>
      );
    case 'ektaro':
    case 'tamburo':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Circle cx="32" cy="44" r="13" fill="none" stroke={color} strokeWidth="3" />
          <Circle cx="32" cy="44" r="5" fill={color} opacity={0.4} />
          <Line x1="32" y1="8" x2="32" y2="44" stroke={color} strokeWidth="3.5" />
          <Line x1="25" y1="12" x2="39" y2="12" stroke={color} strokeWidth="3" />
        </Svg>
      );
    case 'temple_bell':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Circle cx="32" cy="11" r="4" fill={color} />
          <Path d="M22 18 C22 13, 42 13, 42 18 L48 44 L16 44 Z" fill="none" stroke={color} strokeWidth="3" />
          <Circle cx="32" cy="49" r="4" fill={color} />
        </Svg>
      );
    case 'saffron_flag':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Line x1="16" y1="8" x2="16" y2="56" stroke={color} strokeWidth="3.5" />
          <Polygon points="18,10 54,20 34,27 52,36 18,40" fill="#EA580C" stroke={color} strokeWidth="1.5" />
        </Svg>
      );
    case 'om_lotus':
    default:
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Path d="M32 10 C38 22, 38 36, 32 44 C26 36, 26 22, 32 10 Z" fill={color} opacity={0.9} />
          <Path d="M32 44 C18 38, 12 26, 16 18 C24 22, 28 32, 32 44 Z" fill={color} opacity={0.7} />
          <Path d="M32 44 C46 38, 52 26, 48 18 C40 22, 36 32, 32 44 Z" fill={color} opacity={0.7} />
          <Ellipse cx="32" cy="48" rx="18" ry="4" fill={color} opacity={0.6} />
        </Svg>
      );
  }
}

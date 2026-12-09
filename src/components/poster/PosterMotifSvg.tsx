import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
    case 'thirty_three_jyot':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Circle cx="32" cy="32" r="26" fill={color} opacity={0.14} stroke={color} strokeWidth="1.5" />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const ang = (i * Math.PI * 2) / 8;
            const cx = 32 + Math.cos(ang) * 18;
            const cy = 32 + Math.sin(ang) * 18;
            return <Circle key={i} cx={cx} cy={cy} r="3.3" fill="#FDE047" stroke="#EA580C" strokeWidth="1" />;
          })}
          <Path d="M32 18 C36 25, 36 31, 32 35 C28 31, 28 25, 32 18 Z" fill="#FDE047" />
          <Path d="M22 39 C25 46, 39 46, 42 39 Z" fill={color} />
        </Svg>
      );
    case 'garland_shradhanjali':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Circle cx="32" cy="32" r="21" fill="none" stroke="#FBBF24" strokeWidth="5" strokeDasharray="4,3" />
          <Circle cx="32" cy="32" r="16" fill="none" stroke="#FFFFFF" strokeWidth="2.5" opacity={0.85} />
          <Path d="M32 21 C35 26, 35 30, 32 33 C29 30, 29 26, 32 21 Z" fill="#FDE047" />
          <Rect x="29" y="34" width="6" height="10" rx="1.5" fill="#F8FAFC" />
        </Svg>
      );
    case 'ramapir_ghodo':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Line x1="15" y1="10" x2="15" y2="54" stroke={color} strokeWidth="3" />
          <Polygon points="16,11 42,17 28,22 40,28 16,31" fill="#EA580C" stroke="#FDE047" strokeWidth="1" />
          <Path d="M24 48 L26 35 L34 30 L42 26 L47 29 L43 35 L48 48 L43 48 L41 40 L31 40 L29 48 Z" fill={color} />
        </Svg>
      );
    case 'trishul_damru':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Line x1="32" y1="8" x2="32" y2="56" stroke={color} strokeWidth="3" />
          <Path d="M20 12 C20 24, 44 24, 44 12" fill="none" stroke={color} strokeWidth="3" />
          <Polygon points="24,33 40,33 32,39" fill="#EA580C" />
          <Polygon points="24,45 40,45 32,39" fill="#EA580C" />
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

const SOCIAL_META: Record<
  NonNullable<PosterLayer['socialPlatform']>,
  { icon: keyof typeof Ionicons.glyphMap; bg: string; label: string }
> = {
  instagram: { icon: 'logo-instagram', bg: '#E1306C', label: '@handle' },
  youtube: { icon: 'logo-youtube', bg: '#DC2626', label: 'YouTube Live' },
  facebook: { icon: 'logo-facebook', bg: '#2563EB', label: 'Facebook' },
  whatsapp: { icon: 'logo-whatsapp', bg: '#16A34A', label: '+91 98...' },
  phone: { icon: 'call', bg: '#D97706', label: 'Call Booking' },
  location: { icon: 'location', bg: '#7C3AED', label: 'Venue' },
  calendar: { icon: 'calendar', bg: '#EA580C', label: 'Date & Time' },
  globe: { icon: 'globe-outline', bg: '#0284C7', label: 'Website' },
};

export function PosterSocialBadge({
  platform = 'instagram',
  text,
  accentColor,
}: {
  platform?: PosterLayer['socialPlatform'];
  text?: string;
  accentColor?: string;
}) {
  const meta = SOCIAL_META[platform] || SOCIAL_META.instagram;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: accentColor || 'rgba(15,23,42,0.82)',
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.28)',
        gap: 6,
      }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          backgroundColor: meta.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={meta.icon} size={12} color="#FFFFFF" />
      </View>
      <Text
        numberOfLines={1}
        style={{
          color: '#FFFFFF',
          fontSize: 11,
          fontWeight: '700',
          flexShrink: 1,
        }}
      >
        {text || meta.label}
      </Text>
    </View>
  );
}

/** Deterministic SVG QR-pattern sticker rendered offline without external network requests. */
export function PosterQrStickerSvg({
  payload = 'Sur Sangrah',
  color = '#0F172A',
  bg = '#FFFFFF',
  size = 56,
}: {
  payload?: string;
  color?: string;
  bg?: string;
  size?: number;
}) {
  const grid = 11;
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const cells: { x: number; y: number }[] = [];
  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const inTopLeft = r < 3 && c < 3;
      const inTopRight = r < 3 && c >= grid - 3;
      const inBotLeft = r >= grid - 3 && c < 3;
      if (inTopLeft || inTopRight || inBotLeft) {
        const isBorder =
          r === 0 || c === 0 || r === grid - 1 || c === grid - 1 || r === 2 || c === 2 || r === grid - 3 || c === grid - 3;
        const isCenter =
          (r === 1 && c === 1) || (r === 1 && c === grid - 2) || (r === grid - 2 && c === 1);
        if (isBorder || isCenter) cells.push({ x: c, y: r });
      } else {
        const bit = ((hash >>> ((r * 7 + c * 3) % 24)) ^ (r * 31 + c * 17)) & 1;
        if (bit === 1) cells.push({ x: c, y: r });
      }
    }
  }

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${grid + 2} ${grid + 2}`}>
      <Rect x="0" y="0" width={grid + 2} height={grid + 2} rx="1.4" fill={bg} />
      {cells.map((cell, idx) => (
        <Rect key={idx} x={cell.x + 1} y={cell.y + 1} width="0.9" height="0.9" fill={color} />
      ))}
    </Svg>
  );
}

import React, { useState } from 'react';
import { Animated, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Polygon, SvgXml } from 'react-native-svg';
import {
  PosterMotifSvg,
  PosterQrStickerSvg,
  PosterSocialBadge,
} from '@/components/poster/PosterMotifSvg';
import type { PosterLayer } from '@/types/models';
import { snapLayerCoordinate } from '@/utils/posterHistory';

export function resolvePosterFontFamily(font?: PosterLayer['fontFamily']): string | undefined {
  if (font === 'noto_sans_gujarati') return 'NotoSansGujarati_700Bold';
  if (font === 'noto_serif_gujarati' || font === 'gujarati_calligraphy') {
    return 'NotoSerifGujarati_700Bold';
  }
  if (font === 'english_calligraphy' || font === 'system_serif') return 'serif';
  if (font === 'devanagari') return 'NotoSansDevanagari_400Regular';
  return undefined;
}

function getFilterOverlay(filter?: PosterLayer['photoFilter']): string | null {
  switch (filter) {
    case 'warm_gold':
      return 'rgba(245, 158, 11, 0.22)';
    case 'devotional_glow':
      return 'rgba(251, 146, 60, 0.20)';
    case 'vibrant_stage':
      return 'rgba(139, 92, 246, 0.22)';
    case 'sepia':
      return 'rgba(120, 53, 15, 0.34)';
    case 'bw_tribute':
      return 'rgba(15, 23, 42, 0.45)';
    default:
      return null;
  }
}

function extractInlineSvgXml(uri: string): string | null {
  if (!uri.startsWith('data:image/svg+xml')) return null;
  const commaIdx = uri.indexOf(',');
  if (commaIdx < 0) return null;
  const header = uri.slice(0, commaIdx);
  const body = uri.slice(commaIdx + 1);
  if (header.includes(';base64')) {
    return null;
  }
  try {
    return decodeURIComponent(body);
  } catch {
    return body;
  }
}

/**
 * Interactive Canva/PosterMaker-style canvas layer powered by Gesture Handler (.runOnJS) + RN Animated.
 * Supports 1-finger drag positioning, 2-finger pinch resize, bottom-right corner drag resize handle,
 * bottom drag rotate handle, snap-to-center guides, and selection bounding box.
 */
export function InteractivePosterLayer({
  layer,
  canvasWidth,
  canvasHeight,
  isSelected,
  snapEnabled = true,
  exportMode = false,
  onSelect,
  onCommitTransform,
}: {
  layer: PosterLayer;
  canvasWidth: number;
  canvasHeight: number;
  isSelected: boolean;
  snapEnabled?: boolean;
  exportMode?: boolean;
  onSelect: (id: string) => void;
  onCommitTransform: (id: string, patch: Partial<PosterLayer>) => void;
}) {
  const [dragX] = useState(() => new Animated.Value(0));
  const [dragY] = useState(() => new Animated.Value(0));
  const [liveScale] = useState(() => new Animated.Value(1));

  const commitDrag = (dxPx: number, dyPx: number) => {
    const dxPct = (dxPx / Math.max(1, canvasWidth)) * 100;
    const dyPct = (dyPx / Math.max(1, canvasHeight)) * 100;
    const rawX = Math.max(-12, Math.min(94, Number((layer.x + dxPct).toFixed(2))));
    const rawY = Math.max(-12, Math.min(95, Number((layer.y + dyPct).toFixed(2))));
    const snapped = snapLayerCoordinate(rawX, rawY, layer.width, layer.height, snapEnabled);
    onCommitTransform(layer.id, snapped);
  };

  const commitScale = (factor: number) => {
    const clampedFactor = Math.max(0.35, Math.min(2.6, factor));
    const nextW = Math.max(6, Math.min(100, Number((layer.width * clampedFactor).toFixed(1))));
    const nextH = Math.max(4, Math.min(100, Number((layer.height * clampedFactor).toFixed(1))));
    const nextFont = layer.fontSize
      ? Math.max(9, Math.min(64, Math.round(layer.fontSize * clampedFactor)))
      : undefined;
    onCommitTransform(layer.id, {
      width: nextW,
      height: nextH,
      ...(nextFont ? { fontSize: nextFont } : {}),
    });
  };

  const commitBoxResize = (dxPx: number, dyPx: number) => {
    const dWPct = (dxPx / Math.max(1, canvasWidth)) * 100;
    const dHPct = (dyPx / Math.max(1, canvasHeight)) * 100;
    const nextW = Math.max(8, Math.min(100, Number((layer.width + dWPct).toFixed(1))));
    const nextH = Math.max(5, Math.min(100, Number((layer.height + dHPct).toFixed(1))));
    const ratio = nextW / Math.max(1, layer.width);
    const nextFont =
      layer.fontSize && Math.abs(ratio - 1) > 0.04
        ? Math.max(9, Math.min(64, Math.round(layer.fontSize * Math.max(0.65, Math.min(1.5, ratio)))))
        : layer.fontSize;
    onCommitTransform(layer.id, {
      width: nextW,
      height: nextH,
      ...(nextFont ? { fontSize: nextFont } : {}),
    });
  };

  const commitRotateDrag = (dxPx: number) => {
    const nextRot = Math.round((((layer.rotation + dxPx * 0.85) + 180) % 360) - 180);
    onCommitTransform(layer.id, { rotation: nextRot });
  };

  const tapGesture = Gesture.Tap()
    .runOnJS(true)
    .onEnd(() => {
      onSelect(layer.id);
    });

  const panGesture = Gesture.Pan()
    .runOnJS(true)
    .enabled(!layer.locked && !exportMode && canvasWidth > 0 && canvasHeight > 0)
    .onStart(() => {
      onSelect(layer.id);
    })
    .onUpdate((e) => {
      dragX.setValue(e.translationX);
      dragY.setValue(e.translationY);
    })
    .onEnd((e) => {
      dragX.setValue(0);
      dragY.setValue(0);
      if (Math.abs(e.translationX) > 1.5 || Math.abs(e.translationY) > 1.5) {
        commitDrag(e.translationX, e.translationY);
      }
    });

  const pinchGesture = Gesture.Pinch()
    .runOnJS(true)
    .enabled(!layer.locked && !exportMode)
    .onUpdate((e) => {
      liveScale.setValue(Math.max(0.4, Math.min(2.5, e.scale)));
    })
    .onEnd((e) => {
      const s = e.scale;
      liveScale.setValue(1);
      commitScale(s);
    });

  const resizeHandleGesture = Gesture.Pan()
    .runOnJS(true)
    .enabled(!layer.locked && isSelected && !exportMode)
    .onEnd((e) => {
      commitBoxResize(e.translationX, e.translationY);
    });

  const rotateHandleGesture = Gesture.Pan()
    .runOnJS(true)
    .enabled(!layer.locked && isSelected && !exportMode)
    .onEnd((e) => {
      commitRotateDrag(e.translationX);
    });

  const composed = Gesture.Simultaneous(tapGesture, panGesture, pinchGesture);

  const isCalligraphy =
    layer.fontFamily === 'gujarati_calligraphy' || layer.fontFamily === 'english_calligraphy';
  const isCutoutGlow = layer.cropMode === 'cutout_glow' || Boolean(layer.faceGlowRadius);
  const glowColor = layer.faceGlowColor || '#FCD34D';
  const filterTint = getFilterOverlay(layer.photoFilter);
  const showHandles = isSelected && !exportMode;
  const motifPx = Math.max(32, Math.min(130, Math.round((Math.min(layer.width, layer.height) / 100) * Math.min(canvasWidth || 300, canvasHeight || 300))));

  return (
    <GestureDetector gesture={composed}>
      <Animated.View
        style={[
          styles.layerBox,
          {
            left: `${layer.x}%`,
            top: `${layer.y}%`,
            width: `${layer.width}%`,
            height: `${layer.height}%`,
            opacity: layer.opacity,
            zIndex: showHandles ? 900 + (layer.zIndex ?? 1) : layer.zIndex ?? 1,
            borderWidth: showHandles ? 1.5 : layer.type === 'border' ? layer.strokeWidth || 2 : 0,
            borderColor: showHandles ? '#38BDF8' : layer.strokeColor || '#F59E0B',
            borderStyle: showHandles ? 'dashed' : 'solid',
            borderRadius: layer.type === 'border' ? 12 : 0,
            transform: [
              { translateX: dragX },
              { translateY: dragY },
              { scale: liveScale },
              { rotate: `${layer.rotation}deg` },
              { scaleX: layer.flipX ? -1 : 1 },
              { scaleY: layer.flipY ? -1 : 1 },
            ],
          },
        ]}
      >
        <Pressable
          onPress={() => onSelect(layer.id)}
          style={{
            flex: 1,
            justifyContent: 'center',
            backgroundColor: layer.textBackgroundColor || 'transparent',
            borderRadius: layer.textBackgroundRadius ?? (layer.textBackgroundColor ? 10 : 0),
            paddingHorizontal: layer.textBackgroundColor ? 8 : 0,
            paddingVertical: layer.textBackgroundColor ? 3 : 0,
          }}
        >
          {layer.type === 'text' || layer.type === 'watermark' ? (
            <View style={{ justifyContent: 'center' }}>
              {layer.textStrokeColor && (layer.textStrokeWidth ?? 0) > 0 ? (
                <Text
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    color: layer.textStrokeColor,
                    fontSize: layer.fontSize || 20,
                    textAlign: layer.align || 'center',
                    fontFamily: resolvePosterFontFamily(layer.fontFamily),
                    fontWeight: layer.fontWeight || '700',
                    fontStyle: layer.fontStyle || (isCalligraphy ? 'italic' : 'normal'),
                    letterSpacing: layer.letterSpacing ?? (isCalligraphy ? 0.9 : 0),
                    lineHeight: (layer.fontSize || 20) * (layer.lineHeightMultiplier || 1.24),
                    textShadowColor: layer.textStrokeColor,
                    textShadowOffset: { width: layer.textStrokeWidth || 1.5, height: layer.textStrokeWidth || 1.5 },
                    textShadowRadius: (layer.textStrokeWidth || 1.5) * 1.6,
                  }}
                >
                  {layer.text}
                </Text>
              ) : null}
              <Text
                style={{
                  color: layer.color || '#FFFFFF',
                  fontSize: layer.fontSize || 20,
                  textAlign: layer.align || 'center',
                  fontFamily: resolvePosterFontFamily(layer.fontFamily),
                  fontWeight: layer.fontWeight || '700',
                  fontStyle: layer.fontStyle || (isCalligraphy ? 'italic' : 'normal'),
                  letterSpacing: layer.letterSpacing ?? (isCalligraphy ? 0.9 : 0),
                  lineHeight: (layer.fontSize || 20) * (layer.lineHeightMultiplier || 1.24),
                  textShadowColor: layer.textShadowColor || (isCalligraphy ? 'rgba(0,0,0,0.55)' : undefined),
                  textShadowOffset: layer.textShadowColor || isCalligraphy ? { width: 0, height: 2 } : undefined,
                  textShadowRadius: layer.textShadowRadius ?? (isCalligraphy ? 5 : 0),
                }}
              >
                {layer.text}
              </Text>
            </View>
          ) : layer.type === 'image' && layer.imageUri ? (
            <View
              style={[
                {
                  width: '100%',
                  height: '100%',
                  overflow: 'hidden',
                  backgroundColor: layer.cropMode === 'polaroid' ? '#F8FAFC' : 'transparent',
                  padding: layer.cropMode === 'polaroid' ? 6 : 0,
                  paddingBottom: layer.cropMode === 'polaroid' ? 16 : 0,
                  borderRadius:
                    layer.cropMode === 'circle' || layer.cropMode === 'cutout_glow'
                      ? 999
                      : layer.cropMode === 'arch'
                        ? 80
                        : layer.cropMode === 'hexagon'
                          ? 26
                          : layer.cropMode === 'rounded'
                            ? 18
                            : 6,
                  borderBottomLeftRadius: layer.cropMode === 'arch' ? 10 : undefined,
                  borderBottomRightRadius: layer.cropMode === 'arch' ? 10 : undefined,
                },
                isCutoutGlow
                  ? {
                      borderWidth: 2.5,
                      borderColor: glowColor,
                      shadowColor: glowColor,
                      shadowOpacity: 0.95,
                      shadowRadius: layer.faceGlowRadius ?? 18,
                      shadowOffset: { width: 0, height: 0 },
                      elevation: 10,
                    }
                  : null,
              ]}
            >
              {Platform.OS !== 'web' && extractInlineSvgXml(layer.imageUri) ? (
                <SvgXml
                  xml={extractInlineSvgXml(layer.imageUri)!}
                  width="100%"
                  height="100%"
                  preserveAspectRatio={layer.cropMode === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet'}
                />
              ) : (
                <Image
                  source={{ uri: layer.imageUri }}
                  style={{
                    width: '100%',
                    height: '100%',
                    resizeMode: layer.cropMode === 'contain' ? 'contain' : 'cover',
                    borderRadius: layer.cropMode === 'polaroid' ? 4 : undefined,
                  }}
                />
              )}
              {filterTint ? (
                <View
                  pointerEvents="none"
                  style={[StyleSheet.absoluteFill, { backgroundColor: filterTint }]}
                />
              ) : null}
            </View>
          ) : layer.type === 'motif' && layer.motifId ? (
            <View style={{ alignItems: 'center', justifyContent: 'center', flex: 1 }}>
              <PosterMotifSvg motifId={layer.motifId} color={layer.color || '#FCD34D'} size={motifPx} />
            </View>
          ) : layer.type === 'social_badge' ? (
            <View style={{ alignItems: 'center', justifyContent: 'center', flex: 1 }}>
              <PosterSocialBadge
                platform={layer.socialPlatform}
                text={layer.socialHandleText || layer.text}
                accentColor={layer.fillColor}
              />
            </View>
          ) : layer.type === 'qr' ? (
            <View style={{ alignItems: 'center', justifyContent: 'center', flex: 1 }}>
              <PosterQrStickerSvg
                payload={layer.qrPayload || 'https://sur-sangrah.patadiya-rajesh2013.workers.dev'}
                color={layer.color || '#0F172A'}
                bg={layer.fillColor || '#FFFFFF'}
                size={motifPx}
              />
            </View>
          ) : layer.type === 'shape' ? (
            layer.shapeKind === 'starburst' ? (
              <View style={{ alignItems: 'center', justifyContent: 'center', flex: 1 }}>
                <Svg width="100%" height="100%" viewBox="0 0 100 100">
                  <Polygon
                    points="50,2 61,28 90,14 74,40 98,55 72,66 86,92 58,76 48,98 38,74 12,88 26,62 2,48 28,36 14,10 42,26"
                    fill={layer.fillColor || '#F59E0B'}
                    stroke={layer.strokeColor || '#FDE68A'}
                    strokeWidth={layer.strokeWidth || 2}
                  />
                </Svg>
              </View>
            ) : (
              <View
                style={{
                  flex: 1,
                  backgroundColor: layer.fillColor || 'rgba(255,255,255,0.12)',
                  borderRadius:
                    layer.shapeKind === 'circle' || layer.shapeKind === 'pill'
                      ? 999
                      : layer.shapeKind === 'rounded' || layer.shapeKind === 'ribbon'
                        ? 14
                        : layer.shapeKind === 'arch_frame'
                          ? 60
                          : 2,
                  borderBottomLeftRadius: layer.shapeKind === 'arch_frame' ? 8 : undefined,
                  borderBottomRightRadius: layer.shapeKind === 'arch_frame' ? 8 : undefined,
                  borderWidth: layer.strokeWidth ?? 1.5,
                  borderColor: layer.strokeColor || '#FCD34D',
                }}
              />
            )
          ) : null}
        </Pressable>

        {/* Selection Corner Resize & Bottom Rotate Handles (Canva / Adobe Express UX) */}
        {showHandles ? (
          <>
            <View style={[styles.cornerDot, styles.cornerTL]} pointerEvents="none" />
            <View style={[styles.cornerDot, styles.cornerTR]} pointerEvents="none" />
            <View style={[styles.cornerDot, styles.cornerBL]} pointerEvents="none" />

            {!layer.locked ? (
              <GestureDetector gesture={resizeHandleGesture}>
                <View style={styles.resizeKnob}>
                  <Ionicons name="resize-outline" size={11} color="#0F172A" />
                </View>
              </GestureDetector>
            ) : null}

            {!layer.locked ? (
              <GestureDetector gesture={rotateHandleGesture}>
                <View style={styles.rotateKnob}>
                  <Ionicons name="refresh" size={12} color="#0F172A" />
                </View>
              </GestureDetector>
            ) : null}

            {layer.locked ? (
              <View style={styles.lockBadge} pointerEvents="none">
                <Ionicons name="lock-closed" size={10} color="#FDE68A" />
              </View>
            ) : null}
          </>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  layerBox: { position: 'absolute', justifyContent: 'center' },
  cornerDot: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#38BDF8',
  },
  cornerTL: { top: -5, left: -5 },
  cornerTR: { top: -5, right: -5 },
  cornerBL: { bottom: -5, left: -5 },
  resizeKnob: {
    position: 'absolute',
    bottom: -9,
    right: -9,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#38BDF8',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rotateKnob: {
    position: 'absolute',
    bottom: -26,
    alignSelf: 'center',
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FCD34D',
    borderWidth: 1.5,
    borderColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockBadge: {
    position: 'absolute',
    top: -10,
    right: -10,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#1E1B4B',
    borderWidth: 1,
    borderColor: '#FCD34D',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

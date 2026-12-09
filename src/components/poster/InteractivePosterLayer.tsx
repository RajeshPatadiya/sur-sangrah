import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { PosterMotifSvg } from '@/components/poster/PosterMotifSvg';
import type { PosterLayer } from '@/types/models';

export function resolvePosterFontFamily(font?: PosterLayer['fontFamily']): string | undefined {
  if (font === 'noto_sans_gujarati') return 'NotoSansGujarati_700Bold';
  if (font === 'noto_serif_gujarati' || font === 'gujarati_calligraphy') {
    return 'NotoSerifGujarati_700Bold';
  }
  if (font === 'english_calligraphy' || font === 'system_serif') return 'serif';
  if (font === 'devanagari') return 'NotoSansDevanagari_400Regular';
  return undefined;
}

/**
 * Interactive Canva-style layer powered by Reanimated + Gesture Handler.
 * Supports 1-finger drag positioning, 2-finger pinch resizing, and tap-to-select.
 */
export function InteractivePosterLayer({
  layer,
  canvasWidth,
  canvasHeight,
  isSelected,
  onSelect,
  onCommitTransform,
}: {
  layer: PosterLayer;
  canvasWidth: number;
  canvasHeight: number;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onCommitTransform: (id: string, patch: Partial<PosterLayer>) => void;
}) {
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const pinchScale = useSharedValue(1);

  const commitDrag = (dxPx: number, dyPx: number) => {
    const dxPct = (dxPx / Math.max(1, canvasWidth)) * 100;
    const dyPct = (dyPx / Math.max(1, canvasHeight)) * 100;
    const nextX = Math.max(-10, Math.min(92, Number((layer.x + dxPct).toFixed(2))));
    const nextY = Math.max(-10, Math.min(94, Number((layer.y + dyPct).toFixed(2))));
    onCommitTransform(layer.id, { x: nextX, y: nextY });
  };

  const commitScale = (factor: number) => {
    const clampedFactor = Math.max(0.4, Math.min(2.4, factor));
    const nextW = Math.max(8, Math.min(100, Number((layer.width * clampedFactor).toFixed(1))));
    const nextH = Math.max(5, Math.min(100, Number((layer.height * clampedFactor).toFixed(1))));
    const nextFont = layer.fontSize
      ? Math.max(9, Math.min(54, Math.round(layer.fontSize * clampedFactor)))
      : undefined;
    onCommitTransform(layer.id, {
      width: nextW,
      height: nextH,
      ...(nextFont ? { fontSize: nextFont } : {}),
    });
  };

  const tapGesture = Gesture.Tap().onEnd(() => {
    runOnJS(onSelect)(layer.id);
  });

  const panGesture = Gesture.Pan()
    .enabled(!layer.locked && canvasWidth > 0 && canvasHeight > 0)
    .onStart(() => {
      runOnJS(onSelect)(layer.id);
    })
    .onUpdate((e) => {
      dragX.value = e.translationX;
      dragY.value = e.translationY;
    })
    .onEnd((e) => {
      dragX.value = 0;
      dragY.value = 0;
      runOnJS(commitDrag)(e.translationX, e.translationY);
    });

  const pinchGesture = Gesture.Pinch()
    .enabled(!layer.locked)
    .onUpdate((e) => {
      pinchScale.value = e.scale;
    })
    .onEnd((e) => {
      const s = e.scale;
      pinchScale.value = 1;
      runOnJS(commitScale)(s);
    });

  const composed = Gesture.Simultaneous(tapGesture, panGesture, pinchGesture);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: dragX.value },
      { translateY: dragY.value },
      { scale: pinchScale.value },
      { rotate: `${layer.rotation}deg` },
    ],
  }));

  const isCalligraphy =
    layer.fontFamily === 'gujarati_calligraphy' || layer.fontFamily === 'english_calligraphy';
  const isCutoutGlow = layer.cropMode === 'cutout_glow' || Boolean(layer.faceGlowRadius);
  const glowColor = layer.faceGlowColor || '#FCD34D';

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
            zIndex: layer.zIndex ?? 1,
            borderWidth: isSelected ? 1.5 : layer.type === 'border' ? layer.strokeWidth || 2 : 0,
            borderColor: isSelected ? '#38BDF8' : layer.strokeColor || '#F59E0B',
            borderStyle: isSelected ? 'dashed' : 'solid',
            borderRadius: layer.type === 'border' ? 12 : 0,
          },
          animatedStyle,
        ]}
      >
        <Pressable onPress={() => onSelect(layer.id)} style={{ flex: 1, justifyContent: 'center' }}>
          {layer.type === 'text' || layer.type === 'watermark' ? (
            <Text
              style={{
                color: layer.color || '#FFFFFF',
                fontSize: layer.fontSize || 20,
                textAlign: layer.align || 'center',
                fontFamily: resolvePosterFontFamily(layer.fontFamily),
                fontWeight: '700',
                fontStyle: layer.fontStyle || (isCalligraphy ? 'italic' : 'normal'),
                letterSpacing: layer.letterSpacing ?? (isCalligraphy ? 0.9 : 0),
                textShadowColor: layer.textShadowColor || (isCalligraphy ? 'rgba(0,0,0,0.55)' : undefined),
                textShadowOffset: layer.textShadowColor || isCalligraphy ? { width: 0, height: 2 } : undefined,
                textShadowRadius: layer.textShadowRadius ?? (isCalligraphy ? 5 : 0),
              }}
            >
              {layer.text}
            </Text>
          ) : layer.type === 'image' && layer.imageUri ? (
            <View
              style={[
                {
                  width: '100%',
                  height: '100%',
                  overflow: 'hidden',
                  borderRadius:
                    layer.cropMode === 'circle' || layer.cropMode === 'cutout_glow'
                      ? 999
                      : layer.cropMode === 'arch'
                        ? 80
                        : 10,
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
              <Image
                source={{ uri: layer.imageUri }}
                style={{
                  width: '100%',
                  height: '100%',
                  resizeMode: layer.cropMode === 'contain' ? 'contain' : 'cover',
                }}
              />
            </View>
          ) : layer.type === 'motif' && layer.motifId ? (
            <View style={{ alignItems: 'center', justifyContent: 'center', flex: 1 }}>
              <PosterMotifSvg motifId={layer.motifId} color={layer.color || '#FCD34D'} size={48} />
            </View>
          ) : layer.type === 'shape' ? (
            <View
              style={{
                flex: 1,
                backgroundColor: layer.fillColor || 'rgba(255,255,255,0.12)',
                borderRadius: layer.shapeKind === 'circle' ? 999 : layer.shapeKind === 'rounded' ? 14 : 2,
                borderWidth: layer.strokeWidth || 1,
                borderColor: layer.strokeColor || '#FCD34D',
              }}
            />
          ) : null}
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  layerBox: { position: 'absolute', justifyContent: 'center' },
});

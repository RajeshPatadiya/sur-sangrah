import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { APP_CONFIG } from '@/config/appConfig';

const SWARA_NOTES = ['સા', 'રે', 'ગ', 'મ', 'પ', 'ધ', 'ની'];
const EQUALIZER_BARS = [0.45, 0.85, 0.65, 1.0, 0.72, 0.9, 0.5];

interface AnimatedMusicSplashProps {
  ready: boolean;
  appName?: string;
  onFinish: () => void;
}

/**
 * Animated musical launch screen featuring pulsing Naad resonance ripples,
 * rotating Saptak mandala ring, harmonic Tanpura string bars, and rising notes.
 */
export function AnimatedMusicSplash({ ready, appName, onFinish }: AnimatedMusicSplashProps) {
  const useNativeDriver = Platform.OS !== 'web';

  const [containerOpacity] = useState(() => new Animated.Value(1));
  const [containerScale] = useState(() => new Animated.Value(1));
  const [mandalaSpin] = useState(() => new Animated.Value(0));
  const [ripple1] = useState(() => new Animated.Value(0));
  const [ripple2] = useState(() => new Animated.Value(0));
  const [noteFloatA] = useState(() => new Animated.Value(0));
  const [noteFloatB] = useState(() => new Animated.Value(0));
  const [eqValues] = useState(() => EQUALIZER_BARS.map((v) => new Animated.Value(v)));

  useEffect(() => {
    const spinAnim = Animated.loop(
      Animated.timing(mandalaSpin, {
        toValue: 1,
        duration: 14000,
        easing: Easing.linear,
        useNativeDriver,
      })
    );

    const r1 = Animated.loop(
      Animated.timing(ripple1, {
        toValue: 1,
        duration: 2400,
        easing: Easing.out(Easing.quad),
        useNativeDriver,
      })
    );

    const r2 = Animated.loop(
      Animated.sequence([
        Animated.delay(950),
        Animated.timing(ripple2, {
          toValue: 1,
          duration: 2400,
          easing: Easing.out(Easing.quad),
          useNativeDriver,
        }),
      ])
    );

    const floatA = Animated.loop(
      Animated.sequence([
        Animated.timing(noteFloatA, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver,
        }),
        Animated.timing(noteFloatA, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver,
        }),
      ])
    );

    const floatB = Animated.loop(
      Animated.sequence([
        Animated.timing(noteFloatB, {
          toValue: 1,
          duration: 2100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver,
        }),
        Animated.timing(noteFloatB, {
          toValue: 0,
          duration: 2100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver,
        }),
      ])
    );

    const eqAnims = eqValues.map((val, idx) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(idx * 95),
          Animated.timing(val, {
            toValue: 1,
            duration: 380 + (idx % 3) * 110,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver,
          }),
          Animated.timing(val, {
            toValue: 0.3,
            duration: 380 + (idx % 3) * 110,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver,
          }),
        ])
      )
    );

    spinAnim.start();
    r1.start();
    r2.start();
    floatA.start();
    floatB.start();
    eqAnims.forEach((a) => a.start());

    return () => {
      spinAnim.stop();
      r1.stop();
      r2.stop();
      floatA.stop();
      floatB.stop();
      eqAnims.forEach((a) => a.stop());
    };
  }, [mandalaSpin, ripple1, ripple2, noteFloatA, noteFloatB, eqValues, useNativeDriver]);

  useEffect(() => {
    if (!ready) return;
    Animated.parallel([
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver,
      }),
      Animated.timing(containerScale, {
        toValue: 1.05,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver,
      }),
    ]).start(({ finished }) => {
      if (finished) onFinish();
    });
  }, [ready, containerOpacity, containerScale, onFinish, useNativeDriver]);

  const spinDeg = mandalaSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const ripple1Scale = ripple1.interpolate({ inputRange: [0, 1], outputRange: [0.85, 2.2] });
  const ripple1Opacity = ripple1.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] });
  const ripple2Scale = ripple2.interpolate({ inputRange: [0, 1], outputRange: [0.85, 2.2] });
  const ripple2Opacity = ripple2.interpolate({ inputRange: [0, 1], outputRange: [0.48, 0] });

  const noteAY = noteFloatA.interpolate({ inputRange: [0, 1], outputRange: [8, -14] });
  const noteBY = noteFloatB.interpolate({ inputRange: [0, 1], outputRange: [-10, 12] });

  return (
    <Animated.View
      style={[
        styles.overlay,
        {
          opacity: containerOpacity,
          transform: [{ scale: containerScale }],
        },
      ]}
    >
      <LinearGradient colors={['#09071B', '#1E1B4B', '#4C1D95', '#7C2D12']} style={StyleSheet.absoluteFill} />

      <View style={styles.stageCenter}>
        {/* Expanding Naad Resonance Rings */}
        <Animated.View
          style={[
            styles.rippleRing,
            { transform: [{ scale: ripple1Scale }], opacity: ripple1Opacity },
          ]}
        />
        <Animated.View
          style={[
            styles.rippleRing,
            { transform: [{ scale: ripple2Scale }], opacity: ripple2Opacity },
          ]}
        />

        {/* Floating Musical Notes */}
        <Animated.Text style={[styles.floatNoteLeft, { transform: [{ translateY: noteAY }] }]}>
          ♪
        </Animated.Text>
        <Animated.Text style={[styles.floatNoteRight, { transform: [{ translateY: noteBY }] }]}>
          ♫
        </Animated.Text>

        {/* Rotating Sacred Swara Chakra */}
        <Animated.View style={{ transform: [{ rotate: spinDeg }] }}>
          <Svg width={196} height={196} viewBox="0 0 200 200">
            <Circle cx="100" cy="100" r="88" stroke="rgba(252,211,77,0.35)" strokeWidth="1.5" strokeDasharray="6 6" fill="none" />
            <Circle cx="100" cy="100" r="70" stroke="rgba(245,158,11,0.55)" strokeWidth="2" fill="rgba(30,27,75,0.45)" />
            <G stroke="rgba(252,211,77,0.28)" strokeWidth="1.2">
              <Line x1="100" y1="12" x2="100" y2="30" />
              <Line x1="100" y1="170" x2="100" y2="188" />
              <Line x1="12" y1="100" x2="30" y2="100" />
              <Line x1="170" y1="100" x2="188" y2="100" />
              <Path d="M38 38 L50 50 M150 150 L162 162 M162 38 L150 50 M50 150 L38 162" />
            </G>
          </Svg>
        </Animated.View>

        {/* Center Tanpura / Musical Note Medallion */}
        <View style={styles.medallion}>
          <Ionicons name="musical-notes" size={44} color="#FCD34D" />
        </View>
      </View>

      {/* Harmonic String Equalizer */}
      <View style={styles.eqRow}>
        {eqValues.map((val, i) => (
          <Animated.View
            key={i}
            style={[
              styles.eqBar,
              {
                transform: [{ scaleY: val }],
              },
            ]}
          />
        ))}
      </View>

      {/* Branding & Saptak */}
      <Text style={styles.title}>{appName || APP_CONFIG.defaultAppName}</Text>
      <Text style={styles.subtitle}>NAAD • BHAJAN • SANTVANI • RIYAZ</Text>

      <View style={styles.swaraRow}>
        {SWARA_NOTES.map((s) => (
          <Text key={s} style={styles.swaraChip}>
            {s}
          </Text>
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  stageCenter: {
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rippleRing: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 2,
    borderColor: '#F59E0B',
  },
  medallion: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(217,119,6,0.22)',
    borderWidth: 2,
    borderColor: '#FCD34D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatNoteLeft: {
    position: 'absolute',
    left: 6,
    top: 28,
    fontSize: 28,
    color: '#FCD34D',
    fontWeight: '700',
  },
  floatNoteRight: {
    position: 'absolute',
    right: 6,
    bottom: 28,
    fontSize: 28,
    color: '#FDBA74',
    fontWeight: '700',
  },
  eqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    marginTop: 14,
    marginBottom: 16,
  },
  eqBar: {
    width: 5,
    height: 28,
    borderRadius: 3,
    backgroundColor: '#F59E0B',
  },
  title: {
    fontSize: 30,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.8,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FDE68A',
    letterSpacing: 2.2,
    marginTop: 6,
  },
  swaraRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 22,
  },
  swaraChip: {
    color: '#FDE68A',
    fontSize: 13,
    fontWeight: '700',
    opacity: 0.85,
  },
});

import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { audioPlayerService, type PlayerSnapshot } from '@/services/audioPlayerService';
import { useTheme } from '@/theme/ThemeProvider';
import { formatDuration } from '@/utils/format';

export function MiniAudioPlayer() {
  const { colors } = useTheme();
  const [snap, setSnap] = useState<PlayerSnapshot>(audioPlayerService.getSnapshot());

  useEffect(() => {
    return audioPlayerService.subscribe(setSnap);
  }, []);

  if (!snap.currentTrack) return null;

  const progressPct =
    snap.durationSeconds > 0
      ? Math.min(100, (snap.positionSeconds / snap.durationSeconds) * 100)
      : 0;

  return (
    <View style={[styles.container, { backgroundColor: colors.indigo, borderColor: colors.gold }]}>
      <View style={[styles.progressTrack, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
        <View style={[styles.progressFill, { width: `${progressPct}%`, backgroundColor: colors.gold }]} />
      </View>
      <View style={styles.row}>
        <View style={styles.iconBox}>
          <Ionicons name="musical-notes" size={18} color="#FDE68A" />
        </View>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={styles.title}>
            {snap.currentTrack.title}
          </Text>
          <Text numberOfLines={1} style={styles.meta}>
            {snap.error
              ? snap.error
              : `${snap.currentTrack.raagName || snap.currentTrack.category} • ${formatDuration(snap.positionSeconds)} / ${formatDuration(snap.durationSeconds)}`}
          </Text>
        </View>
        <Pressable
          onPress={() => audioPlayerService.togglePlayPause()}
          style={styles.ctrlBtn}
          accessibilityLabel={snap.isPlaying ? 'Pause audio' : 'Play audio'}
        >
          <Ionicons name={snap.isPlaying ? 'pause' : 'play'} size={20} color="#1E1B4B" />
        </Pressable>
        <Pressable
          onPress={() => audioPlayerService.stop()}
          style={styles.closeBtn}
          accessibilityLabel="Stop audio player"
        >
          <Ionicons name="close" size={18} color="#E2E8F0" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    paddingBottom: 6,
  },
  progressTrack: { height: 3, width: '100%' },
  progressFill: { height: 3 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 8,
    gap: 10,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  meta: { color: '#CBD5E1', fontSize: 11, marginTop: 1 },
  ctrlBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FBBF24',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: { padding: 6 },
});

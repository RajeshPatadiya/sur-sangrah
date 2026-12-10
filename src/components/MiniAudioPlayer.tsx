import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname } from 'expo-router';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { audioPlayerService, type PlayerSnapshot } from '@/services/audioPlayerService';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import { formatDuration } from '@/utils/format';

type PlayerViewMode = 'floating' | 'overlay' | 'kmplayer';

const SPEED_OPTIONS = [0.75, 1.0, 1.25, 1.5, 2.0];
const VISUALIZER_WEIGHTS = [0.42, 0.78, 0.56, 0.94, 0.65, 0.88, 0.49, 0.76, 0.91, 0.6, 0.82, 0.52, 0.73, 0.87, 0.45, 0.68];

export function MiniAudioPlayer() {
  const { colors, gujaratiFontBold } = useTheme();
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const [snap, setSnap] = useState<PlayerSnapshot>(audioPlayerService.getSnapshot());

  const handleToggleBackgroundPlay = async () => {
    const next = !snap.backgroundAudioEnabled;
    await audioPlayerService.setBackgroundAudioEnabled(next);
    await settingsRepo.updateSettings({ backgroundAudioEnabled: next }).catch(() => undefined);
    await refreshSettings().catch(() => undefined);
  };
  const [viewMode, setViewMode] = useState<PlayerViewMode>('floating');
  const [seekBarWidth, setSeekBarWidth] = useState(280);
  const [touchLocked, setTouchLocked] = useState(false);
  const [showQueuePanel, setShowQueuePanel] = useState(false);

  useEffect(() => {
    return audioPlayerService.subscribe(setSnap);
  }, []);

  if (!snap.currentTrack) return null;

  const track = snap.currentTrack;
  const duration = snap.durationSeconds > 0 ? snap.durationSeconds : track.durationSeconds || 0;
  const progressRatio = duration > 0 ? Math.max(0, Math.min(1, snap.positionSeconds / duration)) : 0;
  const progressPct = progressRatio * 100;

  // Float cleanly above Tab Bar on tab routes and strictly above system navigation bars everywhere else
  const isTabRoute =
    pathname === '/' ||
    pathname === '/index' ||
    pathname === '/library' ||
    pathname === '/performance' ||
    pathname === '/riyaz' ||
    pathname === '/more';

  const safeBottom = Math.max(insets.bottom, Platform.OS === 'web' && isTabRoute ? 12 : 8);
  const floatingBottomOffset = isTabRoute ? 62 + safeBottom + 8 : safeBottom + 10;

  const handleSeekPress = (locationX: number) => {
    if (duration <= 0 || seekBarWidth <= 0) return;
    const ratio = Math.max(0, Math.min(1, locationX / seekBarWidth));
    void audioPlayerService.seekTo(ratio * duration);
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.findIndex((s) => Math.abs(s - snap.playbackRate) < 0.05);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    audioPlayerService.setPlaybackRate(next);
  };

  return (
    <>
      {/* 1. Floating Mini-Player Menu (Respects Device Nav + Tab Bar) */}
      {viewMode === 'floating' ? (
        <View
          pointerEvents="box-none"
          style={[styles.floatingWrapper, { bottom: floatingBottomOffset }]}
        >
          <Pressable
            onPress={() => setViewMode('overlay')}
            style={[
              styles.floatingCard,
              { backgroundColor: colors.indigo, borderColor: `${colors.gold}70` },
            ]}
            accessibilityLabel="Open audio player overlay"
          >
            <View style={[styles.progressTrack, { backgroundColor: 'rgba(255,255,255,0.18)' }]}>
              <View style={[styles.progressFill, { width: `${progressPct}%`, backgroundColor: colors.gold }]} />
            </View>
            <View style={styles.row}>
              <View style={styles.iconBox}>
                <Ionicons name="musical-notes" size={18} color="#FDE68A" />
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[styles.title, { fontFamily: gujaratiFontBold }]}>
                  {track.title}
                </Text>
                <Text numberOfLines={1} style={styles.meta}>
                  {snap.error
                    ? snap.error
                    : `${track.raagName || track.category} • ${formatDuration(snap.positionSeconds)} / ${formatDuration(duration)}`}
                </Text>
              </View>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  void audioPlayerService.previousTrack();
                }}
                style={styles.subBtn}
                accessibilityLabel="Previous track"
              >
                <Ionicons name="play-skip-back" size={16} color="#F8FAFC" />
              </Pressable>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  audioPlayerService.togglePlayPause();
                }}
                style={styles.ctrlBtn}
                accessibilityLabel={snap.isPlaying ? 'Pause audio' : 'Play audio'}
              >
                <Ionicons name={snap.isPlaying ? 'pause' : 'play'} size={19} color="#1E1B4B" />
              </Pressable>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  void audioPlayerService.nextTrack();
                }}
                style={styles.subBtn}
                accessibilityLabel="Next track"
              >
                <Ionicons name="play-skip-forward" size={16} color="#F8FAFC" />
              </Pressable>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  setViewMode('kmplayer');
                }}
                style={styles.subBtn}
                accessibilityLabel="Maximize fullscreen music player"
              >
                <Ionicons name="expand-outline" size={17} color="#FCD34D" />
              </Pressable>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  audioPlayerService.stop();
                }}
                style={styles.subBtn}
                accessibilityLabel="Stop audio player"
              >
                <Ionicons name="close" size={18} color="#CBD5E1" />
              </Pressable>
            </View>
          </Pressable>
        </View>
      ) : null}

      {/* 2. Overlay Music Player Sheet (Tap Floating Bar -> Overlay with Maximize to KMPlayer) */}
      <Modal
        visible={viewMode === 'overlay'}
        transparent
        animationType="slide"
        onRequestClose={() => setViewMode('floating')}
      >
        <Pressable style={styles.overlayBackdrop} onPress={() => setViewMode('floating')}>
          <Pressable
            onPress={() => undefined}
            style={[
              styles.overlaySheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                paddingBottom: Math.max(insets.bottom, 16) + 8,
              },
            ]}
          >
            {/* Drag Handle + Header Actions */}
            <View style={styles.dragHandle} />
            <View style={styles.overlayHeader}>
              <Pressable onPress={() => setViewMode('floating')} style={[styles.roundIconBtn, { backgroundColor: colors.surfaceMuted }]} accessibilityLabel="Minimize to floating bar">
                <Ionicons name="chevron-down" size={20} color={colors.text} />
              </Pressable>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1 }}>
                  NOW PLAYING
                </Text>
                <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {track.category} {track.raagName ? `• Raag ${track.raagName}` : ''}
                </Text>
              </View>
              <Pressable
                onPress={() => setViewMode('kmplayer')}
                style={[styles.maximizePill, { backgroundColor: colors.primary }]}
                accessibilityLabel="Maximize to Fullscreen KMPlayer"
              >
                <Ionicons name="expand" size={15} color="#FFFFFF" />
                <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>Maximize</Text>
              </Pressable>
            </View>

            {/* Artwork Card & Track Info */}
            <LinearGradient colors={['#1E1B4B', '#4338CA']} style={styles.overlayArtCard}>
              <Ionicons name="disc" size={58} color="#FCD34D" />
              <Text numberOfLines={2} style={[styles.overlayTrackTitle, { fontFamily: gujaratiFontBold }]}>
                {track.title}
              </Text>
              <Text numberOfLines={1} style={{ color: '#CBD5E1', fontSize: 12 }}>
                {track.singer || track.instrument || 'Sur Sangrah Audio'}
                {track.scaleSur ? ` • Scale ${track.scaleSur}` : ''}
              </Text>
            </LinearGradient>

            {/* Interactive Timeline Scrubber */}
            <View style={{ marginTop: 14 }}>
              <Pressable
                onLayout={(e) => setSeekBarWidth(e.nativeEvent.layout.width)}
                onPress={(e) => handleSeekPress(e.nativeEvent.locationX)}
                style={[styles.seekBarTrack, { backgroundColor: colors.surfaceMuted }]}
              >
                <View style={[styles.seekBarFill, { width: `${progressPct}%`, backgroundColor: colors.primary }]} />
                <View style={[styles.seekThumb, { left: `${Math.max(0, Math.min(96, progressPct))}%`, backgroundColor: colors.primary }]} />
              </Pressable>
              <View style={styles.timeRow}>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>{formatDuration(snap.positionSeconds)}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>{formatDuration(duration)}</Text>
              </View>
            </View>

            {/* Transport Controls */}
            <View style={styles.transportRow}>
              <Pressable onPress={() => audioPlayerService.toggleShuffle()} style={styles.modeBtn}>
                <Ionicons name="shuffle" size={20} color={snap.shuffle ? colors.primary : colors.textMuted} />
              </Pressable>
              <Pressable onPress={() => void audioPlayerService.skipBy(-10)} style={styles.modeBtn}>
                <Ionicons name="play-back" size={20} color={colors.text} />
                <Text style={{ color: colors.textMuted, fontSize: 9, fontWeight: '700' }}>-10s</Text>
              </Pressable>
              <Pressable onPress={() => void audioPlayerService.previousTrack()} style={styles.modeBtn}>
                <Ionicons name="play-skip-back" size={24} color={colors.text} />
              </Pressable>
              <Pressable
                onPress={() => audioPlayerService.togglePlayPause()}
                style={[styles.bigPlayBtn, { backgroundColor: colors.primary }]}
              >
                <Ionicons name={snap.isPlaying ? 'pause' : 'play'} size={28} color="#FFFFFF" />
              </Pressable>
              <Pressable onPress={() => void audioPlayerService.nextTrack()} style={styles.modeBtn}>
                <Ionicons name="play-skip-forward" size={24} color={colors.text} />
              </Pressable>
              <Pressable onPress={() => void audioPlayerService.skipBy(10)} style={styles.modeBtn}>
                <Ionicons name="play-forward" size={20} color={colors.text} />
                <Text style={{ color: colors.textMuted, fontSize: 9, fontWeight: '700' }}>+10s</Text>
              </Pressable>
              <Pressable onPress={() => audioPlayerService.toggleLoopMode()} style={styles.modeBtn}>
                <Ionicons
                  name={snap.loopMode === 'one' ? 'repeat-outline' : 'repeat'}
                  size={20}
                  color={snap.loopMode !== 'off' ? colors.primary : colors.textMuted}
                />
                {snap.loopMode === 'one' ? (
                  <Text style={{ color: colors.primary, fontSize: 8, fontWeight: '900' }}>1</Text>
                ) : null}
              </Pressable>
            </View>

            {/* Speed, Background Play & Volume Strip */}
            <View style={[styles.quickActionRow, { flexWrap: 'wrap' }]}>
              <Pressable onPress={() => void handleToggleBackgroundPlay()} style={[styles.pillChip, { backgroundColor: snap.backgroundAudioEnabled ? `${colors.primary}22` : colors.surfaceMuted }]}>
                <Ionicons name="headset-outline" size={14} color={snap.backgroundAudioEnabled ? colors.primary : colors.textMuted} />
                <Text style={{ color: snap.backgroundAudioEnabled ? colors.primary : colors.textSecondary, fontSize: 11, fontWeight: '800' }}>
                  {snap.backgroundAudioEnabled ? 'BG Play ON' : 'BG Play OFF'}
                </Text>
              </Pressable>
              <Pressable onPress={cycleSpeed} style={[styles.pillChip, { backgroundColor: colors.surfaceMuted }]}>
                <Ionicons name="speedometer-outline" size={14} color={colors.primary} />
                <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
                  {snap.playbackRate}x
                </Text>
              </Pressable>
              <Pressable
                onPress={() => audioPlayerService.setVolume(Math.max(0, snap.volume - 0.2))}
                style={[styles.pillChip, { backgroundColor: colors.surfaceMuted }]}
              >
                <Ionicons name="volume-low" size={15} color={colors.text} />
              </Pressable>
              <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                Vol {Math.round(snap.volume * 100)}%
              </Text>
              <Pressable
                onPress={() => audioPlayerService.setVolume(Math.min(1, snap.volume + 0.2))}
                style={[styles.pillChip, { backgroundColor: colors.surfaceMuted }]}
              >
                <Ionicons name="volume-high" size={15} color={colors.text} />
              </Pressable>
              <Pressable
                onPress={() => audioPlayerService.stop()}
                style={[styles.pillChip, { backgroundColor: `${colors.danger}1A` }]}
              >
                <Ionicons name="stop" size={14} color={colors.danger} />
                <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '700' }}>Stop</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* 3. Fullscreen KMPlayer-Inspired Immersive Music Player */}
      <Modal
        visible={viewMode === 'kmplayer'}
        animationType="fade"
        presentationStyle="fullScreen"
        onRequestClose={() => setViewMode('overlay')}
      >
        <LinearGradient colors={['#09071B', '#17133B', '#0F172A']} style={{ flex: 1 }}>
          <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
            {/* Top Bar */}
            <View style={styles.kmTopBar}>
              <Pressable
                onPress={() => setViewMode('overlay')}
                style={styles.kmGlassBtn}
                accessibilityLabel="Back to overlay player"
              >
                <Ionicons name="contract-outline" size={20} color="#F8FAFC" />
              </Pressable>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ color: '#FCD34D', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 }}>
                  SUR SANGRAH KM STUDIO PLAYER
                </Text>
                <Text numberOfLines={1} style={{ color: '#CBD5E1', fontSize: 12 }}>
                  {snap.currentIndex + 1}/{Math.max(1, snap.queue.length)} • {track.category}
                </Text>
              </View>
              <Pressable
                onPress={() => setShowQueuePanel((v) => !v)}
                style={[styles.kmGlassBtn, showQueuePanel ? { backgroundColor: '#F59E0B33' } : null]}
                accessibilityLabel="Toggle queue drawer"
              >
                <Ionicons name="list" size={20} color="#FCD34D" />
              </Pressable>
              <Pressable
                onPress={() => setTouchLocked((v) => !v)}
                style={[styles.kmGlassBtn, touchLocked ? { backgroundColor: '#EF444440' } : null]}
                accessibilityLabel="Lock player controls"
              >
                <Ionicons name={touchLocked ? 'lock-closed' : 'lock-open-outline'} size={18} color="#F8FAFC" />
              </Pressable>
            </View>

            {/* Center Stage: Vinyl / Spectrum Visualizer OR Queue Drawer */}
            {showQueuePanel ? (
              <ScrollView contentContainerStyle={{ padding: 18, gap: 8 }}>
                <Text style={{ color: '#FCD34D', fontWeight: '800', fontSize: 13, marginBottom: 4 }}>
                  UP NEXT QUEUE ({snap.queue.length})
                </Text>
                {snap.queue.map((qItem, qIdx) => {
                  const active = qItem.id === track.id;
                  return (
                    <Pressable
                      key={`${qItem.id}_${qIdx}`}
                      onPress={() => void audioPlayerService.playTrack(qItem, snap.queue)}
                      style={[
                        styles.kmQueueRow,
                        active ? { borderColor: '#F59E0B', backgroundColor: 'rgba(245,158,11,0.16)' } : null,
                      ]}
                    >
                      <Ionicons
                        name={active && snap.isPlaying ? 'volume-high' : 'musical-note'}
                        size={18}
                        color={active ? '#FCD34D' : '#94A3B8'}
                      />
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ color: '#F8FAFC', fontWeight: '700', fontSize: 14 }}>
                          {qItem.title}
                        </Text>
                        <Text numberOfLines={1} style={{ color: '#94A3B8', fontSize: 11 }}>
                          {qItem.singer || qItem.category} {qItem.raagName ? `• ${qItem.raagName}` : ''}
                        </Text>
                      </View>
                      <Text style={{ color: '#CBD5E1', fontSize: 11 }}>
                        {formatDuration(qItem.durationSeconds || 0)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : (
              <View style={styles.kmCenterStage}>
                <View style={styles.kmDiscOuter}>
                  <LinearGradient colors={['#F59E0B', '#B45309', '#1E1B4B']} style={styles.kmDiscInner}>
                    <Ionicons name="musical-notes" size={64} color="#FFFBEB" />
                    <Text style={{ color: '#FDE68A', fontSize: 12, fontWeight: '800', marginTop: 8 }}>
                      {track.scaleSur || 'SUR SANGRAH'}
                    </Text>
                  </LinearGradient>
                </View>

                {/* Live Spectrum Bars */}
                <View style={styles.visualizerRow}>
                  {VISUALIZER_WEIGHTS.map((w, idx) => {
                    const barHeight = snap.isPlaying
                      ? 12 + Math.round(((Math.sin(snap.positionSeconds * 5 + idx) + 1) * 0.5) * 32 * w)
                      : 10 + Math.round(14 * w);
                    return (
                      <View
                        key={idx}
                        style={[
                          styles.visBar,
                          {
                            height: barHeight,
                            backgroundColor: idx % 2 === 0 ? '#F59E0B' : '#818CF8',
                          },
                        ]}
                      />
                    );
                  })}
                </View>

                <Text style={[styles.kmTrackTitle, { fontFamily: gujaratiFontBold }]}>{track.title}</Text>
                <Text style={styles.kmTrackSub}>
                  {track.singer || track.instrument || 'Devotional Audio'}
                  {track.raagName ? ` • Raag ${track.raagName}` : ''}
                  {track.taal ? ` • ${track.taal}` : ''}
                </Text>
                {track.notes ? (
                  <Text numberOfLines={2} style={{ color: '#94A3B8', fontSize: 12, textAlign: 'center', marginTop: 6, paddingHorizontal: 20 }}>
                    {track.notes}
                  </Text>
                ) : null}
                {snap.error ? (
                  <Text style={{ color: '#FCA5A5', fontSize: 12, textAlign: 'center', marginTop: 8 }}>
                    {snap.error}
                  </Text>
                ) : null}
              </View>
            )}

            {/* KMPlayer Bottom Control Deck */}
            <View
              pointerEvents={touchLocked ? 'none' : 'auto'}
              style={[styles.kmBottomDeck, { opacity: touchLocked ? 0.45 : 1 }]}
            >
              {/* Scrubber */}
              <Pressable
                onLayout={(e) => setSeekBarWidth(e.nativeEvent.layout.width)}
                onPress={(e) => handleSeekPress(e.nativeEvent.locationX)}
                style={[styles.seekBarTrack, { backgroundColor: 'rgba(255,255,255,0.22)' }]}
              >
                <View style={[styles.seekBarFill, { width: `${progressPct}%`, backgroundColor: '#F59E0B' }]} />
                <View style={[styles.seekThumb, { left: `${Math.max(0, Math.min(96, progressPct))}%`, backgroundColor: '#FCD34D' }]} />
              </Pressable>
              <View style={styles.timeRow}>
                <Text style={{ color: '#CBD5E1', fontSize: 12, fontWeight: '700' }}>
                  {formatDuration(snap.positionSeconds)}
                </Text>
                <Text style={{ color: '#94A3B8', fontSize: 11 }}>
                  -{formatDuration(Math.max(0, duration - snap.positionSeconds))}
                </Text>
              </View>

              {/* Main Transport Deck */}
              <View style={styles.transportRow}>
                <Pressable onPress={() => audioPlayerService.toggleShuffle()} style={styles.modeBtn}>
                  <Ionicons name="shuffle" size={22} color={snap.shuffle ? '#FCD34D' : '#94A3B8'} />
                </Pressable>
                <Pressable onPress={() => void audioPlayerService.skipBy(-10)} style={styles.modeBtn}>
                  <Ionicons name="play-back" size={22} color="#F8FAFC" />
                  <Text style={{ color: '#CBD5E1', fontSize: 9, fontWeight: '700' }}>-10s</Text>
                </Pressable>
                <Pressable onPress={() => void audioPlayerService.previousTrack()} style={styles.modeBtn}>
                  <Ionicons name="play-skip-back" size={26} color="#F8FAFC" />
                </Pressable>
                <Pressable
                  onPress={() => audioPlayerService.togglePlayPause()}
                  style={[styles.bigPlayBtn, { backgroundColor: '#F59E0B', width: 68, height: 68, borderRadius: 34 }]}
                >
                  <Ionicons name={snap.isPlaying ? 'pause' : 'play'} size={34} color="#09071B" />
                </Pressable>
                <Pressable onPress={() => void audioPlayerService.nextTrack()} style={styles.modeBtn}>
                  <Ionicons name="play-skip-forward" size={26} color="#F8FAFC" />
                </Pressable>
                <Pressable onPress={() => void audioPlayerService.skipBy(10)} style={styles.modeBtn}>
                  <Ionicons name="play-forward" size={22} color="#F8FAFC" />
                  <Text style={{ color: '#CBD5E1', fontSize: 9, fontWeight: '700' }}>+10s</Text>
                </Pressable>
                <Pressable onPress={() => audioPlayerService.toggleLoopMode()} style={styles.modeBtn}>
                  <Ionicons name="repeat" size={22} color={snap.loopMode !== 'off' ? '#FCD34D' : '#94A3B8'} />
                  {snap.loopMode === 'one' ? (
                    <Text style={{ color: '#FCD34D', fontSize: 9, fontWeight: '900' }}>1</Text>
                  ) : null}
                </Pressable>
              </View>

              {/* KMPlayer Utility Pills (Speed, BG Play, Volume, Floating Popout) */}
              <View style={[styles.quickActionRow, { flexWrap: 'wrap' }]}>
                <Pressable
                  onPress={() => void handleToggleBackgroundPlay()}
                  style={[styles.kmUtilityPill, snap.backgroundAudioEnabled && { borderColor: '#F59E0B', borderWidth: 1 }]}
                >
                  <Ionicons name="headset" size={14} color={snap.backgroundAudioEnabled ? '#FCD34D' : '#94A3B8'} />
                  <Text style={{ color: snap.backgroundAudioEnabled ? '#FDE68A' : '#CBD5E1', fontSize: 11, fontWeight: '800' }}>
                    {snap.backgroundAudioEnabled ? 'BG On' : 'BG Off'}
                  </Text>
                </Pressable>
                <Pressable onPress={cycleSpeed} style={styles.kmUtilityPill}>
                  <Ionicons name="speedometer-outline" size={14} color="#FCD34D" />
                  <Text style={{ color: '#F8FAFC', fontSize: 12, fontWeight: '700' }}>
                    {snap.playbackRate}x Speed
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => audioPlayerService.setVolume(Math.max(0, snap.volume - 0.15))}
                  style={styles.kmUtilityPill}
                >
                  <Ionicons name="volume-low" size={15} color="#F8FAFC" />
                </Pressable>
                <Text style={{ color: '#CBD5E1', fontSize: 12, fontWeight: '700' }}>
                  {Math.round(snap.volume * 100)}%
                </Text>
                <Pressable
                  onPress={() => audioPlayerService.setVolume(Math.min(1, snap.volume + 0.15))}
                  style={styles.kmUtilityPill}
                >
                  <Ionicons name="volume-high" size={15} color="#F8FAFC" />
                </Pressable>
                <Pressable onPress={() => setViewMode('floating')} style={styles.kmUtilityPill}>
                  <Ionicons name="albums-outline" size={14} color="#F8FAFC" />
                  <Text style={{ color: '#F8FAFC', fontSize: 11, fontWeight: '700' }}>Float</Text>
                </Pressable>
              </View>
            </View>
          </SafeAreaView>
        </LinearGradient>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  floatingWrapper: {
    position: 'absolute',
    left: 10,
    right: 10,
    zIndex: 45,
  },
  floatingCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    paddingBottom: 9,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  progressTrack: { height: 3, width: '100%' },
  progressFill: { height: 3 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 8,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.14)',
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
  subBtn: { padding: 5 },
  overlayBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.52)', justifyContent: 'flex-end' },
  overlaySheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  dragHandle: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 99,
    backgroundColor: 'rgba(148,163,184,0.45)',
    marginBottom: 10,
  },
  overlayHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  roundIconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  maximizePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  overlayArtCard: {
    borderRadius: 18,
    paddingVertical: 22,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 6,
  },
  overlayTrackTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', textAlign: 'center', marginTop: 4 },
  seekBarTrack: { height: 6, borderRadius: 99, justifyContent: 'center', position: 'relative' },
  seekBarFill: { height: 6, borderRadius: 99 },
  seekThumb: { position: 'absolute', width: 14, height: 14, borderRadius: 7, top: -4 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  transportRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  modeBtn: { alignItems: 'center', justifyContent: 'center', padding: 6 },
  bigPlayBtn: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  quickActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    gap: 8,
  },
  pillChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
  },
  kmTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  kmGlassBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kmCenterStage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  kmDiscOuter: {
    width: 210,
    height: 210,
    borderRadius: 105,
    padding: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kmDiscInner: {
    width: '100%',
    height: '100%',
    borderRadius: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  visualizerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    height: 46,
    gap: 5,
    marginTop: 18,
  },
  visBar: { width: 6, borderRadius: 4 },
  kmTrackTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', textAlign: 'center', marginTop: 16 },
  kmTrackSub: { color: '#FDE68A', fontSize: 13, fontWeight: '600', textAlign: 'center', marginTop: 4 },
  kmBottomDeck: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  kmUtilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  kmQueueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
});

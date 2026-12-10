import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { activityRepo } from '@/db/repositories/activityRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import type { MusicTrack } from '@/types/models';
import { useAppStore } from '@/stores/useAppStore';
import { getDocumentFileUri, localFileExists } from '@/utils/platformFile';
import { googleDriveApi } from './googleDriveApi';

export type AudioLoopMode = 'off' | 'one' | 'all';

export interface PlayerSnapshot {
  currentTrack: MusicTrack | null;
  queue: MusicTrack[];
  currentIndex: number;
  isPlaying: boolean;
  isBuffering: boolean;
  positionSeconds: number;
  durationSeconds: number;
  volume: number;
  playbackRate: number;
  loopMode: AudioLoopMode;
  shuffle: boolean;
  backgroundAudioEnabled: boolean;
  error: string | null;
}

type PlayerListener = (snapshot: PlayerSnapshot) => void;

class AudioPlayerService {
  private player: AudioPlayer | null = null;
  private webAudio: HTMLAudioElement | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<PlayerListener>();
  private state: PlayerSnapshot = {
    currentTrack: null,
    queue: [],
    currentIndex: -1,
    isPlaying: false,
    isBuffering: false,
    positionSeconds: 0,
    durationSeconds: 0,
    volume: 0.85,
    playbackRate: 1.0,
    loopMode: 'off',
    shuffle: false,
    backgroundAudioEnabled: true,
    error: null,
  };

  subscribe(listener: PlayerListener): () => void {
    this.listeners.add(listener);
    listener({ ...this.state });
    return () => this.listeners.delete(listener);
  }

  private emit(patch?: Partial<PlayerSnapshot>): void {
    if (patch) {
      this.state = { ...this.state, ...patch };
    }
    const copy = { ...this.state };
    this.listeners.forEach((fn) => fn(copy));
  }

  getSnapshot(): PlayerSnapshot {
    return { ...this.state };
  }

  async playTrack(track: MusicTrack, queueList?: MusicTrack[]): Promise<void> {
    const queue =
      queueList && queueList.length > 0
        ? queueList
        : this.state.queue.some((q) => q.id === track.id)
          ? this.state.queue
          : [track];
    const idx = Math.max(0, queue.findIndex((q) => q.id === track.id));
    const settingsBg = useAppStore.getState().settings?.backgroundAudioEnabled;
    const allowBg = settingsBg !== undefined ? settingsBg : this.state.backgroundAudioEnabled;
    this.emit({ queue, currentIndex: idx, backgroundAudioEnabled: allowBg });
    try {
      if (Platform.OS !== 'web') {
        await setAudioModeAsync({
          playsInSilentMode: true,
          shouldPlayInBackground: allowBg,
          interruptionMode: allowBg ? 'doNotMix' : 'mixWithOthers',
        }).catch(() => undefined);
      }

      let sourceUri = track.localPath;
      if (sourceUri && !localFileExists(sourceUri)) {
        sourceUri = null;
      }

      if (!sourceUri && track.cloudFileId) {
        this.emit({ currentTrack: track, isBuffering: true, error: null });
        const ext = track.mimeType.includes('wav')
          ? 'wav'
          : track.mimeType.includes('mp4') || track.mimeType.includes('m4a')
            ? 'm4a'
            : 'mp3';
        const destUri = getDocumentFileUri('music_cache', `${track.id}.${ext}`);
        sourceUri = await googleDriveApi.downloadFileToLocal(track.cloudFileId, destUri);
        await musicRepo.updateTrack(track.id, {
          localPath: sourceUri,
          isDownloaded: track.isDrmProtected ? false : true,
        });
        useAppStore.getState().bumpRevision();
      }

      if (!sourceUri) {
        this.emit({
          currentTrack: track,
          isPlaying: false,
          isBuffering: false,
          error: 'No audio file linked yet — tap "+" to upload an MP3/WAV or import from Google Drive.',
        });
        return;
      }

      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.Audio === 'function') {
        if (this.webAudio) {
          this.webAudio.pause();
          this.webAudio.src = '';
        }
        const audio = new window.Audio(sourceUri);
        audio.volume = this.state.volume;
        audio.playbackRate = this.state.playbackRate;
        audio.onloadedmetadata = () => {
          this.emit({ durationSeconds: audio.duration || track.durationSeconds || 0 });
        };
        audio.ontimeupdate = () => {
          this.emit({
            positionSeconds: audio.currentTime || 0,
            durationSeconds: audio.duration || this.state.durationSeconds,
          });
        };
        audio.onended = () => {
          void this.handleTrackEnded();
        };
        audio.onerror = () => {
          this.emit({
            isPlaying: false,
            isBuffering: false,
            error: 'Browser could not decode this audio format. Try MP3/WAV/M4A.',
          });
        };
        this.webAudio = audio;
        await audio.play();
        this.emit({
          currentTrack: track,
          isPlaying: true,
          isBuffering: false,
          durationSeconds: track.durationSeconds || audio.duration || 0,
          error: null,
        });
      } else {
        if (this.player) {
          this.player.replace({ uri: sourceUri });
        } else {
          this.player = createAudioPlayer({ uri: sourceUri }, { updateInterval: 400, keepAudioSessionActive: true });
        }

        this.player.volume = this.state.volume;
        try {
          this.player.setPlaybackRate(this.state.playbackRate);
        } catch {
          // Playback rate optional on older targets
        }
        try {
          if (this.state.backgroundAudioEnabled) {
            this.player.setActiveForLockScreen(true, {
              title: track.title,
              artist: track.singer || track.albumName || 'Sur Sangrah',
              albumTitle: track.albumName || track.category,
            });
          } else {
            this.player.clearLockScreenControls();
          }
        } catch {
          // Safe guard when lock-screen controls are unsupported
        }
        this.player.play();

        this.startPolling();
        this.emit({
          currentTrack: track,
          isPlaying: true,
          isBuffering: false,
          durationSeconds: track.durationSeconds || this.player.duration || 0,
          error: null,
        });
      }

      await activityRepo
        .log({
          eventType: 'music_play',
          recordId: track.id,
          recordTitle: track.title,
          metadata: { raag: track.raagName, category: track.category },
        })
        .catch(() => undefined);
    } catch (err) {
      this.emit({
        currentTrack: track,
        isPlaying: false,
        isBuffering: false,
        error: err instanceof Error ? err.message : 'Unable to play audio track.',
      });
    }
  }

  pause(): void {
    if (Platform.OS === 'web' && this.webAudio) {
      this.webAudio.pause();
      this.emit({ isPlaying: false });
      return;
    }
    if (this.player && this.state.isPlaying) {
      this.player.pause();
      this.emit({ isPlaying: false });
    }
  }

  async setBackgroundAudioEnabled(enabled: boolean): Promise<void> {
    this.emit({ backgroundAudioEnabled: enabled });
    if (Platform.OS !== 'web') {
      await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: enabled,
        interruptionMode: enabled ? 'doNotMix' : 'mixWithOthers',
      }).catch(() => undefined);
      if (this.player && this.state.currentTrack) {
        try {
          if (enabled) {
            this.player.setActiveForLockScreen(true, {
              title: this.state.currentTrack.title,
              artist: this.state.currentTrack.singer || this.state.currentTrack.albumName || 'Sur Sangrah',
              albumTitle: this.state.currentTrack.albumName || this.state.currentTrack.category,
            });
          } else {
            this.player.clearLockScreenControls();
          }
        } catch {
          // Ignore on unsupported targets
        }
      }
    }
  }

  togglePlayPause(): void {
    if (Platform.OS === 'web' && this.webAudio) {
      if (this.state.isPlaying) {
        this.webAudio.pause();
        this.emit({ isPlaying: false });
      } else {
        void this.webAudio.play().catch((err) => {
          this.emit({ error: err instanceof Error ? err.message : 'Playback blocked by browser.' });
        });
        this.emit({ isPlaying: true });
      }
      return;
    }

    if (!this.player) return;
    if (this.state.isPlaying) {
      this.player.pause();
      this.emit({ isPlaying: false });
    } else {
      this.player.play();
      this.emit({ isPlaying: true });
    }
  }

  async seekTo(seconds: number): Promise<void> {
    const target = Math.max(0, seconds);
    if (Platform.OS === 'web' && this.webAudio) {
      this.webAudio.currentTime = target;
      this.emit({ positionSeconds: target });
      return;
    }
    if (!this.player) return;
    await this.player.seekTo(target);
    this.emit({ positionSeconds: target });
  }

  async skipBy(deltaSeconds: number): Promise<void> {
    const dur = this.state.durationSeconds || 0;
    const rawTarget = this.state.positionSeconds + deltaSeconds;
    const nextPos = Math.max(0, dur > 0 ? Math.min(dur, rawTarget) : rawTarget);
    await this.seekTo(nextPos);
  }

  setPlaybackRate(rate: number): void {
    const clamped = Math.max(0.5, Math.min(2.0, Number(rate.toFixed(2))));
    if (this.webAudio) {
      this.webAudio.playbackRate = clamped;
    }
    if (this.player) {
      try {
        this.player.setPlaybackRate(clamped);
      } catch {
        // Ignore if unsupported
      }
    }
    this.emit({ playbackRate: clamped });
  }

  toggleLoopMode(): AudioLoopMode {
    const order: AudioLoopMode[] = ['off', 'one', 'all'];
    const next = order[(order.indexOf(this.state.loopMode) + 1) % order.length];
    this.emit({ loopMode: next });
    return next;
  }

  toggleShuffle(): boolean {
    const next = !this.state.shuffle;
    this.emit({ shuffle: next });
    return next;
  }

  async nextTrack(): Promise<void> {
    const { queue, currentIndex, shuffle, loopMode } = this.state;
    if (queue.length === 0) return;
    let nextIdx = currentIndex + 1;
    if (shuffle && queue.length > 1) {
      nextIdx = Math.floor(Math.random() * queue.length);
      if (nextIdx === currentIndex) nextIdx = (currentIndex + 1) % queue.length;
    } else if (nextIdx >= queue.length) {
      if (loopMode === 'all' || queue.length > 1) {
        nextIdx = 0;
      } else {
        this.emit({ isPlaying: false, positionSeconds: 0 });
        return;
      }
    }
    await this.playTrack(queue[nextIdx], queue);
  }

  async previousTrack(): Promise<void> {
    const { queue, currentIndex, positionSeconds } = this.state;
    if (positionSeconds > 4 || queue.length <= 1) {
      await this.seekTo(0);
      return;
    }
    const prevIdx = (currentIndex - 1 + queue.length) % queue.length;
    await this.playTrack(queue[prevIdx], queue);
  }

  private async handleTrackEnded(): Promise<void> {
    if (this.state.loopMode === 'one' && this.state.currentTrack) {
      await this.seekTo(0);
      await this.playTrack(this.state.currentTrack, this.state.queue);
      return;
    }
    if (this.state.queue.length > 1 || this.state.loopMode === 'all') {
      await this.nextTrack();
      return;
    }
    this.emit({ isPlaying: false, positionSeconds: 0 });
  }

  setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    if (this.webAudio) {
      this.webAudio.volume = clamped;
    }
    if (this.player) {
      this.player.volume = clamped;
    }
    this.emit({ volume: clamped });
  }

  stop(): void {
    if (this.webAudio) {
      this.webAudio.pause();
      this.webAudio.src = '';
      this.webAudio = null;
    }
    if (this.player) {
      this.player.pause();
      try {
        this.player.clearLockScreenControls();
      } catch {
        // Ignore on unsupported platforms
      }
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.emit({ currentTrack: null, queue: [], currentIndex: -1, isPlaying: false, positionSeconds: 0, durationSeconds: 0, error: null });
  }

  private startPolling(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      if (!this.player) return;
      this.emit({
        isPlaying: this.player.playing,
        isBuffering: this.player.isBuffering,
        positionSeconds: this.player.currentTime || 0,
        durationSeconds: this.player.duration || this.state.durationSeconds,
      });
    }, 450);
  }
}

export const audioPlayerService = new AudioPlayerService();

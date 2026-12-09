import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { activityRepo } from '@/db/repositories/activityRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import type { MusicTrack } from '@/types/models';
import { useAppStore } from '@/stores/useAppStore';
import { getDocumentFileUri, localFileExists } from '@/utils/platformFile';
import { googleDriveApi } from './googleDriveApi';

export interface PlayerSnapshot {
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  isBuffering: boolean;
  positionSeconds: number;
  durationSeconds: number;
  volume: number;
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
    isPlaying: false,
    isBuffering: false,
    positionSeconds: 0,
    durationSeconds: 0,
    volume: 0.85,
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

  async playTrack(track: MusicTrack): Promise<void> {
    try {
      if (Platform.OS !== 'web') {
        await setAudioModeAsync({
          playsInSilentMode: true,
          shouldPlayInBackground: true,
          interruptionMode: 'doNotMix',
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
          this.emit({ isPlaying: false, positionSeconds: 0 });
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
          this.player.setActiveForLockScreen(true, {
            title: track.title,
            artist: track.singer || track.albumName || 'Sur Sangrah',
            albumTitle: track.albumName || track.category,
          });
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
    this.emit({ currentTrack: null, isPlaying: false, positionSeconds: 0, durationSeconds: 0, error: null });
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

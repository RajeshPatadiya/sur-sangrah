import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { activityRepo } from '@/db/repositories/activityRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import type { MusicTrack } from '@/types/models';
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
      await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        interruptionMode: 'doNotMix',
      });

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
      }

      if (!sourceUri) {
        this.emit({
          currentTrack: track,
          isPlaying: false,
          isBuffering: false,
          error: 'Audio file is not cached offline and has no Google Drive file ID.',
        });
        return;
      }

      if (this.player) {
        this.player.replace({ uri: sourceUri });
      } else {
        this.player = createAudioPlayer({ uri: sourceUri }, { updateInterval: 400, keepAudioSessionActive: true });
      }

      this.player.volume = this.state.volume;
      this.player.setActiveForLockScreen(true, {
        title: track.title,
        artist: track.singer || track.albumName || 'Sur Sangrah',
        albumTitle: track.albumName || track.category,
      });
      this.player.play();

      this.startPolling();
      this.emit({
        currentTrack: track,
        isPlaying: true,
        isBuffering: false,
        durationSeconds: track.durationSeconds || this.player.duration || 0,
        error: null,
      });

      await activityRepo.log({
        eventType: 'music_play',
        recordId: track.id,
        recordTitle: track.title,
        metadata: { raag: track.raagName, category: track.category },
      });
    } catch (err) {
      this.emit({
        isPlaying: false,
        isBuffering: false,
        error: err instanceof Error ? err.message : 'Unable to play audio track.',
      });
    }
  }

  togglePlayPause(): void {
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
    if (!this.player) return;
    await this.player.seekTo(Math.max(0, seconds));
    this.emit({ positionSeconds: seconds });
  }

  setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    if (this.player) {
      this.player.volume = clamped;
    }
    this.emit({ volume: clamped });
  }

  stop(): void {
    if (this.player) {
      this.player.pause();
      this.player.clearLockScreenControls();
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.emit({ currentTrack: null, isPlaying: false, positionSeconds: 0, durationSeconds: 0 });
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

import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { getOrCreateWavUri } from '@/utils/platformFile';
import { encodePcm16Wav } from './tanpuraSynth';

export type MetronomeSoundType = 'wooden_tok' | 'tabla_dhin' | 'manjira_bell' | 'digital';
export type TimeSignatureStr = '2/4' | '3/4' | '4/4' | '6/8' | '8/8';

export interface MetronomeConfig {
  bpm: number;
  beatsPerBar: number;
  timeSignature: TimeSignatureStr;
  soundType: MetronomeSoundType;
  accentFirstBeat: boolean;
  volume: number;
  hapticsEnabled: boolean;
}

export function synthesizeMetronomeClickWav(soundType: MetronomeSoundType, accented: boolean): Uint8Array {
  const sampleRate = 22050;
  const durationSec = soundType === 'manjira_bell' ? 0.18 : 0.08;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buf = new Float32Array(numSamples);

  const baseFreq =
    soundType === 'wooden_tok'
      ? accented
        ? 1150
        : 820
      : soundType === 'tabla_dhin'
        ? accented
          ? 240
          : 410
        : soundType === 'manjira_bell'
          ? accented
            ? 2400
            : 1950
          : accented
            ? 1400
            : 950;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const decay =
      soundType === 'manjira_bell'
        ? Math.exp(-t * 22)
        : soundType === 'tabla_dhin'
          ? Math.exp(-t * 36)
          : Math.exp(-t * 58);
    const tone =
      soundType === 'tabla_dhin'
        ? Math.sin(2 * Math.PI * baseFreq * t) + 0.4 * Math.sin(2 * Math.PI * baseFreq * 1.5 * t)
        : soundType === 'manjira_bell'
          ? Math.sin(2 * Math.PI * baseFreq * t) + 0.5 * Math.sin(2 * Math.PI * baseFreq * 2.02 * t)
          : Math.sin(2 * Math.PI * baseFreq * t);
    buf[i] = tone * decay * (accented ? 0.9 : 0.65);
  }

  return encodePcm16Wav(buf, sampleRate);
}

export function computeTapTempoBpm(tapTimestampsMs: number[], minBpm = 30, maxBpm = 260): number | null {
  if (tapTimestampsMs.length < 2) return null;
  const recent = tapTimestampsMs.slice(-6);
  let sumIntervals = 0;
  for (let i = 1; i < recent.length; i++) {
    sumIntervals += recent[i] - recent[i - 1];
  }
  const avgMs = sumIntervals / (recent.length - 1);
  if (avgMs <= 0) return null;
  const bpm = Math.round(60000 / avgMs);
  return Math.max(minBpm, Math.min(maxBpm, bpm));
}

class MetronomeEngine {
  private accentPlayer: AudioPlayer | null = null;
  private normalPlayer: AudioPlayer | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private currentBeat = 0;
  private nextTickTime = 0;
  private listeners = new Set<(beat: number, running: boolean) => void>();
  private loadedSoundType: MetronomeSoundType | null = null;

  private config: MetronomeConfig = {
    bpm: 90,
    beatsPerBar: 4,
    timeSignature: '4/4',
    soundType: 'tabla_dhin',
    accentFirstBeat: true,
    volume: 0.9,
    hapticsEnabled: true,
  };

  subscribe(listener: (beat: number, running: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    this.listeners.forEach((l) => l(this.currentBeat, this.running));
  }

  getConfig(): MetronomeConfig {
    return { ...this.config };
  }

  isRunning(): boolean {
    return this.running;
  }

  private async ensureClickBuffers(soundType: MetronomeSoundType): Promise<void> {
    if (this.loadedSoundType === soundType && this.accentPlayer && this.normalPlayer) {
      return;
    }

    const accentUri = getOrCreateWavUri('metronome_clicks', `click_${soundType}_accent.wav`, () =>
      synthesizeMetronomeClickWav(soundType, true)
    );
    const normalUri = getOrCreateWavUri('metronome_clicks', `click_${soundType}_normal.wav`, () =>
      synthesizeMetronomeClickWav(soundType, false)
    );

    if (this.accentPlayer) {
      this.accentPlayer.replace({ uri: accentUri });
    } else {
      this.accentPlayer = createAudioPlayer({ uri: accentUri }, { keepAudioSessionActive: true });
    }

    if (this.normalPlayer) {
      this.normalPlayer.replace({ uri: normalUri });
    } else {
      this.normalPlayer = createAudioPlayer({ uri: normalUri }, { keepAudioSessionActive: true });
    }

    this.loadedSoundType = soundType;
  }

  async start(config: MetronomeConfig): Promise<void> {
    this.config = { ...config };
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'mixWithOthers',
    });
    await this.ensureClickBuffers(config.soundType);
    if (this.accentPlayer) this.accentPlayer.volume = config.volume;
    if (this.normalPlayer) this.normalPlayer.volume = config.volume;

    this.running = true;
    this.currentBeat = 0;
    this.nextTickTime = Date.now();
    this.scheduleNextTick();
  }

  async updateConfig(patch: Partial<MetronomeConfig>): Promise<void> {
    this.config = { ...this.config, ...patch };
    if (patch.soundType) {
      await this.ensureClickBuffers(patch.soundType);
    }
    if (this.accentPlayer) this.accentPlayer.volume = this.config.volume;
    if (this.normalPlayer) this.normalPlayer.volume = this.config.volume;
  }

  private scheduleNextTick(): void {
    if (!this.running) return;
    this.currentBeat = (this.currentBeat % this.config.beatsPerBar) + 1;
    const isAccent = this.config.accentFirstBeat && this.currentBeat === 1;

    const p = isAccent ? this.accentPlayer : this.normalPlayer;
    if (p) {
      p.seekTo(0).catch(() => undefined);
      p.play();
    }
    if (this.config.hapticsEnabled && isAccent) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    }
    this.emit();

    const intervalMs = Math.max(180, Math.round(60000 / this.config.bpm));
    this.nextTickTime += intervalMs;
    const delay = Math.max(10, this.nextTickTime - Date.now());
    this.timer = setTimeout(() => this.scheduleNextTick(), delay);
  }

  pause(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.emit();
  }

  reset(): void {
    this.pause();
    this.currentBeat = 0;
    this.emit();
  }
}

export const metronomeEngine = new MetronomeEngine();

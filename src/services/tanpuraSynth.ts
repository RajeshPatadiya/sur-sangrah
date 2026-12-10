import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { getOrCreateWavUri } from '@/utils/platformFile';

export interface ChromaticPitchInfo {
  index: number;
  western: string;
  indian: string;
  gujaratiLabel: string;
  baseHzOctave3: number; // C3 = 130.81 .. B3 = 246.94
}

export const CHROMATIC_PITCHES: ChromaticPitchInfo[] = [
  { index: 0, western: 'C', indian: 'Safed 1', gujaratiLabel: 'સફેદ 1', baseHzOctave3: 130.81 },
  { index: 1, western: 'C#', indian: 'Kali 1', gujaratiLabel: 'કાળી 1', baseHzOctave3: 138.59 },
  { index: 2, western: 'D', indian: 'Safed 2', gujaratiLabel: 'સફેદ 2', baseHzOctave3: 146.83 },
  { index: 3, western: 'D#', indian: 'Kali 2', gujaratiLabel: 'કાળી 2', baseHzOctave3: 155.56 },
  { index: 4, western: 'E', indian: 'Safed 3', gujaratiLabel: 'સફેદ 3', baseHzOctave3: 164.81 },
  { index: 5, western: 'F', indian: 'Safed 4', gujaratiLabel: 'સફેદ 4', baseHzOctave3: 174.61 },
  { index: 6, western: 'F#', indian: 'Kali 3', gujaratiLabel: 'કાળી 3', baseHzOctave3: 185.0 },
  { index: 7, western: 'G', indian: 'Safed 5', gujaratiLabel: 'સફેદ 5', baseHzOctave3: 196.0 },
  { index: 8, western: 'G#', indian: 'Kali 4', gujaratiLabel: 'કાળી 4', baseHzOctave3: 207.65 },
  { index: 9, western: 'A', indian: 'Safed 6', gujaratiLabel: 'સફેદ 6', baseHzOctave3: 220.0 },
  { index: 10, western: 'A#', indian: 'Kali 5', gujaratiLabel: 'કાળી 5', baseHzOctave3: 233.08 },
  { index: 11, western: 'B', indian: 'Safed 7', gujaratiLabel: 'સફેદ 7', baseHzOctave3: 246.94 },
];

export type TanpuraPattern = 'Sa-Pa' | 'Sa-Ma' | 'Sa-Ni' | 'Pa-Sa-Sa-Sa';
export type TanpuraTimbre = 'classical_warm' | 'deep_concert' | 'bright_harmonium';

export interface TanpuraConfig {
  saNoteIndex: number; // 0..11
  octave: number; // 2, 3, 4
  fineCents: number; // -50..+50
  pattern: TanpuraPattern;
  timbre: TanpuraTimbre;
  volume: number; // 0..1
}

export function computeSaFrequencyHz(
  saNoteIndex: number,
  octave: number,
  fineCents = 0,
  baseA4Hz = 440
): number {
  const pitch = CHROMATIC_PITCHES[((saNoteIndex % 12) + 12) % 12];
  const octaveFactor = Math.pow(2, octave - 3);
  const centFactor = Math.pow(2, fineCents / 1200);
  const refFactor = baseA4Hz > 300 ? baseA4Hz / 440 : 1;
  return Number((pitch.baseHzOctave3 * octaveFactor * centFactor * refFactor).toFixed(2));
}

export function formatPitchBanner(saNoteIndex: number): string {
  const p = CHROMATIC_PITCHES[((saNoteIndex % 12) + 12) % 12];
  return `Sa = ${p.western} / ${p.gujaratiLabel}`;
}

/**
 * Generates a seamless, loopable 16-bit PCM WAV buffer simulating a 4-string
 * Tanpura cycle with Jawari harmonic overtones and crossfaded loop edges.
 * Pure TypeScript — zero external audio file dependency.
 */
export function synthesizeTanpuraWavBytes(config: TanpuraConfig, sampleRate = 22050, durationSec = 4.0): Uint8Array {
  const numSamples = Math.floor(sampleRate * durationSec);
  const saHz = computeSaFrequencyHz(config.saNoteIndex, config.octave, config.fineCents);

  // Just-intonation ratios for classical Tanpura resonance
  const firstRatio =
    config.pattern === 'Sa-Ma'
      ? 4 / 3
      : config.pattern === 'Sa-Ni'
        ? 15 / 8
        : 3 / 2; // Sa-Pa or Pa-Sa-Sa-Sa

  const stringFreqs =
    config.pattern === 'Pa-Sa-Sa-Sa'
      ? [saHz * (3 / 4), saHz * 2, saHz * 2, saHz] // Mandra Pa, Tar Sa, Tar Sa, Kharaj Sa
      : [saHz * firstRatio, saHz * 2, saHz * 2, saHz];

  const harmonics =
    config.timbre === 'deep_concert'
      ? [1.0, 0.55, 0.35, 0.25, 0.16, 0.1]
      : config.timbre === 'bright_harmonium'
        ? [0.85, 0.7, 0.52, 0.4, 0.28, 0.18, 0.12]
        : [0.9, 0.6, 0.44, 0.32, 0.22, 0.14, 0.08]; // classical_warm

  const floatBuf = new Float32Array(numSamples);
  const pluckInterval = numSamples / 4;

  // Render two cycles into an extended buffer and crossfade ends for zero-click looping
  for (let sIdx = 0; sIdx < 4; sIdx++) {
    const baseFreq = stringFreqs[sIdx];
    const pluckStart = Math.floor(sIdx * pluckInterval);

    for (let i = 0; i < numSamples; i++) {
      // Distance since this string's pluck (wrapping around cycle)
      const delta = (i - pluckStart + numSamples) % numSamples;
      const t = delta / sampleRate;
      const attack = Math.min(1, t / 0.045);
      const decay = Math.exp(-t * 0.55);
      const env = attack * (0.28 + 0.72 * decay);

      let sample = 0;
      for (let h = 0; h < harmonics.length; h++) {
        // Subtle Jawari overtone shimmer
        const jawariPhase = 2 * Math.PI * baseFreq * (h + 1) * (i / sampleRate);
        const shimmer = 1 + 0.06 * Math.sin(2 * Math.PI * 1.2 * t + h);
        sample += harmonics[h] * shimmer * Math.sin(jawariPhase);
      }

      floatBuf[i] += sample * env * 0.11;
    }
  }

  // Normalize & crossfade loop boundary (first/last 400 samples) to eliminate loop clicks
  let maxAbs = 0.001;
  for (let i = 0; i < numSamples; i++) {
    const a = Math.abs(floatBuf[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const norm = 0.85 / maxAbs;
  for (let i = 0; i < numSamples; i++) {
    floatBuf[i] *= norm;
  }

  const fadeLen = Math.min(440, Math.floor(numSamples / 10));
  for (let i = 0; i < fadeLen; i++) {
    const w = i / fadeLen;
    const tailIdx = numSamples - fadeLen + i;
    const blended = floatBuf[i] * w + floatBuf[tailIdx] * (1 - w);
    floatBuf[i] = blended;
    floatBuf[tailIdx] = blended;
  }

  return encodePcm16Wav(floatBuf, sampleRate);
}

export function encodePcm16Wav(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, Math.round(clamped * 32767), true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

class TanpuraEngine {
  private player: AudioPlayer | null = null;
  private isPlayingState = false;
  private currentConfig: TanpuraConfig = {
    saNoteIndex: 0,
    octave: 3,
    fineCents: 0,
    pattern: 'Sa-Pa',
    timbre: 'classical_warm',
    volume: 0.85,
  };

  getConfig(): TanpuraConfig {
    return { ...this.currentConfig };
  }

  isPlaying(): boolean {
    return this.isPlayingState;
  }

  async start(config: TanpuraConfig): Promise<void> {
    this.currentConfig = { ...config };
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'mixWithOthers',
    });

    const key = `${config.saNoteIndex}_${config.octave}_${config.fineCents}_${config.pattern}_${config.timbre}`;
    const wavUri = getOrCreateWavUri('tanpura_synth', `tanpura_${key}.wav`, () =>
      synthesizeTanpuraWavBytes(config)
    );

    if (this.player) {
      this.player.replace({ uri: wavUri });
    } else {
      this.player = createAudioPlayer({ uri: wavUri }, { keepAudioSessionActive: true });
    }
    this.player.loop = true;
    this.player.volume = config.volume;
    this.player.play();
    this.isPlayingState = true;
  }

  setVolume(volume: number): void {
    this.currentConfig.volume = volume;
    if (this.player) {
      this.player.volume = volume;
    }
  }

  stop(): void {
    if (this.player) {
      this.player.pause();
    }
    this.isPlayingState = false;
  }
}

export const tanpuraEngine = new TanpuraEngine();

/**
 * Synthesizes a warm dual-reed Harmonium reference note for a given chromatic pitch
 * and octave so artists can listen and match their vocal/instrument Sur instantly.
 */
export function synthesizeHarmoniumNoteWavBytes(
  noteIndex: number,
  octave = 4,
  durationSec = 1.6,
  sampleRate = 22050,
  baseA4Hz = 440,
  fineCents = 0
): Uint8Array {
  const numSamples = Math.floor(sampleRate * durationSec);
  const baseHz = computeSaFrequencyHz(noteIndex, octave, fineCents, baseA4Hz);
  const detuneRatio = Math.pow(2, 1.8 / 1200); // subtle Indian harmonium double-reed chorus
  const reedFreqs = [baseHz, baseHz * detuneRatio];
  const harmonics = [1.0, 0.72, 0.48, 0.34, 0.2, 0.11];
  const floatBuf = new Float32Array(numSamples);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const attack = Math.min(1, t / 0.035);
    const release = t > durationSec - 0.25 ? Math.max(0, (durationSec - t) / 0.25) : 1;
    const sustain = 0.88 + 0.12 * Math.sin(2 * Math.PI * 3.5 * t);
    const env = attack * release * sustain;

    let sample = 0;
    for (const freq of reedFreqs) {
      for (let h = 0; h < harmonics.length; h++) {
        sample += harmonics[h] * Math.sin(2 * Math.PI * freq * (h + 1) * t);
      }
    }
    floatBuf[i] = sample * env * 0.18;
  }

  let maxAbs = 0.001;
  for (let i = 0; i < numSamples; i++) {
    const a = Math.abs(floatBuf[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const norm = 0.85 / maxAbs;
  for (let i = 0; i < numSamples; i++) {
    floatBuf[i] *= norm;
  }

  return encodePcm16Wav(floatBuf, sampleRate);
}

class HarmoniumReferenceEngine {
  private player: AudioPlayer | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;

  async playNote(
    noteIndex: number,
    octave = 4,
    onEnded?: () => void,
    baseA4Hz = 440,
    fineCents = 0
  ): Promise<void> {
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }

    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: 'mixWithOthers',
    });

    const normalized = ((noteIndex % 12) + 12) % 12;
    const refKey = Math.round(baseA4Hz * 10);
    const centsKey = Math.round(fineCents);
    const wavUri = getOrCreateWavUri(
      'harmonium_ref',
      `harmonium_${normalized}_oct${octave}_ref${refKey}_c${centsKey}.wav`,
      () => synthesizeHarmoniumNoteWavBytes(normalized, octave, 1.6, 22050, baseA4Hz, fineCents)
    );

    if (this.player) {
      this.player.replace({ uri: wavUri });
    } else {
      this.player = createAudioPlayer({ uri: wavUri }, { keepAudioSessionActive: false });
    }
    this.player.loop = false;
    this.player.volume = 0.92;
    this.player.play();

    if (onEnded) {
      this.stopTimer = setTimeout(() => {
        this.stopTimer = null;
        onEnded();
      }, 1650);
    }
  }

  stop(): void {
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    if (this.player) {
      this.player.pause();
    }
  }
}

export const harmoniumReferenceEngine = new HarmoniumReferenceEngine();

import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import { taalKitRepo } from '@/db/repositories/taalKitRepo';
import type { Bhajan, MusicTrack, Raag, TaalKitItem } from '@/types/models';
import { readFileBytesCrossPlatform } from '@/utils/platformFile';
import { secureBackendCredentials } from './storageBackends/secureBackendCredentials';

export interface PitchAnalysisResult {
  frequencyHz: number;
  confidence: number;
  rms: number;
  midi: number;
  noteName: string; // e.g. C#4
  pitchClass: string; // e.g. C#
  centsOff: number;
  harmoniumLabel: string; // e.g. કાળી ૧ (C#)
  swaraRelativeToSa: string; // e.g. સા (Sa)
}

export interface SongAudioFingerprint {
  dominantPitchClass: string;
  harmoniumScale: string;
  averageHz: number;
  estimatedBpm: number;
  bpmConfidence: number;
  layaLabel: 'Vilambit (Slow)' | 'Madhya (Medium)' | 'Drut (Fast)';
  durationSeconds: number;
  energyLevel: 'Calm' | 'Moderate' | 'Vibrant';
  swaraHistogram: Record<string, number>;
  topSwaras: string[];
  candidateRaags: { raag: Raag; score: number; reason: string }[];
  matchedSongs: {
    kind: 'bhajan' | 'music_track' | 'taal_kit_item';
    id: string;
    title: string;
    subtitle: string;
    score: number;
    reasons: string[];
    bhajan?: Bhajan;
    track?: MusicTrack;
    taalKit?: TaalKitItem;
  }[];
  aiTranscript?: string;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const HARMONIUM_LABELS: Record<string, string> = {
  C: 'સફેદ ૧ (C)',
  'C#': 'કાળી ૧ (C#)',
  D: 'સફેદ ૨ (D)',
  'D#': 'કાળી ૨ (D#)',
  E: 'સફેદ ૩ (E)',
  F: 'સફેદ ૪ (F)',
  'F#': 'કાળી ૩ (F#)',
  G: 'સફેદ ૫ (G)',
  'G#': 'કાળી ૪ (G#)',
  A: 'સફેદ ૬ (A)',
  'A#': 'કાળી ૫ (A#)',
  B: 'સફેદ ૭ (B)',
};

const SWARA_OFFSETS: [number, string][] = [
  [0, 'સા (Sa)'],
  [1, 'કોમળ રે (r)'],
  [2, 'શુદ્ધ રે (R)'],
  [3, 'કોમળ ગ (g)'],
  [4, 'શુદ્ધ ગ (G)'],
  [5, 'શુદ્ધ મ (M)'],
  [6, 'તીવ્ર મ (M#)'],
  [7, 'પ (Pa)'],
  [8, 'કોમળ ધ (d)'],
  [9, 'શુદ્ધ ધ (D)'],
  [10, 'કોમળ નિ (n)'],
  [11, 'શુદ્ધ નિ (N)'],
];

const SWARA_TOKENS = ['S', 'r', 'R', 'g', 'G', 'M', 'M#', 'P', 'd', 'D', 'n', 'N'];

export function pitchClassToIndex(pc: string): number {
  const clean = pc.trim().toUpperCase().replace(/[^A-G#B]/g, '');
  const idx = NOTE_NAMES.indexOf(clean);
  if (idx >= 0) return idx;
  if (clean.startsWith('DB')) return 1;
  if (clean.startsWith('EB')) return 3;
  if (clean.startsWith('GB')) return 6;
  if (clean.startsWith('AB')) return 8;
  if (clean.startsWith('BB')) return 10;
  return 0;
}

export function getHarmoniumLabel(pitchClass: string): string {
  return HARMONIUM_LABELS[pitchClass] || HARMONIUM_LABELS.C;
}

export function getRelativeSwara(pitchClass: string, rootSa = 'C'): { guj: string; token: string } {
  const semitone = (pitchClassToIndex(pitchClass) - pitchClassToIndex(rootSa) + 12) % 12;
  return {
    guj: SWARA_OFFSETS[semitone][1],
    token: SWARA_TOKENS[semitone],
  };
}

/**
 * YIN fundamental frequency estimator with CMNDF + parabolic interpolation.
 * Works identically on Web Audio Float32Arrays and offline/synthetic test buffers.
 */
export function detectPitchFromPcm(
  samples: ArrayLike<number>,
  sampleRate: number,
  rootSa = 'C',
  baseA4Hz = 440
): PitchAnalysisResult | null {
  const n = samples.length;
  if (n < 512 || sampleRate <= 0) return null;

  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const v = samples[i];
    sumSq += v * v;
  }
  const rms = Math.sqrt(sumSq / n);
  if (rms < 0.006) return null;

  const halfN = Math.floor(n / 2);
  const minLag = Math.max(16, Math.floor(sampleRate / 1100)); // ~1100 Hz
  const maxLag = Math.min(halfN - 2, Math.floor(sampleRate / 65)); // ~65 Hz
  if (maxLag <= minLag + 4) return null;

  const diff = new Float32Array(maxLag + 1);
  for (let tau = 1; tau <= maxLag; tau++) {
    let acc = 0;
    for (let j = 0; j < halfN; j++) {
      const d = samples[j] - samples[j + tau];
      acc += d * d;
    }
    diff[tau] = acc;
  }

  const cmndf = new Float32Array(maxLag + 1);
  cmndf[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxLag; tau++) {
    runningSum += diff[tau];
    cmndf[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
  }

  const threshold = 0.16;
  let bestTau = -1;
  for (let tau = minLag; tau <= maxLag; tau++) {
    if (cmndf[tau] < threshold) {
      while (tau + 1 <= maxLag && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      bestTau = tau;
      break;
    }
  }

  if (bestTau === -1) {
    let minVal = 1;
    for (let tau = minLag; tau <= maxLag; tau++) {
      if (cmndf[tau] < minVal) {
        minVal = cmndf[tau];
        bestTau = tau;
      }
    }
    if (minVal > 0.38 || bestTau <= 0) return null;
  }

  // Parabolic interpolation around bestTau
  let refinedTau = bestTau;
  if (bestTau > minLag && bestTau < maxLag) {
    const x0 = cmndf[bestTau - 1];
    const x1 = cmndf[bestTau];
    const x2 = cmndf[bestTau + 1];
    const denom = 2 * x1 - x0 - x2;
    if (Math.abs(denom) > 1e-6) {
      refinedTau = bestTau + (x0 - x2) / (2 * denom);
    }
  }

  const frequencyHz = sampleRate / refinedTau;
  if (!Number.isFinite(frequencyHz) || frequencyHz < 60 || frequencyHz > 1200) {
    return null;
  }

  const safeA4 = baseA4Hz > 300 ? baseA4Hz : 440;
  const midiFloat = 69 + 12 * Math.log2(frequencyHz / safeA4);
  const midi = Math.round(midiFloat);
  const centsOff = Math.round((midiFloat - midi) * 100);
  const pitchIdx = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const pitchClass = NOTE_NAMES[pitchIdx];
  const noteName = `${pitchClass}${octave}`;
  const confidence = Math.max(0, Math.min(1, Number((1 - cmndf[bestTau]).toFixed(3))));
  const rel = getRelativeSwara(pitchClass, rootSa);

  return {
    frequencyHz: Number(frequencyHz.toFixed(2)),
    confidence,
    rms: Number(rms.toFixed(4)),
    midi,
    noteName,
    pitchClass,
    centsOff,
    harmoniumLabel: getHarmoniumLabel(pitchClass),
    swaraRelativeToSa: rel.guj,
  };
}

/**
 * Estimates Tempo (BPM) from PCM samples using normalized half-wave rectified energy flux autocorrelation.
 */
export function estimateBpmFromPcm(
  samples: ArrayLike<number>,
  sampleRate: number
): { bpm: number; confidence: number } {
  const hopSec = 0.02; // 50 Hz envelope frame rate
  const hopSamples = Math.max(128, Math.round(sampleRate * hopSec));
  const frameCount = Math.floor(samples.length / hopSamples);
  if (frameCount < 40) {
    return { bpm: 90, confidence: 0.25 };
  }

  const env = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    let e = 0;
    const base = f * hopSamples;
    for (let i = 0; i < hopSamples; i++) {
      e += Math.abs(samples[base + i]);
    }
    env[f] = e / hopSamples;
  }

  const flux = new Float32Array(frameCount);
  for (let f = 1; f < frameCount; f++) {
    flux[f] = Math.max(0, env[f] - env[f - 1]);
  }

  const minBpm = 52;
  const maxBpm = 196;
  const envRate = sampleRate / hopSamples;
  const minLag = Math.max(4, Math.floor((60 * envRate) / maxBpm));
  const maxLag = Math.min(Math.floor(frameCount / 2), Math.ceil((60 * envRate) / minBpm));

  let bestLag = Math.round((60 * envRate) / 90);
  let bestCorr = 0;
  let totalEnergy = 0;
  for (let i = 0; i < frameCount; i++) totalEnergy += flux[i] * flux[i];

  if (totalEnergy > 1e-8) {
    for (let lag = minLag; lag <= maxLag; lag++) {
      let c = 0;
      for (let i = 0; i < frameCount - lag; i++) {
        c += flux[i] * flux[i + lag];
      }
      if (c > bestCorr) {
        bestCorr = c;
        bestLag = lag;
      }
    }
  }

  const rawBpm = (60 * envRate) / Math.max(1, bestLag);
  let normalizedBpm = rawBpm;
  while (normalizedBpm < 60) normalizedBpm *= 2;
  while (normalizedBpm > 180) normalizedBpm /= 2;

  return {
    bpm: Math.round(normalizedBpm),
    confidence: Number(Math.min(1, bestCorr / Math.max(1e-6, totalEnergy)).toFixed(2)),
  };
}

/**
 * Estimates BPM directly from detected beat/onset timestamps (in ms).
 */
export function estimateBpmFromOnsets(onsetTimesMs: number[]): number | null {
  if (onsetTimesMs.length < 3) return null;
  const diffs: number[] = [];
  for (let i = 1; i < onsetTimesMs.length; i++) {
    const dt = onsetTimesMs[i] - onsetTimesMs[i - 1];
    if (dt >= 240 && dt <= 1600) diffs.push(dt);
  }
  if (diffs.length < 2) return null;
  diffs.sort((a, b) => a - b);
  const median = diffs[Math.floor(diffs.length / 2)];
  return Math.round(60000 / median);
}

function classifyLaya(bpm: number): SongAudioFingerprint['layaLabel'] {
  if (bpm < 78) return 'Vilambit (Slow)';
  if (bpm <= 122) return 'Madhya (Medium)';
  return 'Drut (Fast)';
}

function scoreRaagMatch(raag: Raag, swaraTokens: string[], dominantPitchClass: string): { score: number; reason: string } {
  const tokenSet = new Set(swaraTokens);
  const scaleText = `${raag.aaroh} ${raag.avaroh} ${raag.pakad}`;
  let hits = 0;
  for (const tok of tokenSet) {
    if (scaleText.includes(tok)) hits += 1;
  }
  const coverage = tokenSet.size > 0 ? hits / tokenSet.size : 0.4;
  let score = Math.round(coverage * 75);
  const reasons: string[] = [`${hits}/${Math.max(1, tokenSet.size)} active swaras align`];
  if (raag.category === 'Devotional') score += 8;
  if (dominantPitchClass && scaleText.includes('S')) {
    score += 7;
    reasons.push(`Tonic ${getHarmoniumLabel(dominantPitchClass)}`);
  }
  return { score: Math.min(99, score), reason: reasons.join(' • ') };
}

export async function matchAudioSignatureToLibrary(params: {
  dominantPitchClass: string;
  averageHz: number;
  estimatedBpm: number;
  bpmConfidence: number;
  durationSeconds: number;
  swaraHistogram: Record<string, number>;
  transcriptHint?: string;
}): Promise<SongAudioFingerprint> {
  const { dominantPitchClass, averageHz, estimatedBpm, bpmConfidence, durationSeconds, swaraHistogram, transcriptHint } = params;

  const sortedPcs = Object.entries(swaraHistogram)
    .sort((a, b) => b[1] - a[1])
    .map(([pc]) => pc)
    .slice(0, 7);

  const rootSa = sortedPcs[0] || dominantPitchClass || 'C';
  const topSwaraTokens = sortedPcs.map((pc) => getRelativeSwara(pc, rootSa).token);
  const topSwaras = sortedPcs.map((pc) => getRelativeSwara(pc, rootSa).guj);

  const [raags, bhajans, tracks, taalKits] = await Promise.all([
    raagRepo.listRaags(),
    bhajanRepo.list({ limit: 300 }),
    musicRepo.listTracks(),
    taalKitRepo.list(),
  ]);

  const candidateRaags = raags
    .map((raag) => {
      const m = scoreRaagMatch(raag, topSwaraTokens, rootSa);
      return { raag, score: m.score, reason: m.reason };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  const topRaagNames = new Set(candidateRaags.slice(0, 3).map((r) => r.raag.name.toLowerCase()));
  const cleanHint = (transcriptHint || '').trim().toLowerCase();
  const hintWords = cleanHint.split(/\s+/).filter((w) => w.length >= 2);
  const scaleMatchesRoot = (scaleText: string, pc: string): boolean => {
    if (!scaleText || !pc) return false;
    const upper = scaleText.toUpperCase();
    const escaped = pc.replace(/#/g, '#');
    const regex = new RegExp(`(^|[^A-Z])${escaped}(?![#B])`);
    return regex.test(upper) || upper.includes(getHarmoniumLabel(pc).toUpperCase());
  };

  const matchedSongs: SongAudioFingerprint['matchedSongs'] = [];

  for (const b of bhajans) {
    let score = 15;
    const reasons: string[] = [];
    if (scaleMatchesRoot(b.scaleSur, rootSa)) {
      score += 24;
      reasons.push(`Scale ${b.scaleSur || rootSa}`);
    }
    if (b.raagName && topRaagNames.has(b.raagName.toLowerCase())) {
      score += 20;
      reasons.push(`Raag ${b.raagName}`);
    }
    const layaTarget = classifyLaya(estimatedBpm);
    if (b.laya && layaTarget.toLowerCase().includes(b.laya.toLowerCase())) {
      score += 10;
      reasons.push(`${b.laya} laya (${estimatedBpm} BPM)`);
    }
    if (cleanHint.length >= 2) {
      const titleLower = `${b.title} ${b.alternateTitle}`.toLowerCase();
      const hay = `${titleLower} ${b.gujaratiLyrics} ${b.hindiLyrics}`.toLowerCase();
      if (titleLower.includes(cleanHint)) {
        score += 48;
        reasons.push('Title match');
      } else if (hay.includes(cleanHint)) {
        score += 36;
        reasons.push('Phrase match');
      } else {
        const textHits = hintWords.filter((w) => hay.includes(w)).length;
        if (textHits > 0) {
          score += Math.min(35, textHits * 12);
          reasons.push(`Lyric match (${textHits} keywords)`);
        }
      }
    }
    matchedSongs.push({
      kind: 'bhajan',
      id: b.id,
      title: b.title,
      subtitle: `${b.raagName || 'Bhajan'} • ${b.scaleSur || getHarmoniumLabel(rootSa)} • ${b.taal || 'Traditional'}`,
      score: Math.min(99, score),
      reasons: reasons.length > 0 ? reasons : ['Acoustic scale & devotional profile'],
      bhajan: b,
    });
  }

  for (const t of tracks) {
    let score = 15;
    const reasons: string[] = [];
    if (scaleMatchesRoot(t.scaleSur, rootSa)) {
      score += 28;
      reasons.push(`Key ${t.scaleSur}`);
    }
    if (t.raagName && topRaagNames.has(t.raagName.toLowerCase())) {
      score += 20;
      reasons.push(`Raag ${t.raagName}`);
    }
    if (t.tempoBpm && Math.abs(t.tempoBpm - estimatedBpm) <= 14) {
      score += 20;
      reasons.push(`Tempo ~${t.tempoBpm} BPM`);
    }
    if (cleanHint.length >= 2 && `${t.title} ${t.singer}`.toLowerCase().includes(cleanHint)) {
      score += 36;
      reasons.push('Track title match');
    }
    matchedSongs.push({
      kind: 'music_track',
      id: t.id,
      title: t.title,
      subtitle: `${t.singer || t.category} • ${t.scaleSur || 'Any'} • ${t.tempoBpm ? `${t.tempoBpm} BPM` : t.taal || 'Audio'}`,
      score: Math.min(99, score),
      reasons: reasons.length > 0 ? reasons : ['Spectral pitch-class overlap'],
      track: t,
    });
  }

  for (const tk of taalKits) {
    let score = 12;
    const reasons: string[] = [];
    if (tk.tempoBpm && Math.abs(tk.tempoBpm - estimatedBpm) <= 12) {
      score += 36;
      reasons.push(`Tempo ${tk.tempoBpm} BPM`);
    }
    if (scaleMatchesRoot(tk.scaleSur, rootSa)) {
      score += 26;
      reasons.push(`Scale ${tk.scaleSur}`);
    }
    matchedSongs.push({
      kind: 'taal_kit_item',
      id: tk.id,
      title: `${tk.title} (${tk.taalName})`,
      subtitle: `Taal Kit • ${tk.matraCount} Matra • ${tk.scaleSur}`,
      score: Math.min(99, score),
      reasons: reasons.length > 0 ? reasons : ['Rhythmic tempo alignment'],
      taalKit: tk,
    });
  }

  matchedSongs.sort((a, b) => b.score - a.score);

  const layaLabel = classifyLaya(estimatedBpm);
  return {
    dominantPitchClass: rootSa,
    harmoniumScale: getHarmoniumLabel(rootSa),
    averageHz: Number(averageHz.toFixed(1)),
    estimatedBpm,
    bpmConfidence,
    layaLabel,
    durationSeconds: Number(durationSeconds.toFixed(1)),
    energyLevel: estimatedBpm > 124 ? 'Vibrant' : estimatedBpm < 78 ? 'Calm' : 'Moderate',
    swaraHistogram,
    topSwaras,
    candidateRaags,
    matchedSongs: matchedSongs.slice(0, 12),
    aiTranscript: transcriptHint,
  };
}

function tryDecodeWavPcm(bytes: Uint8Array): { samples: Float32Array; sampleRate: number } | null {
  if (bytes.length < 44) return null;
  const header = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (header !== 'RIFF' || wave !== 'WAVE') return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const channels = Math.max(1, view.getUint16(22, true));
  const sampleRate = view.getUint32(24, true) || 44100;
  const bitsPerSample = view.getUint16(34, true) || 16;
  const dataOffset = 44;
  if (bitsPerSample !== 16) return null;

  const frameCount = Math.floor((bytes.length - dataOffset) / (2 * channels));
  const maxFrames = Math.min(frameCount, sampleRate * 20);
  const samples = new Float32Array(maxFrames);
  for (let i = 0; i < maxFrames; i++) {
    samples[i] = view.getInt16(dataOffset + i * 2 * channels, true) / 32768;
  }
  return { samples, sampleRate };
}

/**
 * Analyzes an uploaded audio file (MP3, WAV, M4A, AAC) using Web Audio decodeAudioData on Web
 * or WAV/byte PCM decoding + optional OpenAI Whisper/ChatGPT recognition if user configured an API key.
 */
export async function analyzeUploadedAudioFile(
  fileUri: string,
  fileName?: string
): Promise<SongAudioFingerprint> {
  let samples: Float32Array | null = null;
  let sampleRate = 44100;
  let durationSeconds = 0;

  if (typeof window !== 'undefined') {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      try {
        const bytes = await readFileBytesCrossPlatform(fileUri);
        const copyBuf = new Uint8Array(bytes).buffer;
        const ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(copyBuf);
        sampleRate = decoded.sampleRate;
        durationSeconds = decoded.duration;
        const ch = decoded.getChannelData(0);
        const maxLen = Math.min(ch.length, sampleRate * 25);
        samples = ch.slice(0, maxLen);
        await ctx.close().catch(() => undefined);
      } catch {
        // Fallback below if container unsupported in current browser
      }
    }
  }

  if (!samples) {
    try {
      const bytes = await readFileBytesCrossPlatform(fileUri);
      const wav = tryDecodeWavPcm(bytes);
      if (wav) {
        samples = wav.samples;
        sampleRate = wav.sampleRate;
        durationSeconds = wav.samples.length / wav.sampleRate;
      }
    } catch {
      // Ignore raw byte read failure
    }
  }

  const hist: Record<string, number> = {};
  let sumHz = 0;
  let pitchHits = 0;
  let estimatedBpm = 90;
  let bpmConfidence = 0.3;

  if (samples && samples.length > 2048) {
    const winSize = 2048;
    const step = Math.max(2048, Math.floor(samples.length / 40));
    for (let offset = 0; offset + winSize <= samples.length; offset += step) {
      const res = detectPitchFromPcm(samples.subarray(offset, offset + winSize), sampleRate);
      if (res && res.confidence >= 0.45) {
        hist[res.pitchClass] = (hist[res.pitchClass] || 0) + res.confidence;
        sumHz += res.frequencyHz;
        pitchHits += 1;
      }
    }
    const bpmRes = estimateBpmFromPcm(samples, sampleRate);
    estimatedBpm = bpmRes.bpm;
    bpmConfidence = bpmRes.confidence;
  } else if (fileName) {
    // Graceful filename scale hint fallback when compressed audio codec cannot be decoded on native JS thread
    const noteMatch = fileName.match(/\b([A-G]#?)\b/i);
    if (noteMatch) {
      const pc = noteMatch[1].toUpperCase();
      hist[pc] = 1;
    }
  }

  const dominantPc =
    Object.entries(hist).sort((a, b) => b[1] - a[1])[0]?.[0] || 'C';
  const averageHz = pitchHits > 0 ? sumHz / pitchHits : 261.63;

  // Optional OpenAI Whisper song lyric transcription if user saved API key
  let transcriptHint = fileName ? fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') : undefined;
  const openAiKey = await secureBackendCredentials.getOpenAiApiKey().catch(() => '');
  if (openAiKey && typeof FormData !== 'undefined') {
    try {
      const fd = new FormData();
      if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
        const bytes = await readFileBytesCrossPlatform(fileUri);
        const safeBytes = new Uint8Array(bytes.slice(0, 6 * 1024 * 1024));
        const blob = new Blob([safeBytes], { type: 'audio/mpeg' });
        fd.append('file', blob, fileName || 'clip.mp3');
      } else {
        fd.append('file', {
          uri: fileUri,
          name: fileName || 'clip.mp3',
          type: 'audio/mpeg',
        } as unknown as Blob);
      }
      fd.append('model', 'whisper-1');
      const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${openAiKey}` },
        body: fd,
      });
      if (resp.ok) {
        const json = (await resp.json()) as { text?: string };
        if (json.text && json.text.trim()) {
          transcriptHint = json.text.trim();
        }
      }
    } catch {
      // Keep acoustic match cleanly
    }
  }

  return matchAudioSignatureToLibrary({
    dominantPitchClass: dominantPc,
    averageHz,
    estimatedBpm,
    bpmConfidence,
    durationSeconds,
    swaraHistogram: hist,
    transcriptHint,
  });
}

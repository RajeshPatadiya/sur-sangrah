import { detectPitchFromPcm, pitchClassToIndex } from './audioAiAnalyzer';
import { CHROMATIC_PITCHES } from './tanpuraSynth';

export type HarmoniumTemperament = 'equal_12tet' | 'just_shruti';

export const MIN_TUNER_BASE_HZ = 415;
export const MAX_TUNER_BASE_HZ = 466;
export const TUNER_IN_TUNE_CENTS = 5;

export const TUNER_REFERENCE_PRESETS: { hz: number; label: string; note: string }[] = [
  { hz: 432, label: '432 Hz', note: 'Deep Meditation / Heritage' },
  { hz: 438, label: '438 Hz', note: 'Classic Acoustic Harmonium' },
  { hz: 440, label: '440 Hz', note: 'ISO Standard Concert Pitch' },
  { hz: 442, label: '442 Hz', note: 'Bright Modern Harmonium' },
  { hz: 444, label: '444 Hz', note: 'High Concert Resonance' },
  { hz: 448, label: '448 Hz', note: 'Sharp Stage Projection' },
];

export interface HarmoniumSwaraSpec {
  semitoneOffset: number;
  swaraShort: string;
  swaraLabel: string;
  gujaratiSwara: string;
  justRatio: number;
}

export const HINDUSTANI_SWARA_SPECS: HarmoniumSwaraSpec[] = [
  { semitoneOffset: 0, swaraShort: 'Sa', swaraLabel: 'Shadaj (S)', gujaratiSwara: 'સા', justRatio: 1 },
  { semitoneOffset: 1, swaraShort: 're', swaraLabel: 'Komal Rishabh (r)', gujaratiSwara: 'કોમળ રે', justRatio: 16 / 15 },
  { semitoneOffset: 2, swaraShort: 'Re', swaraLabel: 'Shuddha Rishabh (R)', gujaratiSwara: 'શુદ્ધ રે', justRatio: 9 / 8 },
  { semitoneOffset: 3, swaraShort: 'ga', swaraLabel: 'Komal Gandhar (g)', gujaratiSwara: 'કોમળ ગ', justRatio: 6 / 5 },
  { semitoneOffset: 4, swaraShort: 'Ga', swaraLabel: 'Shuddha Gandhar (G)', gujaratiSwara: 'શુદ્ધ ગ', justRatio: 5 / 4 },
  { semitoneOffset: 5, swaraShort: 'Ma', swaraLabel: 'Shuddha Madhyam (M)', gujaratiSwara: 'શુદ્ધ મ', justRatio: 4 / 3 },
  { semitoneOffset: 6, swaraShort: 'Ma#', swaraLabel: 'Teevra Madhyam (M#)', gujaratiSwara: 'તીવ્ર મ', justRatio: 45 / 32 },
  { semitoneOffset: 7, swaraShort: 'Pa', swaraLabel: 'Pancham (P)', gujaratiSwara: 'પ', justRatio: 3 / 2 },
  { semitoneOffset: 8, swaraShort: 'dha', swaraLabel: 'Komal Dhaivat (d)', gujaratiSwara: 'કોમળ ધ', justRatio: 8 / 5 },
  { semitoneOffset: 9, swaraShort: 'Dha', swaraLabel: 'Shuddha Dhaivat (D)', gujaratiSwara: 'શુદ્ધ ધ', justRatio: 5 / 3 },
  { semitoneOffset: 10, swaraShort: 'ni', swaraLabel: 'Komal Nishad (n)', gujaratiSwara: 'કોમળ નિ', justRatio: 9 / 5 },
  { semitoneOffset: 11, swaraShort: 'Ni', swaraLabel: 'Shuddha Nishad (N)', gujaratiSwara: 'શુદ્ધ નિ', justRatio: 15 / 8 },
];

export interface HarmoniumReedEntry {
  noteIndex: number;
  octave: number;
  westernNote: string;
  indianLabel: string;
  gujaratiLabel: string;
  semitoneFromSa: number;
  swaraShort: string;
  gujaratiSwara: string;
  targetHz: number;
  equalTetHz: number;
  shrutiOffsetCents: number;
  isBlackKey: boolean;
}

export interface HarmoniumTunerReading {
  detectedHz: number;
  targetHz: number;
  centsOff: number;
  status: 'flat' | 'in_tune' | 'sharp';
  midi: number;
  octave: number;
  noteIndex: number;
  westernNote: string;
  noteWithOctave: string;
  indianLabel: string;
  gujaratiLabel: string;
  swaraShort: string;
  swaraLabel: string;
  gujaratiSwara: string;
  confidence: number;
  baseA4Hz: number;
  temperament: HarmoniumTemperament;
}

export function clampBaseFrequencyHz(hz: number): number {
  if (!Number.isFinite(hz)) return 440;
  return Number(Math.max(MIN_TUNER_BASE_HZ, Math.min(MAX_TUNER_BASE_HZ, hz)).toFixed(1));
}

export function computeEqualTemperamentHz(midi: number, baseA4Hz = 440): number {
  const ref = clampBaseFrequencyHz(baseA4Hz);
  return ref * Math.pow(2, (midi - 69) / 12);
}

/**
 * Computes the 12 chromatic reeds for a selected Sa root and octave under either
 * 12-Tone Equal Temperament (standard commercial harmonium) or Just Intonation (Shruti).
 */
export function computeHarmoniumReedTable(
  saNoteIndex: number,
  octave = 4,
  baseA4Hz = 440,
  temperament: HarmoniumTemperament = 'equal_12tet'
): HarmoniumReedEntry[] {
  const refA4 = clampBaseFrequencyHz(baseA4Hz);
  const normSa = ((saNoteIndex % 12) + 12) % 12;
  const saMidi = (octave + 1) * 12 + normSa;
  const saHz = computeEqualTemperamentHz(saMidi, refA4);

  return HINDUSTANI_SWARA_SPECS.map((spec) => {
    const absSemitone = normSa + spec.semitoneOffset;
    const noteIndex = absSemitone % 12;
    const noteOctave = octave + Math.floor(absSemitone / 12);
    const midi = saMidi + spec.semitoneOffset;
    const equalTetHz = computeEqualTemperamentHz(midi, refA4);
    const targetHz = temperament === 'just_shruti' ? saHz * spec.justRatio : equalTetHz;
    const shrutiOffsetCents = Number((1200 * Math.log2(targetHz / equalTetHz)).toFixed(1));
    const pitch = CHROMATIC_PITCHES[noteIndex];

    return {
      noteIndex,
      octave: noteOctave,
      westernNote: pitch.western,
      indianLabel: pitch.indian,
      gujaratiLabel: pitch.gujaratiLabel,
      semitoneFromSa: spec.semitoneOffset,
      swaraShort: spec.swaraShort,
      gujaratiSwara: spec.gujaratiSwara,
      targetHz: Number(targetHz.toFixed(2)),
      equalTetHz: Number(equalTetHz.toFixed(2)),
      shrutiOffsetCents,
      isBlackKey: pitch.western.includes('#'),
    };
  });
}

/**
 * Resolves a detected live pitch frequency against the active base A4 reference frequency
 * and temperament mode (12-TET or Just Shruti anchored to Sa).
 */
export function analyzeFrequencyAgainstHarmonium(
  frequencyHz: number,
  saNoteIndex = 0,
  baseA4Hz = 440,
  temperament: HarmoniumTemperament = 'equal_12tet',
  confidence = 0.9
): HarmoniumTunerReading | null {
  if (!Number.isFinite(frequencyHz) || frequencyHz < 45 || frequencyHz > 1800) {
    return null;
  }

  const refA4 = clampBaseFrequencyHz(baseA4Hz);
  const normSa = ((saNoteIndex % 12) + 12) % 12;
  const midiFloat = 69 + 12 * Math.log2(frequencyHz / refA4);
  const nearestMidi = Math.round(midiFloat);
  const noteIndex = ((nearestMidi % 12) + 12) % 12;
  const octave = Math.floor(nearestMidi / 12) - 1;
  const semitoneOffset = ((noteIndex - normSa) % 12 + 12) % 12;

  const swara = HINDUSTANI_SWARA_SPECS[semitoneOffset];
  const pitch = CHROMATIC_PITCHES[noteIndex];

  // Anchor Sa in this pitch's octave neighborhood for accurate Just Intonation targets
  const saMidiNear = nearestMidi - semitoneOffset;
  const saHzNear = computeEqualTemperamentHz(saMidiNear, refA4);
  const equalTargetHz = computeEqualTemperamentHz(nearestMidi, refA4);
  const targetHz = temperament === 'just_shruti' ? saHzNear * swara.justRatio : equalTargetHz;

  const centsOffRaw = 1200 * Math.log2(frequencyHz / targetHz);
  const centsOff = Math.max(-50, Math.min(50, Math.round(centsOffRaw)));
  const status: HarmoniumTunerReading['status'] =
    Math.abs(centsOff) <= TUNER_IN_TUNE_CENTS
      ? 'in_tune'
      : centsOff < 0
      ? 'flat'
      : 'sharp';

  return {
    detectedHz: Number(frequencyHz.toFixed(2)),
    targetHz: Number(targetHz.toFixed(2)),
    centsOff,
    status,
    midi: nearestMidi,
    octave,
    noteIndex,
    westernNote: pitch.western,
    noteWithOctave: `${pitch.western}${octave}`,
    indianLabel: pitch.indian,
    gujaratiLabel: pitch.gujaratiLabel,
    swaraShort: swara.swaraShort,
    swaraLabel: swara.swaraLabel,
    gujaratiSwara: swara.gujaratiSwara,
    confidence: Number(confidence.toFixed(3)),
    baseA4Hz: refA4,
    temperament,
  };
}

export function detectHarmoniumTunerFromPcm(
  samples: ArrayLike<number>,
  sampleRate: number,
  saNoteIndex = 0,
  baseA4Hz = 440,
  temperament: HarmoniumTemperament = 'equal_12tet'
): HarmoniumTunerReading | null {
  const normSa = ((saNoteIndex % 12) + 12) % 12;
  const saWestern = CHROMATIC_PITCHES[normSa]?.western || 'C';
  const pcmResult = detectPitchFromPcm(samples, sampleRate, saWestern, baseA4Hz);
  if (!pcmResult) return null;
  return analyzeFrequencyAgainstHarmonium(
    pcmResult.frequencyHz,
    normSa,
    baseA4Hz,
    temperament,
    pcmResult.confidence
  );
}

export function saNoteNameToIndex(saNote: string): number {
  return pitchClassToIndex(saNote);
}

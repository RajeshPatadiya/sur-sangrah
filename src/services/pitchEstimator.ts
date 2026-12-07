export interface PitchEstimate {
  frequencyHz: number;
  swaraLabel: string;
  westernNote: string;
  centsOff: number;
  isEstimated: true;
}

const SWARA_NAMES = ['Sa', 'komal Re', 'Re', 'komal Ga', 'Ga', 'Ma', 'Teevra Ma', 'Pa', 'komal Dha', 'Dha', 'komal Ni', 'Ni'];
const WESTERN_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/**
 * Estimates the fundamental frequency of a monophonic vocal PCM frame using
 * normalized autocorrelation, then maps it relative to the user's selected Sa.
 * Note: Intended solely as lightweight practice visual feedback, not studio pitch analysis.
 */
export function estimatePitchRelativeToSa(
  samples: Float32Array,
  sampleRate: number,
  saFreqHz: number
): PitchEstimate | null {
  if (samples.length < 256 || sampleRate <= 0) return null;

  let rms = 0;
  for (let i = 0; i < samples.length; i++) {
    rms += samples[i] * samples[i];
  }
  rms = Math.sqrt(rms / samples.length);
  if (rms < 0.015) return null; // Too quiet

  const minLag = Math.max(16, Math.floor(sampleRate / 900));
  const maxLag = Math.min(samples.length - 1, Math.floor(sampleRate / 65));

  let bestLag = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let normA = 0;
    let normB = 0;
    const len = samples.length - lag;
    for (let i = 0; i < len; i++) {
      sum += samples[i] * samples[i + lag];
      normA += samples[i] * samples[i];
      normB += samples[i + lag] * samples[i + lag];
    }
    const denom = Math.sqrt(normA * normB);
    const corr = denom > 0 ? sum / denom : 0;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  if (bestLag === -1 || bestCorr < 0.55) return null;
  const frequencyHz = sampleRate / bestLag;

  const semitonesFromSa = 12 * Math.log2(frequencyHz / saFreqHz);
  const roundedSemis = Math.round(semitonesFromSa);
  const centsOff = Math.round((semitonesFromSa - roundedSemis) * 100);
  const swaraIdx = ((roundedSemis % 12) + 12) % 12;

  const midi = Math.round(69 + 12 * Math.log2(frequencyHz / 440));
  const westernIdx = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;

  return {
    frequencyHz: Number(frequencyHz.toFixed(1)),
    swaraLabel: SWARA_NAMES[swaraIdx],
    westernNote: `${WESTERN_NAMES[westernIdx]}${octave}`,
    centsOff,
    isEstimated: true,
  };
}

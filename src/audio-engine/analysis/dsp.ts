/**
 * Low-level DSP primitives shared by the analysis engine.
 * Pure TypeScript, no DOM, no React — safe to run inside a Web Worker.
 */

/** Iterative radix-2 FFT. Input length must be a power of two. Returns magnitudes for bins 0..n/2. */
export function fftMagnitudes(frame: Float32Array): Float32Array {
  const n = frame.length;
  const re = new Float32Array(n);
  const im = new Float32Array(n);
  re.set(frame);

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wre = Math.cos(ang);
    const wim = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curre = 1;
      let curim = 0;
      const half = len >> 1;
      for (let k = 0; k < half; k++) {
        const j = i + k + half;
        const vre = re[j] * curre - im[j] * curim;
        const vim = re[j] * curim + im[j] * curre;
        re[j] = re[i + k] - vre;
        im[j] = im[i + k] - vim;
        re[i + k] += vre;
        im[i + k] += vim;
        const tmp = curre * wre - curim * wim;
        curim = curre * wim + curim * wre;
        curre = tmp;
      }
    }
  }

  const mags = new Float32Array(n >> 1);
  for (let i = 0; i < mags.length; i++) {
    mags[i] = Math.hypot(re[i], im[i]);
  }
  return mags;
}

/** Apply a Hann window in place. */
export function applyHannWindow(frame: Float32Array): void {
  const n = frame.length;
  for (let i = 0; i < n; i++) {
    frame[i] *= 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
  }
}

/** 12-bin chroma vector from a magnitude spectrum. */
export function chromaFromMagnitudes(mags: Float32Array, sampleRate: number): Float32Array {
  const chroma = new Float32Array(12);
  const fftSize = mags.length * 2;
  for (let bin = 1; bin < mags.length; bin++) {
    const freq = (bin * sampleRate) / fftSize;
    if (freq < 50 || freq > 5000) continue;
    const midi = Math.round(69 + 12 * Math.log2(freq / 440));
    const pc = ((midi % 12) + 12) % 12;
    chroma[pc] += mags[bin];
  }
  // Normalize to unit sum so loudness doesn't dominate comparisons.
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += chroma[i];
  if (sum > 1e-9) {
    for (let i = 0; i < 12; i++) chroma[i] /= sum;
  }
  return chroma;
}

/** Frequency of the strongest spectral peak inside [minFreq, maxFreq], or null if the frame is too quiet. */
export function dominantFrequency(
  mags: Float32Array,
  sampleRate: number,
  minFreq: number,
  maxFreq: number,
): number | null {
  const fftSize = mags.length * 2;
  const binWidth = sampleRate / fftSize;
  const lo = Math.max(1, Math.floor(minFreq / binWidth));
  const hi = Math.min(mags.length - 1, Math.ceil(maxFreq / binWidth));

  let peakBin = -1;
  let peakMag = 0;
  let total = 0;
  for (let i = lo; i <= hi; i++) {
    total += mags[i];
    if (mags[i] > peakMag) {
      peakMag = mags[i];
      peakBin = i;
    }
  }
  if (peakBin < 0 || total < 1e-6) return null;
  // Ignore peaks that don't stand out from the band's energy.
  if (peakMag < (total / (hi - lo + 1)) * 3) return null;
  return peakBin * binWidth;
}

export function frequencyToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/* ------------------------------------------------------------------ */
/* Pitch detection v2 (v0.2 engine work, branch feature/vocal-range-engine)
/* ------------------------------------------------------------------ */

export interface PitchDetection {
  frequency: number;
  midi: number;
  /** Normalized autocorrelation strength of the chosen peak, 0..1. */
  confidence: number;
}

const MIN_FREQ_HZ = 60;
const MAX_FREQ_HZ = 1000;
const RMS_GATE = 0.01;
/** Peaks below this normalized correlation are not considered pitched at all. */
const MIN_PEAK_CORRELATION = 0.4;
/**
 * Octave handling: among all peaks within this fraction of the strongest
 * peak, choose the LOWEST frequency (longest lag). Rationale: for periodic
 * signals, the true fundamental's subharmonics also produce strong
 * autocorrelation peaks, and naive "highest peak wins" locks onto the
 * octave above when harmonics outweigh the fundamental. Validated against
 * harmonic-rich synthetic signals in tests/pitch-detection.test.ts.
 * Known limitation: if the fundamental is genuinely absent (missing
 * fundamental illusion), the perceived pitch may be an octave above what
 * we report — acceptable for range-finding, documented in ADR-010.
 */
const OCTAVE_TOLERANCE = 0.9;

/**
 * Autocorrelation pitch detection with confidence scoring and octave-error
 * correction. Pure TypeScript; unit-tested against synthetic signals.
 *
 * Returns null for silence or unpitched input. Callers should additionally
 * threshold on `confidence` (see CONFIDENCE_THRESHOLD in pitchAnalysis.ts).
 */
export function detectPitchDetailed(buffer: Float32Array, sampleRate: number): PitchDetection | null {
  const n = buffer.length;

  let rms = 0;
  for (let i = 0; i < n; i++) rms += buffer[i] * buffer[i];
  rms = Math.sqrt(rms / n);
  if (rms < RMS_GATE) return null;

  // Prefix sums of energy so per-lag normalization is O(1).
  const energy = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) energy[i + 1] = energy[i] + buffer[i] * buffer[i];

  const minLag = Math.max(2, Math.floor(sampleRate / MAX_FREQ_HZ));
  const maxLag = Math.min(Math.floor(sampleRate / MIN_FREQ_HZ), n - 2);
  if (maxLag <= minLag) return null;

  const corr = new Float32Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let c = 0;
    const count = n - lag;
    for (let i = 0; i < count; i++) c += buffer[i] * buffer[i + lag];
    const e0 = energy[count] - energy[0];
    const eLag = energy[n] - energy[lag];
    const norm = Math.sqrt(e0 * eLag);
    corr[lag] = norm > 0 ? c / norm : 0;
  }

  // Collect local maxima above the pitched-ness floor.
  let bestCorr = 0;
  const peaks: number[] = [];
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (corr[lag] > corr[lag - 1] && corr[lag] >= corr[lag + 1] && corr[lag] > MIN_PEAK_CORRELATION) {
      peaks.push(lag);
      if (corr[lag] > bestCorr) bestCorr = corr[lag];
    }
  }
  if (peaks.length === 0) return null;

  // Octave correction: among peaks comparable to the strongest, take the
  // longest lag (lowest frequency). See OCTAVE_TOLERANCE note above.
  let chosenLag = peaks[0];
  for (const lag of peaks) {
    if (corr[lag] >= bestCorr * OCTAVE_TOLERANCE && lag > chosenLag) {
      chosenLag = lag;
    }
  }

  // Parabolic interpolation for sub-sample lag accuracy.
  let refinedLag = chosenLag;
  const y0 = corr[chosenLag - 1];
  const y1 = corr[chosenLag];
  const y2 = corr[chosenLag + 1];
  const denom = y0 - 2 * y1 + y2;
  if (Math.abs(denom) > 1e-9) {
    const delta = (0.5 * (y0 - y2)) / denom;
    refinedLag = chosenLag + Math.max(-0.5, Math.min(0.5, delta));
  }

  const frequency = sampleRate / refinedLag;
  return {
    frequency,
    midi: frequencyToMidi(frequency),
    confidence: corr[chosenLag],
  };
}

/**
 * Legacy single-value API, preserved for existing callers
 * (PitchTracker.getCurrentMidi). Now backed by detectPitchDetailed;
 * returns null below the v1 confidence behavior's equivalent floor.
 */
export function detectPitchAutocorrelation(buffer: Float32Array, sampleRate: number): number | null {
  const detection = detectPitchDetailed(buffer, sampleRate);
  if (detection === null || detection.confidence < 0.6) return null;
  return detection.frequency;
}

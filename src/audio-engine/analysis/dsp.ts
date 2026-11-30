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

/**
 * Autocorrelation-based pitch detection on a time-domain buffer.
 * Returns frequency in Hz, or null when the signal is silent or unpitched.
 */
export function detectPitchAutocorrelation(buffer: Float32Array, sampleRate: number): number | null {
  // Silence gate
  let rms = 0;
  for (let i = 0; i < buffer.length; i++) rms += buffer[i] * buffer[i];
  rms = Math.sqrt(rms / buffer.length);
  if (rms < 0.01) return null;

  const minLag = Math.floor(sampleRate / 1000); // 1000 Hz ceiling
  const maxLag = Math.min(Math.floor(sampleRate / 60), buffer.length - 1); // 60 Hz floor

  let bestLag = -1;
  let bestCorr = 0;
  let prevCorr = 1;
  let foundRising = false;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    let norm = 0;
    for (let i = 0; i + lag < buffer.length; i++) {
      corr += buffer[i] * buffer[i + lag];
      norm += buffer[i] * buffer[i];
    }
    const c = norm > 0 ? corr / norm : 0;
    if (c > prevCorr) foundRising = true;
    // Accept the first strong peak after the initial descent.
    if (foundRising && c > 0.6 && c > bestCorr) {
      bestCorr = c;
      bestLag = lag;
    }
    prevCorr = c;
  }

  if (bestLag < 0) return null;
  return sampleRate / bestLag;
}

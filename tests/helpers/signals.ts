/**
 * Synthetic signal generators for pitch-detection tests.
 * All generators return Float32Array PCM at SAMPLE_RATE unless noted.
 */

export const SAMPLE_RATE = 16000;

/** Clean sine wave. */
export function sine(freq: number, seconds = 0.4, sr = SAMPLE_RATE): Float32Array {
  const n = Math.floor(seconds * sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = 0.8 * Math.sin((2 * Math.PI * freq * i) / sr);
  }
  return out;
}

/**
 * Harmonic-rich periodic signal (voice-like).
 * weights[0] = fundamental amplitude, weights[1] = 2nd harmonic, etc.
 * Optional phases (radians) per partial — real voices are not phase-aligned.
 */
export function harmonicRich(
  f0: number,
  weights: number[],
  seconds = 0.4,
  sr = SAMPLE_RATE,
  phases?: number[],
): Float32Array {
  const n = Math.floor(seconds * sr);
  const out = new Float32Array(n);
  const ampSum = weights.reduce((a, b) => a + b, 0) || 1;
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let h = 0; h < weights.length; h++) {
      const phase = phases?.[h] ?? 0;
      v += weights[h] * Math.sin((2 * Math.PI * f0 * (h + 1) * i) / sr + phase);
    }
    out[i] = v / ampSum;
  }
  return out;
}

/** Sine with sinusoidal vibrato. depth in semitones, rate in Hz. */
export function vibrato(centerFreq: number, depthSemis = 0.5, rateHz = 6, seconds = 0.5, sr = SAMPLE_RATE): Float32Array {
  const n = Math.floor(seconds * sr);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const semis = depthSemis * Math.sin(2 * Math.PI * rateHz * t);
    const freq = centerFreq * Math.pow(2, semis / 12);
    phase += (2 * Math.PI * freq) / sr;
    out[i] = 0.8 * Math.sin(phase);
  }
  return out;
}

/** Linear pitch glide from f0 to f1. */
export function glide(f0: number, f1: number, seconds = 1.0, sr = SAMPLE_RATE): Float32Array {
  const n = Math.floor(seconds * sr);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const freq = f0 + (f1 - f0) * (t / seconds);
    phase += (2 * Math.PI * freq) / sr;
    out[i] = 0.8 * Math.sin(phase);
  }
  return out;
}

/** Instantaneous frequency of the glide at time t (for assertions). */
export function glideFreqAt(f0: number, f1: number, seconds: number, t: number): number {
  return f0 + (f1 - f0) * (t / seconds);
}

/** White noise. */
export function whiteNoise(seconds = 0.4, sr = SAMPLE_RATE, seed = 42): Float32Array {
  const n = Math.floor(seconds * sr);
  const out = new Float32Array(n);
  // Deterministic LCG so tests are reproducible.
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    out[i] = ((s / 0xffffffff) * 2 - 1) * 0.5;
  }
  return out;
}

/** Digital silence. */
export function silence(seconds = 0.4, sr = SAMPLE_RATE): Float32Array {
  return new Float32Array(Math.floor(seconds * sr));
}

/** Two steady tones joined: first half at fA, second half at fB. */
export function octaveTransition(fA: number, fB: number, halfSeconds = 0.3, sr = SAMPLE_RATE): Float32Array {
  const half = Math.floor(halfSeconds * sr);
  const out = new Float32Array(half * 2);
  for (let i = 0; i < half; i++) {
    out[i] = 0.8 * Math.sin((2 * Math.PI * fA * i) / sr);
  }
  for (let i = 0; i < half; i++) {
    out[half + i] = 0.8 * Math.sin((2 * Math.PI * fB * i) / sr);
  }
  return out;
}

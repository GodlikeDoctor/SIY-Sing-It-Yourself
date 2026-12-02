/**
 * Pitch detection accuracy and robustness tests.
 * Covers: clean sines, harmonic-rich signals (varied amplitudes/phases,
 * missing fundamentals), vibrato, glides, noise, silence, octave
 * transitions, multiple sample rates, and short voiced/noisy transitions.
 */

import { describe, expect, it } from 'vitest';
import { detectPitchDetailed } from '../src/audio-engine/analysis/dsp';
import {
  SAMPLE_RATE,
  glide,
  glideFreqAt,
  harmonicRich,
  octaveTransition,
  silence,
  sine,
  vibrato,
  whiteNoise,
} from './helpers/signals';

const sr = SAMPLE_RATE;

/** Percent error between detected and expected frequency. */
function freqErrorPct(detected: number, expected: number): number {
  return (Math.abs(detected - expected) / expected) * 100;
}

describe('clean sine waves', () => {
  const cases = [82.4, 110, 164.8, 220, 330, 440, 659.3, 880]; // E2..A5
  for (const freq of cases) {
    it(`detects ${freq} Hz within 1%`, () => {
      const d = detectPitchDetailed(sine(freq), sr);
      expect(d).not.toBeNull();
      expect(freqErrorPct(d!.frequency, freq)).toBeLessThan(1);
      expect(d!.confidence).toBeGreaterThan(0.9);
    });
  }
});

describe('harmonic-rich (voice-like) signals', () => {
  it('finds the fundamental when harmonics outweigh it (110 Hz)', () => {
    // Fundamental weaker than its harmonics — naive peak-picking jumps an octave up.
    const d = detectPitchDetailed(harmonicRich(110, [0.4, 1.0, 0.8, 0.6]), sr);
    expect(d).not.toBeNull();
    expect(freqErrorPct(d!.frequency, 110)).toBeLessThan(1.5);
  });

  it('finds the fundamental with a strong 2nd harmonic (220 Hz)', () => {
    const d = detectPitchDetailed(harmonicRich(220, [0.5, 1.0, 0.7]), sr);
    expect(d).not.toBeNull();
    expect(freqErrorPct(d!.frequency, 220)).toBeLessThan(1.5);
  });

  it('finds the fundamental with strong odd harmonics (165 Hz)', () => {
    const d = detectPitchDetailed(harmonicRich(165, [0.3, 0.9, 1.0, 0.5]), sr);
    expect(d).not.toBeNull();
    expect(freqErrorPct(d!.frequency, 165)).toBeLessThan(1.5);
  });

  it('reports high confidence on harmonic-rich signals', () => {
    const d = detectPitchDetailed(harmonicRich(220, [0.5, 1.0, 0.7]), sr);
    expect(d!.confidence).toBeGreaterThan(0.85);
  });
});

describe('vibrato', () => {
  it('detects the center frequency within 2% (±0.5 st, 6 Hz)', () => {
    const d = detectPitchDetailed(vibrato(330, 0.5, 6), sr);
    expect(d).not.toBeNull();
    expect(freqErrorPct(d!.frequency, 330)).toBeLessThan(2);
  });

  it('keeps confidence above the acceptance threshold', () => {
    const d = detectPitchDetailed(vibrato(330, 0.5, 6), sr);
    expect(d!.confidence).toBeGreaterThan(0.6);
  });
});

describe('pitch glides', () => {
  const F0 = 220;
  const F1 = 330;
  const SECONDS = 1.0;
  const WINDOW = 4096;

  it('tracks an ascending glide: early window near f0', () => {
    const signal = glide(F0, F1, SECONDS, sr);
    const early = signal.subarray(0, WINDOW);
    const expected = glideFreqAt(F0, F1, SECONDS, WINDOW / 2 / sr);
    const d = detectPitchDetailed(Float32Array.from(early), sr);
    expect(d).not.toBeNull();
    expect(freqErrorPct(d!.frequency, expected)).toBeLessThan(4);
  });

  it('tracks an ascending glide: late window near f1', () => {
    const signal = glide(F0, F1, SECONDS, sr);
    const lateStart = signal.length - WINDOW;
    const late = signal.subarray(lateStart);
    const expected = glideFreqAt(F0, F1, SECONDS, (lateStart + WINDOW / 2) / sr);
    const d = detectPitchDetailed(Float32Array.from(late), sr);
    expect(d).not.toBeNull();
    expect(freqErrorPct(d!.frequency, expected)).toBeLessThan(4);
  });
});

describe('unpitched input', () => {
  it('rejects white noise (null or low confidence)', () => {
    const d = detectPitchDetailed(whiteNoise(), sr);
    if (d !== null) {
      expect(d.confidence).toBeLessThan(0.6);
    }
  });

  it('rejects silence', () => {
    expect(detectPitchDetailed(silence(), sr)).toBeNull();
  });
});

describe('octave handling', () => {
  it('does not force the lower octave when the true pitch jumps up', () => {
    const signal = octaveTransition(220, 440, 0.3, sr);

    const first = detectPitchDetailed(Float32Array.from(signal.subarray(0, 4096)), sr);
    expect(freqErrorPct(first!.frequency, 220)).toBeLessThan(1.5);

    const second = detectPitchDetailed(
      Float32Array.from(signal.subarray(signal.length - 4096)),
      sr,
    );
    expect(freqErrorPct(second!.frequency, 440)).toBeLessThan(1.5);
  });

  it('does not pick a subharmonic for a pure sine (no false octave-down)', () => {
    // Multiples of the true period correlate ~equally for a sine; the
    // detector must pick the true period, not double/triple it.
    const d = detectPitchDetailed(sine(440), sr);
    expect(freqErrorPct(d!.frequency, 440)).toBeLessThan(1);
  });
});

describe('harmonic combinations with varied amplitudes and phases', () => {
  // Real vocal folds don't produce phase-aligned partials; the detector must
  // be insensitive to per-partial phase and to wildly uneven amplitudes.
  const cases: Array<[number, number[], number[]]> = [
    // [f0, amplitudes, phases]
    [110, [1.0, 0.3, 0.9, 0.2, 0.7], [0, 0.7, 1.9, 3.1, 0.4]],
    [196, [0.2, 1.0, 0.4, 0.8], [1.2, 0, 2.6, 0.9]],
    [261.6, [0.6, 0.1, 1.0, 0.5, 0.3], [0.3, 2.1, 0, 1.4, 2.9]],
    [98, [0.9, 0.85, 0.1, 0.6], [2.8, 0.5, 1.1, 0]],
  ];
  for (const [f0, amps, phases] of cases) {
    it(`finds ${f0} Hz with uneven amplitudes and shifted phases`, () => {
      const d = detectPitchDetailed(harmonicRich(f0, amps, 0.5, sr, phases), sr);
      expect(d).not.toBeNull();
      expect(freqErrorPct(d!.frequency, f0)).toBeLessThan(2);
      expect(d!.confidence).toBeGreaterThan(0.6);
    });
  }
});

describe('missing-fundamental variations', () => {
  // Autocorrelation responds to waveform periodicity, so a missing or barely
  // present fundamental should still resolve — these tests pin that behavior.
  it('resolves f0 when the fundamental is entirely absent (110 Hz)', () => {
    const d = detectPitchDetailed(harmonicRich(110, [0, 1.0, 0.8, 0.6]), sr);
    expect(freqErrorPct(d!.frequency, 110)).toBeLessThan(1.5);
  });

  it('resolves f0 when the fundamental is barely present (220 Hz, 5%)', () => {
    const d = detectPitchDetailed(harmonicRich(220, [0.05, 1.0, 0.7]), sr);
    expect(freqErrorPct(d!.frequency, 220)).toBeLessThan(1.5);
  });

  it('resolves f0 with absent fundamental plus shifted phases (165 Hz)', () => {
    const d = detectPitchDetailed(
      harmonicRich(165, [0, 0.9, 1.0, 0.5], 0.5, sr, [0, 1.3, 0.4, 2.2]),
      sr,
    );
    expect(freqErrorPct(d!.frequency, 165)).toBeLessThan(2);
  });
});

describe('other sample rates (44.1 kHz, 48 kHz)', () => {
  // Phones commonly deliver 44.1/48 kHz; the tests above use 16 kHz.
  const rates = [44100, 48000];
  for (const rate of rates) {
    it(`detects a clean sine at ${rate} Hz`, () => {
      const d = detectPitchDetailed(sine(220, 0.4, rate), rate);
      expect(d).not.toBeNull();
      expect(freqErrorPct(d!.frequency, 220)).toBeLessThan(1);
    });

    it(`detects a harmonic-rich signal at ${rate} Hz`, () => {
      const d = detectPitchDetailed(harmonicRich(146.8, [0.4, 1.0, 0.8], 0.4, rate), rate);
      expect(d).not.toBeNull();
      expect(freqErrorPct(d!.frequency, 146.8)).toBeLessThan(1.5);
    });

    it(`rejects silence at ${rate} Hz`, () => {
      expect(detectPitchDetailed(silence(0.4, rate), rate)).toBeNull();
    });
  }
});

describe('short voiced/noisy transitions', () => {
  // Consonants and breaths fragment real singing: short voiced windows sit
  // between noisy ones. Frame-level behavior must hold: voiced frames
  // resolve, noisy frames fall below the acceptance threshold.
  it('resolves a short voiced window (100 ms)', () => {
    const voiced = sine(196, 0.1); // 100 ms of G3
    const d = detectPitchDetailed(voiced, sr);
    expect(d).not.toBeNull();
    expect(freqErrorPct(d!.frequency, 196)).toBeLessThan(2);
  });

  it('flags a noise-only window between voiced segments as unreliable', () => {
    const d = detectPitchDetailed(whiteNoise(0.1), sr);
    if (d !== null) {
      expect(d.confidence).toBeLessThan(0.6);
    }
  });

  it('resolves a voiced window with a low-level noise floor (SNR ~12 dB)', () => {
    const tone = sine(220, 0.2);
    const noise = whiteNoise(0.2);
    const mix = new Float32Array(tone.length);
    for (let i = 0; i < mix.length; i++) mix[i] = tone[i] + noise[i] * 0.25;
    const d = detectPitchDetailed(mix, sr);
    expect(d).not.toBeNull();
    expect(freqErrorPct(d!.frequency, 220)).toBeLessThan(2);
    expect(d!.confidence).toBeGreaterThan(0.6);
  });
});

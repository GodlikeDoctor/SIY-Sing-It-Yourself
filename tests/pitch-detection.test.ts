/**
 * Pitch detection accuracy and robustness tests.
 * Covers: clean sines, harmonic-rich signals, vibrato, glides, noise,
 * silence, and octave transitions — per the v0.2 test requirements.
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
    const half = signal.length / 2;

    const first = detectPitchDetailed(Float32Array.from(signal.subarray(0, 4096)), sr);
    expect(freqErrorPct(first!.frequency, 220)).toBeLessThan(1.5);

    const second = detectPitchDetailed(
      Float32Array.from(signal.subarray(signal.length - 4096)),
      sr,
    );
    expect(freqErrorPct(second!.frequency, 440)).toBeLessThan(1.5);
    void half;
  });

  it('does not pick a subharmonic for a pure sine (no false octave-down)', () => {
    // Multiples of the true period correlate ~equally for a sine; the
    // detector must pick the true period, not double/triple it.
    const d = detectPitchDetailed(sine(440), sr);
    expect(freqErrorPct(d!.frequency, 440)).toBeLessThan(1);
  });
});

/**
 * Range analysis tests: confidence filtering, median smoothing,
 * percentile boundaries, and sufficiency gating.
 */

import { describe, expect, it } from 'vitest';
import {
  CONFIDENCE_THRESHOLD,
  MIN_USABLE_SAMPLES,
  analyzePitchSamples,
  type PitchSample,
} from '../src/audio-engine/analysis/pitchAnalysis';

/** Build a sample list from midi values at uniform confidence. */
function samples(midis: Array<number | null>, confidence = 0.9): PitchSample[] {
  return midis.map((midi, i) => ({ time: i * 0.05, midi, confidence }));
}

describe('analyzePitchSamples', () => {
  it('reports a tight range for a steady note', () => {
    const result = analyzePitchSamples(samples(Array(50).fill(50)));
    expect(result.sufficient).toBe(true);
    expect(result.low).toBeCloseTo(50, 0);
    expect(result.high).toBeCloseTo(50, 0);
  });

  it('ignores isolated outliers (octave-flip frames)', () => {
    const midis = Array(48).fill(50);
    midis[10] = 62; // one-frame jump up an octave
    midis[30] = 38; // one-frame drop an octave
    const result = analyzePitchSamples(samples(midis));
    expect(result.low).toBeCloseTo(50, 0);
    expect(result.high).toBeCloseTo(50, 0);
  });

  it('filters out low-confidence samples', () => {
    const good = samples(Array(20).fill(55), 0.9);
    const bad = samples(Array(20).fill(70), 0.2); // below threshold
    const result = analyzePitchSamples([...good, ...bad]);
    expect(result.usableSamples).toBe(20);
    expect(result.low).toBeCloseTo(55, 0);
    expect(result.high).toBeCloseTo(55, 0);
  });

  it('flags insufficient data instead of guessing', () => {
    const result = analyzePitchSamples(samples(Array(MIN_USABLE_SAMPLES - 1).fill(50)));
    expect(result.sufficient).toBe(false);
    expect(result.low).toBeNull();
    expect(result.high).toBeNull();
  });

  it('flags a fully unpitched capture as insufficient', () => {
    const result = analyzePitchSamples(samples(Array(50).fill(null)));
    expect(result.sufficient).toBe(false);
  });

  it('percentile boundaries beat raw extremes', () => {
    // 40..60 spread plus two wild outliers that percentiles must exclude.
    const midis: number[] = [];
    for (let i = 0; i < 96; i++) midis.push(40 + (i % 21));
    midis.push(30, 90, 25, 95);
    const result = analyzePitchSamples(samples(midis));
    expect(result.sufficient).toBe(true);
    expect(result.low!).toBeGreaterThan(30);
    expect(result.high!).toBeLessThan(90);
  });

  it('uses the documented confidence threshold by default', () => {
    expect(CONFIDENCE_THRESHOLD).toBe(0.6);
  });
});

/**
 * Range analysis tests: confidence filtering, median smoothing,
 * percentile boundaries, and sufficiency gating.
 */

import { describe, expect, it } from 'vitest';
import {
  CONFIDENCE_THRESHOLD,
  MIN_USABLE_SAMPLES,
  analyzePitchSamples,
  medianFilterGapAware,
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

describe('temporal gap handling (regression)', () => {
  it('does not smooth across a silence gap between two phrases', () => {
    // 15 samples at MIDI 50, a run of 4 at MIDI 60 (a real slide into the
    // phrase ending), 10 nulls of silence, then 15 more at 50. If nulls were
    // deleted before filtering, the 60-run would sit mid-sequence and the
    // window would erase most of it; with gap-aware filtering all four 60s
    // survive and the high boundary must reach 60.
    const midis: Array<number | null> = [
      ...Array(15).fill(50),
      ...Array(4).fill(60),
      ...Array(10).fill(null),
      ...Array(15).fill(50),
    ];
    const result = analyzePitchSamples(samples(midis));
    expect(result.sufficient).toBe(true);
    expect(result.low).toBeCloseTo(50, 0);
    expect(result.high).toBeCloseTo(60, 0);
  });

  it('keeps separated vocal phrases at their own pitches', () => {
    // Low phrase, long silence, high phrase: boundaries come from the two
    // phrases, with no smeared intermediate values from cross-gap smoothing.
    const midis: Array<number | null> = [
      ...Array(20).fill(48),
      ...Array(30).fill(null),
      ...Array(20).fill(62),
    ];
    const result = analyzePitchSamples(samples(midis));
    expect(result.sufficient).toBe(true);
    expect(result.low).toBeCloseTo(48, 0);
    expect(result.high).toBeCloseTo(62, 0);
  });

  it('treats low-confidence samples as gaps, not as deleted frames', () => {
    // Same phrase-tail pattern, but the separator is low-confidence audio
    // (breath/noise) instead of nulls — it must break the window identically.
    const phrase = (midi: number, n: number) => samples(Array(n).fill(midi), 0.9);
    const breath = samples(Array(10).fill(70), 0.2); // below threshold
    const tail = samples(Array(4).fill(60), 0.9);
    const seq = [...phrase(50, 15), ...tail, ...breath, ...phrase(50, 15)];
    const result = analyzePitchSamples(seq);
    expect(result.high).toBeCloseTo(60, 0);
  });

  it('gap-aware median leaves nulls null and never crosses them', () => {
    const out = medianFilterGapAware([50, 50, null, 60, 60, null, 50]);
    expect(out[2]).toBeNull();
    expect(out[5]).toBeNull();
    // The 60-run is only reachable through nulls; it must not be pulled
    // toward 50 by the surrounding samples.
    expect(out[3]).toBe(60);
    expect(out[4]).toBe(60);
  });

  it('a gap of one null terminates the neighborhood (no cross-phrase pull)', () => {
    // Regression: an earlier version SKIPPED nulls and kept collecting on
    // the far side. Here the 50 at index 2 sits one position left of a
    // single-null gap, with a 60-phrase on the right. If the window skipped
    // the null, it would collect [50, 50, 60, 60, 60] and report 60 — a
    // pitch the left phrase never sang, pulled across a one-sample gap.
    // With nulls terminating expansion the window is [50, 50, 60] → 50.
    const out = medianFilterGapAware([50, 50, 60, null, 60, 60]);
    expect(out[2]).toBe(50);
    // Symmetric check from the right side of the same gap: the 60s must
    // not be pulled down by the 50s on the left.
    expect(out[4]).toBe(60);
    expect(out[5]).toBe(60);
  });
});


describe('vocal glides (guided-exercise shape)', () => {
  /** A slow linear glide sampled every 50 ms for 5 s, as sung in the UI. */
  function glide(from: number, to: number, n = 100, confidence = 0.85): PitchSample[] {
    return Array.from({ length: n }, (_, i) => ({
      time: i * 0.05,
      midi: from + ((to - from) * i) / (n - 1),
      confidence,
    }));
  }

  it('an ascending low-register glide yields conservative boundaries inside the sung range', () => {
    // 45 → 55 over 5 s. The median filter sees a smooth ramp (window median
    // of a monotone run is the middle value), and the 10/90 percentiles sit
    // ~1 semitone INSIDE the endpoints — glide boundaries must be
    // conservative, never wider than what was actually sung.
    const result = analyzePitchSamples(glide(45, 55));
    expect(result.sufficient).toBe(true);
    expect(result.low).toBeCloseTo(46, 0);
    expect(result.high).toBeCloseTo(54, 0);
    expect(result.low!).toBeGreaterThan(45);
    expect(result.high!).toBeLessThan(55);
  });

  it('a descending high-register glide yields the same conservative boundaries', () => {
    // 65 → 55: same pitch distribution, visited in reverse — the analysis
    // must not care about direction.
    const result = analyzePitchSamples(glide(65, 55));
    expect(result.sufficient).toBe(true);
    expect(result.low).toBeCloseTo(56, 0);
    expect(result.high).toBeCloseTo(64, 0);
  });

  it('a breathy dip mid-glide becomes a gap, not a boundary or a smear', () => {
    // Six low-confidence frames in the middle of the glide (a breath or a
    // voice crack). They must terminate smoothing neighborhoods without
    // pulling the two halves toward each other, and the boundaries must
    // stay anchored at the glide ends.
    const seq = glide(45, 55);
    for (let i = 47; i < 53; i++) seq[i] = { ...seq[i], confidence: 0.2 };
    const result = analyzePitchSamples(seq);
    expect(result.sufficient).toBe(true);
    expect(result.low).toBeCloseTo(46, 0);
    expect(result.high).toBeCloseTo(54, 0);
  });

  it('a glide with vibrato still lands inside the sung range', () => {
    // ±0.4 semitone wobble on top of the ramp — realistic for an untrained
    // singer. Median filtering absorbs the wobble; boundaries stay sane.
    const wobbly = glide(45, 55).map((s, i) => ({
      ...s,
      midi: s.midi! + 0.4 * Math.sin(i * 0.9),
    }));
    const result = analyzePitchSamples(wobbly);
    expect(result.sufficient).toBe(true);
    expect(result.low!).toBeGreaterThanOrEqual(45);
    expect(result.high!).toBeLessThanOrEqual(55);
    expect(result.high! - result.low!).toBeGreaterThan(6); // range, not one note
  });

  it('a squeak at the glide peak does not extend the high boundary', () => {
    const seq = glide(45, 55);
    seq[96] = { time: seq[96].time, midi: 72, confidence: 0.9 }; // one squeak
    const result = analyzePitchSamples(seq);
    expect(result.high).toBeCloseTo(54, 0);
  });
});

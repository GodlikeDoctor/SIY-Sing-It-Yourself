/**
 * Range analysis for captured vocal samples.
 *
 * Turns a raw capture (timed pitch samples with confidence scores) into a
 * robust low/high boundary estimate:
 *
 * 1. Mark samples below the confidence floor as unvoiced (CONFIDENCE_THRESHOLD).
 * 2. Median-filter the sequence GAP-AWARE: null/unvoiced samples terminate
 *    the smoothing window instead of being deleted, so temporally distant
 *    samples never become adjacent (kills single-frame octave flips without
 *    smearing separate phrases together).
 * 3. Take percentiles, not extremes — one grunt or squeak must not move
 *    the boundary (PERCENTILE_LOW / PERCENTILE_HIGH).
 * 4. Require a minimum number of usable samples, or report unusable.
 *
 * Pure TypeScript, no DOM — unit-tested with synthetic sample sequences.
 */

export interface PitchSample {
  /** Seconds since capture start. */
  time: number;
  /** MIDI note number, or null when no pitch was detected. */
  midi: number | null;
  /** 0..1 correlation strength from detectPitchDetailed. */
  confidence: number;
}

export interface RangeAnalysis {
  /** Estimated boundary notes (MIDI), or null when data is insufficient. */
  low: number | null;
  high: number | null;
  median: number | null;
  totalSamples: number;
  usableSamples: number;
  /** True when enough confident samples were captured to trust the result. */
  sufficient: boolean;
}

/**
 * Confidence floor for accepting a sample. Chosen from synthetic-signal
 * testing (tests/pitch-detection.test.ts): clean and harmonic-rich voices
 * score 0.9+, vibrato/glides stay above 0.7, while noise and ambiguous
 * frames fall below 0.6. Documented in ADR-010.
 */
export const CONFIDENCE_THRESHOLD = 0.6;

/** Minimum confident samples (~0.75s of a 5s exercise at 50ms intervals). */
export const MIN_USABLE_SAMPLES = 15;

/** Percentiles for boundaries — extremes are outlier bait. */
export const PERCENTILE_LOW = 10;
export const PERCENTILE_HIGH = 90;

function percentile(sorted: number[], p: number): number {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

/**
 * Gap-aware sliding median (window 5) to remove isolated single-frame jumps.
 *
 * Null (unvoiced / low-confidence) samples are NOT deleted before filtering.
 * Deleting them would make samples that are seconds apart suddenly adjacent,
 * and the window would smooth across phrase boundaries — e.g. the tail of a
 * low phrase and the head of a high phrase would pull each other toward a
 * pitch nobody sang. Instead, nulls hold their position: window expansion
 * STOPS at the first null in each direction (nulls genuinely terminate the
 * smoothing neighborhood — they are never skipped over), and nulls receive
 * no smoothed value themselves. Samples on opposite sides of a gap can
 * therefore never influence each other's median, no matter how short the
 * gap is.
 */
export function medianFilterGapAware(
  values: Array<number | null>,
  windowSize = 5,
): Array<number | null> {
  const half = Math.floor(windowSize / 2);
  return values.map((v, i) => {
    if (v === null) return null;
    const window: number[] = [v];
    // Expand left, stopping at the nearest null (or the sequence edge).
    for (let j = i - 1; j >= Math.max(0, i - half); j--) {
      const u = values[j];
      if (u === null) break;
      window.push(u);
    }
    // Expand right, stopping at the nearest null (or the sequence edge).
    for (let j = i + 1; j <= Math.min(values.length - 1, i + half); j++) {
      const u = values[j];
      if (u === null) break;
      window.push(u);
    }
    window.sort((a, b) => a - b);
    return window[Math.floor(window.length / 2)];
  });
}

export function analyzePitchSamples(
  samples: PitchSample[],
  confidenceThreshold = CONFIDENCE_THRESHOLD,
): RangeAnalysis {
  // Positions are preserved: unvoiced or low-confidence samples become null
  // (gap markers), never removed — see medianFilterGapAware for why.
  const voiced = samples.map((s) =>
    s.midi !== null && s.confidence >= confidenceThreshold ? s.midi : null,
  );
  const usableSamples = voiced.filter((v) => v !== null).length;

  const result: RangeAnalysis = {
    low: null,
    high: null,
    median: null,
    totalSamples: samples.length,
    usableSamples,
    sufficient: false,
  };

  if (usableSamples < MIN_USABLE_SAMPLES) return result;

  const smoothed = medianFilterGapAware(voiced)
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  result.low = Math.round(percentile(smoothed, PERCENTILE_LOW) * 10) / 10;
  result.high = Math.round(percentile(smoothed, PERCENTILE_HIGH) * 10) / 10;
  result.median = Math.round(percentile(smoothed, 50) * 10) / 10;
  result.sufficient = true;
  return result;
}

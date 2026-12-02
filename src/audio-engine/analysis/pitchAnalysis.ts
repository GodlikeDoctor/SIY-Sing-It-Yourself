/**
 * Range analysis for captured vocal samples.
 *
 * Turns a raw capture (timed pitch samples with confidence scores) into a
 * robust low/high boundary estimate:
 *
 * 1. Filter to confident detections only (CONFIDENCE_THRESHOLD).
 * 2. Median-filter the sequence (kills single-frame octave flips).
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

/** Sliding median (window 5) to remove isolated single-frame jumps. */
function medianFilter(values: number[], windowSize = 5): number[] {
  const half = Math.floor(windowSize / 2);
  return values.map((_, i) => {
    const window: number[] = [];
    for (let j = Math.max(0, i - half); j <= Math.min(values.length - 1, i + half); j++) {
      window.push(values[j]);
    }
    window.sort((a, b) => a - b);
    return window[Math.floor(window.length / 2)];
  });
}

export function analyzePitchSamples(
  samples: PitchSample[],
  confidenceThreshold = CONFIDENCE_THRESHOLD,
): RangeAnalysis {
  const confident = samples
    .filter((s) => s.midi !== null && s.confidence >= confidenceThreshold)
    .map((s) => s.midi as number);

  const result: RangeAnalysis = {
    low: null,
    high: null,
    median: null,
    totalSamples: samples.length,
    usableSamples: confident.length,
    sufficient: false,
  };

  if (confident.length < MIN_USABLE_SAMPLES) return result;

  const smoothed = medianFilter(confident).sort((a, b) => a - b);
  result.low = Math.round(percentile(smoothed, PERCENTILE_LOW) * 10) / 10;
  result.high = Math.round(percentile(smoothed, PERCENTILE_HIGH) * 10) / 10;
  result.median = Math.round(percentile(smoothed, 50) * 10) / 10;
  result.sufficient = true;
  return result;
}

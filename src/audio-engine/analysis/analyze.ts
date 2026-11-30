/**
 * Core song analysis: key, BPM, chords, and an approximate melody track.
 *
 * Runs on raw mono PCM so it can execute inside a Web Worker.
 * Pure TypeScript — no DOM, no React (ADR-004).
 *
 * Honesty note (ADR-008): these are classic heuristic DSP methods
 * (chroma + Krumhansl-Schmuckler key profiles, spectral-flux BPM,
 * triad-template chords). Reliable on clear recordings, approximate on
 * dense or heavily produced mixes. The UI must present results as
 * estimates, not gospel.
 *
 * Chord smoothing (v0.1c fix, logged in DEVELOPMENT_ROADMAP):
 * raw per-window chords are twitchy on real recordings, so chords are
 * detected over ~1.5s windows, must win by a confidence margin AND persist
 * for two consecutive windows before a change is accepted, and accepted
 * changes snap to the nearest beat.
 */

import {
  applyHannWindow,
  chromaFromMagnitudes,
  dominantFrequency,
  fftMagnitudes,
  frequencyToMidi,
} from './dsp';
import type { AnalysisResult, ChordEvent, MelodyNote } from '../../types';

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Krumhansl-Schmuckler key profiles
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

const ANALYSIS_FRAME = 4096;
const ANALYSIS_HOP = 2048;

// Melody tracking band: 120–800 Hz keeps us in the vocal register and out
// of the bass synth / kick territory that polluted early results.
const MELODY_MIN_HZ = 120;
const MELODY_MAX_HZ = 800;

function pearsonCorrelation(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < 12; i++) {
    sumA += a[i];
    sumB += b[i];
  }
  const meanA = sumA / 12;
  const meanB = sumB / 12;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < 12; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const den = Math.sqrt(denA * denB);
  return den > 0 ? num / den : 0;
}

function rotatedProfile(profile: number[], root: number): number[] {
  const out = new Array<number>(12);
  for (let i = 0; i < 12; i++) out[(i + root) % 12] = profile[i];
  return out;
}

/** BPM via spectral-flux onset envelope + autocorrelation. */
function estimateBpm(pcm: Float32Array, sampleRate: number): number {
  const frame = 2048;
  const hop = 1024;
  const numFrames = Math.floor((pcm.length - frame) / hop);
  if (numFrames < 40) return 120;

  const envelope = new Float32Array(numFrames);
  let prevMags: Float32Array | null = null;
  const buf = new Float32Array(frame);

  for (let f = 0; f < numFrames; f++) {
    buf.set(pcm.subarray(f * hop, f * hop + frame));
    applyHannWindow(buf);
    const mags = fftMagnitudes(buf);
    if (prevMags) {
      let flux = 0;
      for (let i = 0; i < mags.length; i++) {
        const d = mags[i] - prevMags[i];
        if (d > 0) flux += d;
      }
      envelope[f] = flux;
    }
    prevMags = mags;
  }

  // Remove DC
  let mean = 0;
  for (let i = 0; i < numFrames; i++) mean += envelope[i];
  mean /= numFrames;
  for (let i = 0; i < numFrames; i++) envelope[i] -= mean;

  const framesPerSecond = sampleRate / hop;
  const minLag = Math.max(2, Math.round((60 * framesPerSecond) / 200)); // 200 BPM
  const maxLag = Math.min(numFrames >> 1, Math.round((60 * framesPerSecond) / 40)); // 40 BPM

  let bestLag = minLag;
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    for (let i = 0; i + lag < numFrames; i++) {
      corr += envelope[i] * envelope[i + lag];
    }
    corr /= numFrames - lag;
    // Mild preference for the common 60–170 BPM band.
    const bpm = (60 * framesPerSecond) / lag;
    const weight = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120), 2));
    const score = corr * (0.5 + 0.5 * weight);
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  let bpm = (60 * framesPerSecond) / bestLag;
  // Half-time correction: very slow estimates usually mean we locked onto every other beat.
  if (bpm < 70) bpm *= 2;
  return Math.round(bpm * 10) / 10;
}

interface FrameFeatures {
  chroma: Float32Array[];
  melody: Array<{ time: number; midi: number }>;
  times: number[];
}

function extractFrames(pcm: Float32Array, sampleRate: number, onProgress?: (pct: number) => void): FrameFeatures {
  const numFrames = Math.max(1, Math.floor((pcm.length - ANALYSIS_FRAME) / ANALYSIS_HOP));
  const chroma: Float32Array[] = [];
  const melody: Array<{ time: number; midi: number }> = [];
  const times: number[] = [];
  const buf = new Float32Array(ANALYSIS_FRAME);

  for (let f = 0; f < numFrames; f++) {
    buf.set(pcm.subarray(f * ANALYSIS_HOP, f * ANALYSIS_HOP + ANALYSIS_FRAME));
    applyHannWindow(buf);
    const mags = fftMagnitudes(buf);
    chroma.push(chromaFromMagnitudes(mags, sampleRate));
    times.push((f * ANALYSIS_HOP) / sampleRate);

    const domFreq = dominantFrequency(mags, sampleRate, MELODY_MIN_HZ, MELODY_MAX_HZ);
    if (domFreq !== null) {
      melody.push({ time: (f * ANALYSIS_HOP) / sampleRate, midi: frequencyToMidi(domFreq) });
    }

    if (onProgress && f % 50 === 0) {
      onProgress(Math.round((f / numFrames) * 100));
    }
  }

  return { chroma, melody, times };
}

function detectKey(chromaFrames: Float32Array[]): { root: number; mode: 'major' | 'minor' } {
  const avg = new Float32Array(12);
  for (const c of chromaFrames) {
    for (let i = 0; i < 12; i++) avg[i] += c[i];
  }

  let bestRoot = 0;
  let bestMode: 'major' | 'minor' = 'major';
  let bestCorr = -Infinity;

  for (let root = 0; root < 12; root++) {
    const maj = pearsonCorrelation(avg, rotatedProfile(MAJOR_PROFILE, root));
    if (maj > bestCorr) {
      bestCorr = maj;
      bestRoot = root;
      bestMode = 'major';
    }
    const min = pearsonCorrelation(avg, rotatedProfile(MINOR_PROFILE, root));
    if (min > bestCorr) {
      bestCorr = min;
      bestRoot = root;
      bestMode = 'minor';
    }
  }

  return { root: bestRoot, mode: bestMode };
}

interface ChordCandidate {
  label: string;
  root: number;
  quality: 'major' | 'minor';
  /** Score minus runner-up; higher = more confident. */
  margin: number;
}

function bestChordForWindow(chromaFrames: Float32Array[], start: number, length: number): ChordCandidate {
  const avg = new Float32Array(12);
  for (let f = start; f < start + length && f < chromaFrames.length; f++) {
    for (let i = 0; i < 12; i++) avg[i] += chromaFrames[f][i];
  }

  let bestScore = -1;
  let secondScore = -1;
  let bestRoot = 0;
  let bestQuality: 'major' | 'minor' = 'major';

  for (let root = 0; root < 12; root++) {
    const majScore = avg[root] + avg[(root + 4) % 12] + avg[(root + 7) % 12];
    const minScore = avg[root] + avg[(root + 3) % 12] + avg[(root + 7) % 12];
    for (const [score, quality] of [[majScore, 'major'], [minScore, 'minor']] as const) {
      if (score > bestScore) {
        secondScore = bestScore;
        bestScore = score;
        bestRoot = root;
        bestQuality = quality;
      } else if (score > secondScore) {
        secondScore = score;
      }
    }
  }

  return {
    label: NOTE_NAMES[bestRoot] + (bestQuality === 'minor' ? 'm' : ''),
    root: bestRoot,
    quality: bestQuality,
    margin: bestScore - secondScore,
  };
}

/**
 * Chord timeline with hysteresis and beat snapping.
 *
 * - ~1.5s windows, 50% overlap
 * - A new chord must have a confidence margin AND win two consecutive
 *   windows before we accept the change (kills single-window flicker)
 * - Accepted changes snap to the nearest beat boundary
 */
function detectChords(chromaFrames: Float32Array[], times: number[], bpm: number): ChordEvent[] {
  const WINDOW = 16; // ≈1.5s at 22050 Hz / 2048 hop
  const STEP = 8;
  const MIN_MARGIN = 0.03;
  const beatSeconds = 60 / bpm;

  const events: ChordEvent[] = [];
  let currentLabel = '';
  let pending: { label: string; candidate: ChordCandidate; time: number } | null = null;

  for (let start = 0; start < chromaFrames.length; start += STEP) {
    const candidate = bestChordForWindow(chromaFrames, start, WINDOW);
    const time = times[start];

    if (candidate.label === currentLabel) {
      pending = null;
      continue;
    }

    if (candidate.margin < MIN_MARGIN) {
      // Too close to call — hold whatever we have.
      pending = null;
      continue;
    }

    if (pending && pending.label === candidate.label) {
      // Second consecutive win: accept the change, snapped to the beat.
      const snappedTime = Math.round(pending.time / beatSeconds) * beatSeconds;
      events.push({
        time: snappedTime,
        chord: candidate.label,
        root: candidate.root,
        quality: candidate.quality,
      });
      currentLabel = candidate.label;
      pending = null;
    } else {
      pending = { label: candidate.label, candidate, time };
    }
  }

  return events;
}

function percentile(sorted: number[], p: number): number {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

/** Collapse the per-frame melody track into one median note per beat. */
function buildMelodyGuide(
  melody: Array<{ time: number; midi: number }>,
  bpm: number,
  duration: number,
): MelodyNote[] {
  const beatSeconds = 60 / bpm;
  const notes: MelodyNote[] = [];
  for (let t = 0; t < duration; t += beatSeconds) {
    const inBeat = melody.filter((m) => m.time >= t && m.time < t + beatSeconds).map((m) => m.midi);
    if (inBeat.length < 2) continue;
    inBeat.sort((a, b) => a - b);
    notes.push({ time: t, midi: Math.round(percentile(inBeat, 50)) });
  }
  return notes;
}

/**
 * Analyze raw mono PCM.
 * @param onProgress reports 0–100 during the frame pass.
 */
export function analyzeAudio(
  pcm: Float32Array,
  sampleRate: number,
  onProgress?: (pct: number) => void,
): AnalysisResult {
  const duration = pcm.length / sampleRate;
  const bpm = estimateBpm(pcm, sampleRate);

  const { chroma, melody, times } = extractFrames(pcm, sampleRate, onProgress);

  const key = detectKey(chroma);
  const chords = detectChords(chroma, times, bpm);

  let melodyRange: AnalysisResult['melodyRange'] = null;
  if (melody.length >= 10) {
    const midis = melody.map((m) => m.midi).sort((a, b) => a - b);
    melodyRange = {
      low: Math.round(percentile(midis, 10)),
      high: Math.round(percentile(midis, 90)),
    };
  }

  const keyName = NOTE_NAMES[key.root] + (key.mode === 'minor' ? 'm' : '');

  return {
    bpm,
    keyRoot: key.root,
    keyMode: key.mode,
    keyName,
    chords,
    melodyRange,
    melodyNotes: buildMelodyGuide(melody, bpm, duration),
    duration,
  };
}

/**
 * Guided vocal-range flow tests: phase sequencing, countdown + recording
 * timing, timer cleanup, mic lifecycle, duplicate-session prevention,
 * interruption handling, quality feedback, and independent retakes.
 * Runs on vitest fake timers with a scripted fake tracker — no real mic.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GuidedFlowController,
  type CaptureTracker,
  type GuidedFlowState,
  type Register,
} from '../src/features/vocal-range/guidedFlow';
import type { PitchSample } from '../src/audio-engine/analysis/pitchAnalysis';

/** Build confident samples at a steady midi note. */
function samplesAt(midi: number, n = 100): PitchSample[] {
  return Array.from({ length: n }, (_, i) => ({ time: i * 0.05, midi, confidence: 0.9 }));
}

interface FakeTracker extends CaptureTracker {
  startCalls: number;
  stopCalls: number;
  captureStarts: number;
  failStart: boolean;
  /** One script per take; each stopCapture() consumes the next. */
  takes: PitchSample[][];
}

function makeTracker(takes: PitchSample[][], failStart = false): FakeTracker {
  return {
    startCalls: 0,
    stopCalls: 0,
    captureStarts: 0,
    failStart,
    takes,
    async start() {
      this.startCalls++;
      if (this.failStart) throw new Error('denied');
    },
    startCapture() {
      this.captureStarts++;
    },
    stopCapture() {
      // haltSession() may call stopCapture after a take already consumed
      // the scripts — fall back to the last script rather than crashing.
      return this.takes.length > 1 ? this.takes.shift()! : this.takes[0];
    },
    stop() {
      this.stopCalls++;
    },
  };
}

interface Harness {
  controller: GuidedFlowController;
  trackers: FakeTracker[];
  states: GuidedFlowState[];
  last: () => GuidedFlowState;
}

function harness(
  scriptByRegister: Partial<Record<Register, PitchSample[]>>,
  options: { failFirstStart?: boolean; failStarts?: number[]; retakeSamples?: Partial<Record<Register, PitchSample[]>> } = {},
): Harness {
  const trackers: FakeTracker[] = [];
  const states: GuidedFlowState[] = [];
  // The first tracker covers the full low→high session (both takes on one
  // mic session); retake trackers each cover one take.
  const sessionTakes: PitchSample[][] = [];
  if (scriptByRegister.low) sessionTakes.push(scriptByRegister.low);
  if (scriptByRegister.high) sessionTakes.push(scriptByRegister.high);
  const retakeQueue: PitchSample[][] = [];
  if (options.retakeSamples?.low) retakeQueue.push(options.retakeSamples.low);
  if (options.retakeSamples?.high) retakeQueue.push(options.retakeSamples.high);
  const controller = new GuidedFlowController({
    createTracker: () => {
      const first = trackers.length === 0;
      const fail = (first && options.failFirstStart === true) || (options.failStarts ?? []).includes(trackers.length);
      // A tracker whose start() is scripted to fail never reaches capture —
      // it must not consume a scripted retake take meant for the retry.
      const takes = first
        ? (sessionTakes.length > 0 ? [...sessionTakes] : [samplesAt(50)])
        : [fail ? samplesAt(50) : (retakeQueue.shift() ?? samplesAt(50))];
      const t = makeTracker(takes, fail);
      trackers.push(t);
      return t;
    },
    onChange: (s) => states.push(s),
  });
  return { controller, trackers, states, last: () => controller.getState() };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Advance through a full session without re-calling begin (mic already granted). */
function runFullFlowTimersOnly(): void {
  vi.advanceTimersByTime(3000 + 5000 + 2500 + 3000 + 5000);
}

describe('guided flow: happy path', () => {
  it('walks intro → mic-request → countdown → recording → transition → high → results', () => {
    const h = harness({ low: samplesAt(45), high: samplesAt(65) });
    h.controller.begin();
    expect(h.last().phase).toBe('mic-request');
    // mic-request resolves on the awaited promise; flush one microtask.
    return Promise.resolve().then(() => {
      expect(h.last().phase).toBe('countdown');
      expect(h.last().register).toBe('low');
      vi.advanceTimersByTime(1000);
      expect(h.last().countdown).toBe(2);
      vi.advanceTimersByTime(2000);
      expect(h.last().phase).toBe('recording');
      vi.advanceTimersByTime(5000);
      expect(h.last().phase).toBe('transition');
      vi.advanceTimersByTime(2500);
      expect(h.last().phase).toBe('countdown');
      expect(h.last().register).toBe('high');
      vi.advanceTimersByTime(3000);
      expect(h.last().phase).toBe('recording');
      vi.advanceTimersByTime(5000);
      expect(h.last().phase).toBe('results');
    });
  });

  it('reports analyzed low/high notes from the captures', async () => {
    const h = harness({ low: samplesAt(45), high: samplesAt(65) });
    h.controller.begin();
    await Promise.resolve();
    runFullFlowTimersOnly();
    const s = h.last();
    expect(s.low?.analysis.low).toBeCloseTo(45, 0);
    expect(s.high?.analysis.high).toBeCloseTo(65, 0);
    expect(s.qualityIssues).toEqual({ low: false, high: false });
  });

  it('releases the microphone after the session ends', async () => {
    const h = harness({ low: samplesAt(45), high: samplesAt(65) });
    h.controller.begin();
    await Promise.resolve();
    runFullFlowTimersOnly();
    expect(h.trackers).toHaveLength(1); // one mic session covers both registers
    expect(h.trackers[0].stopCalls).toBe(1);
    expect(h.trackers[0].captureStarts).toBe(2);
  });
});

describe('mic permission', () => {
  it('lands on mic-denied when permission is refused, without starting capture', async () => {
    const h = harness({}, { failFirstStart: true });
    h.controller.begin();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.last().phase).toBe('mic-denied');
    expect(h.trackers[0].captureStarts).toBe(0);
  });

  it('allows retrying after a denial', async () => {
    const h = harness({ low: samplesAt(45), high: samplesAt(65) }, { failFirstStart: true });
    h.controller.begin();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.last().phase).toBe('mic-denied');
    h.controller.begin(); // begin() is intro-only — must be ignored here
    expect(h.last().phase).toBe('mic-denied');
    h.controller.retry(); // resume the intended action — second tracker succeeds
    await Promise.resolve();
    expect(h.last().phase).toBe('countdown');
    expect(h.last().register).toBe('low');
  });
});

describe('timer cleanup and interruption', () => {
  it('leaves no timers running after a full session', async () => {
    const h = harness({ low: samplesAt(45), high: samplesAt(65) });
    h.controller.begin();
    await Promise.resolve();
    runFullFlowTimersOnly();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancel during countdown clears timers and releases the mic', async () => {
    const h = harness({ low: samplesAt(45) });
    h.controller.begin();
    await Promise.resolve();
    vi.advanceTimersByTime(1000);
    h.controller.cancel();
    expect(h.last().phase).toBe('intro');
    expect(vi.getTimerCount()).toBe(0);
    expect(h.trackers[0].stopCalls).toBe(1);
    // Nothing may fire later — time travel must not resurrect the flow.
    vi.advanceTimersByTime(30000);
    expect(h.last().phase).toBe('intro');
  });

  it('dispose during recording stops capture, clears timers, releases mic', async () => {
    const h = harness({ low: samplesAt(45), high: samplesAt(65) });
    h.controller.begin();
    await Promise.resolve();
    vi.advanceTimersByTime(3000); // countdown done → recording
    expect(h.last().phase).toBe('recording');
    vi.advanceTimersByTime(2000); // mid-take
    h.controller.dispose();
    expect(vi.getTimerCount()).toBe(0);
    expect(h.trackers[0].stopCalls).toBe(1);
    vi.advanceTimersByTime(60000); // timers must not fire after dispose
    expect(vi.getTimerCount()).toBe(0);
  });

  it('treats a truncated capture (interruption) as a quality issue, not a crash', async () => {
    const h = harness({ low: samplesAt(45, 5), high: samplesAt(65) }); // 5 samples << expected
    h.controller.begin();
    await Promise.resolve();
    runFullFlowTimersOnly();
    expect(h.last().phase).toBe('results');
    expect(h.last().qualityIssues).toEqual({ low: true, high: false });
  });
});

describe('duplicate-session prevention', () => {
  it('ignores begin() while a session is running', async () => {
    const h = harness({ low: samplesAt(45), high: samplesAt(65) });
    h.controller.begin();
    await Promise.resolve();
    vi.advanceTimersByTime(3000); // recording low
    h.controller.begin(); // must be ignored
    h.controller.begin(); // must be ignored
    await Promise.resolve();
    expect(h.trackers).toHaveLength(1);
    expect(h.last().phase).toBe('recording');
  });

  it('ignores retake() unless in results', async () => {
    const h = harness({ low: samplesAt(45), high: samplesAt(65) });
    h.controller.begin();
    await Promise.resolve();
    h.controller.retake('low'); // too early — must be ignored
    expect(h.trackers).toHaveLength(1);
  });
});

describe('independent retakes', () => {
  it('retake(low) re-records only the low register and preserves the high result', async () => {
    const h = harness({ low: samplesAt(45), high: samplesAt(65) });
    h.controller.begin();
    await Promise.resolve();
    runFullFlowTimersOnly();
    expect(h.last().high?.analysis.high).toBeCloseTo(65, 0);

    h.controller.retake('low');
    await Promise.resolve();
    vi.advanceTimersByTime(3000); // countdown
    expect(h.last().register).toBe('low');
    vi.advanceTimersByTime(5000); // recording
    expect(h.last().phase).toBe('results');
    // Retake tracker sang 50: low updated from 45 → 50, high untouched at 65.
    expect(h.last().low?.analysis.low).toBeCloseTo(50, 0);
    expect(h.last().high?.analysis.high).toBeCloseTo(65, 0);
    expect(h.trackers).toHaveLength(2);
    expect(h.trackers[1].captureStarts).toBe(1); // exactly one take recorded
  });

  it('a quality-flagged register can be retaken and clears the flag on success', async () => {
    const h = harness({ low: samplesAt(45, 5), high: samplesAt(65) });
    h.controller.begin();
    await Promise.resolve();
    runFullFlowTimersOnly();
    expect(h.last().qualityIssues).toEqual({ low: true, high: false });

    h.controller.retake('low');
    await Promise.resolve();
    vi.advanceTimersByTime(3000 + 5000);
    expect(h.last().phase).toBe('results');
    expect(h.last().low?.analysis.sufficient).toBe(true);
    expect(h.last().qualityIssues).toEqual({ low: false, high: false });
  });
});

describe('per-register quality flags', () => {
  it('preserves BOTH failures simultaneously, then clears each independently', async () => {
    // Both takes are truncated (interrupted) — both registers must be flagged
    // at the same time; neither may mask the other.
    const h = harness(
      { low: samplesAt(45, 5), high: samplesAt(65, 5) },
      { retakeSamples: { low: samplesAt(48), high: samplesAt(67) } },
    );
    h.controller.begin();
    await Promise.resolve();
    runFullFlowTimersOnly();
    expect(h.last().phase).toBe('results');
    expect(h.last().qualityIssues).toEqual({ low: true, high: true });

    // Fix only the low register: its flag clears, the high flag SURVIVES.
    h.controller.retake('low');
    await Promise.resolve();
    vi.advanceTimersByTime(3000 + 5000);
    expect(h.last().phase).toBe('results');
    expect(h.last().low?.analysis.sufficient).toBe(true);
    expect(h.last().low?.analysis.low).toBeCloseTo(48, 0);
    expect(h.last().qualityIssues).toEqual({ low: false, high: true });

    // Fix the high register: both flags now clear, both results present.
    h.controller.retake('high');
    await Promise.resolve();
    vi.advanceTimersByTime(3000 + 5000);
    expect(h.last().high?.analysis.sufficient).toBe(true);
    expect(h.last().high?.analysis.high).toBeCloseTo(67, 0);
    expect(h.last().qualityIssues).toEqual({ low: false, high: false });
  });
});

describe('mic denial during a retake resumes THAT retake', () => {
  it('denied low retake → retry() resumes the low retake, high result preserved', async () => {
    const h = harness(
      { low: samplesAt(45), high: samplesAt(65) },
      { failStarts: [1], retakeSamples: { low: samplesAt(50) } },
    );
    h.controller.begin();
    await Promise.resolve();
    runFullFlowTimersOnly();
    expect(h.last().phase).toBe('results');

    h.controller.retake('low');
    await Promise.resolve();
    await Promise.resolve();
    expect(h.last().phase).toBe('mic-denied');

    // Retrying must NOT restart the full low/high sequence.
    h.controller.retry();
    await Promise.resolve();
    expect(h.last().phase).toBe('countdown');
    expect(h.last().register).toBe('low');

    vi.advanceTimersByTime(3000 + 5000);
    expect(h.last().phase).toBe('results');
    // Exactly ONE take was recorded after the retry — no high re-recording.
    expect(h.trackers[2].captureStarts).toBe(1);
    expect(h.last().low?.analysis.low).toBeCloseTo(50, 0);
    expect(h.last().high?.analysis.high).toBeCloseTo(65, 0); // preserved
  });

  it('denied high retake → retry() resumes the high retake, low result preserved', async () => {
    const h = harness(
      { low: samplesAt(45), high: samplesAt(65) },
      { failStarts: [1], retakeSamples: { high: samplesAt(67) } },
    );
    h.controller.begin();
    await Promise.resolve();
    runFullFlowTimersOnly();

    h.controller.retake('high');
    await Promise.resolve();
    await Promise.resolve();
    expect(h.last().phase).toBe('mic-denied');

    h.controller.retry();
    await Promise.resolve();
    expect(h.last().phase).toBe('countdown');
    expect(h.last().register).toBe('high');

    vi.advanceTimersByTime(3000 + 5000);
    expect(h.last().phase).toBe('results');
    expect(h.trackers[2].captureStarts).toBe(1);
    expect(h.last().high?.analysis.high).toBeCloseTo(67, 0);
    expect(h.last().low?.analysis.low).toBeCloseTo(45, 0); // preserved
  });

  it('after a denied retake, cancel() still returns safely to intro', async () => {
    const h = harness({ low: samplesAt(45), high: samplesAt(65) }, { failStarts: [1] });
    h.controller.begin();
    await Promise.resolve();
    runFullFlowTimersOnly();
    h.controller.retake('low');
    await Promise.resolve();
    await Promise.resolve();
    expect(h.last().phase).toBe('mic-denied');
    h.controller.cancel();
    expect(h.last().phase).toBe('intro');
    expect(vi.getTimerCount()).toBe(0);
  });
});

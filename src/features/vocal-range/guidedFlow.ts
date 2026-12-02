/**
 * Guided vocal-range capture — pure state machine (no React, no DOM beyond
 * timers). The screen subscribes to state; all timing, mic lifecycle, and
 * analysis live here so the flow is unit-testable with fake trackers and
 * fake timers (tests/guided-flow.test.ts).
 *
 * Flow: intro → mic-request → countdown(low) → recording(low)
 *     → transition → countdown(high) → recording(high) → analyzing → results
 *
 * Independent retakes: from results, retake('low' | 'high') re-records only
 * that register; the other register's analysis is preserved untouched.
 *
 * Safety rules:
 * - One recording session at a time; begin()/retake() no-op unless the
 *   phase allows them (no duplicate sessions, no race between takes).
 * - Every scheduled timer is tracked and cleared on phase exit, cancel(),
 *   and dispose() — nothing outlives the controller.
 * - The microphone is released when a session ends, is cancelled, or the
 *   screen unmounts. PitchTracker itself is unchanged (engine preserved).
 */

import {
  analyzePitchSamples,
  type PitchSample,
  type RangeAnalysis,
} from '../../audio-engine/analysis/pitchAnalysis';

export type Register = 'low' | 'high';

export type GuidedPhase =
  | 'intro'
  | 'mic-request'
  | 'mic-denied'
  | 'countdown'
  | 'recording'
  | 'transition'
  | 'analyzing'
  | 'results';

export interface RegisterResult {
  analysis: RangeAnalysis;
  samples: PitchSample[];
}

export interface GuidedFlowState {
  phase: GuidedPhase;
  /** Register currently being (or about to be) recorded. */
  register: Register | null;
  /** Seconds remaining during 'countdown' (3..1). */
  countdown: number | null;
  /** 0..1 elapsed progress during 'recording'. */
  progress: number;
  low: RegisterResult | null;
  high: RegisterResult | null;
  /** Independent per-register quality flags: a failed take sets only its own
   *  flag, a successful take clears only its own — both can be set at once. */
  qualityIssues: Record<Register, boolean>;
}

/** The slice of PitchTracker the flow needs (structural — engine untouched). */
export interface CaptureTracker {
  start(): Promise<void>;
  startCapture(intervalMs?: number): void;
  stopCapture(): PitchSample[];
  stop(): void;
}

export interface GuidedFlowOptions {
  createTracker: () => CaptureTracker;
  onChange: (state: GuidedFlowState) => void;
  countdownSeconds?: number; // default 3
  recordMs?: number; // default 5000
  transitionMs?: number; // default 2500
  progressTickMs?: number; // default 100
  captureIntervalMs?: number; // default 50 (matches engine default)
}

const COUNTDOWN_SECONDS = 3;
const RECORD_MS = 5000;
const TRANSITION_MS = 2500;
const PROGRESS_TICK_MS = 100;
const CAPTURE_INTERVAL_MS = 50;
/** Fewer samples than this back from a take means the capture was cut short. */
const MIN_EXPECTED_SAMPLES = 20;

export class GuidedFlowController {
  private readonly opts: Required<Omit<GuidedFlowOptions, 'createTracker' | 'onChange'>>;
  private readonly createTracker: () => CaptureTracker;
  private readonly emit: (state: GuidedFlowState) => void;

  private state: GuidedFlowState = {
    phase: 'intro',
    register: null,
    countdown: null,
    progress: 0,
    low: null,
    high: null,
    qualityIssues: { low: false, high: false },
  };

  private tracker: CaptureTracker | null = null;
  private timeouts: Array<ReturnType<typeof setTimeout>> = [];
  private intervals: Array<ReturnType<typeof setInterval>> = [];
  /** Incremented on every phase transition; async continuations check it. */
  private sessionToken = 0;
  /** What the user was trying to do when the mic request failed, so retry
   *  resumes THAT action (a retake must not restart the full sequence). */
  private intent: { register: Register; mode: 'full' | 'retake' } | null = null;
  private disposed = false;

  constructor(options: GuidedFlowOptions) {
    this.createTracker = options.createTracker;
    this.emit = options.onChange;
    this.opts = {
      countdownSeconds: options.countdownSeconds ?? COUNTDOWN_SECONDS,
      recordMs: options.recordMs ?? RECORD_MS,
      transitionMs: options.transitionMs ?? TRANSITION_MS,
      progressTickMs: options.progressTickMs ?? PROGRESS_TICK_MS,
      captureIntervalMs: options.captureIntervalMs ?? CAPTURE_INTERVAL_MS,
    };
  }

  getState(): GuidedFlowState {
    return this.state;
  }

  /** intro → request the mic and run both registers. */
  begin(): void {
    if (this.disposed) return;
    if (this.state.phase !== 'intro') return;
    void this.requestMicAndRecord('low', 'full');
  }

  /** results → re-record one register only; the other result is preserved. */
  retake(register: Register): void {
    if (this.disposed) return;
    if (this.state.phase !== 'results') return;
    void this.requestMicAndRecord(register, 'retake');
  }

  /**
   * mic-denied → resume whatever the user was trying to do. A denied
   * low-register retake retries the low retake — never the full sequence.
   */
  retry(): void {
    if (this.disposed) return;
    if (this.state.phase !== 'mic-denied') return;
    const intent = this.intent ?? { register: 'low' as Register, mode: 'full' as const };
    void this.requestMicAndRecord(intent.register, intent.mode);
  }

  /** User bails mid-flow: stop everything, release the mic, back to intro. */
  cancel(): void {
    if (this.disposed) return;
    this.haltSession();
    this.setState({ phase: 'intro', register: null, countdown: null, progress: 0 });
  }

  /** Screen unmounted: full cleanup. State emission stops. */
  dispose(): void {
    if (this.disposed) return;
    this.haltSession();
    this.disposed = true;
  }

  /* ------------------------------------------------------------ */

  private async requestMicAndRecord(register: Register, mode: 'full' | 'retake'): Promise<void> {
    this.haltSession();
    const token = this.sessionToken;
    this.intent = { register, mode };
    this.setState({ phase: 'mic-request', register, countdown: null, progress: 0 });

    const tracker = this.createTracker();
    this.tracker = tracker;
    try {
      await tracker.start();
    } catch {
      if (this.disposed || token !== this.sessionToken) return;
      this.tracker = null;
      this.setState({ phase: 'mic-denied', register: null });
      return;
    }
    if (this.disposed || token !== this.sessionToken) {
      tracker.stop();
      return;
    }
    this.enterCountdown(register, () => this.enterRecording(register, mode));
  }

  private enterCountdown(register: Register, onDone: () => void): void {
    this.clearTimers();
    this.sessionToken++;
    let remaining = this.opts.countdownSeconds;
    this.setState({ phase: 'countdown', register, countdown: remaining, progress: 0 });
    const tick = () => {
      remaining -= 1;
      if (remaining <= 0) {
        this.clearTimers();
        onDone();
      } else {
        this.setState({ countdown: remaining });
        this.timeouts.push(setTimeout(tick, 1000));
      }
    };
    this.timeouts.push(setTimeout(tick, 1000));
  }

  private enterRecording(register: Register, mode: 'full' | 'retake'): void {
    const tracker = this.tracker;
    if (this.disposed || !tracker) return;
    this.setState({ phase: 'recording', register, countdown: null, progress: 0 });

    tracker.startCapture(this.opts.captureIntervalMs);
    const startedAt = Date.now();

    // Progress updates for the UI; stopped with the rest of the timers.
    this.intervals.push(
      setInterval(() => {
        const elapsed = Date.now() - startedAt;
        this.setState({ progress: Math.min(1, elapsed / this.opts.recordMs) });
      }, this.opts.progressTickMs),
    );

    this.timeouts.push(
      setTimeout(() => {
        this.finishRecording(register, mode, tracker);
      }, this.opts.recordMs),
    );
  }

  private finishRecording(register: Register, mode: 'full' | 'retake', tracker: CaptureTracker): void {
    if (this.disposed) return;
    const samples = tracker.stopCapture();
    this.clearTimers();
    this.sessionToken++;
    this.setState({ phase: 'analyzing', register, progress: 1 });

    const result: RegisterResult = { analysis: analyzePitchSamples(samples), samples };

    // Truncated captures (mic lost, OS interruption) become quality
    // feedback on that register rather than a crash or a bogus range.
    if (samples.length < MIN_EXPECTED_SAMPLES) {
      result.analysis = { ...result.analysis, sufficient: false };
    }

    this.applyResult(register, result);

    if (mode === 'full' && register === 'low') {
      // Keep the mic open through the short transition; release after high.
      this.setState({ phase: 'transition', register: 'high', progress: 0 });
      this.timeouts.push(
        setTimeout(() => {
          this.enterCountdown('high', () => this.enterRecording('high', mode));
        }, this.opts.transitionMs),
      );
    } else {
      this.endSession();
    }
  }

  private applyResult(register: Register, result: RegisterResult): void {
    const qualityIssues = { ...this.state.qualityIssues };
    qualityIssues[register] = !result.analysis.sufficient;
    this.setState({ [register]: result, qualityIssues });
  }

  /** Session finished (both registers or a retake): release mic, show results. */
  private endSession(): void {
    this.releaseTracker();
    this.clearTimers();
    this.sessionToken++;
    this.setState({ phase: 'results', register: null, countdown: null, progress: 0 });
  }

  /** Stop capture + timers + mic without changing results. */
  private haltSession(): void {
    this.sessionToken++;
    this.clearTimers();
    if (this.tracker) {
      try {
        this.tracker.stopCapture();
      } catch {
        /* not capturing — fine */
      }
    }
    this.releaseTracker();
  }

  private releaseTracker(): void {
    const tracker = this.tracker;
    this.tracker = null;
    tracker?.stop();
  }

  private clearTimers(): void {
    for (const t of this.timeouts) clearTimeout(t);
    for (const i of this.intervals) clearInterval(i);
    this.timeouts = [];
    this.intervals = [];
  }

  private setState(patch: Partial<GuidedFlowState>): void {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    this.emit(this.state);
  }
}

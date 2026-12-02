/**
 * Guided vocal-range flow: a small state machine that walks the user through
 * mic permission → countdown → low recording → transition → high recording →
 * analysis → results, with independent retakes.
 *
 * The controller owns ALL timers and the mic session. Every phase exit,
 * cancel(), and dispose() clears them, so nothing can fire after the flow
 * has moved on. Async mic requests are guarded by a session token so a
 * stale continuation can never resurrect a cancelled session.
 */

import {
  analyzePitchSamples,
  type PitchAnalysisResult,
  type PitchSample,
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
  analysis: PitchAnalysisResult;
  samples: PitchSample[];
}

export interface GuidedFlowState {
  phase: GuidedPhase;
  /** Which register is (or was last) active — drives the low/high badge. */
  register: Register | null;
  /** Seconds remaining in the countdown phase; null outside countdown. */
  countdown: number | null;
  /** 0..1 recording progress for the progress bar; 1 during analysis. */
  progress: number;
  low: RegisterResult | null;
  high: RegisterResult | null;
  /**
   * Per-register quality flags. Independent booleans (not a single
   * "latest issue" field) so a low AND a high failure are both preserved
   * until each register is individually retaken successfully.
   */
  qualityIssues: Record<Register, boolean>;
}

/** Structural subset of PitchTracker the flow needs — easy to fake in tests. */
export interface CaptureTracker {
  start(): Promise<void>;
  startCapture(intervalMs: number): void;
  stopCapture(): PitchSample[];
  stop(): void;
}

export interface GuidedFlowOptions {
  createTracker: () => CaptureTracker;
  onChange: (state: GuidedFlowState) => void;
  countdownSeconds?: number;
  recordMs?: number;
  transitionMs?: number;
  progressTickMs?: number;
  captureIntervalMs?: number;
}

export const COUNTDOWN_SECONDS = 3;
export const RECORD_MS = 5000;
export const TRANSITION_MS = 2500;
export const PROGRESS_TICK_MS = 100;
export const CAPTURE_INTERVAL_MS = 50;
/** 5 s at 50 ms intervals ≈ 100 samples; far below that means interruption. */
export const MIN_EXPECTED_SAMPLES = 20;

export class GuidedFlowController {
  private readonly createTracker: () => CaptureTracker;
  private readonly emit: (state: GuidedFlowState) => void;
  private readonly opts: Required<
    Omit<GuidedFlowOptions, 'createTracker' | 'onChange'>
  >;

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

  /**
   * Store a register result and set ITS quality flag independently —
   * the other register's result and flag are never touched here.
   */
  private applyResult(register: Register, result: RegisterResult): void {
    const qualityIssues = { ...this.state.qualityIssues };
    qualityIssues[register] = !result.analysis.sufficient;
    this.setState({ [register]: result, qualityIssues });
  }

  /** Session is over (results reached): release the mic. */
  private endSession(): void {
    if (this.tracker) {
      this.tracker.stop();
      this.tracker = null;
    }
    this.clearTimers();
    this.sessionToken++;
    this.setState({ phase: 'results', register: null, countdown: null, progress: 0 });
  }

  /** Stop capture (best effort), release the mic, clear every timer. */
  private haltSession(): void {
    if (this.tracker) {
      try {
        this.tracker.stopCapture();
      } catch {
        // capture may not have started — nothing to stop
      }
      this.tracker.stop();
      this.tracker = null;
    }
    this.clearTimers();
    this.sessionToken++;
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

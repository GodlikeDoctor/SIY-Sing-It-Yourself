/**
 * Guided Vocal Range — v0.2 guided capture experience.
 *
 * Two short exercises (low, then high), a countdown before each, automatic
 * five-second takes, then instant feedback. Tone: encouraging, never an
 * audition. All timing/mic logic lives in GuidedFlowController (pure TS);
 * this component only renders state and forwards button presses.
 */

import { useEffect, useRef, useState } from 'react';
import { PitchTracker } from '../../audio-engine/analysis/PitchTracker';
import { getVocalRange, saveVocalRange } from '../../storage/vocalRangeStore';
import { midiToNoteName } from '../../utils/musicTheory';
import {
  GuidedFlowController,
  type GuidedFlowState,
  type Register,
} from './guidedFlow';

interface GuidedVocalRangeScreenProps {
  onBack: () => void;
}

const REGISTER_COPY: Record<Register, { title: string; cue: string; badge: string }> = {
  low: {
    title: 'First: your low notes',
    cue: 'When the countdown ends, start on a comfortable low pitch and gently glide upward — a slow, easy siren on “Ah” or “Oo”.',
    badge: 'LOW',
  },
  high: {
    title: 'Now: your high notes',
    cue: 'Start on a comfortable high pitch and gently glide downward. Same slow siren on “Ah” or “Oo” — never push or strain.',
    badge: 'HIGH',
  },
};

export default function GuidedVocalRangeScreen({ onBack }: GuidedVocalRangeScreenProps) {
  const [state, setState] = useState<GuidedFlowState | null>(null);
  const [savedRange, setSavedRange] = useState<{ low: number; high: number } | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const controllerRef = useRef<GuidedFlowController | null>(null);

  // Create the controller once; dispose (mic + timers) on unmount.
  useEffect(() => {
    const controller = new GuidedFlowController({
      createTracker: () => new PitchTracker(),
      onChange: setState,
    });
    controllerRef.current = controller;
    setState(controller.getState());
    return () => controller.dispose();
  }, []);

  // Load any previously saved range to display on the intro screen.
  useEffect(() => {
    void getVocalRange().then((range) => {
      if (range) setSavedRange({ low: range.low, high: range.high });
    });
  }, []);

  // A new recording session invalidates the "saved" confirmation.
  useEffect(() => {
    if (state?.phase === 'mic-request') setSavedAt(null);
  }, [state?.phase]);

  if (!state) return null;
  const controller = controllerRef.current!;

  const lowNote = state.low?.analysis.sufficient ? state.low.analysis.low : null;
  const highNote = state.high?.analysis.sufficient ? state.high.analysis.high : null;
  const canSave = lowNote !== null && highNote !== null;

  const handleSave = async () => {
    if (!canSave) return;
    const range = await saveVocalRange(Math.round(lowNote), Math.round(highNote));
    setSavedAt(range.updatedAt);
    setSavedRange({ low: range.low, high: range.high });
  };

  const handleBack = () => {
    controller.dispose();
    onBack();
  };

  return (
    <div className="screen">
      <button className="back-button" onClick={handleBack} aria-label="Back to home">
        ← Back
      </button>

      <h1 className="placeholder-title">Find Your Range 🎤</h1>

      {state.phase === 'intro' && (
        <>
          <p className="placeholder-description">
            Two quick exercises — about 20 seconds total. On each one you’ll sing a gentle glide
            (a slow siren) on a comfortable vowel like “Ah” or “Oo”: first gliding up from a low
            note, then gliding down from a high one. Glides let us hear your whole comfortable
            range, not just one note — and that’s how SIY picks keys that fit <em>your</em> voice.
          </p>
          <ul className="guided-tips">
            <li>🤫 Find a quiet-ish spot (the TV can sing too, and it confuses us)</li>
            <li>🎶 Glide slowly — five seconds is plenty of time</li>
            <li>😌 Comfortable only. Never push or strain; if it strains, it doesn’t count</li>
          </ul>
          {savedRange && (
            <p className="placeholder-description">
              Your saved range: <strong>{midiToNoteName(savedRange.low)}–{midiToNoteName(savedRange.high)}</strong>
            </p>
          )}
          <button className="primary-button" onClick={() => controller.begin()}>
            🎤 Let’s find my range
          </button>
        </>
      )}

      {state.phase === 'mic-request' && (
        <>
          <p className="placeholder-description">
            One moment — asking your browser for the microphone so we can hear you…
          </p>
          <div className="guided-status" aria-live="polite">🎙️ Requesting microphone…</div>
        </>
      )}

      {state.phase === 'mic-denied' && (
        <>
          <p className="placeholder-description">
            We can’t hear you without the mic — your browser blocked access. Turn on microphone
            permission for this site (usually the lock icon by the address bar), then try again.
            No worries, this happens all the time.
          </p>
          <button className="primary-button" onClick={() => controller.retry()}>
            ↺ Try again
          </button>
        </>
      )}

      {state.phase === 'countdown' && state.register && (
        <>
          <p className="placeholder-description">{REGISTER_COPY[state.register].cue}</p>
          <div className="countdown-display" aria-live="assertive">
            <span className={`register-badge register-badge-${state.register}`}>
              {REGISTER_COPY[state.register].badge}
            </span>
            <span className="countdown-number">{state.countdown}</span>
            <span className="countdown-hint">Get ready…</span>
          </div>
          <button className="secondary-button" onClick={() => controller.cancel()}>
            Cancel
          </button>
        </>
      )}

      {state.phase === 'recording' && state.register && (
        <>
          <div className="recording-display" aria-live="polite">
            <span className={`register-badge register-badge-${state.register}`}>
              {REGISTER_COPY[state.register].badge}
            </span>
            <span className="recording-dot" aria-hidden="true" />
            <span className="recording-label">Recording — keep gliding, nice and slow!</span>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${Math.round(state.progress * 100)}%` }} />
            </div>
            <span className="countdown-hint">
              {Math.max(0, Math.ceil(5 * (1 - state.progress)))}s left
            </span>
          </div>
          <button className="secondary-button" onClick={() => controller.cancel()}>
            Cancel
          </button>
        </>
      )}

      {state.phase === 'transition' && (
        <div className="guided-status" aria-live="polite">
          <p className="placeholder-description">
            Nice one! 🎉 Take a breath — next up, your high notes.
          </p>
        </div>
      )}

      {state.phase === 'analyzing' && (
        <div className="guided-status" aria-live="polite">
          <p className="placeholder-description">Listening back… almost there.</p>
        </div>
      )}

      {state.phase === 'results' && (
        <>
          {!state.qualityIssues.low && !state.qualityIssues.high && canSave && (
            <p className="placeholder-description">
              Here’s your range — nicely done! 🎉
            </p>
          )}

          {(state.qualityIssues.low || state.qualityIssues.high) && (
            <p className="placeholder-description" role="alert">
              {state.qualityIssues.low && state.qualityIssues.high ? (
                <>
                  We couldn’t quite hear either take — maybe it was too quiet, too short, or the
                  room was noisy. No big deal: redo each one below whenever you’re ready.
                </>
              ) : (
                <>
                  We couldn’t quite hear your{' '}
                  <strong>{state.qualityIssues.low ? 'low' : 'high'}</strong> take — maybe it was
                  too quiet, too short, or the room was noisy. No big deal: you can redo just that
                  one below. Your other take came through fine, so it’s staying put.
                </>
              )}
            </p>
          )}

          <div className="result-cards">
            <div className={`result-card ${lowNote === null ? 'result-card-missing' : ''}`}>
              <span className="result-label">Lowest</span>
              <span className="result-value">{lowNote !== null ? midiToNoteName(lowNote) : '—'}</span>
              <button className="secondary-button retake-button" onClick={() => controller.retake('low')}>
                ↺ Redo low
              </button>
            </div>
            <div className={`result-card ${highNote === null ? 'result-card-missing' : ''}`}>
              <span className="result-label">Highest</span>
              <span className="result-value">{highNote !== null ? midiToNoteName(highNote) : '—'}</span>
              <button className="secondary-button retake-button" onClick={() => controller.retake('high')}>
                ↺ Redo high
              </button>
            </div>
          </div>

          {canSave && savedAt === null && (
            <button className="primary-button" onClick={() => void handleSave()}>
              💾 Save my range
            </button>
          )}
          {savedAt !== null && (
            <p className="placeholder-description">
              ✓ Saved! Songs will now suggest keys around {midiToNoteName(Math.round(lowNote!))}–
              {midiToNoteName(Math.round(highNote!))}.
            </p>
          )}
        </>
      )}
    </div>
  );
}

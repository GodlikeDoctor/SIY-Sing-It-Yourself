import { useEffect, useMemo, useRef, useState } from 'react';
import { PitchTracker } from '../../audio-engine/capture/PitchTracker';
import { midiToNoteName } from '../../audio-engine/analysis/musicTheory';
import { saveVocalRange } from '../../storage/vocalRangeStore';
import {
  GuidedFlowController,
  type GuidedFlowState,
  type Register,
} from './guidedFlow';

interface Props {
  onDone: () => void;
}

const REGISTER_COPY: Record<Register, { title: string; cue: string; badge: string }> = {
  low: {
    title: 'Low notes first',
    cue: 'Sing a comfortable low note — no need to push. "Mmm" on a hum works great.',
    badge: 'LOW',
  },
  high: {
    title: 'Now the high notes',
    cue: 'Slide up to a comfortable high note. If it strains, that\u2019s your spot — hold there.',
    badge: 'HIGH',
  },
};

/**
 * Guided vocal-range flow. The controller (pure TS state machine) owns the
 * timing, mic session, and analysis; this component only renders its state
 * and forwards button taps. Nothing here writes to storage except the
 * explicit Save button — the previously saved range stays untouched until
 * the user confirms the new results.
 */
export function GuidedVocalRangeScreen({ onDone }: Props) {
  const controller = useMemo(
    () =>
      new GuidedFlowController({
        createTracker: () => new PitchTracker(),
        onChange: (s) => setState(s),
      }),
    [],
  );
  const [state, setState] = useState<GuidedFlowState>(controller.getState());
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const savingRef = useRef(false);

  // Release the mic and stop every timer if the screen unmounts mid-flow.
  useEffect(() => () => controller.dispose(), [controller]);

  const copy = state.register ? REGISTER_COPY[state.register] : null;
  const canSave =
    state.low !== null &&
    state.high !== null &&
    state.low.analysis.sufficient &&
    state.high.analysis.sufficient;

  const handleSave = async () => {
    // The ONLY write path: explicit button, both registers sufficient.
    if (savingRef.current || !canSave || !state.low || !state.high) return;
    savingRef.current = true;
    try {
      await saveVocalRange(state.low.analysis.low!, state.high.analysis.high!);
      setSaved(true);
    } catch {
      setSaveError(true);
    } finally {
      savingRef.current = false;
    }
  };

  return (
    <main className="screen guided-screen">
      {state.phase === 'intro' && (
        <section className="card">
          <h1>Find your vocal range</h1>
          <p>
            Two short recordings — five seconds each. First a comfortable low note,
            then a comfortable high note. We\u2019ll count you in and handle the rest.
          </p>
          <ul className="guided-tips">
            <li>Find a quiet spot if you can.</li>
            <li>Hold the note steady, like a long \u201caaaaah\u201d.</li>
            <li>Comfortable beats impressive — this isn\u2019t an audition.</li>
          </ul>
          <button className="primary-button" onClick={() => controller.begin()}>
            I\u2019m ready
          </button>
        </section>
      )}

      {state.phase === 'mic-request' && (
        <section className="card">
          <h1>One quick thing…</h1>
          <p>We need your microphone to hear you sing. Your browser will ask — tap Allow.</p>
          <p className="muted">Audio is analyzed on your device and never uploaded.</p>
        </section>
      )}

      {state.phase === 'mic-denied' && (
        <section className="card">
          <h1>No microphone access</h1>
          <p>
            We can\u2019t hear you without the mic. If you tapped Block by accident,
            allow microphone access in your browser\u2019s site settings, then try again.
          </p>
          <button className="primary-button" onClick={() => controller.retry()}>
            Try again
          </button>
          <button className="secondary-button" onClick={() => controller.cancel()}>
            Back
          </button>
        </section>
      )}

      {state.phase === 'countdown' && copy && (
        <section className="card">
          <span className={`register-badge register-badge-${state.register}`}>{copy.badge}</span>
          <h1>{copy.title}</h1>
          <p>{copy.cue}</p>
          <div className="countdown-number" aria-live="polite">
            {state.countdown}
          </div>
          <p className="muted">Get ready…</p>
        </section>
      )}

      {state.phase === 'recording' && copy && (
        <section className="card">
          <span className={`register-badge register-badge-${state.register}`}>{copy.badge}</span>
          <h1>You\u2019re doing great</h1>
          <p className="recording-status">
            <span className="recording-dot" aria-hidden="true" /> Recording — keep holding that note
          </p>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${Math.round(state.progress * 100)}%` }}
            />
          </div>
        </section>
      )}

      {state.phase === 'transition' && (
        <section className="card">
          <h1>Nice — that\u2019s the low one done</h1>
          <p>Take a breath. The high note is up next.</p>
        </section>
      )}

      {state.phase === 'analyzing' && (
        <section className="card">
          <h1>Listening back…</h1>
          <p>Finding your lowest and highest notes.</p>
        </section>
      )}

      {state.phase === 'results' && (
        <section className="card">
          <h1>Your range</h1>
          <div className="results-notes">
            <div>
              <span className="muted">Lowest</span>
              <strong>
                {state.low?.analysis.low != null ? midiToNoteName(state.low.analysis.low) : '—'}
              </strong>
            </div>
            <div>
              <span className="muted">Highest</span>
              <strong>
                {state.high?.analysis.high != null ? midiToNoteName(state.high.analysis.high) : '—'}
              </strong>
            </div>
          </div>

          {!state.qualityIssues.low && !state.qualityIssues.high && canSave && (
            <p>Lovely sound. Save this range, or retake either side if it felt off.</p>
          )}

          {(state.qualityIssues.low || state.qualityIssues.high) && (
            <p>
              {state.qualityIssues.low && state.qualityIssues.high ? (
                <>
                  We couldn\u2019t hear either take clearly enough — no worries, it happens.
                  A quieter room and a steady \u201caaaah\u201d usually fixes it. Retake each side below.
                </>
              ) : (
                <>
                  The{' '}
                  <strong>{state.qualityIssues.low ? 'low' : 'high'}</strong> take — maybe it was
                  background noise or the note wandered. Retake just that side; the other one came
                  through fine.
                </>
              )}
            </p>
          )}

          <div className="button-row">
            <button className="secondary-button retake-button" onClick={() => controller.retake('low')}>
              Retake low
            </button>
            <button className="secondary-button retake-button" onClick={() => controller.retake('high')}>
              Retake high
            </button>
          </div>

          {canSave && !saved && (
            <button className="primary-button" onClick={handleSave}>
              Save my range
            </button>
          )}
          {saveError && <p className="muted">Couldn\u2019t save just now — try again.</p>}
          {saved && (
            <>
              <p>\uD83C\uDF89 Saved! Your range is ready to use.</p>
              <button className="primary-button" onClick={onDone}>
                Done
              </button>
            </>
          )}
        </section>
      )}

      {(state.phase === 'countdown' || state.phase === 'recording' || state.phase === 'transition') && (
        <button className="secondary-button cancel-button" onClick={() => controller.cancel()}>
          Cancel
        </button>
      )}
    </main>
  );
}

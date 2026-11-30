import { useEffect, useRef, useState } from 'react';
import { PitchTracker } from '../../audio-engine/analysis/PitchTracker';
import { getVocalRange, saveVocalRange } from '../../storage/vocalRangeStore';
import { midiToNoteName } from '../../utils/musicTheory';

interface VocalRangeScreenProps {
  onBack: () => void;
}

/**
 * Milestone 0.1c — My Vocal Range.
 * Sing your lowest and highest comfortable notes; we track the pitch live
 * and save the extremes as your range.
 */
export default function VocalRangeScreen({ onBack }: VocalRangeScreenProps) {
  const [listening, setListening] = useState(false);
  const [currentMidi, setCurrentMidi] = useState<number | null>(null);
  const [low, setLow] = useState<number | null>(null);
  const [high, setHigh] = useState<number | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const trackerRef = useRef<PitchTracker | null>(null);
  const intervalRef = useRef<number | null>(null);

  // Load any previously saved range.
  useEffect(() => {
    void getVocalRange().then((range) => {
      if (range) {
        setLow(range.low);
        setHigh(range.high);
        setSavedAt(range.updatedAt);
      }
    });
  }, []);

  // Always stop the mic when leaving.
  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) window.clearInterval(intervalRef.current);
      trackerRef.current?.stop();
    };
  }, []);

  const handleStart = async () => {
    setError(null);
    try {
      const tracker = new PitchTracker();
      await tracker.start();
      trackerRef.current = tracker;
      setListening(true);

      intervalRef.current = window.setInterval(() => {
        const midi = tracker.getCurrentMidi();
        setCurrentMidi(midi);
        if (midi !== null) {
          setLow((prev) => (prev === null || midi < prev ? midi : prev));
          setHigh((prev) => (prev === null || midi > prev ? midi : prev));
        }
      }, 100);
    } catch {
      setError('Microphone access was blocked. Allow mic permission in your browser and try again.');
    }
  };

  const handleStop = () => {
    if (intervalRef.current !== null) window.clearInterval(intervalRef.current);
    intervalRef.current = null;
    trackerRef.current?.stop();
    trackerRef.current = null;
    setListening(false);
    setCurrentMidi(null);
  };

  const handleReset = () => {
    setLow(null);
    setHigh(null);
    setSavedAt(null);
  };

  const handleSave = async () => {
    if (low === null || high === null) return;
    const range = await saveVocalRange(Math.round(low), Math.round(high));
    setSavedAt(range.updatedAt);
  };

  return (
    <div className="screen">
      <button className="back-button" onClick={onBack} aria-label="Back to home">
        ← Back
      </button>

      <h1 className="placeholder-title">My Vocal Range</h1>
      <p className="placeholder-description">
        Sing your lowest comfortable note, then your highest. We track the pitch and remember the
        extremes — this is how SIY knows which keys fit your voice.
      </p>

      {!listening ? (
        <button className="primary-button" onClick={() => void handleStart()}>
          🎤 Start listening
        </button>
      ) : (
        <button className="primary-button" onClick={handleStop}>
          ⏹ Stop
        </button>
      )}

      {listening && (
        <div className="pitch-display">
          <span className="pitch-note">
            {currentMidi !== null ? midiToNoteName(currentMidi) : '—'}
          </span>
          <span className="pitch-hint">Sing a steady note…</span>
        </div>
      )}

      <div className="result-cards">
        <div className="result-card">
          <span className="result-label">Lowest</span>
          <span className="result-value">{low !== null ? midiToNoteName(low) : '—'}</span>
        </div>
        <div className="result-card">
          <span className="result-label">Highest</span>
          <span className="result-value">{high !== null ? midiToNoteName(high) : '—'}</span>
        </div>
      </div>

      {low !== null && high !== null && (
        <>
          <button className="secondary-button" onClick={() => void handleSave()}>
            💾 Save my range
          </button>
          <button className="secondary-button" onClick={handleReset}>
            ↺ Start over
          </button>
        </>
      )}

      {savedAt !== null && !listening && (
        <p className="placeholder-description">
          ✓ Range saved{low !== null && high !== null ? `: ${midiToNoteName(low)}–${midiToNoteName(high)}` : ''}.
        </p>
      )}

      {error && <p className="error-text" role="alert">{error}</p>}
    </div>
  );
}

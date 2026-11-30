import { useEffect, useRef, useState } from 'react';
import type { AnalysisResult, Song, VocalRange } from '../../types';
import { useSongs } from '../../hooks/useSongs';
import { getSongAudio } from '../../storage/songStore';
import { getVocalRange } from '../../storage/vocalRangeStore';
import { generateArrangementId, saveArrangement } from '../../storage/arrangementStore';
import { TransposedPlayer } from '../../audio-engine/playback/TransposedPlayer';
import { renderMelodyGuide } from '../../audio-engine/processing/melodyGuide';
import {
  formatShift,
  midiToNoteName,
  octaveAlternative,
  suggestTransposition,
  transposeKeyName,
} from '../../utils/musicTheory';
import type { AnalysisResponse } from '../../workers/analysis.worker';

interface AnalyzeScreenProps {
  onBack: () => void;
  onSetVocalRange: () => void;
}

type AnalysisState =
  | { status: 'idle' }
  | { status: 'decoding' }
  | { status: 'analyzing'; pct: number }
  | { status: 'done'; result: AnalysisResult }
  | { status: 'error'; message: string };

/** Decode + downmix + downsample to mono PCM at <= 22050 Hz for the analysis worker. */
async function decodeToMono(blob: Blob): Promise<{ pcm: Float32Array; sampleRate: number }> {
  const ctx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    void ctx.close();
  }

  const channels = decoded.numberOfChannels;
  const ratio = Math.max(1, Math.floor(decoded.sampleRate / 22050));
  const outRate = Math.floor(decoded.sampleRate / ratio);
  const outLength = Math.floor(decoded.length / ratio);
  const pcm = new Float32Array(outLength);

  for (let i = 0; i < outLength; i++) {
    let sum = 0;
    const base = i * ratio;
    for (let c = 0; c < channels; c++) {
      sum += decoded.getChannelData(c)[base];
    }
    pcm[i] = sum / channels;
  }
  return { pcm, sampleRate: outRate };
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Milestone 0.1c — Analyze a Song.
 * Key/BPM/chord detection (in a Web Worker), vocal-range-aware transposition,
 * transposed preview playback, piano melody guide, and saving arrangements.
 */
export default function AnalyzeScreen({ onBack, onSetVocalRange }: AnalyzeScreenProps) {
  const { songs, loading: songsLoading } = useSongs();

  const [selectedSongId, setSelectedSongId] = useState<string>('');
  const [analysis, setAnalysis] = useState<AnalysisState>({ status: 'idle' });
  const [vocalRange, setVocalRange] = useState<VocalRange | null>(null);
  const [shift, setShift] = useState(0);
  const [suggestedShift, setSuggestedShift] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [guideBusy, setGuideBusy] = useState(false);
  const [guideUrl, setGuideUrl] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const playerRef = useRef<TransposedPlayer | null>(null);

  // Load the saved vocal range so the banner/suggestion state is correct on entry.
  useEffect(() => {
    void getVocalRange().then(setVocalRange);
  }, []);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      playerRef.current?.dispose();
      if (guideUrl) URL.revokeObjectURL(guideUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedSong: Song | undefined = songs.find((s) => s.id === selectedSongId);

  const resetForSong = () => {
    workerRef.current?.terminate();
    playerRef.current?.dispose();
    playerRef.current = null;
    if (guideUrl) URL.revokeObjectURL(guideUrl);
    setGuideUrl(null);
    setAnalysis({ status: 'idle' });
    setShift(0);
    setSuggestedShift(null);
    setPlaying(false);
    setSaved(false);
    setError(null);
  };

  const handleAnalyze = async () => {
    if (!selectedSong) return;
    setError(null);
    setSaved(false);
    setGuideUrl(null);
    setAnalysis({ status: 'decoding' });

    try {
      const audio = await getSongAudio(selectedSong.id);
      if (!audio) throw new Error('Song audio missing');

      const { pcm, sampleRate } = await decodeToMono(audio);

      workerRef.current?.terminate();
      const worker = new Worker(new URL('../../workers/analysis.worker.ts', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;

      const result = await new Promise<AnalysisResult>((resolve, reject) => {
        worker.onmessage = (e: MessageEvent<AnalysisResponse>) => {
          const msg = e.data;
          if (msg.type === 'progress') {
            setAnalysis({ status: 'analyzing', pct: msg.pct });
          } else if (msg.type === 'result') {
            resolve(msg.result);
          } else {
            reject(new Error(msg.message));
          }
        };
        worker.onerror = () => reject(new Error('Analysis worker failed'));
        const copy = pcm.slice(); // transferable copy
        worker.postMessage({ pcm: copy, sampleRate }, [copy.buffer]);
      });

      setAnalysis({ status: 'done', result });

      // Suggest a transposition if the user has a saved vocal range.
      const vocal = await getVocalRange();
      setVocalRange(vocal);
      if (vocal && result.melodyRange) {
        const suggestion = suggestTransposition(result.melodyRange, {
          low: vocal.low,
          high: vocal.high,
        });
        setSuggestedShift(suggestion);
        setShift(Math.max(-6, Math.min(6, suggestion)));
      }
    } catch (err) {
      setAnalysis({
        status: 'error',
        message: err instanceof Error ? err.message : 'Analysis failed.',
      });
    }
  };

  const handlePlayPause = async () => {
    if (!selectedSong) return;
    setError(null);
    try {
      if (playing && playerRef.current) {
        playerRef.current.pause();
        setPlaying(false);
        return;
      }
      if (!playerRef.current) {
        const audio = await getSongAudio(selectedSong.id);
        if (!audio) throw new Error('Song audio missing');
        const player = new TransposedPlayer();
        player.onEnded = () => setPlaying(false);
        await player.load(audio, shift);
        playerRef.current = player;
      }
      await playerRef.current.play();
      setPlaying(true);
    } catch {
      setError('Playback failed. This browser may not support this audio format.');
      setPlaying(false);
    }
  };

  const handleShiftChange = (next: number) => {
    const clamped = Math.max(-6, Math.min(6, next));
    setShift(clamped);
    // Reload the player so the new shift takes effect.
    playerRef.current?.dispose();
    playerRef.current = null;
    setPlaying(false);
    setSaved(false);
  };

  const handleGuide = async () => {
    if (analysis.status !== 'done' || guideBusy) return;
    setGuideBusy(true);
    setError(null);
    try {
      const blob = await renderMelodyGuide(analysis.result.melodyNotes, analysis.result.bpm, shift);
      if (!blob) {
        setError('No clear melody detected in this recording to build a guide from.');
        return;
      }
      if (guideUrl) URL.revokeObjectURL(guideUrl);
      setGuideUrl(URL.createObjectURL(blob));
    } finally {
      setGuideBusy(false);
    }
  };

  const handleSaveArrangement = async () => {
    if (analysis.status !== 'done' || !selectedSong) return;
    await saveArrangement({
      id: generateArrangementId(),
      songId: selectedSong.id,
      songTitle: selectedSong.title,
      semitoneShift: shift,
      keyName: transposeKeyName(analysis.result.keyName, shift),
      bpm: analysis.result.bpm,
      createdAt: Date.now(),
    });
    setSaved(true);
  };

  const result = analysis.status === 'done' ? analysis.result : null;
  const transposedKey = result ? transposeKeyName(result.keyName, shift) : null;
  const octaveAlt = suggestedShift !== null ? octaveAlternative(suggestedShift) : null;

  return (
    <div className="screen">
      <button className="back-button" onClick={onBack} aria-label="Back to home">
        ← Back
      </button>

      <h1 className="placeholder-title">Analyze a Song</h1>
      <p className="placeholder-description">
        Key, BPM, and chords are estimates from heuristic analysis — trust your ears first.
      </p>

      {vocalRange === null ? (
        <div className="notice-card">
          <p>
            🎤 No vocal range saved yet. SIY can still analyze, but it can't suggest your best key
            without knowing your voice.
          </p>
          <button className="notice-button" onClick={onSetVocalRange}>
            Set up my vocal range
          </button>
        </div>
      ) : (
        <p className="vocal-range-pill">
          Your range: {midiToNoteName(vocalRange.low)}–{midiToNoteName(vocalRange.high)}
        </p>
      )}

      {songsLoading ? (
        <p className="placeholder-description">Loading…</p>
      ) : songs.length === 0 ? (
        <p className="placeholder-description">Add a song first — your library is empty.</p>
      ) : (
        <>
          <label className="field-label" htmlFor="analyze-song">
            Song
          </label>
          <select
            id="analyze-song"
            className="select-input"
            value={selectedSongId}
            onChange={(e) => {
              setSelectedSongId(e.target.value);
              resetForSong();
            }}
          >
            <option value="">Choose a song…</option>
            {songs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>

          {selectedSong && analysis.status === 'idle' && (
            <button className="primary-button" onClick={() => void handleAnalyze()}>
              🔍 Analyze
            </button>
          )}

          {analysis.status === 'decoding' && (
            <p className="placeholder-description">Decoding audio…</p>
          )}
          {analysis.status === 'analyzing' && (
            <div className="progress-wrap">
              <div className="progress-bar" style={{ width: `${analysis.pct}%` }} />
              <p className="placeholder-description">Analyzing… {analysis.pct}%</p>
            </div>
          )}
          {analysis.status === 'error' && (
            <p className="error-text" role="alert">{analysis.message}</p>
          )}

          {result && (
            <>
              <div className="result-cards">
                <div className="result-card">
                  <span className="result-label">Key</span>
                  <span className="result-value">{result.keyName}</span>
                </div>
                <div className="result-card">
                  <span className="result-label">BPM</span>
                  <span className="result-value">{result.bpm}</span>
                </div>
                {result.melodyRange && (
                  <div className="result-card">
                    <span className="result-label">Melody range</span>
                    <span className="result-value">
                      {midiToNoteName(result.melodyRange.low)}–{midiToNoteName(result.melodyRange.high)}
                    </span>
                  </div>
                )}
              </div>

              {result.chords.length > 0 && (
                <>
                  <h2 className="section-heading">Chords</h2>
                  <div className="chord-strip">
                    {result.chords.map((c, i) => (
                      <span key={`${c.time}-${i}`} className="chord-chip" title={formatTime(c.time)}>
                        {c.chord}
                      </span>
                    ))}
                  </div>
                </>
              )}

              <h2 className="section-heading">Transpose</h2>
              {suggestedShift !== null && (
                <p className="placeholder-description">
                  Based on your vocal range, we suggest {formatShift(suggestedShift)}.
                </p>
              )}
              {octaveAlt !== null && (
                <p className="tip-text">
                  💡 Big shifts can sound warbly in preview. {formatShift(octaveAlt)} puts you in the
                  same key ({result ? transposeKeyName(result.keyName, suggestedShift ?? 0) : ''}) from
                  the other direction —{' '}
                  <button className="tip-button" onClick={() => handleShiftChange(octaveAlt)}>
                    try {formatShift(octaveAlt)}
                  </button>
                </p>
              )}
              <div className="stepper">
                <button className="stepper-button" onClick={() => handleShiftChange(shift - 1)} disabled={shift <= -6}>
                  −
                </button>
                <span className="stepper-value">
                  {formatShift(shift)}
                  {transposedKey && shift !== 0 ? ` → ${transposedKey}` : ''}
                </span>
                <button className="stepper-button" onClick={() => handleShiftChange(shift + 1)} disabled={shift >= 6}>
                  +
                </button>
              </div>

              <button className="primary-button" onClick={() => void handlePlayPause()}>
                {playing ? '⏸ Pause preview' : '▶ Play transposed preview'}
              </button>

              <button className="secondary-button" onClick={() => void handleGuide()} disabled={guideBusy}>
                {guideBusy ? 'Rendering guide…' : '🎹 Generate piano melody guide'}
              </button>

              {guideUrl && (
                <audio className="guide-player" controls src={guideUrl}>
                  Your browser does not support audio playback.
                </audio>
              )}

              <button className="secondary-button" onClick={() => void handleSaveArrangement()} disabled={saved}>
                {saved ? '✓ Saved to My Arrangements' : '💾 Save as arrangement'}
              </button>
            </>
          )}

          {error && <p className="error-text" role="alert">{error}</p>}
        </>
      )}
    </div>
  );
}

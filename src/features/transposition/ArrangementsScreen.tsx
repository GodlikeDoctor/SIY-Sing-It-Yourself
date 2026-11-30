import { useEffect, useRef, useState } from 'react';
import { deleteArrangement, getAllArrangements } from '../../storage/arrangementStore';
import { getSongAudio } from '../../storage/songStore';
import { TransposedPlayer } from '../../audio-engine/playback/TransposedPlayer';
import { formatShift } from '../../utils/musicTheory';
import type { Arrangement } from '../../types';

interface ArrangementsScreenProps {
  onBack: () => void;
}

/**
 * Milestone 0.1c — My Arrangements.
 * Saved customized versions of songs, playable in their transposed key.
 */
export default function ArrangementsScreen({ onBack }: ArrangementsScreenProps) {
  const [arrangements, setArrangements] = useState<Arrangement[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const playerRef = useRef<TransposedPlayer | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      setArrangements(await getAllArrangements());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    return () => {
      playerRef.current?.dispose();
    };
  }, []);

  const handlePlayPause = async (arrangement: Arrangement) => {
    if (busyId) return;
    setError(null);

    if (activeId === arrangement.id && playerRef.current) {
      if (isPlaying) {
        playerRef.current.pause();
        setIsPlaying(false);
      } else {
        await playerRef.current.play();
        setIsPlaying(true);
      }
      return;
    }

    setBusyId(arrangement.id);
    try {
      playerRef.current?.dispose();
      const audio = await getSongAudio(arrangement.songId);
      if (!audio) {
        setError(`Original audio for "${arrangement.songTitle}" is missing — was the song deleted?`);
        return;
      }
      const player = new TransposedPlayer();
      player.onEnded = () => {
        setIsPlaying(false);
        setActiveId(null);
      };
      await player.load(audio, arrangement.semitoneShift);
      playerRef.current = player;
      await player.play();
      setActiveId(arrangement.id);
      setIsPlaying(true);
    } catch {
      setError('Playback failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (arrangement: Arrangement) => {
    if (!window.confirm(`Delete the ${formatShift(arrangement.semitoneShift)} arrangement of "${arrangement.songTitle}"?`)) return;
    if (activeId === arrangement.id) {
      playerRef.current?.dispose();
      playerRef.current = null;
      setActiveId(null);
      setIsPlaying(false);
    }
    await deleteArrangement(arrangement.id);
    await refresh();
  };

  return (
    <div className="screen">
      <button className="back-button" onClick={onBack} aria-label="Back to home">
        ← Back
      </button>

      <h1 className="placeholder-title">My Arrangements</h1>

      {loading ? (
        <p className="placeholder-description">Loading…</p>
      ) : arrangements.length === 0 ? (
        <p className="placeholder-description">
          No arrangements yet. Analyze a song, find your key, and save it here.
        </p>
      ) : (
        <ul className="song-list">
          {arrangements.map((a) => {
            const isActive = activeId === a.id;
            const isBusy = busyId === a.id;
            return (
              <li key={a.id} className={`song-row${isActive ? ' song-row--active' : ''}`}>
                <button
                  className="song-play-button"
                  onClick={() => void handlePlayPause(a)}
                  disabled={isBusy}
                  aria-label={isActive && isPlaying ? `Pause ${a.songTitle}` : `Play ${a.songTitle}`}
                >
                  {isBusy ? '…' : isActive && isPlaying ? '⏸' : '▶'}
                </button>

                <div className="song-info">
                  <span className="song-title">{a.songTitle}</span>
                  <span className="song-meta">
                    {a.keyName} · {formatShift(a.semitoneShift)} · {a.bpm} BPM
                  </span>
                </div>

                <button
                  className="song-delete-button"
                  onClick={() => void handleDelete(a)}
                  aria-label={`Delete arrangement of ${a.songTitle}`}
                >
                  🗑
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {error && <p className="error-text" role="alert">{error}</p>}
    </div>
  );
}

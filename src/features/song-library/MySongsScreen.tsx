import { useEffect, useRef, useState } from 'react';
import { AudioPlayer } from '../../audio-engine/playback/AudioPlayer';
import { getSongAudio } from '../../storage/songStore';
import { useSongs } from '../../hooks/useSongs';

interface MySongsScreenProps {
  onBack: () => void;
  onAddSong: () => void;
}

function formatDuration(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '--:--';
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatSize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Milestone 0.1b — My Songs.
 * List, play/pause, and delete locally stored songs. One song plays at a time.
 */
export default function MySongsScreen({ onBack, onAddSong }: MySongsScreenProps) {
  const { songs, loading, removeSong } = useSongs();

  const playerRef = useRef<AudioPlayer | null>(null);
  const [activeSongId, setActiveSongId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [busySongId, setBusySongId] = useState<string | null>(null);

  // Dispose the player when leaving the screen.
  useEffect(() => {
    return () => {
      playerRef.current?.dispose();
      playerRef.current = null;
    };
  }, []);

  const handlePlayPause = async (songId: string) => {
    if (busySongId) return;

    // Tapping the active song toggles play/pause.
    if (activeSongId === songId && playerRef.current) {
      if (isPlaying) {
        playerRef.current.pause();
        setIsPlaying(false);
      } else {
        await playerRef.current.play();
        setIsPlaying(true);
      }
      return;
    }

    // Switching songs: stop the old one, load the new one.
    setBusySongId(songId);
    try {
      playerRef.current?.dispose();
      const player = new AudioPlayer();
      player.onEnded = () => {
        setIsPlaying(false);
        setActiveSongId(null);
      };
      playerRef.current = player;

      const audio = await getSongAudio(songId);
      if (!audio) throw new Error('Song audio missing');

      await player.load(audio);
      await player.play();
      setActiveSongId(songId);
      setIsPlaying(true);
    } catch {
      setActiveSongId(null);
      setIsPlaying(false);
    } finally {
      setBusySongId(null);
    }
  };

  const handleDelete = async (songId: string, title: string) => {
    if (!window.confirm(`Remove "${title}" from My Songs?`)) return;
    if (activeSongId === songId) {
      playerRef.current?.dispose();
      playerRef.current = null;
      setActiveSongId(null);
      setIsPlaying(false);
    }
    await removeSong(songId);
  };

  return (
    <div className="screen">
      <button className="back-button" onClick={onBack} aria-label="Back to home">
        ← Back
      </button>

      <h1 className="placeholder-title">My Songs</h1>

      {loading ? (
        <p className="placeholder-description">Loading…</p>
      ) : songs.length === 0 ? (
        <div className="empty-state">
          <p className="placeholder-description">No songs yet. Add your first one.</p>
          <button className="primary-button" onClick={onAddSong}>
            ➕ Add a Song
          </button>
        </div>
      ) : (
        <ul className="song-list">
          {songs.map((song) => {
            const isActive = activeSongId === song.id;
            const isBusy = busySongId === song.id;
            return (
              <li key={song.id} className={`song-row${isActive ? ' song-row--active' : ''}`}>
                <button
                  className="song-play-button"
                  onClick={() => void handlePlayPause(song.id)}
                  disabled={isBusy}
                  aria-label={isActive && isPlaying ? `Pause ${song.title}` : `Play ${song.title}`}
                >
                  {isBusy ? '…' : isActive && isPlaying ? '⏸' : '▶'}
                </button>

                <div className="song-info">
                  <span className="song-title">{song.title}</span>
                  <span className="song-meta">
                    {formatDuration(song.duration)} · {formatSize(song.size)}
                  </span>
                </div>

                <button
                  className="song-delete-button"
                  onClick={() => void handleDelete(song.id, song.title)}
                  aria-label={`Delete ${song.title}`}
                >
                  🗑
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

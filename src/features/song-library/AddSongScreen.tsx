import { useRef, useState } from 'react';
import { useSongs } from '../../hooks/useSongs';

interface AddSongScreenProps {
  onBack: () => void;
  onSaved: () => void;
}

const MAX_FILE_SIZE_MB = 50;

/**
 * Milestone 0.1b — Add a Song.
 * Pick an audio file from the device, give it a title, save it locally.
 */
export default function AddSongScreen({ onBack, onSaved }: AddSongScreenProps) {
  const { addSong } = useSongs();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleFileChosen = (chosen: File | undefined) => {
    setError(null);
    if (!chosen) return;

    const isAudio = chosen.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac|webm)$/i.test(chosen.name);
    if (!isAudio) {
      setError('That doesn\'t look like an audio file. Pick an MP3, WAV, M4A, or similar.');
      return;
    }
    if (chosen.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      setError(`Files over ${MAX_FILE_SIZE_MB} MB aren't supported yet.`);
      return;
    }

    setFile(chosen);
    setTitle(chosen.name.replace(/\.[^.]+$/, ''));
  };

  const handleSave = async () => {
    if (!file || saving) return;
    setSaving(true);
    setError(null);
    try {
      await addSong(file, title);
      onSaved();
    } catch {
      setError('Couldn\'t save the song. Storage may be full or blocked in this browser.');
      setSaving(false);
    }
  };

  return (
    <div className="screen">
      <button className="back-button" onClick={onBack} aria-label="Back to home">
        ← Back
      </button>

      <h1 className="placeholder-title">Add a Song</h1>
      <p className="placeholder-description">
        Choose an audio file from your device. It stays on this device — nothing is uploaded anywhere.
      </p>

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        className="visually-hidden"
        onChange={(e) => handleFileChosen(e.target.files?.[0])}
      />

      <button className="file-pick-button" onClick={() => fileInputRef.current?.click()}>
        {file ? `🎵 ${file.name}` : '📁 Choose an audio file'}
      </button>

      {file && (
        <>
          <label className="field-label" htmlFor="song-title">
            Song title
          </label>
          <input
            id="song-title"
            className="text-input"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Song title"
            maxLength={120}
          />

          <button className="primary-button" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save to My Songs'}
          </button>
        </>
      )}

      {error && <p className="error-text" role="alert">{error}</p>}
    </div>
  );
}

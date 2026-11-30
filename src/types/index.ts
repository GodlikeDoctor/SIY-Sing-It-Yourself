/**
 * Shared application types.
 */

export type ScreenId =
  | 'home'
  | 'my-songs'
  | 'add-song'
  | 'analyze'
  | 'vocal-range'
  | 'arrangements';

/** A song stored on the device (Milestone 0.1b). */
export interface Song {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  /** File size in bytes. */
  size: number;
  /** Duration in seconds, if it could be determined at import. */
  duration?: number;
  /** Unix timestamp (ms) of when the song was added. */
  addedAt: number;
  /** The audio data itself. */
  audio: Blob;
}

/** Song metadata without the audio blob — used for list rendering. */
export type SongMeta = Omit<Song, 'audio'>;

/* ---------- Milestone 0.1c: analysis, vocal range, arrangements ---------- */

/** A detected chord at a point in time. */
export interface ChordEvent {
  /** Seconds from song start. */
  time: number;
  /** Display label, e.g. "C", "F#m". */
  chord: string;
  /** 0 = C, 1 = C#, ... 11 = B */
  root: number;
  quality: 'major' | 'minor';
}

/** One note of the approximate melody guide (one per beat). */
export interface MelodyNote {
  time: number;
  /** MIDI note number. */
  midi: number;
}

export interface AnalysisResult {
  bpm: number;
  /** 0 = C ... 11 = B */
  keyRoot: number;
  keyMode: 'major' | 'minor';
  /** Display label, e.g. "A", "C#m". */
  keyName: string;
  chords: ChordEvent[];
  /** Estimated melody tessitura (MIDI), from the dominant pitch track. */
  melodyRange: { low: number; high: number } | null;
  /** Approximate per-beat melody for the piano guide. */
  melodyNotes: MelodyNote[];
  duration: number;
}

/** The user's comfortable vocal range, in MIDI note numbers. */
export interface VocalRange {
  id: 'main';
  low: number;
  high: number;
  updatedAt: number;
}

/** A saved, customized version of a song. */
export interface Arrangement {
  id: string;
  songId: string;
  songTitle: string;
  /** Semitones up (+) or down (-) from the original key. */
  semitoneShift: number;
  /** Key after transposition, e.g. "G". */
  keyName: string;
  bpm: number;
  createdAt: number;
}

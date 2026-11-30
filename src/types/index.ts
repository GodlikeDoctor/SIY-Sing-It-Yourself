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

/**
 * useSongs — React hook bridging the storage layer and the UI.
 * Features consume this; they never touch IndexedDB directly.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  deleteSong,
  generateSongId,
  getAllSongs,
  saveSong,
} from '../storage/songStore';
import type { Song } from '../types';

/** Duration in seconds, measured by decoding the file; undefined on failure. */
async function measureDuration(file: File): Promise<number | undefined> {
  try {
    const ctx = new AudioContext();
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    const duration = buffer.duration;
    void ctx.close();
    return duration;
  } catch {
    return undefined;
  }
}

export interface UseSongsResult {
  songs: Song[];
  loading: boolean;
  addSong: (file: File, title: string) => Promise<Song>;
  removeSong: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

export function useSongs(): UseSongsResult {
  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setSongs(await getAllSongs());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const addSong = useCallback(
    async (file: File, title: string): Promise<Song> => {
      const duration = await measureDuration(file);
      const song: Song = {
        id: generateSongId(),
        title: title.trim() || file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
        mimeType: file.type || 'audio/*',
        size: file.size,
        duration,
        addedAt: Date.now(),
        audio: file,
      };
      await saveSong(song);
      await refresh();
      return song;
    },
    [refresh],
  );

  const removeSong = useCallback(
    async (id: string) => {
      await deleteSong(id);
      await refresh();
    },
    [refresh],
  );

  return { songs, loading, addSong, removeSong, refresh };
}

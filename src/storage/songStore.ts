/**
 * Song persistence layer (local-first, per ADR-003).
 * Songs live in IndexedDB; nothing leaves the device.
 */

import { getDb, promisifyRequest, STORES } from './db';
import type { Song, SongMeta } from '../types';

export function generateSongId(): string {
  return crypto.randomUUID();
}

export async function saveSong(song: Song): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(STORES.songs, 'readwrite');
  await promisifyRequest(tx.objectStore(STORES.songs).put(song));
}

export async function getAllSongs(): Promise<Song[]> {
  const db = await getDb();
  const tx = db.transaction(STORES.songs, 'readonly');
  const songs = await promisifyRequest(tx.objectStore(STORES.songs).getAll() as IDBRequest<Song[]>);
  // Newest first.
  return songs.sort((a, b) => b.addedAt - a.addedAt);
}

export async function getSongMetaList(): Promise<SongMeta[]> {
  const songs = await getAllSongs();
  return songs.map(({ audio: _audio, ...meta }) => meta);
}

export async function getSongAudio(id: string): Promise<Blob | null> {
  const db = await getDb();
  const tx = db.transaction(STORES.songs, 'readonly');
  const song = await promisifyRequest(tx.objectStore(STORES.songs).get(id) as IDBRequest<Song | undefined>);
  return song?.audio ?? null;
}

export async function deleteSong(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(STORES.songs, 'readwrite');
  await promisifyRequest(tx.objectStore(STORES.songs).delete(id));
}

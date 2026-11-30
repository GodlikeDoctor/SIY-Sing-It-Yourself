/**
 * Vocal range persistence (single record, id 'main').
 */

import { getDb, promisifyRequest, STORES } from './db';
import type { VocalRange } from '../types';

export async function saveVocalRange(low: number, high: number): Promise<VocalRange> {
  const range: VocalRange = { id: 'main', low, high, updatedAt: Date.now() };
  const db = await getDb();
  const tx = db.transaction(STORES.vocalProfile, 'readwrite');
  await promisifyRequest(tx.objectStore(STORES.vocalProfile).put(range));
  return range;
}

export async function getVocalRange(): Promise<VocalRange | null> {
  const db = await getDb();
  const tx = db.transaction(STORES.vocalProfile, 'readonly');
  const range = await promisifyRequest(
    tx.objectStore(STORES.vocalProfile).get('main') as IDBRequest<VocalRange | undefined>,
  );
  return range ?? null;
}

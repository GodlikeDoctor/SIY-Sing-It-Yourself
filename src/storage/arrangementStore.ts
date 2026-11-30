/**
 * Arrangement persistence — saved customized versions of songs.
 */

import { getDb, promisifyRequest, STORES } from './db';
import type { Arrangement } from '../types';

export function generateArrangementId(): string {
  return crypto.randomUUID();
}

export async function saveArrangement(arrangement: Arrangement): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(STORES.arrangements, 'readwrite');
  await promisifyRequest(tx.objectStore(STORES.arrangements).put(arrangement));
}

export async function getAllArrangements(): Promise<Arrangement[]> {
  const db = await getDb();
  const tx = db.transaction(STORES.arrangements, 'readonly');
  const all = await promisifyRequest(
    tx.objectStore(STORES.arrangements).getAll() as IDBRequest<Arrangement[]>,
  );
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteArrangement(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(STORES.arrangements, 'readwrite');
  await promisifyRequest(tx.objectStore(STORES.arrangements).delete(id));
}

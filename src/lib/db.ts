import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Sketch, SongStructure } from '../types';

export interface AudioRecord {
  sketchId: string;
  /** Safari の Blob 保存の不具合を避けるため ArrayBuffer で保存 */
  data: ArrayBuffer;
  mime: string;
  rev: string;
  peaks: number[];
}

export interface RecChunk {
  id?: number;
  session: string;
  idx: number;
  sampleRate: number;
  data: Float32Array;
  startedAt: number;
}

interface SketchDB extends DBSchema {
  sketches: { key: string; value: Sketch };
  songs: { key: string; value: SongStructure };
  audio: { key: string; value: AudioRecord };
  recChunks: { key: number; value: RecChunk; indexes: { session: string } };
  kv: { key: string; value: unknown };
}

let dbp: Promise<IDBPDatabase<SketchDB>> | null = null;

export function db() {
  if (!dbp) {
    dbp = openDB<SketchDB>('sketch-chord-studio', 1, {
      upgrade(d) {
        d.createObjectStore('sketches', { keyPath: 'id' });
        d.createObjectStore('songs', { keyPath: 'id' });
        d.createObjectStore('audio', { keyPath: 'sketchId' });
        const rc = d.createObjectStore('recChunks', { keyPath: 'id', autoIncrement: true });
        rc.createIndex('session', 'session');
        d.createObjectStore('kv');
      },
    });
  }
  return dbp;
}

export async function getAllSketches() {
  return (await db()).getAll('sketches');
}
export async function putSketch(s: Sketch) {
  await (await db()).put('sketches', s);
}
export async function deleteSketchHard(id: string) {
  const d = await db();
  await d.delete('sketches', id);
  await d.delete('audio', id);
}

export async function getAllSongs() {
  return (await db()).getAll('songs');
}
export async function putSong(s: SongStructure) {
  await (await db()).put('songs', s);
}
export async function deleteSongHard(id: string) {
  await (await db()).delete('songs', id);
}

export async function getAudio(id: string) {
  return (await db()).get('audio', id);
}
export async function putAudio(rec: AudioRecord) {
  await (await db()).put('audio', rec);
}
export async function deleteAudio(id: string) {
  await (await db()).delete('audio', id);
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get('kv', key)) as T | undefined;
}
export async function kvSet(key: string, value: unknown) {
  await (await db()).put('kv', value, key);
}

// ---- 録音中の自動保存チャンク ----
export async function addRecChunk(c: RecChunk) {
  await (await db()).add('recChunks', c);
}
export async function getRecChunks(session: string) {
  const all = await (await db()).getAllFromIndex('recChunks', 'session', session);
  return all.sort((a, b) => a.idx - b.idx);
}
export async function listRecSessions(): Promise<{ session: string; startedAt: number; sampleRate: number }[]> {
  const all = await (await db()).getAll('recChunks');
  const map = new Map<string, { session: string; startedAt: number; sampleRate: number }>();
  for (const c of all) if (!map.has(c.session)) map.set(c.session, { session: c.session, startedAt: c.startedAt, sampleRate: c.sampleRate });
  return [...map.values()];
}
export async function clearRecSession(session: string) {
  const d = await db();
  const tx = d.transaction('recChunks', 'readwrite');
  const keys = await tx.store.index('session').getAllKeys(session);
  await Promise.all(keys.map((k) => tx.store.delete(k)));
  await tx.done;
}

// Supabase 経由の iPhone ⇔ PC 同期（最終更新日時が新しい方を採用）
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Sketch, SongStructure } from '../types';
import {
  deleteSketchHard,
  deleteSongHard,
  getAllSketches,
  getAllSongs,
  getAudio,
  kvSet,
  putAudio,
  putSketch,
  putSong,
} from './db';
import { computePeaks } from './audio/wav';

const BUCKET = 'audio';

interface Row<T> {
  id: string;
  data: T;
  audio_rev?: string | null;
  deleted: boolean;
  updated_at: string;
}

export interface SyncReport {
  pulled: number;
  pushed: number;
  errors: string[];
}

function audioPath(userId: string, id: string) {
  return `${userId}/${id}.wav`;
}

export async function syncAll(sb: SupabaseClient): Promise<SyncReport> {
  const { data: userData, error: userErr } = await sb.auth.getUser();
  if (userErr || !userData.user) throw new Error('ログインしていません');
  const uid = userData.user.id;
  const report: SyncReport = { pulled: 0, pushed: 0, errors: [] };

  // ---------- スケッチ ----------
  {
    const { data, error } = await sb.from('sketches').select('id,data,audio_rev,deleted,updated_at');
    if (error) throw new Error(`スケッチの取得に失敗: ${error.message}`);
    const remote = (data ?? []) as Row<Sketch>[];
    const locals = new Map((await getAllSketches()).map((s) => [s.id, s]));
    const remoteIds = new Set<string>();

    for (const r of remote) {
      remoteIds.add(r.id);
      const local = locals.get(r.id);
      const rUpdated = Date.parse(r.updated_at);
      if (r.deleted) {
        if (local && local.updatedAt <= rUpdated) {
          await deleteSketchHard(r.id);
          locals.delete(r.id);
          report.pulled++;
        }
        continue;
      }
      if (!local || rUpdated > local.updatedAt) {
        const next: Sketch = { ...r.data, syncStatus: 'synced', remoteAudioRev: r.audio_rev ?? null, deleted: false };
        await putSketch(next);
        locals.set(r.id, next);
        report.pulled++;
      } else if (rUpdated === local.updatedAt && local.syncStatus !== 'synced') {
        const next: Sketch = { ...local, syncStatus: 'synced', remoteAudioRev: r.audio_rev ?? null };
        await putSketch(next);
        locals.set(r.id, next);
      } else if (local.remoteAudioRev !== (r.audio_rev ?? null)) {
        const next: Sketch = { ...local, remoteAudioRev: r.audio_rev ?? null };
        await putSketch(next);
        locals.set(r.id, next);
      }
    }

    for (const s of locals.values()) {
      if (s.syncStatus === 'synced' && remoteIds.has(s.id)) continue;
      try {
        if (s.deleted) {
          await upsertRow(sb, 'sketches', { id: s.id, data: s, deleted: true, updated_at: new Date(s.updatedAt).toISOString(), audio_rev: null });
          await sb.storage.from(BUCKET).remove([audioPath(uid, s.id)]);
          await deleteSketchHard(s.id);
          report.pushed++;
          continue;
        }
        let remoteAudioRev = s.remoteAudioRev;
        if (s.hasAudio && s.audioRev && s.audioRev !== s.remoteAudioRev) {
          const a = await getAudio(s.id);
          if (a && a.rev === s.audioRev) {
            const { error } = await sb.storage
              .from(BUCKET)
              .upload(audioPath(uid, s.id), new Blob([a.data], { type: 'audio/wav' }), { upsert: true, contentType: 'audio/wav' });
            if (error) throw new Error(`録音のアップロードに失敗（${s.title}）: ${error.message}`);
            remoteAudioRev = s.audioRev;
          }
        } else if (!s.hasAudio && s.remoteAudioRev) {
          await sb.storage.from(BUCKET).remove([audioPath(uid, s.id)]);
          remoteAudioRev = null;
        }
        const data: Sketch = { ...s, remoteAudioRev, syncStatus: 'synced' };
        await upsertRow(sb, 'sketches', {
          id: s.id,
          data,
          deleted: false,
          updated_at: new Date(s.updatedAt).toISOString(),
          audio_rev: remoteAudioRev,
        });
        await putSketch(data);
        report.pushed++;
      } catch (e) {
        report.errors.push((e as Error).message);
      }
    }
  }

  // ---------- 曲メモ ----------
  {
    const { data, error } = await sb.from('songs').select('id,data,deleted,updated_at');
    if (error) throw new Error(`曲メモの取得に失敗: ${error.message}`);
    const remote = (data ?? []) as Row<SongStructure>[];
    const locals = new Map((await getAllSongs()).map((s) => [s.id, s]));
    const remoteIds = new Set<string>();
    for (const r of remote) {
      remoteIds.add(r.id);
      const local = locals.get(r.id);
      const rUpdated = Date.parse(r.updated_at);
      if (r.deleted) {
        if (local && local.updatedAt <= rUpdated) {
          await deleteSongHard(r.id);
          locals.delete(r.id);
          report.pulled++;
        }
        continue;
      }
      if (!local || rUpdated > local.updatedAt) {
        const next = { ...r.data, syncStatus: 'synced' as const, deleted: false };
        await putSong(next);
        locals.set(r.id, next);
        report.pulled++;
      } else if (rUpdated === local.updatedAt && local.syncStatus !== 'synced') {
        const next = { ...local, syncStatus: 'synced' as const };
        await putSong(next);
        locals.set(r.id, next);
      }
    }
    for (const s of locals.values()) {
      if (s.syncStatus === 'synced' && remoteIds.has(s.id)) continue;
      try {
        await upsertRow(sb, 'songs', { id: s.id, data: { ...s, syncStatus: 'synced' }, deleted: !!s.deleted, updated_at: new Date(s.updatedAt).toISOString() });
        if (s.deleted) await deleteSongHard(s.id);
        else await putSong({ ...s, syncStatus: 'synced' });
        report.pushed++;
      } catch (e) {
        report.errors.push((e as Error).message);
      }
    }
  }

  await kvSet('lastSyncAt', Date.now());
  return report;
}

async function upsertRow(sb: SupabaseClient, table: string, row: Record<string, unknown>) {
  const { error } = await sb.from(table).upsert(row, { onConflict: 'id' });
  if (error) throw new Error(`${table} の保存に失敗: ${error.message}`);
}

/** 録音データをローカルから取得。なければクラウドからダウンロードしてキャッシュ */
export async function ensureAudio(sketch: Sketch, sb: SupabaseClient | null): Promise<Blob | null> {
  if (!sketch.hasAudio) return null;
  const local = await getAudio(sketch.id);
  if (local && (local.rev === sketch.audioRev || !sketch.remoteAudioRev)) return new Blob([local.data], { type: local.mime });
  if (!sb || !sketch.remoteAudioRev) return local ? new Blob([local.data], { type: local.mime }) : null;
  const { data: userData } = await sb.auth.getUser();
  if (!userData.user) return null;
  const { data, error } = await sb.storage.from(BUCKET).download(audioPath(userData.user.id, sketch.id));
  if (error || !data) throw new Error(`録音のダウンロードに失敗: ${error?.message ?? ''}`);
  const buf = await data.arrayBuffer();
  let peaks: number[] = [];
  try {
    peaks = peaksFromWav(buf);
  } catch {
    /* noop */
  }
  await putAudio({ sketchId: sketch.id, data: buf, mime: 'audio/wav', rev: sketch.remoteAudioRev, peaks });
  return new Blob([buf], { type: 'audio/wav' });
}

/** 16bit PCM WAV から波形ピークを計算 */
export function peaksFromWav(buf: ArrayBuffer): number[] {
  const v = new DataView(buf);
  const numCh = v.getUint16(22, true);
  // data チャンクを探す
  let p = 12;
  while (p + 8 < v.byteLength) {
    const id = String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3));
    const size = v.getUint32(p + 4, true);
    if (id === 'data') {
      const n = Math.floor(Math.min(size, v.byteLength - p - 8) / 2 / numCh);
      const samples = new Float32Array(n);
      for (let i = 0; i < n; i++) samples[i] = v.getInt16(p + 8 + i * 2 * numCh, true) / 32768;
      return computePeaks(samples);
    }
    p += 8 + size;
  }
  return [];
}

import { zipSync } from 'fflate';
import type { Instrument, Settings, Sketch, SongStructure } from '../types';
import { SKETCH_STATUS_LABEL } from '../types';
import { buildMidi, keySignature, type MidiTrack } from './midi';
import { chordName, keyName, midiNoteName } from './music/theory';
import { beatsPerBar, buildTimeline } from './audio/timeline';

// ---- ファイル名 ----
export function sanitize(s: string) {
  return s
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 60);
}

/** 例: 007_サビ案_120bpm_Am_Chorus */
export function baseFileName(s: Sketch) {
  const parts = [String(s.serial).padStart(3, '0'), sanitize(s.title || 'スケッチ')];
  if (s.bpm) parts.push(`${Math.round(s.bpm)}bpm`);
  if (s.musicalKey != null && s.scale) parts.push(keyName(s.musicalKey, s.scale));
  if (s.sectionTag) parts.push(sanitize(s.sectionTag));
  return parts.filter(Boolean).join('_');
}

// ---- MIDI ----
const GM_PROGRAM: Record<Instrument, number> = { piano: 0, epiano: 4, pad: 89, guitar: 25 };

export function sketchHasMidiContent(s: Sketch) {
  return s.chordProgression.length > 0 || s.melody.some((n) => n.pitch != null);
}

export function sketchToMidi(s: Sketch, settings: Settings): Uint8Array {
  const timeSig = s.timeSig ?? settings.timeSig;
  const tl = buildTimeline(s.chordProgression, s.melody, timeSig);
  const tracks: MidiTrack[] = [];
  if (tl.chords.length) {
    tracks.push({
      name: 'Chords',
      channel: 0,
      program: GM_PROGRAM[settings.instrument],
      notes: tl.chords.flatMap((c) => c.notes.map((p) => ({ start: c.start, duration: c.dur, pitch: p, velocity: 80 }))),
    });
    if (settings.midiBassTrack) {
      tracks.push({
        name: 'Bass',
        channel: 1,
        program: 33,
        notes: tl.chords.map((c) => ({ start: c.start, duration: c.dur, pitch: c.bass, velocity: 90 })),
      });
    }
  }
  if (tl.melody.length) {
    tracks.push({
      name: 'Melody',
      channel: 2,
      program: 0,
      notes: tl.melody.map((n) => ({ start: n.start, duration: n.dur, pitch: n.pitch, velocity: 96 })),
    });
  }
  return buildMidi({
    bpm: s.bpm || settings.defaultBpm,
    timeSig,
    keySig: s.musicalKey != null && s.scale ? keySignature(s.musicalKey, s.scale === 'minor') : undefined,
    title: s.title,
    tracks,
    markers: tl.chords.map((c) => ({ start: c.start, text: chordName(c.chord, s.musicalKey, s.scale) })),
  });
}

// ---- メモ（TXT / JSON） ----
export function progressionText(s: Sketch, timeSig: [number, number]) {
  if (!s.chordProgression.length) return '';
  const bar = beatsPerBar(timeSig);
  const bars: string[][] = [];
  let pos = 0;
  for (const c of s.chordProgression) {
    const b = Math.floor(pos / bar + 1e-6);
    (bars[b] ??= []).push(chordName(c, s.musicalKey, s.scale) + (c.beats !== bar ? `(${c.beats})` : ''));
    pos += c.beats;
  }
  return bars.map((b) => `| ${(b ?? ['%']).join(' ')} `).join('') + '|';
}

export function melodyText(s: Sketch) {
  return s.melody.map((n) => (n.pitch == null ? `休(${n.beats})` : `${midiNoteName(n.pitch)}(${n.beats})`)).join(' ');
}

export function sketchToText(s: Sketch, songs: SongStructure[] = []): string {
  const timeSig = s.timeSig ?? [4, 4];
  const lines = [
    `■ ${s.title || 'スケッチ'}  (#${String(s.serial).padStart(3, '0')})`,
    `作成: ${new Date(s.createdAt).toLocaleString('ja-JP')}`,
    `更新: ${new Date(s.updatedAt).toLocaleString('ja-JP')}`,
    `BPM: ${s.bpm ?? '-'}   拍子: ${timeSig[0]}/${timeSig[1]}`,
    `キー: ${s.musicalKey != null && s.scale ? keyName(s.musicalKey, s.scale) : '-'}`,
    `セクション: ${s.sectionTag || '-'}`,
    `ステータス: ${SKETCH_STATUS_LABEL[s.status]}`,
  ];
  if (s.hasAudio) lines.push(`録音: あり（${(s.audioDuration ?? 0).toFixed(1)}秒）`);
  const linked = songs.filter((song) => song.sections.some((sec) => sec.sketchIds.includes(s.id)));
  if (linked.length) {
    lines.push(
      `曲メモ: ${linked
        .map((song) => `${song.title}（${song.sections.filter((sec) => sec.sketchIds.includes(s.id)).map((x) => x.name).join(', ')}）`)
        .join(' / ')}`,
    );
  }
  if (s.chordProgression.length) {
    lines.push('', '[コード進行]', progressionText(s, timeSig));
  }
  if (s.melody.length) {
    lines.push('', '[メロディ]', melodyText(s));
  }
  lines.push('', '[メモ]', s.memo || '(なし)');
  return lines.join('\r\n') + '\r\n';
}

export function sketchToJson(s: Sketch) {
  const { syncStatus: _a, remoteAudioRev: _b, ...rest } = s;
  void _a;
  void _b;
  return JSON.stringify(
    {
      ...rest,
      keyName: s.musicalKey != null && s.scale ? keyName(s.musicalKey, s.scale) : null,
      chordNames: s.chordProgression.map((c) => chordName(c, s.musicalKey, s.scale)),
      melodyNoteNames: s.melody.map((n) => (n.pitch == null ? null : midiNoteName(n.pitch))),
    },
    null,
    2,
  );
}

export function songToText(song: SongStructure, sketches: Sketch[]): string {
  const byId = new Map(sketches.map((s) => [s.id, s]));
  const lines = [
    `■ ${song.title}`,
    `BPM: ${song.bpm ?? '-'}   キー: ${song.musicalKey != null && song.scale ? keyName(song.musicalKey, song.scale) : '-'}`,
    '',
    song.memo || '',
    '',
  ];
  song.sections.forEach((sec, i) => {
    lines.push(`--- ${i + 1}. ${sec.name} ---`);
    if (sec.memo) lines.push(sec.memo);
    for (const id of sec.sketchIds) {
      const s = byId.get(id);
      if (!s) continue;
      lines.push(`  ・${baseFileName(s)}`);
      if (s.chordProgression.length) lines.push(`    ${progressionText(s, s.timeSig ?? [4, 4])}`);
    }
    lines.push('');
  });
  return lines.join('\r\n');
}

// ---- 保存・共有 ----
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function canShareFiles(files: File[]) {
  try {
    return !!navigator.canShare && navigator.canShare({ files });
  } catch {
    return false;
  }
}

/** iOS では共有シート（ファイルに保存 / AirDrop 等）、それ以外はダウンロード */
export async function shareOrDownload(files: File[], title?: string) {
  if (canShareFiles(files)) {
    try {
      await navigator.share({ files, title });
      return 'shared';
    } catch (e) {
      const name = (e as Error).name;
      if (name === 'AbortError') return 'cancelled';
      // 準備に時間がかかるとタップ操作の扱いが切れる（iOS）。もう一度タップしてもらう
      if (name === 'NotAllowedError') return 'needs-gesture';
    }
  }
  for (const f of files) downloadBlob(f, f.name);
  return 'downloaded';
}

export async function makeZip(files: File[]): Promise<Blob> {
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) entries[f.name] = new Uint8Array(await f.arrayBuffer());
  const zipped = zipSync(entries, { level: 0 });
  return new Blob([zipped.buffer as ArrayBuffer], { type: 'application/zip' });
}

export const textFile = (text: string, name: string) => new File(['﻿' + text], name, { type: 'text/plain;charset=utf-8' });
export const jsonFile = (text: string, name: string) => new File([text], name, { type: 'application/json' });
export const midiFile = (data: Uint8Array, name: string) => new File([data.buffer as ArrayBuffer], name, { type: 'audio/midi' });


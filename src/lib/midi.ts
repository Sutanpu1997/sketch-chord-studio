// Standard MIDI File (SMF Format 1) の生成。外部ライブラリ・Web MIDI API なし。

export interface MidiNote {
  /** 開始位置（四分音符単位） */
  start: number;
  /** 長さ（四分音符単位） */
  duration: number;
  pitch: number;
  velocity: number;
}

export interface MidiTrack {
  name: string;
  channel: number;
  /** General MIDI のプログラム番号 (0-127) */
  program: number;
  notes: MidiNote[];
}

export interface MidiSong {
  bpm: number;
  timeSig: [number, number];
  /** 調号: sf = -7..7（フラット負・シャープ正）, minor */
  keySig?: { sf: number; minor: boolean };
  title?: string;
  tracks: MidiTrack[];
  /** マーカー（コード名など） */
  markers?: { start: number; text: string }[];
}

export const PPQ = 480;

function vlq(n: number): number[] {
  n = Math.max(0, Math.round(n));
  const bytes = [n & 0x7f];
  n >>= 7;
  while (n > 0) {
    bytes.unshift((n & 0x7f) | 0x80);
    n >>= 7;
  }
  return bytes;
}

function textBytes(s: string): number[] {
  return Array.from(new TextEncoder().encode(s));
}

function metaEvent(type: number, data: number[]): number[] {
  return [0xff, type, ...vlq(data.length), ...data];
}

interface RawEvent {
  tick: number;
  /** 同じ tick ではノートオフを先に */
  order: number;
  bytes: number[];
}

function buildTrack(events: RawEvent[]): number[] {
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const out: number[] = [];
  let last = 0;
  for (const e of events) {
    out.push(...vlq(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  out.push(0, 0xff, 0x2f, 0x00);
  return [0x4d, 0x54, 0x72, 0x6b, ...u32(out.length), ...out];
}

function u32(n: number) {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}
function u16(n: number) {
  return [(n >>> 8) & 0xff, n & 0xff];
}

export function buildMidi(song: MidiSong): Uint8Array {
  const tick = (beats: number) => Math.round(beats * PPQ);
  const conductor: RawEvent[] = [];
  if (song.title) conductor.push({ tick: 0, order: 0, bytes: metaEvent(0x03, textBytes(song.title)) });
  const mpqn = Math.round(60000000 / song.bpm);
  conductor.push({ tick: 0, order: 1, bytes: metaEvent(0x51, [(mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff]) });
  const [num, den] = song.timeSig;
  conductor.push({ tick: 0, order: 2, bytes: metaEvent(0x58, [num, Math.round(Math.log2(den)), 24, 8]) });
  if (song.keySig) {
    conductor.push({ tick: 0, order: 3, bytes: metaEvent(0x59, [song.keySig.sf & 0xff, song.keySig.minor ? 1 : 0]) });
  }
  for (const m of song.markers ?? []) {
    conductor.push({ tick: tick(m.start), order: 4, bytes: metaEvent(0x06, textBytes(m.text)) });
  }

  const chunks: number[][] = [buildTrack(conductor)];
  for (const t of song.tracks) {
    const ch = t.channel & 0x0f;
    const ev: RawEvent[] = [
      { tick: 0, order: 0, bytes: metaEvent(0x03, textBytes(t.name)) },
      { tick: 0, order: 1, bytes: [0xc0 | ch, t.program & 0x7f] },
    ];
    for (const n of t.notes) {
      const on = tick(n.start);
      const off = Math.max(on + 1, tick(n.start + n.duration));
      ev.push({ tick: on, order: 3, bytes: [0x90 | ch, n.pitch & 0x7f, Math.max(1, Math.min(127, n.velocity))] });
      ev.push({ tick: off, order: 2, bytes: [0x80 | ch, n.pitch & 0x7f, 0] });
    }
    chunks.push(buildTrack(ev));
  }
  const header = [0x4d, 0x54, 0x68, 0x64, ...u32(6), ...u16(1), ...u16(chunks.length), ...u16(PPQ)];
  const total = header.length + chunks.reduce((a, c) => a + c.length, 0);
  const out = new Uint8Array(total);
  out.set(header, 0);
  let p = header.length;
  for (const c of chunks) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

/** キー（主音 pc とスケール）から調号の sf を求める */
export function keySignature(key: number, minor: boolean): { sf: number; minor: boolean } {
  const majorPc = minor ? (key + 3) % 12 : key;
  // C G D A E B F#(Gb) Db Ab Eb Bb F
  const table: Record<number, number> = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1 };
  return { sf: table[majorPc], minor };
}

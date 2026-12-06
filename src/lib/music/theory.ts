import type { ChordEvent, PitchClass, ScaleType } from '../../types';

export const mod12 = (n: number) => ((n % 12) + 12) % 12;

export const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/** キー選択に表示する主音名 */
export const KEY_NAMES_MAJOR = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const KEY_NAMES_MINOR = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

export const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
export const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];

export function scaleIntervals(scale: ScaleType) {
  return scale === 'major' ? MAJOR_SCALE : MINOR_SCALE;
}

export function keyName(key: PitchClass, scale: ScaleType) {
  return (scale === 'major' ? KEY_NAMES_MAJOR : KEY_NAMES_MINOR)[mod12(key)] + (scale === 'minor' ? 'm' : '');
}

export function keyLabelJa(key: PitchClass, scale: ScaleType) {
  const n = (scale === 'major' ? KEY_NAMES_MAJOR : KEY_NAMES_MINOR)[mod12(key)];
  return `${n} ${scale === 'major' ? 'メジャー' : 'マイナー'}`;
}

// ---- キーに沿った音名表記（C メジャーで Ab を G# と書かないため） ----
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];

/** 主音からの半音数 → [度数(0-6), 変化記号] */
const MAJOR_DEGREE_MAP: Record<number, [number, number]> = {
  0: [0, 0], 1: [1, -1], 2: [1, 0], 3: [2, -1], 4: [2, 0], 5: [3, 0],
  6: [3, 1], 7: [4, 0], 8: [5, -1], 9: [5, 0], 10: [6, -1], 11: [6, 0],
};
const MINOR_DEGREE_MAP: Record<number, [number, number]> = {
  0: [0, 0], 1: [1, -1], 2: [1, 0], 3: [2, 0], 4: [2, 1], 5: [3, 0],
  6: [3, 1], 7: [4, 0], 8: [5, 0], 9: [5, 1], 10: [6, 0], 11: [6, 1],
};

function accidentalStr(n: number) {
  if (n === 0) return '';
  if (n > 0) return '#'.repeat(n);
  return 'b'.repeat(-n);
}

/** キーの文脈に合わせて音名を返す */
export function spellNote(pc: PitchClass, key: PitchClass | null = null, scale: ScaleType | null = null): string {
  pc = mod12(pc);
  if (key == null || scale == null) return FLAT_NAMES[pc] === SHARP_NAMES[pc] ? SHARP_NAMES[pc] : pcDefaultName(pc);
  const tonicName = (scale === 'major' ? KEY_NAMES_MAJOR : KEY_NAMES_MINOR)[mod12(key)];
  const tonicLetterIdx = LETTERS.indexOf(tonicName[0]);
  const [deg] = (scale === 'major' ? MAJOR_DEGREE_MAP : MINOR_DEGREE_MAP)[mod12(pc - key)];
  const letterIdx = (tonicLetterIdx + deg) % 7;
  let acc = pc - LETTER_PC[letterIdx];
  if (acc > 6) acc -= 12;
  if (acc < -6) acc += 12;
  if (Math.abs(acc) > 1) return pcDefaultName(pc);
  const name = LETTERS[letterIdx] + accidentalStr(acc);
  // Cb / Fb / E# / B# は、スケール内の音でなければ読みやすい表記にする
  if (['Cb', 'Fb', 'E#', 'B#'].includes(name) && !scaleIntervals(scale).includes(mod12(pc - key))) return pcDefaultName(pc);
  return name;
}

function pcDefaultName(pc: number) {
  // 一般的に読みやすい表記
  return ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][mod12(pc)];
}

export function midiNoteName(midi: number) {
  return SHARP_NAMES[mod12(midi)] + (Math.floor(midi / 12) - 1);
}

// ---- コードの種類 ----
export interface ChordQuality {
  suffix: string;
  intervals: number[];
  /** ローマ数字を小文字にするか */
  minorish: boolean;
}

export const CHORD_QUALITIES: Record<string, ChordQuality> = {
  '': { suffix: '', intervals: [0, 4, 7], minorish: false },
  m: { suffix: 'm', intervals: [0, 3, 7], minorish: true },
  dim: { suffix: 'dim', intervals: [0, 3, 6], minorish: true },
  aug: { suffix: 'aug', intervals: [0, 4, 8], minorish: false },
  sus2: { suffix: 'sus2', intervals: [0, 2, 7], minorish: false },
  sus4: { suffix: 'sus4', intervals: [0, 5, 7], minorish: false },
  '6': { suffix: '6', intervals: [0, 4, 7, 9], minorish: false },
  m6: { suffix: 'm6', intervals: [0, 3, 7, 9], minorish: true },
  '7': { suffix: '7', intervals: [0, 4, 7, 10], minorish: false },
  maj7: { suffix: 'maj7', intervals: [0, 4, 7, 11], minorish: false },
  m7: { suffix: 'm7', intervals: [0, 3, 7, 10], minorish: true },
  mM7: { suffix: 'mM7', intervals: [0, 3, 7, 11], minorish: true },
  m7b5: { suffix: 'm7b5', intervals: [0, 3, 6, 10], minorish: true },
  dim7: { suffix: 'dim7', intervals: [0, 3, 6, 9], minorish: true },
  aug7: { suffix: 'aug7', intervals: [0, 4, 8, 10], minorish: false },
  '7sus4': { suffix: '7sus4', intervals: [0, 5, 7, 10], minorish: false },
  add9: { suffix: 'add9', intervals: [0, 4, 7, 14], minorish: false },
  madd9: { suffix: 'madd9', intervals: [0, 3, 7, 14], minorish: true },
  '69': { suffix: '69', intervals: [0, 4, 7, 9, 14], minorish: false },
  '9': { suffix: '9', intervals: [0, 4, 7, 10, 14], minorish: false },
  maj9: { suffix: 'maj9', intervals: [0, 4, 7, 11, 14], minorish: false },
  m9: { suffix: 'm9', intervals: [0, 3, 7, 10, 14], minorish: true },
  m11: { suffix: 'm11', intervals: [0, 3, 7, 10, 14, 17], minorish: true },
  '7b9': { suffix: '7(b9)', intervals: [0, 4, 7, 10, 13], minorish: false },
  '13': { suffix: '13', intervals: [0, 4, 10, 14, 21], minorish: false },
  'maj7#11': { suffix: 'maj7(#11)', intervals: [0, 4, 7, 11, 18], minorish: false },
};

export const QUALITY_KEYS = Object.keys(CHORD_QUALITIES);

export function isDominantQuality(q: string) {
  return ['7', '9', '7b9', '13', '7sus4', 'aug7'].includes(q);
}

export function chordName(
  c: Pick<ChordEvent, 'root' | 'quality' | 'bass'>,
  key: PitchClass | null = null,
  scale: ScaleType | null = null,
) {
  const q = CHORD_QUALITIES[c.quality] ?? CHORD_QUALITIES[''];
  let s = spellNote(c.root, key, scale) + q.suffix;
  if (c.bass != null && mod12(c.bass) !== mod12(c.root)) s += '/' + spellNote(c.bass, key, scale);
  return s;
}

// ---- ローマ数字 ----
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

export function romanNumeral(
  c: Pick<ChordEvent, 'root' | 'quality' | 'bass'>,
  key: PitchClass,
  scale: ScaleType,
): string {
  const interval = mod12(c.root - key);
  // ローマ数字は常にメジャースケール基準で表記（bVI, bVII など）
  const [deg, acc] = MAJOR_DEGREE_MAP[interval];
  const q = CHORD_QUALITIES[c.quality] ?? CHORD_QUALITIES[''];
  let numeral = ROMAN[deg];
  if (q.minorish) numeral = numeral.toLowerCase();
  let suffix = q.suffix;
  if (c.quality === 'm') suffix = '';
  else if (c.quality === 'dim') suffix = '°';
  else if (c.quality === 'm7b5') suffix = 'ø7';
  else if (c.quality === 'dim7') suffix = '°7';
  else if (c.quality.startsWith('m') && c.quality !== 'maj7' && c.quality !== 'maj9' && c.quality !== 'maj7#11') suffix = q.suffix.slice(1);
  let s = accidentalStr(acc) + numeral + suffix;
  if (c.bass != null && mod12(c.bass) !== mod12(c.root)) {
    const bassInterval = mod12(c.bass - c.root);
    const inv = { 3: '3', 4: '3', 7: '5', 10: '7', 11: '7' }[bassInterval];
    s += '/' + (inv ?? spellNote(c.bass, key, scale));
  }
  return s;
}

// ---- コード名の入力をパース ----
const QUALITY_ALIASES: Record<string, string> = {
  '': '', M: '', maj: '', major: '',
  m: 'm', min: 'm', '-': 'm', mi: 'm',
  dim: 'dim', '°': 'dim', o: 'dim',
  aug: 'aug', '+': 'aug',
  sus: 'sus4', sus4: 'sus4', sus2: 'sus2',
  '6': '6', m6: 'm6', '-6': 'm6',
  '7': '7', dom7: '7',
  maj7: 'maj7', M7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', ma7: 'maj7',
  m7: 'm7', min7: 'm7', '-7': 'm7', mi7: 'm7',
  mM7: 'mM7', mmaj7: 'mM7', 'm(maj7)': 'mM7', '-M7': 'mM7',
  m7b5: 'm7b5', 'm7-5': 'm7b5', 'ø': 'm7b5', 'ø7': 'm7b5', 'm7(b5)': 'm7b5',
  dim7: 'dim7', '°7': 'dim7', o7: 'dim7',
  aug7: 'aug7', '7#5': 'aug7', '+7': 'aug7', '7(#5)': 'aug7',
  '7sus4': '7sus4', '7sus': '7sus4',
  add9: 'add9', add2: 'add9', '(add9)': 'add9',
  madd9: 'madd9', 'm(add9)': 'madd9', madd2: 'madd9',
  '69': '69', '6/9': '69', '6(9)': '69',
  '9': '9', maj9: 'maj9', M9: 'maj9', m9: 'm9', min9: 'm9', '-9': 'm9',
  m11: 'm11', min11: 'm11',
  '7b9': '7b9', '7(b9)': '7b9', '7-9': '7b9',
  '13': '13',
  'maj7#11': 'maj7#11', 'maj7(#11)': 'maj7#11', 'M7#11': 'maj7#11', 'M7(#11)': 'maj7#11',
};

function parseNoteName(s: string): number | null {
  const m = /^([A-Ga-g])([#♯b♭]*)$/.exec(s.trim());
  if (!m) return null;
  let pc = LETTER_PC[LETTERS.indexOf(m[1].toUpperCase())];
  for (const ch of m[2]) pc += ch === '#' || ch === '♯' ? 1 : -1;
  return mod12(pc);
}

export function parseChordSymbol(input: string): Pick<ChordEvent, 'root' | 'quality' | 'bass'> | null {
  const s = input.trim().replace(/♯/g, '#').replace(/♭/g, 'b').replace(/\s+/g, '');
  const m = /^([A-Ga-g])([#b]?)(.*?)(?:\/([A-Ga-g][#b]?))?$/.exec(s);
  if (!m) return null;
  const root = parseNoteName(m[1] + m[2]);
  if (root == null) return null;
  let qRaw = m[3];
  let quality = QUALITY_ALIASES[qRaw];
  if (quality === undefined) quality = QUALITY_ALIASES[qRaw.replace(/[()]/g, '')];
  if (quality === undefined && QUALITY_KEYS.includes(qRaw)) quality = qRaw;
  if (quality === undefined) return null;
  const bass = m[4] ? parseNoteName(m[4]) : null;
  return { root, quality, bass: bass != null && bass !== root ? bass : null };
}

// ---- ボイシング ----

/** コードの構成音（ピッチクラス、ルートからの順） */
export function chordPitchClasses(c: Pick<ChordEvent, 'root' | 'quality'>) {
  const q = CHORD_QUALITIES[c.quality] ?? CHORD_QUALITIES[''];
  return q.intervals.map((i) => mod12(c.root + i));
}

/**
 * 右手（上声）のボイシングを MIDI ノートで返す。
 * inversion: -1 = 自動（前のコードから近い形を選ぶ）、0 = 基本形、1 = 第1転回 ...
 */
export function voiceChord(c: Pick<ChordEvent, 'root' | 'quality' | 'inversion'>, prev: number[] | null = null): number[] {
  const q = CHORD_QUALITIES[c.quality] ?? CHORD_QUALITIES[''];
  const base = 48 + mod12(c.root); // C3〜B3 にルート
  const rootPos = q.intervals.map((i) => base + i);

  const candidates: number[][] = [];
  const n = rootPos.length;
  for (let inv = 0; inv < n; inv++) {
    const notes = rootPos.slice();
    for (let k = 0; k < inv; k++) {
      const low = notes.shift()!;
      notes.push(low + 12);
    }
    // 中心が E4 付近になるようオクターブ調整
    for (const shift of [-12, 0, 12]) {
      const v = notes.map((x) => x + shift);
      const center = v.reduce((a, b) => a + b, 0) / v.length;
      if (center >= 56 && center <= 70) candidates.push(v);
    }
  }
  if (candidates.length === 0) candidates.push(rootPos.map((x) => x + 12));

  const invOf = (v: number[]) => {
    const lowestPc = mod12(Math.min(...v));
    const idx = q.intervals.map((i) => mod12(c.root + i)).indexOf(lowestPc);
    return idx < 0 ? 0 : idx;
  };

  if (c.inversion >= 0) {
    const wanted = c.inversion % n;
    const ok = candidates.filter((v) => invOf(v) === wanted);
    const pool = ok.length ? ok : candidates;
    // 中央に近いものを選ぶ
    return pool.reduce((best, v) => (Math.abs(avg(v) - 63) < Math.abs(avg(best) - 63) ? v : best));
  }

  if (!prev || prev.length === 0) {
    return candidates.reduce((best, v) => (Math.abs(avg(v) - 62) < Math.abs(avg(best) - 62) ? v : best));
  }
  // 自動：前のボイシングとの移動量が最小のもの
  return candidates.reduce((best, v) => (movement(prev, v) < movement(prev, best) ? v : best));
}

function avg(v: number[]) {
  return v.reduce((a, b) => a + b, 0) / v.length;
}

function movement(a: number[], b: number[]) {
  // 各音から最も近い音までの距離の合計 + 中心が上下にずれ過ぎないようペナルティ
  let total = 0;
  for (const x of b) total += Math.min(...a.map((y) => Math.abs(x - y)));
  total += Math.abs(avg(b) - 63) * 0.3;
  return total;
}

/** ベース音（C2〜B2） */
export function bassNote(c: Pick<ChordEvent, 'root' | 'bass'>) {
  return 36 + mod12(c.bass ?? c.root);
}

/** 進行全体のボイシングをまとめて計算 */
export function voiceProgression(chords: ChordEvent[]): number[][] {
  const out: number[][] = [];
  let prev: number[] | null = null;
  for (const c of chords) {
    if (c.rest) {
      out.push([]);
      continue;
    }
    const v = voiceChord(c, prev);
    out.push(v);
    prev = v;
  }
  return out;
}

/** ダイアトニックコード（三和音） */
export function diatonicTriads(key: PitchClass, scale: ScaleType): Pick<ChordEvent, 'root' | 'quality' | 'bass'>[] {
  const qualities = scale === 'major' ? ['', 'm', 'm', '', '', 'm', 'dim'] : ['m', 'dim', '', 'm', 'm', '', ''];
  return scaleIntervals(scale).map((iv, i) => ({ root: mod12(key + iv), quality: qualities[i], bass: null }));
}

/** ダイアトニックコード（四和音） */
export function diatonicSevenths(key: PitchClass, scale: ScaleType): Pick<ChordEvent, 'root' | 'quality' | 'bass'>[] {
  const qualities =
    scale === 'major'
      ? ['maj7', 'm7', 'm7', 'maj7', '7', 'm7', 'm7b5']
      : ['m7', 'm7b5', 'maj7', 'm7', 'm7', 'maj7', '7'];
  return scaleIntervals(scale).map((iv, i) => ({ root: mod12(key + iv), quality: qualities[i], bass: null }));
}

export function isInScale(pc: PitchClass, key: PitchClass, scale: ScaleType) {
  return scaleIntervals(scale).includes(mod12(pc - key));
}

export function chordIsDiatonic(c: Pick<ChordEvent, 'root' | 'quality'>, key: PitchClass, scale: ScaleType) {
  return chordPitchClasses(c).every((pc) => isInScale(pc, key, scale));
}

// ---- スケール外の音の判定（提案の色分け用） ----

/** キーで「自然に使える」音。マイナーは和声的短音階の導音（7度）も許容 */
function allowedPcs(key: PitchClass, scale: ScaleType) {
  const set = new Set(scaleIntervals(scale).map((i) => mod12(key + i)));
  if (scale === 'minor') set.add(mod12(key + 11));
  return set;
}

/** コード（ベース含む）のうちスケールから外れる音の数 */
export function outOfScaleNotes(c: Pick<ChordEvent, 'root' | 'quality' | 'bass'>, key: PitchClass, scale: ScaleType): PitchClass[] {
  const ok = allowedPcs(key, scale);
  const pcs = new Set(chordPitchClasses(c));
  if (c.bass != null) pcs.add(mod12(c.bass));
  return [...pcs].filter((pc) => !ok.has(pc));
}

export type ScaleFit = 'in' | 'out1' | 'out2';

/** in = スケール内 / out1 = 1音外れ（アクセント） / out2 = 2音以上外れ（慎重に） */
export function scaleFit(chords: Pick<ChordEvent, 'root' | 'quality' | 'bass'>[], key: PitchClass, scale: ScaleType): { fit: ScaleFit; outside: PitchClass[] } {
  const outside = [...new Set(chords.flatMap((c) => outOfScaleNotes(c, key, scale)))];
  return { fit: outside.length === 0 ? 'in' : outside.length === 1 ? 'out1' : 'out2', outside };
}

/** コード進行・メロディを半音単位で移調 */
export function transposeChord<T extends Pick<ChordEvent, 'root' | 'bass'>>(c: T, semis: number): T {
  return { ...c, root: mod12(c.root + semis), bass: c.bass == null ? null : mod12(c.bass + semis) };
}

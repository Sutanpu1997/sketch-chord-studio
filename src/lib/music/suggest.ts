import type { ChordEvent, PitchClass, ScaleType } from '../../types';
import {
  CHORD_QUALITIES,
  chordIsDiatonic,
  chordName,
  diatonicTriads,
  isDominantQuality,
  mod12,
  romanNumeral,
  scaleIntervals,
} from './theory';

export type SuggestCategory = 'recommend' | 'stable' | 'tension' | 'borrowed' | 'substitute';

export const CATEGORY_LABELS: Record<SuggestCategory, string> = {
  recommend: 'おすすめ',
  stable: '王道・安定',
  tension: 'ムード・テンション',
  borrowed: '借用・転調',
  substitute: '代理・経過',
};

export type ChordSpec = Pick<ChordEvent, 'root' | 'quality' | 'bass'>;

export interface Suggestion {
  id: string;
  category: Exclude<SuggestCategory, 'recommend'>;
  chords: ChordSpec[];
  name: string;
  roman: string;
  reason: string;
  /** 気分のタグ（明るい / 切ない など） */
  mood?: string;
  score: number;
}

// ---- 進行のつながりやすさ（主音からの半音数 → 半音数） ----
const MAJOR_FLOW: Record<number, Record<number, number>> = {
  0: { 5: 0.9, 7: 0.85, 9: 0.8, 2: 0.6, 4: 0.45 },
  2: { 7: 1, 11: 0.4, 5: 0.35, 0: 0.3, 4: 0.3 },
  4: { 9: 0.9, 5: 0.8, 2: 0.45, 0: 0.3 },
  5: { 7: 1, 0: 0.8, 4: 0.7, 2: 0.5, 9: 0.5 },
  7: { 0: 1, 9: 0.8, 5: 0.45, 4: 0.3 },
  9: { 5: 0.9, 2: 0.8, 7: 0.6, 4: 0.5, 0: 0.4 },
  11: { 0: 1, 4: 0.5, 9: 0.3 },
};
const MINOR_FLOW: Record<number, Record<number, number>> = {
  0: { 5: 0.9, 8: 0.85, 10: 0.8, 7: 0.7, 3: 0.6, 2: 0.4 },
  2: { 7: 1, 0: 0.3, 3: 0.3 },
  3: { 8: 0.8, 5: 0.7, 10: 0.7, 0: 0.4 },
  5: { 7: 0.9, 0: 0.8, 10: 0.8, 8: 0.4, 3: 0.4 },
  7: { 0: 1, 8: 0.8, 5: 0.3 },
  8: { 10: 0.9, 7: 0.75, 5: 0.6, 3: 0.6, 0: 0.4 },
  10: { 3: 0.9, 0: 0.8, 8: 0.5, 5: 0.3 },
};
const START_WEIGHT_MAJOR: Record<number, number> = { 0: 1, 5: 0.7, 9: 0.65, 2: 0.4, 7: 0.3, 4: 0.3 };
const START_WEIGHT_MINOR: Record<number, number> = { 0: 1, 8: 0.6, 5: 0.5, 3: 0.4, 10: 0.35 };

/** ルートの動き方による一般的なつながりやすさ（表にない場合の補助） */
function motionWeight(fromRoot: number, toRoot: number) {
  const d = mod12(toRoot - fromRoot);
  switch (d) {
    case 5: return 0.75; // 4度上（5度下）＝強進行
    case 7: return 0.5;
    case 2: case 10: return 0.5;
    case 3: case 9: case 8: case 4: return 0.45;
    case 1: case 11: return 0.35;
    case 0: return 0.15;
    default: return 0.3;
  }
}

export interface SuggestContext {
  key: PitchClass;
  scale: ScaleType;
  /** 直前（挿入位置の前）のコード */
  prev: ChordEvent | null;
  /** その前のコード */
  prev2: ChordEvent | null;
  /** 入れ替えモード：入れ替える位置の次のコード */
  next?: ChordEvent | null;
  /** 入れ替えモード：今のコード（候補から除外する） */
  current?: ChordEvent | null;
}

/** あるコードから次のコードへのつながりやすさ 0〜1.2 程度 */
export function flowScore(ctx: SuggestContext, to: ChordSpec): number {
  const { key, scale, prev } = ctx;
  const toIv = mod12(to.root - key);
  if (!prev) {
    const table = scale === 'major' ? START_WEIGHT_MAJOR : START_WEIGHT_MINOR;
    return table[toIv] ?? 0.15;
  }
  const fromIv = mod12(prev.root - key);
  const flow = scale === 'major' ? MAJOR_FLOW : MINOR_FLOW;
  let s: number;
  const prevDiatonicRoot = scaleIntervals(scale).includes(fromIv);
  if (prevDiatonicRoot && chordIsDiatonic(prev, key, scale) && flow[fromIv]) {
    s = flow[fromIv][toIv] ?? motionWeight(prev.root, to.root) * 0.6;
  } else {
    s = motionWeight(prev.root, to.root);
  }
  // ドミナント系は5度下（または半音下＝裏コード解決）に強く引っ張られる
  if (isDominantQuality(prev.quality)) {
    const d = mod12(to.root - prev.root);
    if (d === 5) s = Math.max(s, 1.15);
    else if (d === 11) s = Math.max(s, 0.8);
  }
  // ディミニッシュは半音上へ解決しやすい
  if (prev.quality === 'dim7' || prev.quality === 'dim') {
    if (mod12(to.root - prev.root) === 1) s = Math.max(s, 1.05);
  }
  // sus4 は同じルートの解決が自然
  if (prev.quality === 'sus4' || prev.quality === '7sus4') {
    if (to.root === prev.root && (to.quality === '' || to.quality === '7')) s = Math.max(s, 1.0);
  }
  // 同じコードの繰り返しは控えめに
  if (to.root === prev.root && to.quality === prev.quality && (to.bass ?? null) === (prev.bass ?? null)) s *= 0.15;
  // A→B→A の行き来も少し控えめ
  if (ctx.prev2 && ctx.prev2.root === to.root && ctx.prev2.quality === to.quality) s *= 0.75;
  return s;
}

let uid = 0;
function mk(
  ctx: SuggestContext,
  category: Suggestion['category'],
  chords: ChordSpec[],
  reason: string,
  score: number,
  mood?: string,
): Suggestion {
  const { key, scale } = ctx;
  return {
    id: `${category}-${chords.map((c) => `${c.root}${c.quality}${c.bass ?? ''}`).join('_')}-${uid++}`,
    category,
    chords,
    name: chords.map((c) => chordName(c, key, scale)).join(' → '),
    roman: chords.map((c) => romanNumeral(c, key, scale)).join(' → '),
    reason,
    mood,
    score,
  };
}

const at = (ctx: SuggestContext, iv: number, quality: string, bassIv: number | null = null): ChordSpec => ({
  root: mod12(ctx.key + iv),
  quality,
  bass: bassIv == null ? null : mod12(ctx.key + bassIv),
});

// ---- 1. 王道・安定 ----
function stable(ctx: SuggestContext): Suggestion[] {
  const out: Suggestion[] = [];
  const triads = diatonicTriads(ctx.key, ctx.scale);
  const fn = functionNames(ctx.scale);
  triads.forEach((c, i) => {
    const s = flowScore(ctx, c);
    out.push(mk(ctx, 'stable', [c], fn[i], s));
  });
  if (ctx.scale === 'minor') {
    // 和声的短音階のドミナント
    const V = at(ctx, 7, '');
    const V7 = at(ctx, 7, '7');
    out.push(mk(ctx, 'stable', [V], 'ドミナント（和声的短音階）。主和音 i へ強く戻る', flowScore(ctx, V) * 1.05));
    out.push(mk(ctx, 'stable', [V7], 'ドミナント7th。マイナーキーの王道の解決', flowScore(ctx, V7)));
  } else {
    const V7 = at(ctx, 7, '7');
    out.push(mk(ctx, 'stable', [V7], 'ドミナント7th。I へ帰りたくなる力が強い', flowScore(ctx, V7) * 0.95));
  }
  // 直前がドミナント系なら解決先を強調
  if (ctx.prev && isDominantQuality(ctx.prev.quality)) {
    const target = mod12(ctx.prev.root + 5);
    const iv = mod12(target - ctx.key);
    const diat = triads.find((t) => t.root === target);
    const c: ChordSpec = diat ?? { root: target, quality: ctx.scale === 'minor' && iv === 0 ? 'm' : '', bass: null };
    out.push(mk(ctx, 'stable', [c], `${chordName(ctx.prev, ctx.key, ctx.scale)} の素直な解決先`, 1.2));
  }
  return dedupe(out);
}

function functionNames(scale: ScaleType) {
  return scale === 'major'
    ? [
        'トニック。安定・着地',
        'サブドミナント代理。V へつなぐ定番',
        'トニック代理。切なさを少し',
        'サブドミナント。広がり・展開',
        'ドミナント。緊張して I へ戻る',
        'トニック代理（平行調）。切ない・Jポップの要',
        'ドミナント代理。不安定で I へ向かう',
      ]
    : [
        'トニック（短調）。暗く安定',
        'サブドミナント代理。V へ向かう緊張',
        '平行長調のトニック。明るさが差す',
        'サブドミナント（短調）。哀愁',
        'マイナー・ドミナント。柔らかい緊張',
        'サブドミナント。ドラマチックな広がり',
        'サブトニック。ロック/エピックな上昇感',
      ];
}

// ---- 2. ムード・テンション ----
interface Color {
  quality: string;
  reason: string;
  mood: string;
  factor: number;
}
const MAJOR_COLORS: Color[] = [
  { quality: 'maj7', reason: 'メジャー7th。おしゃれ・都会的', mood: 'おしゃれ', factor: 0.95 },
  { quality: 'add9', reason: 'add9。透明感と広がり', mood: '透明感', factor: 0.9 },
  { quality: 'sus4', reason: 'sus4。浮遊感、解決前のタメ', mood: '浮遊感', factor: 0.8 },
  { quality: 'sus2', reason: 'sus2。開放的で爽やか', mood: '爽やか', factor: 0.75 },
  { quality: '6', reason: '6th。レトロで柔らかい', mood: 'レトロ', factor: 0.7 },
  { quality: 'maj9', reason: 'メジャー9th。メロウで洗練', mood: 'メロウ', factor: 0.75 },
  { quality: 'maj7#11', reason: 'リディアン風。夢見心地の浮遊感', mood: '夢見心地', factor: 0.55 },
];
const MINOR_COLORS: Color[] = [
  { quality: 'm7', reason: 'マイナー7th。落ち着いた切なさ', mood: '切ない', factor: 0.95 },
  { quality: 'm9', reason: 'マイナー9th。メロウで都会的', mood: 'メロウ', factor: 0.8 },
  { quality: 'madd9', reason: 'm(add9)。儚く透明', mood: '儚い', factor: 0.8 },
  { quality: 'm11', reason: 'マイナー11th。ネオソウル的な広がり', mood: 'ネオソウル', factor: 0.6 },
  { quality: 'm6', reason: 'マイナー6th。ミステリアス・ジャジー', mood: 'ミステリアス', factor: 0.55 },
  { quality: 'mM7', reason: 'マイナーメジャー7th。不穏でシネマティック', mood: '不穏', factor: 0.45 },
];
const DOM_COLORS: Color[] = [
  { quality: '7', reason: '7th。解決へ向かう緊張感', mood: '緊張', factor: 1.0 },
  { quality: '7sus4', reason: '7sus4。モダンで柔らかいドミナント', mood: 'モダン', factor: 0.9 },
  { quality: '9', reason: '9th。ファンキー/ブルージー', mood: 'ブルージー', factor: 0.75 },
  { quality: '13', reason: '13th。ジャジーで華やか', mood: 'ジャジー', factor: 0.6 },
  { quality: '7b9', reason: '7(b9)。強い緊張でマイナーへ解決', mood: 'ドラマチック', factor: 0.6 },
  { quality: 'aug', reason: 'オーギュメント。不安定に押し出す', mood: '不安定', factor: 0.45 },
];

function tension(ctx: SuggestContext): Suggestion[] {
  const out: Suggestion[] = [];
  const triads = diatonicTriads(ctx.key, ctx.scale);
  triads.forEach((t) => {
    const base = flowScore(ctx, t);
    const iv = mod12(t.root - ctx.key);
    const isDom = (ctx.scale === 'major' && iv === 7) || (ctx.scale === 'minor' && iv === 10);
    let colors: Color[];
    if (t.quality === 'dim') colors = [{ quality: 'm7b5', reason: 'ハーフディミニッシュ。切ない経過感', mood: '切ない', factor: 0.8 }];
    else if (isDom) colors = DOM_COLORS;
    else if (t.quality === 'm') colors = MINOR_COLORS;
    else colors = MAJOR_COLORS;
    for (const col of colors) {
      const c = { ...t, quality: col.quality };
      out.push(mk(ctx, 'tension', [c], col.reason, base * col.factor, col.mood));
    }
  });
  if (ctx.scale === 'minor') {
    for (const col of DOM_COLORS.slice(0, 5)) {
      const c = at(ctx, 7, col.quality);
      out.push(mk(ctx, 'tension', [c], col.reason + '（V）', flowScore(ctx, c) * col.factor, col.mood));
    }
  }
  // 直前のコードの色替え
  if (ctx.prev) {
    const p = ctx.prev;
    const q = CHORD_QUALITIES[p.quality];
    const pool = isDominantQuality(p.quality) ? DOM_COLORS : q?.minorish ? MINOR_COLORS : MAJOR_COLORS;
    for (const col of pool.slice(0, 3)) {
      if (col.quality === p.quality) continue;
      out.push(
        mk(ctx, 'tension', [{ root: p.root, quality: col.quality, bass: p.bass }], `同じコードを色替え：${col.reason}`, 0.55, col.mood),
      );
    }
  }
  return dedupe(out);
}

// ---- 3. 借用・転調 ----
function borrowed(ctx: SuggestContext): Suggestion[] {
  const out: Suggestion[] = [];
  const add = (iv: number, q: string, reason: string, weight: number, mood?: string, bassIv: number | null = null) => {
    const c = at(ctx, iv, q, bassIv);
    out.push(mk(ctx, 'borrowed', [c], reason, Math.max(flowScore(ctx, c), 0.3) * weight, mood));
  };
  if (ctx.scale === 'major') {
    add(5, 'm', '同主短調から借用（iv）。一瞬の切なさ。I へ戻すと泣ける', 1.0, '切ない');
    add(5, 'm6', 'iv m6。昭和歌謡/ジャズ的な哀愁', 0.8, '哀愁');
    add(8, '', '同主短調の bVI。映画的で壮大', 0.95, '壮大');
    add(8, 'maj7', 'bVImaj7。浮遊感のある借用', 0.85, '浮遊感');
    add(10, '', '同主短調の bVII。ロック/アンセム的な上昇感', 0.95, '高揚');
    add(3, '', '同主短調の bIII。ブルージーで意外性', 0.75, '意外性');
    add(2, 'm7b5', 'iiø7（短調由来）。切ないツーファイブの入口', 0.7, '切ない');
    add(7, 'm', 'v（マイナー）。ミクソリディアン風のゆるさ', 0.6, 'ゆるい');
    add(1, '', 'ナポリの和音 bII。劇的に V や I へ', 0.55, '劇的');
    add(2, '', 'リディアン風の II（メジャー）。明るく開ける', 0.7, '開放感');
    add(0, 'm', '同主短調の i。急に陰る', 0.5, '陰り');
    // 転調の入口
    out.push(mk(ctx, 'borrowed', [at(ctx, 4, '7')], '平行短調（vi）へ寄るドミナント。サビ前で効果的', 0.75, '転調の入口'));
    out.push(mk(ctx, 'borrowed', [at(ctx, 8, '7')], '半音上のキーへ転調するドミナント（ラスサビ転調）', 0.5, '転調の入口'));
    out.push(mk(ctx, 'borrowed', [at(ctx, 9, '7')], '全音上のキーへ転調するドミナント', 0.45, '転調の入口'));
    out.push(mk(ctx, 'borrowed', [at(ctx, 10, '7')], 'bVII7。短3度上（bIII）への転調の入口にも', 0.4, '転調の入口'));
  } else {
    add(5, '', 'ドリアンの IV（メジャー）。明るさが差す', 0.95, '希望');
    add(0, '', 'ピカルディの I。最後に明るく終わる', 0.6, '救い');
    add(2, 'm', 'ドリアンの ii。浮遊感のある短調', 0.7, '浮遊感');
    add(1, '', 'ナポリの和音 bII。劇的に V へ', 0.7, '劇的');
    add(1, 'maj7', 'bIImaj7。フリジアン風のエキゾチックさ', 0.5, 'エキゾチック');
    add(9, 'm7b5', '#viø7（メロディックマイナー由来）', 0.45, '切ない');
    add(11, 'dim7', 'vii°7（和声的短音階）。i へ強く解決', 0.75, '緊張');
    // 転調の入口
    out.push(mk(ctx, 'borrowed', [at(ctx, 10, '7')], '平行長調（bIII）へ向かうドミナント', 0.75, '転調の入口'));
    out.push(mk(ctx, 'borrowed', [at(ctx, 8, '7')], '半音上のキーへ転調するドミナント', 0.45, '転調の入口'));
    out.push(mk(ctx, 'borrowed', [at(ctx, 0, '7')], 'i7。iv へ向かうセカンダリードミナント（同主長調風）', 0.55, '転調の入口'));
  }
  return dedupe(out);
}

// ---- 4. 代理・経過 ----
function substitute(ctx: SuggestContext): Suggestion[] {
  const out: Suggestion[] = [];
  const triads = diatonicTriads(ctx.key, ctx.scale);
  const sorted = triads
    .map((t) => ({ t, s: flowScore(ctx, t) }))
    .sort((a, b) => b.s - a.s);

  // セカンダリードミナント（次に来そうなコードへ向かう）
  for (const { t, s } of sorted) {
    if (t.quality === 'dim') continue;
    const iv = mod12(t.root - ctx.key);
    if (iv === 0) continue;
    const dom = { root: mod12(t.root + 7), quality: '7', bass: null };
    out.push(
      mk(ctx, 'substitute', [dom], `セカンダリードミナント：${chordName(t, ctx.key, ctx.scale)} へ向かう`, s * 0.85 + 0.05, '推進力'),
    );
    // 裏コード
    const tri = { root: mod12(t.root + 1), quality: '7', bass: null };
    out.push(
      mk(ctx, 'substitute', [tri], `裏コード：${chordName(t, ctx.key, ctx.scale)} へ半音下降で解決`, s * 0.5, 'ジャジー'),
    );
  }
  // トニックへの裏コード
  {
    const tri = at(ctx, 1, '7');
    out.push(mk(ctx, 'substitute', [tri], '裏コード（V7 の代理）。I へ半音で滑り込む', flowScore(ctx, at(ctx, 7, '7')) * 0.6, 'ジャジー'));
  }

  // ツーファイブ（2コードまとめて）
  for (const { t, s } of sorted.slice(0, 3)) {
    if (t.quality === 'dim') continue;
    const targetMinor = CHORD_QUALITIES[t.quality]?.minorish;
    const ii = { root: mod12(t.root + 2), quality: targetMinor ? 'm7b5' : 'm7', bass: null };
    const V = { root: mod12(t.root + 7), quality: targetMinor ? '7b9' : '7', bass: null };
    out.push(
      mk(ctx, 'substitute', [ii, V], `ツーファイブで ${chordName(t, ctx.key, ctx.scale)} へ向かう（2コード）`, s * 0.7, '流れ'),
    );
  }

  // 経過ディミニッシュ
  if (ctx.prev) {
    const r = ctx.prev.root;
    for (const step of [2, -2]) {
      const target = mod12(r + step);
      const targetIv = mod12(target - ctx.key);
      if (!scaleIntervals(ctx.scale).includes(targetIv)) continue;
      const passing = mod12(r + (step > 0 ? 1 : -1));
      const c = { root: passing, quality: 'dim7', bass: null };
      const tgt = triads.find((x) => x.root === target);
      out.push(
        mk(
          ctx,
          'substitute',
          [c],
          `経過ディミニッシュ：${chordName(ctx.prev, ctx.key, ctx.scale)} → ${tgt ? chordName(tgt, ctx.key, ctx.scale) : ''} を半音でつなぐ`,
          step > 0 ? 0.7 : 0.45,
          '経過',
        ),
      );
    }
  }

  // ベースラインを滑らかにする分数コード（転回形）
  if (ctx.prev) {
    const prevBass = ctx.prev.bass ?? ctx.prev.root;
    for (const t of triads) {
      if (t.quality === 'dim') continue;
      const third = mod12(t.root + (CHORD_QUALITIES[t.quality].minorish ? 3 : 4));
      const fifth = mod12(t.root + 7);
      for (const [b, label] of [
        [third, '第1転回'],
        [fifth, '第2転回'],
      ] as const) {
        const d = mod12(b - prevBass);
        if (d === 1 || d === 2 || d === 11 || d === 10) {
          const dir = d <= 2 ? '上行' : '下行';
          const c = { ...t, bass: b };
          out.push(
            mk(ctx, 'substitute', [c], `${label}でベースが順次${dir}（滑らかなベースライン）`, flowScore(ctx, t) * 0.75 + 0.1, '滑らか'),
          );
        }
      }
    }
  }
  if (ctx.scale === 'major') {
    out.push(mk(ctx, 'substitute', [at(ctx, 5, '', 7)], 'IV/V。V の代わりに使う柔らかいドミナント（Jポップ定番）', flowScore(ctx, at(ctx, 7, '')) * 0.8, '柔らかい'));
  }

  // 機能代理（トニック・サブドミナント・ドミナントの置き換え）
  const SUBS: Record<number, number[]> =
    ctx.scale === 'major' ? { 0: [9, 4], 5: [2], 7: [11, 4] } : { 0: [3], 5: [2, 8], 7: [11, 10] };
  for (const { t, s } of sorted.slice(0, 2)) {
    const iv = mod12(t.root - ctx.key);
    for (const subIv of SUBS[iv] ?? []) {
      const sub = triads.find((x) => mod12(x.root - ctx.key) === subIv);
      if (!sub) continue;
      out.push(
        mk(ctx, 'substitute', [sub], `代理コード：${chordName(t, ctx.key, ctx.scale)} の代わりに（同じ機能で響きを変える）`, s * 0.65, '代理'),
      );
    }
  }
  return dedupe(out);
}

function dedupe(list: Suggestion[]) {
  const map = new Map<string, Suggestion>();
  for (const s of list) {
    const k = s.chords.map((c) => `${c.root}:${c.quality}:${c.bass ?? ''}`).join('|');
    const cur = map.get(k);
    if (!cur || cur.score < s.score) map.set(k, s);
  }
  return [...map.values()].sort((a, b) => b.score - a.score);
}

function byCategory(ctx: SuggestContext, category: Exclude<SuggestCategory, 'recommend'>) {
  switch (category) {
    case 'stable':
      return stable(ctx);
    case 'tension':
      return tension(ctx);
    case 'borrowed':
      return borrowed(ctx);
    case 'substitute':
      return substitute(ctx);
  }
}

/** 入れ替えモード：後ろのコードへのつながりも加味して並べ直す */
function fitBetween(ctx: SuggestContext, list: Suggestion[]): Suggestion[] {
  const { next, current } = ctx;
  const sameAsCurrent = (s: Suggestion) =>
    !!current &&
    s.chords.length === 1 &&
    s.chords[0].root === current.root &&
    s.chords[0].quality === current.quality &&
    (s.chords[0].bass ?? null) === (current.bass ?? null);
  return list
    .filter((s) => !sameAsCurrent(s))
    .map((s) => {
      if (!next) return s;
      const last = s.chords[s.chords.length - 1];
      const lastEv: ChordEvent = { id: '', beats: 0, inversion: -1, ...last };
      const into = flowScore({ key: ctx.key, scale: ctx.scale, prev: lastEv, prev2: null }, next);
      const reason = into >= 0.8 ? `${s.reason}（次の ${chordName(next, ctx.key, ctx.scale)} へも自然）` : s.reason;
      return { ...s, reason, score: s.score * 0.55 + into * 0.45 };
    })
    .sort((a, b) => b.score - a.score);
}

export function suggest(ctx: SuggestContext, category: SuggestCategory, limit = 12): Suggestion[] {
  const replacing = ctx.current !== undefined;
  const post = (l: Suggestion[]) => (replacing ? fitBetween(ctx, l) : l);
  if (category !== 'recommend') return post(byCategory(ctx, category)).slice(0, limit);
  const picks = [
    ...post(stable(ctx)).slice(0, 4),
    ...post(tension(ctx)).slice(0, 3),
    ...post(substitute(ctx)).slice(0, 3),
    ...post(borrowed(ctx)).slice(0, 2),
  ];
  // 同じコードの重複を除いてスコア順
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (const s of picks.sort((a, b) => b.score - a.score)) {
    if (seen.has(s.name)) continue;
    seen.add(s.name);
    out.push(s);
  }
  return out.slice(0, limit);
}

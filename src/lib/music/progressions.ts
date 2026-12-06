import type { ScaleType } from '../../types';

export interface ProgressionTemplate {
  id: string;
  name: string;
  description: string;
  scale: ScaleType;
  /** [主音からの半音数, コード種類, 拍数?, ベース(主音からの半音数)?] */
  chords: [number, string, number?, number?][];
}

export const PROGRESSION_TEMPLATES: ProgressionTemplate[] = [
  {
    id: 'oudou', name: '王道進行', scale: 'major',
    description: 'IV→V→iii→vi。Jポップのサビの定番。切なく高揚する',
    chords: [[5, 'maj7'], [7, '7'], [4, 'm7'], [9, 'm']],
  },
  {
    id: 'oudou-sec', name: '王道進行（III7入り）', scale: 'major',
    description: 'iii を III7 にして vi へ強く引っ張る、泣きのバリエーション',
    chords: [[5, 'maj7'], [7, '7'], [4, '7'], [9, 'm7']],
  },
  {
    id: 'canon', name: 'カノン進行', scale: 'major',
    description: 'I→V→vi→iii→IV→I→IV→V。ベースが下降していく普遍的な進行',
    chords: [[0, '', 2], [7, '', 2, 11], [9, 'm', 2], [4, 'm', 2, 7], [5, '', 2], [0, '', 2, 4], [5, '', 2], [7, '', 2]],
  },
  {
    id: 'komuro', name: '小室進行', scale: 'major',
    description: 'vi→IV→V→I。90年代ダンスポップの疾走感',
    chords: [[9, 'm'], [5, ''], [7, ''], [0, '']],
  },
  {
    id: 'jttou', name: 'Just the Two of Us進行', scale: 'major',
    description: 'IVmaj7→III7→vi7→v7→I7。おしゃれで都会的、シティポップ/Jポップで人気',
    chords: [[5, 'maj7'], [4, '7'], [9, 'm7'], [7, 'm7', 2], [0, '7', 2]],
  },
  {
    id: 'pop4', name: 'ポップス4コード', scale: 'major',
    description: 'I→V→vi→IV。洋楽ポップスの超定番',
    chords: [[0, ''], [7, ''], [9, 'm'], [5, '']],
  },
  {
    id: '50s', name: '50年代進行（循環）', scale: 'major',
    description: 'I→vi→IV→V。オールディーズ的な安心感',
    chords: [[0, ''], [9, 'm'], [5, ''], [7, '']],
  },
  {
    id: 'iiVI', name: 'ツーファイブワン', scale: 'major',
    description: 'ii7→V7→Imaj7。ジャズの基本形',
    chords: [[2, 'm7'], [7, '7'], [0, 'maj7', 8]],
  },
  {
    id: 'junkan', name: '循環コード（イチロクニーゴー）', scale: 'major',
    description: 'Imaj7→vi7→ii7→V7。ループしやすい',
    chords: [[0, 'maj7'], [9, 'm7'], [2, 'm7'], [7, '7']],
  },
  {
    id: 'kanashimi', name: 'サブドミナントマイナー終止', scale: 'major',
    description: 'IV→iv→I。エンディングで泣かせる定番',
    chords: [[5, ''], [5, 'm'], [0, '', 8]],
  },
  {
    id: 'blues', name: '12小節ブルース', scale: 'major',
    description: 'I7×4→IV7×2→I7×2→V7→IV7→I7→V7',
    chords: [[0, '7', 16], [5, '7', 8], [0, '7', 8], [7, '7'], [5, '7'], [0, '7'], [7, '7']],
  },
  {
    id: 'aeolian', name: 'エオリアン進行', scale: 'minor',
    description: 'i→bVI→bVII→i。ロックやアニソンの哀愁',
    chords: [[0, 'm'], [8, ''], [10, ''], [0, 'm']],
  },
  {
    id: 'epic', name: 'エピック進行', scale: 'minor',
    description: 'i→bVI→bIII→bVII。壮大で映画的',
    chords: [[0, 'm'], [8, ''], [3, ''], [10, '']],
  },
  {
    id: 'andalusian', name: 'アンダルシア進行', scale: 'minor',
    description: 'i→bVII→bVI→V。フラメンコ風の下降',
    chords: [[0, 'm'], [10, ''], [8, ''], [7, '']],
  },
  {
    id: 'minor-iiVi', name: 'マイナー・ツーファイブ', scale: 'minor',
    description: 'iiø7→V7(b9)→im7。切なく解決する',
    chords: [[2, 'm7b5'], [7, '7b9'], [0, 'm7', 8]],
  },
  {
    id: 'lament', name: 'ラメントベース', scale: 'minor',
    description: 'i→i/bVII→i/bVI... ベースが半音で下降する切ない進行',
    chords: [[0, 'm'], [0, 'm', 4, 11], [0, 'm', 4, 10], [0, 'm', 4, 9], [8, 'maj7'], [7, '7']],
  },
  {
    id: 'minor-pop', name: 'マイナーポップ', scale: 'minor',
    description: 'i→iv→bVII→bIII。哀愁のあるループ',
    chords: [[0, 'm'], [5, 'm'], [10, ''], [3, '']],
  },
];

import type { ScaleType } from '../../types';

/**
 * 定番進行のライブラリ（ジャンル別）。
 * 進行はローマ数字で書く：大文字=メジャー、小文字=マイナー、b/# で半音変化。
 *   例: "IVmaj7 V7 iii7 vi"  "i bVI bIII bVII"  "I V/7 vi"（/7 = ベースが主音から数えて7度の音）
 *   "@2" で拍数（省略時は1小節）。
 */

export interface ProgressionTemplate {
  id: string;
  genre: string;
  name: string;
  description: string;
  scale: ScaleType;
  /** [主音からの半音数, コード種類, 拍数?, ベース(主音からの半音数)?] */
  chords: [number, string, number?, number?][];
}

export const GENRES = [
  'J-POP',
  '洋楽ポップ',
  'ロック',
  'バラード',
  'アニソン・ボカロ',
  'シティポップ',
  'R&B・ネオソウル',
  'ジャズ',
  'Lo-fi・チル',
  'ファンク',
  'ブルース',
  'EDM・ダンス',
  '映画・エピック',
  'フォーク・カントリー',
  'ゴスペル',
  'ボサノヴァ・ラテン',
  'クラシック・基本',
] as const;

const DEGREE: Record<string, number> = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };
const DEG_NUM = [0, 0, 2, 4, 5, 7, 9, 11]; // 1〜7度

const UPPER_Q: Record<string, string> = {
  '': '', '7': '7', maj7: 'maj7', M7: 'maj7', '6': '6', '69': '69', sus4: 'sus4', sus2: 'sus2', add9: 'add9',
  '9': '9', maj9: 'maj9', '13': '13', '7sus4': '7sus4', aug: 'aug', '+': 'aug', '7b9': '7b9', 'maj7#11': 'maj7#11',
  aug7: 'aug7', '°': 'dim', '°7': 'dim7',
};
const LOWER_Q: Record<string, string> = {
  '': 'm', '7': 'm7', '9': 'm9', '11': 'm11', '6': 'm6', add9: 'madd9', M7: 'mM7', 'ø7': 'm7b5', ø: 'm7b5',
  '°': 'dim', '°7': 'dim7',
};

/** "bVImaj7/5@2" → [半音, 種類, 拍?, ベース?] */
export function parseRoman(token: string): [number, string, number?, number?] {
  const m = /^([b#]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)([^/@]*)(?:\/([b#]?)([1-7]))?(?:@([\d.]+))?$/.exec(token);
  if (!m) throw new Error(`進行の書式エラー: ${token}`);
  const [, acc, numeral, qRaw, bAcc, bDeg, beats] = m;
  const upper = numeral === numeral.toUpperCase();
  const iv = (DEGREE[numeral.toUpperCase()] + (acc === 'b' ? -1 : acc === '#' ? 1 : 0) + 12) % 12;
  const quality = (upper ? UPPER_Q : LOWER_Q)[qRaw];
  if (quality === undefined) throw new Error(`コード種類の書式エラー: ${token}`);
  const bass = bDeg ? (DEG_NUM[Number(bDeg)] + (bAcc === 'b' ? -1 : bAcc === '#' ? 1 : 0) + 12) % 12 : undefined;
  const out: [number, string, number?, number?] = [iv, quality];
  if (beats) out[2] = Number(beats);
  if (bass !== undefined) out[3] = bass;
  return out;
}

type Def = [name: string, scale: ScaleType, roman: string, description?: string];

const LIB: Record<(typeof GENRES)[number], Def[]> = {
  'J-POP': [
    ['王道進行', 'major', 'IVmaj7 V7 iii7 vi', 'Jポップのサビの定番。切なく高揚する'],
    ['王道進行（III7入り）', 'major', 'IVmaj7 V7 III7 vi7', 'iii を III7 にして vi へ強く引っ張る泣きの形'],
    ['王道進行・完全版', 'major', 'IVmaj7 V7 iii7 vi7 ii7 V7sus4@2 V7@2 Imaj7', '王道進行からツーファイブで I に着地'],
    ['カノン進行', 'major', 'I@2 V/7@2 vi@2 iii/5@2 IV@2 I/3@2 IV@2 V@2', 'ベースが順に下がる普遍的な進行'],
    ['小室進行', 'major', 'vi IV V I', '90年代ダンスポップの疾走感'],
    ['丸サ進行', 'major', 'IVmaj7 III7 vi7 v7@2 I7@2', 'おしゃれで都会的。近年のJポップで人気'],
    ['J-POP 1', 'major', 'I V/7 vi I/5 IV I/3 ii7 V7', 'ベースが滑らかに下降するAメロ向き'],
    ['J-POP 2', 'major', 'IV V/4 iii7 vi7 ii7 V7 I I', 'IV上のV（分数コード）で浮遊感のあるサビ'],
    ['J-POP 3', 'major', 'IVmaj7 V7 iii7 vi7 IVmaj7 iv6 I I', 'サブドミナントマイナーで泣かせる'],
    ['J-POP 4', 'major', 'I III7 vi I7 IV V7 I I', 'セカンダリードミナントを効かせたサビ'],
    ['J-POP 5', 'major', 'vi IV V iii7 vi IV V V', 'マイナー始まりの切ないサビ'],
    ['J-POP 6', 'major', 'IV V iii vi ii V I I', '王道進行からの解決型'],
    ['J-POP 7', 'major', 'I I/7 vi vi/5 IV I/3 ii7 V7sus4', 'クリシェ風に下降するベース'],
    ['J-POP 8', 'major', 'IVmaj7 III7 vi7 I7 IVmaj7 V7 I I', '丸サ系から王道系への展開'],
  ],
  洋楽ポップ: [
    ['Pop 1（Axis）', 'major', 'I V vi IV', '洋楽ポップの超定番4コード'],
    ['Pop 2', 'major', 'vi IV I V', 'Axis の短調寄り。エモーショナル'],
    ['Pop 3（50s）', 'major', 'I vi IV V', 'オールディーズ的な安心感'],
    ['Pop 4', 'major', 'IV I V vi', 'サブドミナント始まりで開放的'],
    ['Pop 5', 'major', 'I IV vi V', '明るく前向き'],
    ['Pop 6', 'major', 'I V IV V', 'シンプルで力強い'],
    ['Pop 7', 'major', 'vi V IV V', 'マイナー感の強いループ'],
    ['Pop 8', 'major', 'I iii IV V', 'iii が少し切なさを足す'],
    ['Pop 9', 'major', 'I bVII IV I', 'ミクソリディアン風の明るいロック寄り'],
    ['Pop 10', 'major', 'ii IV I V', '浮遊感のあるループ'],
    ['Pop 11', 'major', 'I V/7 vi IV', 'ベースが下がる Axis'],
    ['Pop 12', 'major', 'IV vi I V', '始まりが柔らかいループ'],
  ],
  ロック: [
    ['Rock 1', 'major', 'I bVII IV I', 'クラシックロックの定番'],
    ['Rock 2', 'major', 'I IV V IV', 'ストレートなロックンロール'],
    ['Rock 3', 'major', 'I bIII IV I', 'ブルージーでワイルド'],
    ['Rock 4', 'major', 'I V bVII IV', 'アンセム的な高揚'],
    ['Rock 5', 'major', 'I bVI bVII I', 'ドラマチックな上昇（ゲーム的終止）'],
    ['Rock 6', 'minor', 'i bVII bVI bVII', 'マイナーのハードロック'],
    ['Rock 7', 'minor', 'i bVI bIII bVII', 'オルタナ・エモ系'],
    ['Rock 8', 'major', 'I@2 bIII@2 IV@4', 'パワーコード風リフ'],
    ['Rock 9', 'minor', 'i iv bVII bIII', 'メロディックなマイナーロック'],
    ['Rock 10', 'major', 'IV I V vi', 'ポップロックのサビ'],
    ['Rock 11', 'minor', 'i bIII bVII iv', 'グランジ風'],
    ['Rock 12', 'major', 'I bVII bVI bVII', 'スタジアムロック'],
  ],
  バラード: [
    ['Ballad 1', 'major', 'I V/7 vi I/5 IV I/3 ii7 V7', 'ベース下降の王道バラード'],
    ['Ballad 2', 'major', 'Imaj7 iii7 IVmaj7 V7sus4@2 V7@2', '優しく温かい'],
    ['Ballad 3', 'major', 'IV iv I vi ii7 V7sus4 I I', 'サブドミナントマイナーで泣き'],
    ['Ballad 4', 'major', 'IVmaj7 V/4 iii7 vi7 ii7 V7sus4@2 V7@2 Imaj7', 'ドラマチックなサビ'],
    ['Ballad 5', 'major', 'vi7 IVmaj7 Imaj7 V/7', '切なく繊細'],
    ['Ballad 6', 'major', 'I I/7 vi IV', 'シンプルな下降ベース'],
    ['Ballad 7', 'major', 'I III7/#5 vi I/5 IV iv6 I V7', '半音進行で胸に迫る'],
    ['Ballad 8', 'minor', 'i i/b7 bVImaj7 V7', 'マイナーバラードのラメントベース'],
    ['Ballad 9', 'major', 'Iadd9 V/7 vi7 iii7/5 IVmaj7 Imaj7/3 ii7 V7sus4', 'カノン進行を柔らかく'],
    ['Ballad 10', 'major', 'IVmaj7 iii7 ii7 Imaj7', '落ち着いた下降'],
  ],
  'アニソン・ボカロ': [
    ['Anison 1', 'major', 'IVmaj7 V7 iii7 vi7', '王道進行（アニソン定番）'],
    ['Anison 2', 'major', 'IV V iii vi ii V I I', 'サビの王道フル'],
    ['Anison 3', 'major', 'vi IV V I', '疾走感（小室進行）'],
    ['Anison 4', 'minor', 'i bVI bVII i', '熱い短調'],
    ['Anison 5', 'minor', 'bVI bVII i i', 'エピックな上昇'],
    ['Anison 6', 'minor', 'i bVI bIII bVII', '切ない疾走系'],
    ['Anison 7', 'major', 'IVmaj7 III7 vi7 I7', 'ボカロで人気のおしゃれ系'],
    ['Anison 8', 'major', 'IV V/4 iii vi IV V I I', 'IV上のVで浮遊感'],
    ['Anison 9', 'minor', 'i iv bVII bIII bVI iiø7 V7 i', '哀愁の長い循環'],
    ['Anison 10', 'major', 'IV V III7 vi ii7 V7 I I', '泣きのIII7'],
    ['Anison 11', 'minor', 'bVI bVII v i', 'クールなマイナー'],
  ],
  シティポップ: [
    ['Just the Two of Us', 'major', 'IVmaj7 III7 vi7 v7@2 I7@2', '都会的な定番進行'],
    ['City 1', 'major', 'IVmaj7 V/4 iii7 vi7', '分数コードで洗練'],
    ['City 2', 'major', 'Imaj7 vi7 ii7 V7sus4@2 V7@2', 'メロウな循環'],
    ['City 3', 'major', 'iii7 VI7 ii7 V7', 'セカンダリーで流れる'],
    ['City 4', 'major', 'IVmaj7 iii7 ii7 V7sus4', '洗練された下降'],
    ['City 5', 'major', 'bVImaj7 bVII Imaj7 Imaj7', '夜のドライブ感'],
    ['City 6', 'major', 'IVmaj7 V7 iii7 VI7 ii7 V7 Imaj7 Imaj7', 'セカンダリードミナントで華やか'],
    ['City 7', 'major', 'Imaj7 IVmaj7#11 Imaj7 IVmaj7#11', 'リディアンの浮遊感'],
    ['City 8', 'major', 'ii9 V13 Imaj9 VI7', 'AOR的な響き'],
    ['City 9', 'major', 'IVmaj9 iii7 vi9 I7', 'ファンキーなシティ'],
  ],
  'R&B・ネオソウル': [
    ['R&B 1', 'major', 'IVmaj7 iii7 ii7 Imaj7', 'スムースな下降'],
    ['R&B 2', 'major', 'ii9 V13 Imaj9 vi9', 'ネオソウルのツーファイブ'],
    ['R&B 3', 'major', 'Imaj9 vi9 ii9 V13', '循環をリッチに'],
    ['R&B 4', 'major', 'IVmaj9 III7 vi9 v9@2 I9@2', 'ネオソウル版JTTOU'],
    ['R&B 5', 'major', 'ii11 V9 Imaj9 Imaj9', '広がりのある解決'],
    ['R&B 6', 'major', 'Imaj7 iii7 IVmaj7 iv6', 'サブドミナントマイナーで色っぽく'],
    ['R&B 7', 'minor', 'i9 iv9 i9 bVImaj7', 'ダークなR&B'],
    ['R&B 8', 'minor', 'i7 iv7 bVII7 bIIImaj7', '夜のマイナーR&B'],
    ['R&B 9', 'major', 'vi9 ii9 IVmaj9 V7sus4', '浮遊するループ'],
    ['R&B 10', 'minor', 'iv9 bVII13 bIIImaj9 bVImaj7', '枯葉的なネオソウル'],
  ],
  ジャズ: [
    ['ツーファイブワン', 'major', 'ii7 V7 Imaj7 Imaj7', 'ジャズの基本形'],
    ['循環（イチロクニーゴー）', 'major', 'Imaj7 vi7 ii7 V7', 'ループの基本'],
    ['逆循環', 'major', 'iii7 VI7 ii7 V7', 'iii から始まる循環'],
    ['セカンダリー循環', 'major', 'Imaj7 VI7 ii7 V7', 'VI7 でジャジーに'],
    ['経過ディミニッシュ', 'major', 'Imaj7@2 #i°7@2 ii7@2 #ii°7@2 iii7@2 VI7@2 ii7@2 V7@2', '半音で滑らかにつなぐ'],
    ['リズムチェンジ風', 'major', 'I@2 vi@2 ii@2 V@2 iii@2 VI7@2 ii@2 V7@2', 'ビバップの定番'],
    ['裏コード解決', 'major', 'ii7 bII7 Imaj7 Imaj7', 'トライトーン代理'],
    ['マイナー・ツーファイブ', 'minor', 'iiø7 V7b9 i7 i7', '切なく解決'],
    ['枯葉風', 'minor', 'iv7 bVII7 bIIImaj7 bVImaj7 iiø7 V7b9 i7 i7', 'スタンダードの定番進行'],
    ['A列車風', 'major', 'Imaj7 Imaj7 II7 II7 ii7 V7 Imaj7 Imaj7', 'II7 の明るい転調感'],
    ['ジャズブルース', 'major', 'I7 IV7 I7 v7@2 I7@2 IV7 #iv°7 I7 VI7 ii7 V7 I7@2 VI7@2 ii7@2 V7@2', '12小節のジャズ版'],
    ['ラスト・ターンアラウンド', 'major', 'iii7@2 bIII7@2 ii7@2 bII7@2 Imaj7@4', '半音下降の終止'],
  ],
  'Lo-fi・チル': [
    ['Lo-fi 1', 'major', 'Imaj7 vi7 ii7 V7', 'チルの定番循環'],
    ['Lo-fi 2', 'major', 'IVmaj9 iii7 ii9 Imaj9', 'まったり下降'],
    ['Lo-fi 3', 'major', 'ii7 V7 Imaj7 vi7', 'ゆるいツーファイブ'],
    ['Lo-fi 4', 'minor', 'i9 iv9 bVIImaj7 bIIImaj7', 'ノスタルジック'],
    ['Lo-fi 5', 'major', 'IVmaj7 iv6 iii7 VI7', '切ない色替え'],
    ['Lo-fi 6', 'major', 'vi9 ii9 V9 Imaj9', 'メロウな循環'],
    ['Lo-fi 7', 'major', 'IVmaj7 III7 vi7 vi7', 'シンプルなおしゃれ'],
    ['Lo-fi 8', 'minor', 'i7 bVImaj7 iv7 V7b9', '夜っぽいマイナー'],
  ],
  ファンク: [
    ['Funk 1', 'minor', 'i7 i7 IV9 IV9', 'ドリアンのワンコード系グルーヴ'],
    ['Funk 2', 'major', 'I9 I9 IV9 IV9', 'ドミナント9thのグルーヴ'],
    ['Funk 3', 'minor', 'i7@2 iv7@2 i7@2 iv7@2', 'マイナーファンクのループ'],
    ['Funk 4', 'major', 'ii7@8 V9@8', 'ツーコードの反復'],
    ['Funk 5', 'minor', 'i9 bVII9 bVI7 V7b9', '緊張感のあるマイナーファンク'],
    ['Funk 6', 'major', 'I7 bVII7 IV7 I7', 'ブルースファンク'],
    ['Funk 7', 'minor', 'i7 bIII7 IV7 bVI7', 'ブルージーなマイナーファンク'],
    ['Funk 8', 'major', 'IVmaj7 V/4 iii7 vi7', 'ディスコファンク'],
  ],
  ブルース: [
    ['12小節ブルース', 'major', 'I7 I7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7', '基本の12小節'],
    ['クイックチェンジ', 'major', 'I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7', '2小節目に IV7'],
    ['マイナーブルース', 'minor', 'i7 i7 i7 i7 iv7 iv7 i7 i7 bVI7 V7 i7 V7', '哀愁の12小節'],
    ['8小節ブルース', 'major', 'I7 V7 IV7 IV7 I7 V7 I7 V7', '短めのブルース'],
    ['ブルース・ターンアラウンド', 'major', 'I7@2 IV7@2 I7@2 V7@2', '終わりの決まり文句'],
    ['スロー・ブルース', 'major', 'I7 IV7 I7 I7 IV7 #iv°7 I7 VI7 ii7 V7 I7@2 IV7@1 I7@1 V7', '経過ディミニッシュ入り'],
  ],
  'EDM・ダンス': [
    ['EDM 1', 'major', 'vi IV I V', 'フェスアンセムの定番'],
    ['EDM 2', 'minor', 'i bVI bIII bVII', 'エモーショナルなドロップ'],
    ['EDM 3', 'minor', 'i bVII bVI bVII', 'ダークな高揚'],
    ['EDM 4', 'major', 'IV V vi vi', 'ビルドアップ向き'],
    ['EDM 5', 'minor', 'i iv bVI bVII', 'トランス風'],
    ['EDM 6', 'major', 'IV I/3 V vi', 'フューチャーベース風'],
    ['EDM 7', 'major', 'IVmaj7 V7sus4 iii7 vi9', 'キラキラ系'],
    ['EDM 8', 'minor', 'bVI bVII i i', 'ドロップ前の上昇'],
  ],
  '映画・エピック': [
    ['Epic 1', 'minor', 'i bVI bIII bVII', '壮大で映画的'],
    ['Epic 2', 'minor', 'i bVI bVII i', 'ヒロイック'],
    ['Epic 3', 'minor', 'i iv bVI V', '緊張感のある悲劇'],
    ['Epic 4', 'major', 'I bVI bVII I', '勝利のファンファーレ'],
    ['Epic 5', 'minor', 'i bIII bVII iv', 'ミステリアスな冒険'],
    ['Epic 6', 'major', 'I III IV iv', '感動的な色彩変化'],
    ['Epic 7', 'minor', 'i bVImaj7 iv V', 'シネマティックなマイナー'],
    ['Epic 8', 'major', 'IV V vi iii IV V I I', '大団円'],
    ['Epic 9', 'minor', 'i bII i bII', '不穏（フリジアン）'],
  ],
  'フォーク・カントリー': [
    ['Folk 1', 'major', 'I IV I V', '素朴な基本形'],
    ['Folk 2', 'major', 'I IV V I', '3コードの王道'],
    ['Folk 3', 'major', 'I V vi IV', '弾き語りの定番'],
    ['Folk 4', 'major', 'I I7 IV iv I V I I', 'カントリー的な哀愁'],
    ['Folk 5', 'major', 'I vi IV V', '懐かしい循環'],
    ['Folk 6', 'major', 'I V/7 vi IV I/5 V I I', 'ベースが歩く弾き語り'],
    ['Folk 7', 'major', 'I II7 IV I', 'II7 で明るく開く'],
  ],
  ゴスペル: [
    ['Gospel 1', 'major', 'I I7/3 IV iv6 I/5 VI7 ii7 V7', 'ゴスペルの王道'],
    ['Gospel 2', 'major', 'IV V/4 iii7 vi7 ii7 V7sus4 I I', '教会的な解決'],
    ['Gospel 3', 'major', 'I/3 IV #iv°7 I/5 vi7 ii7 V7 I', '半音で上がるベース'],
    ['Gospel 4', 'major', 'IV I/3 ii7 I', 'アーメン終止の変形'],
    ['Gospel 5', 'major', 'Imaj9 III7 vi9 I7/3 IVmaj7 iv6 I V7sus4', '濃厚なリハーモナイズ'],
    ['Gospel 6', 'major', 'IV iv I I', 'シンプルな泣き'],
  ],
  'ボサノヴァ・ラテン': [
    ['Bossa 1', 'major', 'Imaj7 II7 ii7 V7', 'II7 の浮遊感'],
    ['Bossa 2', 'major', 'ii7 V7b9 Imaj7 VI7b9', '洗練された循環'],
    ['Bossa 3', 'minor', 'i7 iv7 iiø7 V7b9', 'マイナーボッサ'],
    ['アンダルシア進行', 'minor', 'i bVII bVI V', 'フラメンコ風の下降'],
    ['Latin 1', 'minor', 'i iv V7 i', 'ラテンのマイナー'],
    ['Bossa 4', 'major', 'Imaj7 bIII°7 ii7 V7', '経過ディミニッシュ'],
    ['Latin 2', 'major', 'I IV V IV', 'サルサ・クンビア的反復'],
  ],
  'クラシック・基本': [
    ['完全終止', 'major', 'I IV V I', 'もっとも基本のカデンツ'],
    ['ii-V-I 終止', 'major', 'I ii V I', 'サブドミナント代理の終止'],
    ['カデンツ（四六の和音）', 'major', 'I IV I/5 V I', 'クラシックの終止形'],
    ['偽終止', 'major', 'I IV V vi', 'V から vi へ逃げる'],
    ['変終止（アーメン終止）', 'major', 'I IV I I', '穏やかな終わり'],
    ['短調の終止', 'minor', 'i iv V i', '和声的短音階の終止'],
    ['ラメントベース', 'minor', 'i i/7 i/b7 i/6 bVImaj7 V7', 'ベースが半音で下降'],
    ['パッヘルベル（カノン）', 'major', 'I V vi iii IV I IV V', 'カノンの原型'],
    ['サブドミナントマイナー終止', 'major', 'IV iv I I', 'IV→iv→I'],
  ],
};

function build(): ProgressionTemplate[] {
  const out: ProgressionTemplate[] = [];
  for (const genre of GENRES) {
    LIB[genre].forEach(([name, scale, roman, description], i) => {
      out.push({
        id: `${genre}-${i}`,
        genre,
        name,
        scale,
        description: description ?? '',
        chords: roman.trim().split(/\s+/).map(parseRoman),
      });
    });
  }
  return out;
}

export const PROGRESSION_TEMPLATES: ProgressionTemplate[] = build();

/** テンプレートを入れるときの主音：スケールが違う場合は平行調に合わせる */
export function templateTonic(t: ProgressionTemplate, key: number, scale: ScaleType) {
  if (t.scale === scale) return key;
  return t.scale === 'minor' ? (key + 9) % 12 : (key + 3) % 12;
}

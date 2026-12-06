// ===== データモデル =====

/** 0=C, 1=C#/Db ... 11=B */
export type PitchClass = number;

export type ScaleType = 'major' | 'minor';

export type SyncStatus = 'local' | 'pending' | 'synced';

export type SketchStatus = 'unsorted' | 'wip' | 'imported' | 'archived';

export const SKETCH_STATUS_LABEL: Record<SketchStatus, string> = {
  unsorted: '未整理',
  wip: '作業中',
  imported: 'PC投入済',
  archived: 'アーカイブ',
};

export const SECTION_TAGS = ['アイデア', 'Intro', 'Verse', 'Pre-Chorus', 'Chorus', 'Bridge', 'Outro', 'リフ'] as const;

export interface ChordEvent {
  id: string;
  root: PitchClass;
  /** CHORD_QUALITIES のキー */
  quality: string;
  /** 分数コードのベース音（なければ null） */
  bass: PitchClass | null;
  /** 長さ（四分音符単位の拍数） */
  beats: number;
  /** 転回形 -1=自動, 0=基本形, 1=第1転回 ... */
  inversion: number;
  /** コードなし（時間だけ進める。曲全体の書き出しで使用） */
  rest?: boolean;
}

export interface MelodyNote {
  id: string;
  /** MIDI ノート番号。null は休符 */
  pitch: number | null;
  /** 長さ（四分音符単位の拍数） */
  beats: number;
}

export interface Sketch {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  bpm: number | null;
  musicalKey: PitchClass | null;
  scale: ScaleType | null;
  timeSig: [number, number];
  sectionTag: string;
  memo: string;
  status: SketchStatus;
  chordProgression: ChordEvent[];
  melody: MelodyNote[];
  /** 録音があるか */
  hasAudio: boolean;
  /** 録音の長さ（秒） */
  audioDuration: number | null;
  /** 録音を更新するたびに変わる値（同期でアップロードが必要か判定する） */
  audioRev: string | null;
  /** クラウドにある録音の rev（ローカルに音声がない場合は、ここから取得） */
  remoteAudioRev: string | null;
  /** 通し番号（ファイル名に使う） */
  serial: number;
  syncStatus: SyncStatus;
  deleted?: boolean;
}

export interface SongSection {
  id: string;
  name: string;
  memo: string;
  sketchIds: string[];
}

export interface SongStructure {
  id: string;
  title: string;
  memo: string;
  bpm: number | null;
  musicalKey: PitchClass | null;
  scale: ScaleType | null;
  sections: SongSection[];
  createdAt: number;
  updatedAt: number;
  syncStatus: SyncStatus;
  deleted?: boolean;
}

export type Instrument = 'piano' | 'epiano' | 'pad' | 'guitar';
export type PlayStyle = 'block' | 'arpeggio' | 'strum';

export interface Settings {
  defaultBpm: number;
  timeSig: [number, number];
  countInBars: number;
  metronomeOnRecord: boolean;
  metronomeVolume: number;
  instrument: Instrument;
  playStyle: PlayStyle;
  addBassOnPlay: boolean;
  /** MIDI 書き出し時にベーストラックを付けるか */
  midiBassTrack: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  autoSync: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  defaultBpm: 100,
  timeSig: [4, 4],
  countInBars: 1,
  metronomeOnRecord: true,
  metronomeVolume: 0.6,
  instrument: 'piano',
  playStyle: 'block',
  addBassOnPlay: true,
  midiBassTrack: true,
  supabaseUrl: '',
  supabaseAnonKey: '',
  autoSync: true,
};

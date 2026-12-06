import type { ChordEvent, Instrument, MelodyNote, PlayStyle } from '../../types';
import { bassNote, voiceProgression } from '../music/theory';
import { playChordNotes, playClick, playNote } from './synth';

export interface TimelineChord {
  start: number;
  dur: number;
  chord: ChordEvent;
  notes: number[];
  bass: number;
  index: number;
}
export interface TimelineNote {
  start: number;
  dur: number;
  pitch: number;
  index: number;
}
export interface Timeline {
  chords: TimelineChord[];
  melody: TimelineNote[];
  lengthBeats: number;
}

/** 1小節の長さ（四分音符単位） */
export function beatsPerBar(timeSig: [number, number]) {
  return (timeSig[0] * 4) / timeSig[1];
}

export function buildTimeline(chords: ChordEvent[], melody: MelodyNote[], timeSig: [number, number]): Timeline {
  const voicings = voiceProgression(chords);
  let pos = 0;
  const tc: TimelineChord[] = [];
  chords.forEach((c, i) => {
    if (!c.rest) tc.push({ start: pos, dur: c.beats, chord: c, notes: voicings[i], bass: bassNote(c), index: i });
    pos += c.beats;
  });
  const chordLen = pos;
  pos = 0;
  const tm: TimelineNote[] = [];
  melody.forEach((n, i) => {
    if (n.pitch != null) tm.push({ start: pos, dur: n.beats, pitch: n.pitch, index: i });
    pos += n.beats;
  });
  const bar = beatsPerBar(timeSig);
  const raw = Math.max(chordLen, pos);
  const lengthBeats = raw === 0 ? bar : Math.ceil(raw / bar - 1e-6) * bar;
  return { chords: tc, melody: tm, lengthBeats };
}

export interface ScheduleOpts {
  bpm: number;
  timeSig: [number, number];
  instrument: Instrument;
  style: PlayStyle;
  addBass: boolean;
  metronome: boolean;
  metronomeVolume: number;
  playChords?: boolean;
  playMelody?: boolean;
}

/** タイムラインを1周分スケジュールする（リアルタイム/オフライン共通） */
export function scheduleTimeline(ctx: BaseAudioContext, dest: AudioNode, tl: Timeline, startTime: number, o: ScheduleOpts) {
  const spb = 60 / o.bpm;
  if (o.playChords !== false) {
    for (const c of tl.chords) {
      playChordNotes(ctx, dest, c.notes, o.addBass ? c.bass : null, startTime + c.start * spb, c.dur * spb, o.instrument, o.style, spb);
    }
  }
  if (o.playMelody !== false) {
    for (const n of tl.melody) {
      playNote(ctx, dest, { pitch: n.pitch, time: startTime + n.start * spb, duration: n.dur * spb * 0.95, instrument: 'lead', velocity: 0.85 });
    }
  }
  if (o.metronome) scheduleClicks(ctx, dest, startTime, tl.lengthBeats, o);
}

export function scheduleClicks(ctx: BaseAudioContext, dest: AudioNode, startTime: number, lengthBeats: number, o: Pick<ScheduleOpts, 'bpm' | 'timeSig' | 'metronomeVolume'>) {
  const spb = 60 / o.bpm;
  const unit = 4 / o.timeSig[1]; // クリック間隔（四分音符単位）
  const perBar = o.timeSig[0];
  const count = Math.round(lengthBeats / unit);
  for (let i = 0; i < count; i++) {
    playClick(ctx, dest, startTime + i * unit * spb, i % perBar === 0, o.metronomeVolume);
  }
}

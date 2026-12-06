// タップ試聴用（即時再生）
import type { ChordEvent, Instrument, PlayStyle } from '../../types';
import { bassNote, voiceChord } from '../music/theory';
import { getAudioContext, getMaster, unlockAudio } from './context';
import { filePlayer } from './filePlayer';
import { player } from './player';
import { playChordNotes, playNote } from './synth';
import type { ScheduleOpts, Timeline } from './timeline';

let previewOut: GainNode | null = null;

function freshOut() {
  const ctx = getAudioContext();
  // 前の試聴音を素早く止める
  if (previewOut) {
    const old = previewOut;
    old.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    setTimeout(() => old.disconnect(), 300);
  }
  previewOut = ctx.createGain();
  previewOut.connect(getMaster());
  return previewOut;
}

export async function previewChords(
  chords: Pick<ChordEvent, 'root' | 'quality' | 'bass' | 'inversion'>[],
  opts: { instrument: Instrument; style: PlayStyle; addBass: boolean; bpm: number; beatsEach?: number; prev?: number[] | null },
) {
  await unlockAudio();
  filePlayer.pause();
  const ctx = getAudioContext();
  const out = freshOut();
  const spb = 60 / opts.bpm;
  const beats = opts.beatsEach ?? 2;
  let t = ctx.currentTime + 0.02;
  let prev = opts.prev ?? null;
  for (const c of chords) {
    const v = voiceChord(c, prev);
    playChordNotes(ctx, out, v, opts.addBass ? bassNote(c) : null, t, beats * spb, opts.instrument, opts.style, spb);
    prev = v;
    t += beats * spb;
  }
}

export async function previewNote(midi: number, instrument: Instrument | 'lead' = 'lead', dur = 0.5) {
  await unlockAudio();
  const ctx = getAudioContext();
  playNote(ctx, getMaster(), { pitch: midi, time: ctx.currentTime + 0.005, duration: dur, instrument });
}

/** シーケンサー再生（録音再生は止める） */
export async function playSequence(tl: Timeline, o: ScheduleOpts & { loop: boolean; ownerId: string }) {
  filePlayer.pause();
  return player.play(tl, o);
}

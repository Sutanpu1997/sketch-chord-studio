import { getAudioContext, getMaster, unlockAudio } from './context';
import { scheduleClicks, scheduleTimeline, type ScheduleOpts, type Timeline } from './timeline';

type Listener = () => void;

/** ループ再生できるシーケンサー（スケジュールは先読み方式） */
class Player {
  private out: GainNode | null = null;
  private timer: number | null = null;
  private startTime = 0;
  private cycleLenSec = 0;
  private nextCycle = 0;
  private listeners = new Set<Listener>();
  playing = false;
  /** 再生中のタイムライン識別子（UI 側でハイライトの対象を判定する） */
  ownerId: string | null = null;

  subscribe(l: Listener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  private emit() {
    for (const l of this.listeners) l();
  }

  async play(tl: Timeline, o: ScheduleOpts & { loop: boolean; ownerId?: string; countInBars?: number }) {
    await unlockAudio();
    this.stop();
    const ctx = getAudioContext();
    const out = ctx.createGain();
    out.connect(getMaster());
    this.out = out;
    const spb = 60 / o.bpm;
    let t0 = ctx.currentTime + 0.08;
    if (o.countInBars && o.countInBars > 0) {
      const barBeats = (o.timeSig[0] * 4) / o.timeSig[1];
      scheduleClicks(ctx, out, t0, barBeats * o.countInBars, { ...o, metronomeVolume: Math.max(0.4, o.metronomeVolume) });
      t0 += barBeats * o.countInBars * spb;
    }
    this.startTime = t0;
    this.cycleLenSec = tl.lengthBeats * spb;
    scheduleTimeline(ctx, out, tl, t0, o);
    this.nextCycle = t0 + this.cycleLenSec;
    this.playing = true;
    this.ownerId = o.ownerId ?? null;
    this.timer = window.setInterval(() => {
      const now = ctx.currentTime;
      if (o.loop) {
        if (now > this.nextCycle - 0.6) {
          scheduleTimeline(ctx, out, tl, this.nextCycle, o);
          this.nextCycle += this.cycleLenSec;
        }
      } else if (now > this.nextCycle + 0.3) {
        this.stop();
      }
    }, 100);
    this.emit();
    return t0;
  }

  /** 現在位置（拍）。カウントイン中は負の値 */
  positionBeats(bpm: number): number | null {
    if (!this.playing) return null;
    const ctx = getAudioContext();
    const sec = ctx.currentTime - this.startTime;
    if (sec < 0) return sec / (60 / bpm);
    const cyc = this.cycleLenSec > 0 ? sec % this.cycleLenSec : sec;
    return cyc / (60 / bpm);
  }

  stop() {
    if (this.timer != null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.out) {
      const out = this.out;
      const ctx = getAudioContext();
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
      setTimeout(() => out.disconnect(), 200);
      this.out = null;
    }
    if (this.playing) {
      this.playing = false;
      this.ownerId = null;
      this.emit();
    }
  }
}

export const player = new Player();

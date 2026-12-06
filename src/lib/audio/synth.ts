// 内蔵シンセ（Web Audio のみ。OfflineAudioContext でも動く）
import type { Instrument, PlayStyle } from '../../types';

export const INSTRUMENT_LABELS: Record<Instrument, string> = {
  piano: 'ピアノ',
  epiano: 'エレピ',
  pad: 'パッド',
  guitar: 'ギター風',
};

export const STYLE_LABELS: Record<PlayStyle, string> = {
  block: '和音',
  strum: 'ストラム',
  arpeggio: 'アルペジオ',
};

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export interface NoteOpts {
  pitch: number;
  time: number;
  duration: number;
  velocity?: number;
  instrument: Instrument | 'bass' | 'lead';
}

/** エンベロープ：リリース時刻より前の点だけを使う（短い音でも破綻しない） */
function env(g: AudioParam, t: number, dur: number, attack: number, peak: number, points: [number, number][], tau: number) {
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(peak, t + attack);
  for (const [dt, level] of points) {
    if (dt < dur) g.exponentialRampToValueAtTime(Math.max(0.0001, peak * level), t + dt);
  }
  g.setTargetAtTime(0, t + Math.max(attack, dur), tau);
}

export function playNote(ctx: BaseAudioContext, dest: AudioNode, o: NoteOpts) {
  const vel = (o.velocity ?? 0.8) * 0.9;
  const f = mtof(o.pitch);
  const t = Math.max(o.time, ctx.currentTime);
  const dur = Math.max(0.05, o.duration);
  const amp = ctx.createGain();
  amp.gain.value = 0;
  amp.connect(dest);
  const oscs: OscillatorNode[] = [];
  let end = t + dur;

  const osc = (type: OscillatorType, freq: number, detune = 0, target: AudioNode = amp) => {
    const n = ctx.createOscillator();
    n.type = type;
    n.frequency.value = freq;
    n.detune.value = detune;
    n.connect(target);
    oscs.push(n);
    return n;
  };

  switch (o.instrument) {
    case 'piano': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(Math.min(9000, f * 8), t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(400, f * 2), t + 1.5);
      lp.connect(amp);
      osc('triangle', f, 0, lp);
      const g2 = ctx.createGain();
      g2.gain.value = 0.25;
      g2.connect(lp);
      osc('sine', f * 2, 3, g2);
      const g3 = ctx.createGain();
      g3.gain.value = 0.12;
      g3.connect(lp);
      osc('sawtooth', f, -4, g3);
      const peak = 0.32 * vel;
      env(amp.gain, t, dur, 0.005, peak, [[0.6, 0.35], [Math.max(0.7, dur - 0.01), 0.12]], 0.08);
      end = t + dur + 0.5;
      break;
    }
    case 'epiano': {
      const carrier = osc('sine', f);
      const mod = ctx.createOscillator();
      mod.frequency.value = f;
      const idx = ctx.createGain();
      idx.gain.setValueAtTime(f * 1.6, t);
      idx.gain.exponentialRampToValueAtTime(f * 0.15, t + 0.8);
      mod.connect(idx).connect(carrier.frequency);
      oscs.push(mod);
      const tine = ctx.createGain();
      tine.gain.setValueAtTime(0.08, t);
      tine.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      tine.connect(amp);
      osc('sine', f * 4, 0, tine);
      const peak = 0.3 * vel;
      env(amp.gain, t, dur, 0.004, peak, [[1.0, 0.4], [Math.max(1.1, dur - 0.01), 0.2]], 0.1);
      end = t + dur + 0.6;
      break;
    }
    case 'pad': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = Math.min(2400, f * 5);
      lp.Q.value = 0.5;
      lp.connect(amp);
      osc('sawtooth', f, -8, lp);
      osc('sawtooth', f, 8, lp);
      const sub = ctx.createGain();
      sub.gain.value = 0.5;
      sub.connect(lp);
      osc('triangle', f / 2, 0, sub);
      const peak = 0.09 * vel;
      env(amp.gain, t, dur, Math.min(0.25, dur * 0.5), peak, [], 0.25);
      end = t + dur + 1.4;
      break;
    }
    case 'guitar': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 2;
      lp.frequency.setValueAtTime(Math.min(8000, f * 10), t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.5), t + 0.4);
      lp.connect(amp);
      osc('sawtooth', f, 0, lp);
      const g2 = ctx.createGain();
      g2.gain.value = 0.5;
      g2.connect(lp);
      osc('square', f, 6, g2);
      const peak = 0.16 * vel;
      env(amp.gain, t, dur, 0.003, peak, [[0.5, 0.3], [Math.max(0.6, dur - 0.01), 0.05]], 0.05);
      end = t + dur + 0.3;
      break;
    }
    case 'bass': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 700;
      lp.connect(amp);
      osc('triangle', f, 0, lp);
      const g2 = ctx.createGain();
      g2.gain.value = 0.35;
      g2.connect(lp);
      osc('sawtooth', f, 0, g2);
      const peak = 0.4 * vel;
      env(amp.gain, t, dur * 0.95, 0.008, peak, [[0.4, 0.6]], 0.04);
      end = t + dur + 0.3;
      break;
    }
    case 'lead': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = Math.min(6000, f * 6);
      lp.connect(amp);
      osc('square', f, 0, lp);
      const g2 = ctx.createGain();
      g2.gain.value = 0.6;
      g2.connect(lp);
      osc('triangle', f, 5, g2);
      const peak = 0.13 * vel;
      env(amp.gain, t, dur * 0.92, 0.01, peak, [[0.3, 0.85]], 0.03);
      end = t + dur + 0.3;
      break;
    }
  }
  for (const n of oscs) {
    n.start(t);
    n.stop(end);
  }
  oscs[0].onended = () => {
    try {
      amp.disconnect();
    } catch {
      /* noop */
    }
  };
}

/** メトロノームのクリック */
export function playClick(ctx: BaseAudioContext, dest: AudioNode, time: number, accent: boolean, volume = 0.6) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'square';
  o.frequency.value = accent ? 1760 : 1175;
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(0.25 * volume, time + 0.001);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
  o.connect(g).connect(dest);
  o.start(time);
  o.stop(time + 0.06);
}

/** コード（ボイシング済み）を奏法つきで鳴らす */
export function playChordNotes(
  ctx: BaseAudioContext,
  dest: AudioNode,
  notes: number[],
  bass: number | null,
  time: number,
  duration: number,
  instrument: Instrument,
  style: PlayStyle,
  beatSec: number,
) {
  if (bass != null) playNote(ctx, dest, { pitch: bass, time, duration, instrument: 'bass', velocity: 0.75 });
  const sorted = [...notes].sort((a, b) => a - b);
  if (style === 'block') {
    for (const n of sorted) playNote(ctx, dest, { pitch: n, time, duration, instrument, velocity: 0.65 });
  } else if (style === 'strum') {
    sorted.forEach((n, i) =>
      playNote(ctx, dest, { pitch: n, time: time + i * 0.028, duration: duration - i * 0.028, instrument, velocity: 0.7 - i * 0.03 }),
    );
  } else {
    // 8分音符のアルペジオ（上がって下がる）
    const step = beatSec / 2;
    const pattern = [...sorted, ...sorted.slice(1, -1).reverse()];
    const count = Math.max(1, Math.round(duration / step));
    for (let i = 0; i < count; i++) {
      const n = pattern[i % pattern.length];
      playNote(ctx, dest, { pitch: n, time: time + i * step, duration: step * 1.6, instrument, velocity: i % 4 === 0 ? 0.75 : 0.6 });
    }
  }
}

// マイク録音：AudioWorklet で生の PCM を取り込み、WAV に変換する。
// 録音中も数秒ごとに IndexedDB へ保存するので、途中でアプリが落ちても復元できる。
import { addRecChunk, clearRecSession, getRecChunks, listRecSessions } from '../db';
import { getAudioContext, setAudioSession, unlockAudio } from './context';
import { player } from './player';
import { computePeaks, encodeWav } from './wav';
import type { ScheduleOpts, Timeline } from './timeline';

const WORKLET_SRC = `
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(4096);
    this.n = 0;
    this.startFrame = 0;
    this.port.onmessage = (e) => { if (e.data === 'flush') this.flush(); };
  }
  flush() {
    if (this.n > 0) {
      this.port.postMessage({ frame: this.startFrame, data: this.buf.slice(0, this.n) });
      this.n = 0;
    }
  }
  process(inputs) {
    const input = inputs[0];
    if (input && input.length > 0) {
      const ch0 = input[0];
      const ch1 = input[1];
      if (this.n === 0) this.startFrame = currentFrame;
      for (let i = 0; i < ch0.length; i++) {
        this.buf[this.n++] = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
        if (this.n === this.buf.length) {
          this.port.postMessage({ frame: this.startFrame, data: this.buf });
          this.buf = new Float32Array(4096);
          this.n = 0;
          this.startFrame = currentFrame + i + 1;
        }
      }
    }
    return true;
  }
}
registerProcessor('pcm-capture', PcmCapture);
`;

let workletLoaded = false;

export interface RecordOptions {
  bpm: number;
  timeSig: [number, number];
  countInBars: number;
  metronome: boolean;
  metronomeVolume: number;
  /** 伴奏として流すタイムライン（なければメトロノームのみ） */
  backing?: { timeline: Timeline; opts: ScheduleOpts } | null;
}

export interface RecordResult {
  wav: Blob;
  duration: number;
  peaks: number[];
  session: string;
}

export interface RecorderHandle {
  session: string;
  /** 録音開始（カウントイン後）の AudioContext 時刻 */
  startTime: number;
  level(): number;
  elapsed(): number;
  stop(): Promise<RecordResult | null>;
  cancel(): Promise<void>;
}

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

export async function startRecording(opts: RecordOptions): Promise<RecorderHandle> {
  await unlockAudio();
  setAudioSession('play-and-record');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
  } catch (e) {
    setAudioSession('playback');
    throw e;
  }
  const ctx = getAudioContext();
  if (ctx.state !== 'running') await ctx.resume();
  const sr = ctx.sampleRate;
  const session = `rec-${Date.now()}`;
  const startedAt = Date.now();

  let wakeLock: WakeLockSentinelLike | null = null;
  try {
    const wl = (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<WakeLockSentinelLike> } }).wakeLock;
    if (wl) wakeLock = await wl.request('screen');
  } catch {
    /* 未対応 */
  }

  const src = ctx.createMediaStreamSource(stream);
  const sink = ctx.createGain();
  sink.gain.value = 0;
  sink.connect(ctx.destination);

  const kept: Float32Array[] = [];
  let pending: Float32Array[] = [];
  let pendingLen = 0;
  let chunkIdx = 0;
  let level = 0;
  let totalSamples = 0;
  let recordStart = Infinity;

  const onData = (frame: number, data: Float32Array) => {
    // レベルメーター
    let peak = 0;
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
    }
    level = Math.max(peak, level * 0.85);
    const tStart = frame / sr;
    const tEnd = (frame + data.length) / sr;
    if (tEnd <= recordStart) return;
    let slice = data;
    if (tStart < recordStart) {
      const skip = Math.floor((recordStart - tStart) * sr);
      slice = data.slice(skip);
    }
    kept.push(slice);
    pending.push(slice);
    pendingLen += slice.length;
    totalSamples += slice.length;
    // 約3秒ごとに自動保存
    if (pendingLen >= sr * 3) void flushPending();
  };

  const flushPending = async () => {
    if (pendingLen === 0) return;
    const merged = concat(pending, pendingLen);
    pending = [];
    pendingLen = 0;
    await addRecChunk({ session, idx: chunkIdx++, sampleRate: sr, data: merged, startedAt });
  };

  let node: AudioNode;
  let workletNode: AudioWorkletNode | null = null;
  if (ctx.audioWorklet) {
    if (!workletLoaded) {
      const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      workletLoaded = true;
    }
    workletNode = new AudioWorkletNode(ctx, 'pcm-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit' });
    workletNode.port.onmessage = (e) => onData(e.data.frame, e.data.data);
    node = workletNode;
  } else {
    // 古いブラウザ向けフォールバック
    const sp = ctx.createScriptProcessor(4096, 1, 1);
    sp.onaudioprocess = (e) => {
      const frame = Math.round(e.playbackTime * sr);
      onData(frame, new Float32Array(e.inputBuffer.getChannelData(0)));
    };
    node = sp;
  }
  src.connect(node);
  node.connect(sink);

  // カウントイン・メトロノーム・伴奏
  let startTime = ctx.currentTime + 0.05;
  const needPlayer = opts.metronome || opts.countInBars > 0 || opts.backing;
  if (needPlayer) {
    const barBeats = (opts.timeSig[0] * 4) / opts.timeSig[1];
    const tl: Timeline = opts.backing?.timeline ?? { chords: [], melody: [], lengthBeats: barBeats };
    const base: ScheduleOpts = opts.backing?.opts ?? {
      bpm: opts.bpm,
      timeSig: opts.timeSig,
      instrument: 'piano',
      style: 'block',
      addBass: false,
      metronome: false,
      metronomeVolume: opts.metronomeVolume,
    };
    const loopOpts = {
      ...base,
      bpm: opts.bpm,
      timeSig: opts.timeSig,
      metronome: opts.metronome,
      metronomeVolume: opts.metronomeVolume,
      playChords: !!opts.backing,
      playMelody: !!opts.backing,
    };
    const hasLoopContent = opts.metronome || !!opts.backing;
    startTime = await player.play(tl, { ...loopOpts, loop: hasLoopContent, countInBars: opts.countInBars, ownerId: 'recorder' });
    if (!hasLoopContent) player.stop();
  }
  recordStart = startTime;

  const cleanup = async () => {
    if (player.ownerId === 'recorder') player.stop();
    if (workletNode) {
      workletNode.port.postMessage('flush');
      await new Promise((r) => setTimeout(r, 120));
      workletNode.port.onmessage = null;
    }
    try {
      src.disconnect();
      node.disconnect();
      sink.disconnect();
    } catch {
      /* noop */
    }
    stream.getTracks().forEach((t) => t.stop());
    setAudioSession('playback');
    try {
      await wakeLock?.release();
    } catch {
      /* noop */
    }
  };

  return {
    session,
    startTime,
    level: () => {
      const l = level;
      level *= 0.9;
      return l;
    },
    elapsed: () => Math.max(0, ctx.currentTime - startTime),
    async stop() {
      await cleanup();
      await flushPending();
      if (totalSamples < sr * 0.2) {
        await clearRecSession(session);
        return null;
      }
      const all = concat(kept, totalSamples);
      return {
        wav: encodeWav([all], sr),
        duration: all.length / sr,
        peaks: computePeaks(all),
        session,
      };
    },
    async cancel() {
      await cleanup();
      await clearRecSession(session);
    },
  };
}

function concat(parts: Float32Array[], total: number) {
  const out = new Float32Array(total);
  let p = 0;
  for (const a of parts) {
    out.set(a, p);
    p += a.length;
  }
  return out;
}

/** 前回、保存前に中断された録音を WAV に復元する */
export async function recoverInterruptedRecordings(activeSession: string | null): Promise<(RecordResult & { startedAt: number })[]> {
  const sessions = await listRecSessions();
  const out: (RecordResult & { startedAt: number })[] = [];
  for (const s of sessions) {
    if (s.session === activeSession) continue;
    const chunks = await getRecChunks(s.session);
    const total = chunks.reduce((a, c) => a + c.data.length, 0);
    if (total < s.sampleRate * 0.5) {
      await clearRecSession(s.session);
      continue;
    }
    const all = concat(
      chunks.map((c) => c.data),
      total,
    );
    out.push({ wav: encodeWav([all], s.sampleRate), duration: total / s.sampleRate, peaks: computePeaks(all), session: s.session, startedAt: s.startedAt });
  }
  return out;
}

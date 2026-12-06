import { encodeWav } from './wav';
import { scheduleTimeline, type ScheduleOpts, type Timeline } from './timeline';

/** コード進行・メロディを内蔵音源で WAV に書き出す */
export async function renderTimelineToWav(tl: Timeline, o: ScheduleOpts, sampleRate = 44100): Promise<Blob> {
  const spb = 60 / o.bpm;
  const seconds = tl.lengthBeats * spb + 1.5;
  const OAC: typeof OfflineAudioContext =
    window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const ctx = new OAC(2, Math.ceil(seconds * sampleRate), sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  scheduleTimeline(ctx, master, tl, 0.02, { ...o, metronome: false });
  const buf = await ctx.startRendering();
  const chans = [buf.getChannelData(0), buf.getChannelData(1)];
  return encodeWav(chans, sampleRate);
}

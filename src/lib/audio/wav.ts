// WAV (PCM 16bit) のエンコード

export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  const numCh = channels.length;
  const len = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const dataSize = len * numCh * bytesPerSample;
  const buf = new ArrayBuffer(44 + dataSize);
  const v = new DataView(buf);
  let p = 0;
  const str = (s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(p++, s.charCodeAt(i));
  };
  const u32 = (n: number) => {
    v.setUint32(p, n, true);
    p += 4;
  };
  const u16 = (n: number) => {
    v.setUint16(p, n, true);
    p += 2;
  };
  str('RIFF');
  u32(36 + dataSize);
  str('WAVE');
  str('fmt ');
  u32(16);
  u16(1); // PCM
  u16(numCh);
  u32(sampleRate);
  u32(sampleRate * numCh * bytesPerSample);
  u16(numCh * bytesPerSample);
  u16(16);
  str('data');
  u32(dataSize);
  for (let i = 0; i < len; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      let s = channels[ch][i];
      s = s < -1 ? -1 : s > 1 ? 1 : s;
      v.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      p += 2;
    }
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/** WAV のヘッダから長さ(秒)を読む */
export function wavDuration(header: ArrayBuffer): number | null {
  const v = new DataView(header);
  if (v.byteLength < 44) return null;
  const sr = v.getUint32(24, true);
  const byteRate = v.getUint32(28, true);
  const dataSize = v.getUint32(40, true);
  if (!sr || !byteRate) return null;
  return dataSize / byteRate;
}

/** 波形表示用にピークを間引く */
export function computePeaks(samples: Float32Array, buckets = 120): number[] {
  const out: number[] = [];
  const size = Math.max(1, Math.floor(samples.length / buckets));
  for (let b = 0; b < buckets; b++) {
    let peak = 0;
    const start = b * size;
    const end = Math.min(samples.length, start + size);
    for (let i = start; i < end; i++) {
      const a = Math.abs(samples[i]);
      if (a > peak) peak = a;
    }
    out.push(peak);
  }
  return out;
}

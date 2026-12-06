import { useEffect, useRef } from 'react';

/** 波形表示（タップ/ドラッグで位置指定） */
export function Waveform(props: { peaks: number[]; progress: number; onSeek?(ratio: number): void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    c.width = w * dpr;
    c.height = h * dpr;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);
    const peaks = props.peaks.length ? props.peaks : new Array(60).fill(0.02);
    const max = Math.max(0.05, ...peaks);
    const bw = w / peaks.length;
    peaks.forEach((p, i) => {
      const x = i * bw;
      const bh = Math.max(2, (p / max) * (h - 10));
      g.fillStyle = i / peaks.length <= props.progress ? '#f5b544' : '#4a5263';
      g.fillRect(x + bw * 0.15, (h - bh) / 2, Math.max(1, bw * 0.7), bh);
    });
  }, [props.peaks, props.progress]);

  const seek = (e: React.PointerEvent) => {
    if (!props.onSeek) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    props.onSeek(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
  };
  return <canvas ref={ref} className="waveform" onPointerDown={seek} onPointerMove={(e) => e.buttons && seek(e)} />;
}

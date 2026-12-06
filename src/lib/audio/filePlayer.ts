// 録音（WAV）の再生。アプリ全体で 1 つの <audio> を共有する
import { useEffect, useState } from 'react';
import { player } from './player';

type L = () => void;

class FilePlayer {
  private el: HTMLAudioElement | null = null;
  private url: string | null = null;
  currentId: string | null = null;
  private listeners = new Set<L>();

  private audio() {
    if (!this.el) {
      this.el = new Audio();
      this.el.preload = 'auto';
      (this.el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      for (const ev of ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata']) this.el.addEventListener(ev, () => this.emit());
    }
    return this.el;
  }
  subscribe(l: L) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  private emit() {
    for (const l of this.listeners) l();
  }

  async play(id: string, blob: Blob, from = 0) {
    player.stop();
    const a = this.audio();
    if (this.currentId !== id) {
      if (this.url) URL.revokeObjectURL(this.url);
      this.url = URL.createObjectURL(blob);
      a.src = this.url;
      this.currentId = id;
    }
    if (from > 0) a.currentTime = from;
    await a.play();
    this.emit();
  }
  pause() {
    this.el?.pause();
  }
  stop() {
    if (this.el) {
      this.el.pause();
      this.el.currentTime = 0;
    }
    this.emit();
  }
  seek(ratio: number) {
    const a = this.el;
    if (a && a.duration) a.currentTime = a.duration * ratio;
  }
  get playing() {
    return !!this.el && !this.el.paused && !this.el.ended;
  }
  get progress() {
    const a = this.el;
    return a && a.duration ? a.currentTime / a.duration : 0;
  }
  get time() {
    return this.el?.currentTime ?? 0;
  }
}

export const filePlayer = new FilePlayer();

/** ファイル再生・シーケンサーの状態を購読するフック */
export function usePlaybackState() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((x) => x + 1);
    const u1 = filePlayer.subscribe(f);
    const u2 = player.subscribe(f);
    return () => {
      u1();
      u2();
    };
  }, []);
  return {
    fileId: filePlayer.playing ? filePlayer.currentId : null,
    fileProgress: filePlayer.progress,
    fileCurrentId: filePlayer.currentId,
    seqOwner: player.playing ? player.ownerId : null,
  };
}

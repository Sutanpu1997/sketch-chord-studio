// AudioContext の共有と iOS Safari 向けの再生アンロック

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

type AudioSessionType = 'auto' | 'playback' | 'play-and-record' | 'ambient' | 'transient' | 'transient-solo';

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: { type: AudioSessionType };
}

export function getAudioContext(): AudioContext {
  if (!ctx) {
    const AC: typeof AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = 0.9;
    // クリップ防止のコンプレッサー
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
  }
  return ctx;
}

export function getMaster(): GainNode {
  getAudioContext();
  return master!;
}

/**
 * iOS: 消音スイッチが ON でも鳴るよう、可能なら audioSession を playback に。
 * 録音中は play-and-record にする。
 */
export function setAudioSession(type: AudioSessionType) {
  const nav = navigator as NavigatorWithAudioSession;
  try {
    if (nav.audioSession) nav.audioSession.type = type;
  } catch {
    /* 未対応 */
  }
}

let unlocked = false;

/** 最初のユーザー操作で呼ぶ（AudioContext.resume と無音再生） */
export async function unlockAudio() {
  const c = getAudioContext();
  if (c.state !== 'running') {
    try {
      await c.resume();
    } catch {
      /* noop */
    }
  }
  if (!unlocked) {
    unlocked = true;
    setAudioSession('playback');
    const buf = c.createBuffer(1, 1, 22050);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.connect(c.destination);
    src.start(0);
  }
}

export function installUnlockHandlers() {
  const handler = () => {
    void unlockAudio();
  };
  for (const ev of ['pointerdown', 'touchend', 'keydown']) {
    window.addEventListener(ev, handler, { capture: true, passive: true });
  }
  // バックグラウンドから戻ったときに再開（iOS は interrupted になることがある）
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ctx && ctx.state !== 'running') {
      void ctx.resume().catch(() => {});
    }
  });
}

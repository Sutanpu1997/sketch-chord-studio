import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { SECTION_TAGS, type ScaleType } from '../types';
import { startRecording, type RecorderHandle, type RecordResult } from '../lib/audio/recorder';
import { getAudioContext } from '../lib/audio/context';
import { clearRecSession } from '../lib/db';
import { buildTimeline } from '../lib/audio/timeline';
import { filePlayer, usePlaybackState } from '../lib/audio/filePlayer';
import { KEY_NAMES_MAJOR, KEY_NAMES_MINOR, chordName } from '../lib/music/theory';
import { Sheet } from './Sheet';
import { Waveform } from './Waveform';
import { IconPause, IconPlay } from './Icons';

type Phase = 'setup' | 'recording' | 'review';

const fmt = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec * 10) % 10);
  return `${m}:${String(s).padStart(2, '0')}.${d}`;
};

export function RecorderSheet() {
  const close = useApp((s) => s.setRecorderOpen);
  const target = useApp((s) => s.recorderTarget);
  const targetSketch = useApp((s) => (s.recorderTarget ? s.sketches.find((x) => x.id === s.recorderTarget) : null));
  const settings = useApp((s) => s.settings);
  const updateSettings = useApp((s) => s.updateSettings);
  const ws = useApp((s) => s.workspace);
  const saveRecording = useApp((s) => s.saveRecording);
  const showToast = useApp((s) => s.showToast);
  const openSketch = useApp((s) => s.openSketch);

  const [phase, setPhase] = useState<Phase>('setup');
  const [bpm, setBpm] = useState<number>(targetSketch?.bpm ?? ws.bpm ?? settings.defaultBpm);
  const [backing, setBacking] = useState(false);
  const [countIn, setCountIn] = useState(settings.countInBars);
  const [metro, setMetro] = useState(settings.metronomeOnRecord);
  const [elapsed, setElapsed] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [level, setLevel] = useState(0);
  const [result, setResult] = useState<RecordResult | null>(null);
  const [busy, setBusy] = useState(false);
  const handle = useRef<RecorderHandle | null>(null);

  // 保存フォーム
  const [title, setTitle] = useState('');
  const [section, setSection] = useState('アイデア');
  const [memo, setMemo] = useState('');
  const [useKey, setUseKey] = useState(ws.chords.length > 0);
  const [key, setKey] = useState(ws.key);
  const [scale, setScale] = useState<ScaleType>(ws.scale);
  const pb = usePlaybackState();

  const timeSig = targetSketch?.timeSig ?? ws.timeSig ?? settings.timeSig;
  const hasBacking = ws.chords.length > 0 || ws.melody.length > 0;

  const start = async () => {
    setBusy(true);
    try {
      const h = await startRecording({
        bpm,
        timeSig,
        countInBars: countIn,
        metronome: metro,
        metronomeVolume: settings.metronomeVolume,
        backing:
          backing && hasBacking
            ? {
                timeline: buildTimeline(ws.chords, ws.melody, timeSig),
                opts: {
                  bpm,
                  timeSig,
                  instrument: settings.instrument,
                  style: settings.playStyle,
                  addBass: settings.addBassOnPlay,
                  metronome: metro,
                  metronomeVolume: settings.metronomeVolume,
                },
              }
            : null,
      });
      handle.current = h;
      setPhase('recording');
      void updateSettings({ countInBars: countIn, metronomeOnRecord: metro });
    } catch (e) {
      const err = e as Error;
      showToast(
        err.name === 'NotAllowedError'
          ? 'マイクの使用が許可されていません。iPhoneの「設定 > Safari > マイク」を確認してください'
          : `録音を開始できません: ${err.message}`,
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    const h = handle.current;
    if (!h) return;
    handle.current = null;
    setBusy(true);
    const r = await h.stop();
    setBusy(false);
    if (!r) {
      showToast('録音が短すぎました');
      setPhase('setup');
      return;
    }
    setResult(r);
    setPhase('review');
  };

  // タイマー・レベル・カウントイン表示
  useEffect(() => {
    if (phase !== 'recording') return;
    let raf = 0;
    const tick = () => {
      const h = handle.current;
      if (h) {
        const now = getAudioContext().currentTime;
        const remain = h.startTime - now;
        if (remain > 0) {
          const spb = 60 / bpm;
          setCountdown(Math.ceil(remain / spb));
        } else setCountdown(null);
        setElapsed(h.elapsed());
        setLevel(h.level());
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, bpm]);

  // バックグラウンドに回ったら止めて保存へ（iOS はマイクが止まるため）
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden' && handle.current) void stop();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 閉じるときに録音中なら破棄確認
  const tryClose = async () => {
    if (phase === 'recording') {
      if (!confirm('録音を中止して破棄しますか？')) return;
      await handle.current?.cancel();
      handle.current = null;
    }
    if (phase === 'review' && result) {
      if (!confirm('この録音を保存せずに閉じますか？')) return;
      await clearRecSession(result.session);
    }
    filePlayer.stop();
    close(false);
  };

  const save = async () => {
    if (!result) return;
    setBusy(true);
    try {
      filePlayer.stop();
      const meta = target
        ? { bpm }
        : {
            title: title.trim(),
            bpm,
            sectionTag: section,
            memo,
            timeSig,
            musicalKey: useKey ? key : null,
            scale: useKey ? scale : null,
            ...(backing && hasBacking ? { chordProgression: ws.chords, melody: ws.melody } : {}),
          };
      const s = await saveRecording(result, meta, target);
      showToast(`「${s.title}」を保存しました`, 'success');
      close(false);
      openSketch(s.id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title={target ? `録音を追加：${targetSketch?.title ?? ''}` : 'クイック録音'} onClose={tryClose} full>
      {phase === 'setup' && (
        <>
          <div className="card">
            <div className="row" style={{ marginBottom: 10 }}>
              <span style={{ width: 90 }}>BPM</span>
              <div className="stepper">
                <button onClick={() => setBpm(Math.max(40, bpm - 1))}>−</button>
                <span>{bpm}</span>
                <button onClick={() => setBpm(Math.min(300, bpm + 1))}>＋</button>
              </div>
              <span className="small muted">{timeSig.join('/')}</span>
            </div>
            <div className="row" style={{ marginBottom: 10 }}>
              <span style={{ width: 90 }}>カウントイン</span>
              <div className="seg">
                {[0, 1, 2].map((n) => (
                  <button key={n} className={countIn === n ? 'on' : ''} onClick={() => setCountIn(n)}>
                    {n === 0 ? 'なし' : `${n}小節`}
                  </button>
                ))}
              </div>
            </div>
            <label className="row" style={{ marginBottom: 10 }}>
              <input type="checkbox" checked={metro} onChange={(e) => setMetro(e.target.checked)} />
              録音中もメトロノームを鳴らす
            </label>
            {hasBacking && (
              <label className="row">
                <input type="checkbox" checked={backing} onChange={(e) => setBacking(e.target.checked)} />
                <span>
                  編集中のコード進行を伴奏に流す
                  <span className="small muted" style={{ display: 'block' }}>
                    {ws.chords.slice(0, 6).map((c) => chordName(c, ws.key, ws.scale)).join(' ')}
                    {ws.chords.length > 6 ? ' …' : ''}
                  </span>
                </span>
              </label>
            )}
          </div>
          {(metro || backing) && <div className="banner teal">💡 クリックや伴奏の音がマイクに入らないよう、イヤホンの使用がおすすめです。</div>}
          <button className="rec-big" onClick={start} disabled={busy} aria-label="録音開始">
            <span className="ci" />
          </button>
          <p className="center small muted" style={{ textAlign: 'center' }}>
            タップで録音開始。録音中も数秒ごとに自動で保存されます。
          </p>
        </>
      )}

      {phase === 'recording' && (
        <>
          {countdown != null ? (
            <div className="countin pulse">{countdown}</div>
          ) : (
            <div className="rec-timer">{fmt(elapsed)}</div>
          )}
          <div className="level" style={{ margin: '12px 0' }}>
            <div style={{ width: `${Math.min(100, Math.sqrt(level) * 110)}%` }} />
          </div>
          <p className="small muted" style={{ textAlign: 'center' }}>
            {countdown != null ? 'カウントイン…' : '● 録音中'}　{bpm} BPM
          </p>
          <button className="rec-big" onClick={stop} disabled={busy} aria-label="録音停止">
            <span className="sq" />
          </button>
        </>
      )}

      {phase === 'review' && result && (
        <>
          <div className="card">
            <div className="row" style={{ marginBottom: 8 }}>
              <button
                className={'play-btn' + (pb.fileId === result.session ? ' on' : '')}
                onClick={() => (pb.fileId === result.session ? filePlayer.pause() : void filePlayer.play(result.session, result.wav))}
              >
                {pb.fileId === result.session ? <IconPause /> : <IconPlay />}
              </button>
              <span className="mono">{fmt(result.duration)}</span>
            </div>
            <Waveform
              peaks={result.peaks}
              progress={pb.fileCurrentId === result.session ? pb.fileProgress : 0}
              onSeek={(r) => pb.fileCurrentId === result.session && filePlayer.seek(r)}
            />
          </div>
          {!target && (
            <div className="card">
              <div className="field">
                <label>タイトル</label>
                <input type="text" value={title} placeholder="空欄なら自動で番号が付きます" onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="field">
                <label>セクション</label>
                <div className="chips">
                  {SECTION_TAGS.map((t) => (
                    <button key={t} className={'chip' + (section === t ? ' on' : '')} onClick={() => setSection(t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label className="row">
                  <input type="checkbox" checked={useKey} onChange={(e) => setUseKey(e.target.checked)} /> キーを記録
                </label>
                {useKey && (
                  <div className="row">
                    <select value={key} onChange={(e) => setKey(Number(e.target.value))} style={{ width: 90 }}>
                      {(scale === 'major' ? KEY_NAMES_MAJOR : KEY_NAMES_MINOR).map((n, i) => (
                        <option key={i} value={i}>{n}</option>
                      ))}
                    </select>
                    <div className="seg">
                      {(['major', 'minor'] as ScaleType[]).map((s) => (
                        <button key={s} className={scale === s ? 'on' : ''} onClick={() => setScale(s)}>
                          {s === 'major' ? 'メジャー' : 'マイナー'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="field">
                <label>メモ</label>
                <textarea value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="歌詞の断片、アイデア、使いたい音色など" />
              </div>
            </div>
          )}
          <div className="grid2">
            <button
              className="btn danger"
              onClick={async () => {
                if (!confirm('この録音を破棄しますか？')) return;
                filePlayer.stop();
                          await clearRecSession(result.session);
                setResult(null);
                setPhase('setup');
              }}
            >
              破棄して録り直す
            </button>
            <button className="btn primary" onClick={save} disabled={busy}>
              保存
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

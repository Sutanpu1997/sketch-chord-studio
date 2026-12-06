import { useMemo, useState } from 'react';
import { useApp } from '../store';
import { SKETCH_STATUS_LABEL, type Sketch, type SketchStatus } from '../types';
import { chordName, keyName } from '../lib/music/theory';
import { ensureAudio } from '../lib/sync';
import { filePlayer, usePlaybackState } from '../lib/audio/filePlayer';
import { player } from '../lib/audio/player';
import { playSequence } from '../lib/audio/preview';
import { buildTimeline } from '../lib/audio/timeline';
import { IconPause, IconPlay, IconStop } from './Icons';

type StatusFilter = 'active' | SketchStatus | 'all';
type TypeFilter = 'all' | 'audio' | 'chords' | 'melody';

export function SketchList() {
  const sketches = useApp((s) => s.sketches);
  const openSketch = useApp((s) => s.openSketch);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [type, setType] = useState<TypeFilter>('all');
  const [sort, setSort] = useState<'new' | 'old' | 'title'>('new');

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let l = sketches.filter((s) => {
      if (status === 'active' && s.status === 'archived') return false;
      if (status !== 'active' && status !== 'all' && s.status !== status) return false;
      if (type === 'audio' && !s.hasAudio) return false;
      if (type === 'chords' && !s.chordProgression.length) return false;
      if (type === 'melody' && !s.melody.length) return false;
      if (needle) {
        const hay = [s.title, s.memo, s.sectionTag, ...s.chordProgression.map((c) => chordName(c, s.musicalKey, s.scale))].join(' ').toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    if (sort === 'old') l = [...l].sort((a, b) => a.createdAt - b.createdAt);
    if (sort === 'title') l = [...l].sort((a, b) => a.title.localeCompare(b.title, 'ja'));
    return l;
  }, [sketches, q, status, type, sort]);

  return (
    <div>
      <div className="row" style={{ marginBottom: 8 }}>
        <input type="search" placeholder="タイトル・メモ・コードで検索" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} style={{ width: 118 }} aria-label="並び順">
          <option value="new">新しい順</option>
          <option value="old">古い順</option>
          <option value="title">タイトル</option>
        </select>
      </div>
      <div className="chips" style={{ marginBottom: 6 }}>
        {(['active', 'unsorted', 'wip', 'imported', 'archived', 'all'] as StatusFilter[]).map((s) => (
          <button key={s} className={'chip' + (status === s ? ' on' : '')} onClick={() => setStatus(s)}>
            {s === 'active' ? '表示中' : s === 'all' ? 'すべて' : SKETCH_STATUS_LABEL[s]}
          </button>
        ))}
      </div>
      <div className="chips" style={{ marginBottom: 10 }}>
        {(
          [
            ['all', '種類：全部'],
            ['audio', '🎙 録音あり'],
            ['chords', '🎹 コードあり'],
            ['melody', '🎵 メロディあり'],
          ] as [TypeFilter, string][]
        ).map(([k, label]) => (
          <button key={k} className={'chip' + (type === k ? ' on' : '')} onClick={() => setType(k)}>
            {label}
          </button>
        ))}
      </div>

      {sketches.length === 0 ? (
        <div className="empty">
          <div className="big">🎙</div>
          <p>まだスケッチがありません。</p>
          <p className="small">右下の赤いボタンで録音、または「コード」タブで進行を作ってみましょう。</p>
        </div>
      ) : list.length === 0 ? (
        <div className="empty">条件に合うスケッチがありません</div>
      ) : (
        list.map((s) => <SketchRow key={s.id} s={s} onOpen={() => openSketch(s.id)} />)
      )}
    </div>
  );
}

export function SketchRow({ s, onOpen, compact }: { s: Sketch; onOpen(): void; compact?: boolean }) {
  const pb = usePlaybackState();
  const settings = useApp((st) => st.settings);
  const sb = useApp((st) => st.supabase);
  const showToast = useApp((st) => st.showToast);
  const [loading, setLoading] = useState(false);
  const playingFile = pb.fileId === s.id;
  const playingSeq = pb.seqOwner === s.id;

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (playingFile) return filePlayer.pause();
    if (playingSeq) return player.stop();
    try {
      if (s.hasAudio) {
        setLoading(true);
        const blob = await ensureAudio(s, sb());
        setLoading(false);
        if (!blob) return showToast('録音データがありません。同期してください', 'error');
        await filePlayer.play(s.id, blob);
      } else if (s.chordProgression.length || s.melody.length) {
        const ts = s.timeSig ?? settings.timeSig;
        await playSequence(buildTimeline(s.chordProgression, s.melody, ts), {
          bpm: s.bpm ?? settings.defaultBpm,
          timeSig: ts,
          instrument: settings.instrument,
          style: settings.playStyle,
          addBass: settings.addBassOnPlay,
          metronome: false,
          metronomeVolume: settings.metronomeVolume,
          loop: false,
          ownerId: s.id,
        });
      }
    } catch (err) {
      setLoading(false);
      showToast((err as Error).message, 'error');
    }
  };

  const canPlay = s.hasAudio || s.chordProgression.length > 0 || s.melody.length > 0;
  return (
    <div className="sketch-item" onClick={onOpen} role="button">
      <button className={'play-btn' + (playingFile || playingSeq ? ' on' : '')} onClick={toggle} disabled={!canPlay || loading} aria-label="再生">
        {loading ? <span className="small">…</span> : playingFile ? <IconPause /> : playingSeq ? <IconStop /> : <IconPlay />}
      </button>
      <div className="info">
        <div className="title">
          <span className={`sync-dot ${s.syncStatus}`} title={s.syncStatus} />{' '}
          <span className="muted small mono">#{String(s.serial).padStart(3, '0')}</span> {s.title}
        </div>
        <div className="meta">
          {s.sectionTag && <span className="badge accent">{s.sectionTag}</span>}
          {s.bpm && <span className="badge">{s.bpm} BPM</span>}
          {s.musicalKey != null && s.scale && <span className="badge">{keyName(s.musicalKey, s.scale)}</span>}
          {s.hasAudio && <span className="badge teal">🎙 {Math.round(s.audioDuration ?? 0)}秒</span>}
          {s.melody.length > 0 && <span className="badge teal">🎵 {s.melody.filter((n) => n.pitch != null).length}音</span>}
          {s.status !== 'unsorted' && (
            <span className={'badge ' + (s.status === 'imported' ? 'ok' : s.status === 'wip' ? 'warn' : '')}>{SKETCH_STATUS_LABEL[s.status]}</span>
          )}
        </div>
        {!compact && s.chordProgression.length > 0 && (
          <div className="prog">{s.chordProgression.map((c) => chordName(c, s.musicalKey, s.scale)).join(' - ')}</div>
        )}
        {!compact && !s.chordProgression.length && s.memo && <div className="prog">{s.memo}</div>}
      </div>
    </div>
  );
}

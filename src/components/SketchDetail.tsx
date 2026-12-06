import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { SECTION_TAGS, SKETCH_STATUS_LABEL, type ScaleType, type Sketch, type SketchStatus } from '../types';
import { KEY_NAMES_MAJOR, KEY_NAMES_MINOR, romanNumeral } from '../lib/music/theory';
import { ensureAudio } from '../lib/sync';
import { getAudio } from '../lib/db';
import { filePlayer, usePlaybackState } from '../lib/audio/filePlayer';
import { player } from '../lib/audio/player';
import { playSequence } from '../lib/audio/preview';
import { buildTimeline } from '../lib/audio/timeline';
import { renderTimelineToWav } from '../lib/audio/render';
import {
  baseFileName,
  canShareFiles,
  downloadBlob,
  jsonFile,
  makeZip,
  melodyText,
  midiFile,
  progressionText,
  shareOrDownload,
  sketchHasMidiContent,
  sketchToJson,
  sketchToMidi,
  sketchToText,
  textFile,
} from '../lib/export';
import { Sheet } from './Sheet';
import { Waveform } from './Waveform';
import { IconCopy, IconDownload, IconEdit, IconMic, IconPause, IconPlay, IconShare, IconStop, IconTrash } from './Icons';

type ExportKind = 'wav' | 'mid' | 'render' | 'txt' | 'json';

export function SketchDetail({ id }: { id: string }) {
  const s = useApp((st) => st.sketches.find((x) => x.id === id));
  const close = () => useApp.getState().openSketch(null);
  if (!s) return null;
  return <Detail s={s} onClose={close} />;
}

function Detail({ s, onClose }: { s: Sketch; onClose(): void }) {
  const update = useApp((st) => st.updateSketch);
  const del = useApp((st) => st.deleteSketch);
  const dup = useApp((st) => st.duplicateSketch);
  const removeAudio = useApp((st) => st.removeAudio);
  const settings = useApp((st) => st.settings);
  const songs = useApp((st) => st.songs);
  const sb = useApp((st) => st.supabase);
  const showToast = useApp((st) => st.showToast);
  const setRecorderOpen = useApp((st) => st.setRecorderOpen);
  const loadIntoWorkspace = useApp((st) => st.loadIntoWorkspace);
  const workspace = useApp((st) => st.workspace);
  const setTab = useApp((st) => st.setTab);
  const openSketch = useApp((st) => st.openSketch);
  const pb = usePlaybackState();

  const [title, setTitle] = useState(s.title);
  const [memo, setMemo] = useState(s.memo);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [pendingShare, setPendingShare] = useState<File[] | null>(null);

  useEffect(() => {
    setTitle(s.title);
    setMemo(s.memo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.id]);

  useEffect(() => {
    let alive = true;
    if (s.hasAudio) void getAudio(s.id).then((a) => alive && setPeaks(a?.peaks ?? []));
    else setPeaks([]);
    return () => {
      alive = false;
    };
  }, [s.id, s.hasAudio, s.audioRev]);

  const ts = s.timeSig ?? settings.timeSig;
  const linkedSongs = songs.filter((song) => song.sections.some((sec) => sec.sketchIds.includes(s.id)));
  const hasMidi = sketchHasMidiContent(s);
  const base = baseFileName(s);
  const fileIsThis = pb.fileCurrentId === s.id;

  const commitText = () => {
    if (title !== s.title || memo !== s.memo) void update(s.id, { title: title.trim() || s.title, memo });
  };

  const getAudioBlob = async () => {
    const blob = await ensureAudio(s, sb());
    if (!blob) throw new Error('録音データが見つかりません。同期してから再度お試しください');
    if (!peaks.length) {
      const a = await getAudio(s.id);
      if (a) setPeaks(a.peaks);
    }
    return blob;
  };

  const playAudio = async () => {
    if (pb.fileId === s.id) return filePlayer.pause();
    try {
      setBusy('audio');
      const blob = await getAudioBlob();
      await filePlayer.play(s.id, blob);
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const playSeq = async () => {
    if (pb.seqOwner === s.id) return player.stop();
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
  };

  const buildFile = async (k: ExportKind): Promise<File> => {
    switch (k) {
      case 'wav':
        return new File([await getAudioBlob()], `${base}.wav`, { type: 'audio/wav' });
      case 'mid':
        return midiFile(sketchToMidi(s, settings), `${base}.mid`);
      case 'render': {
        const blob = await renderTimelineToWav(buildTimeline(s.chordProgression, s.melody, ts), {
          bpm: s.bpm ?? settings.defaultBpm,
          timeSig: ts,
          instrument: settings.instrument,
          style: settings.playStyle,
          addBass: settings.addBassOnPlay,
          metronome: false,
          metronomeVolume: 0,
        });
        return new File([blob], `${base}_音源.wav`, { type: 'audio/wav' });
      }
      case 'txt':
        return textFile(sketchToText(s, songs), `${base}_メモ.txt`);
      case 'json':
        return jsonFile(sketchToJson(s), `${base}.json`);
    }
  };

  const exportOne = async (k: ExportKind) => {
    try {
      setBusy(k);
      const f = await buildFile(k);
      const r = await shareOrDownload([f], s.title);
      if (r === 'needs-gesture') setPendingShare([f]);
      else if (r !== 'cancelled') showToast(r === 'shared' ? '共有しました' : `${f.name} を保存しました`, 'success');
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const allKinds = (): ExportKind[] => [...(s.hasAudio ? (['wav'] as const) : []), ...(hasMidi ? (['mid'] as const) : []), 'txt'];

  const exportAll = async (zip: boolean) => {
    try {
      setBusy('all');
      const files = await Promise.all(allKinds().map(buildFile));
      if (zip) {
        downloadBlob(await makeZip(files), `${base}.zip`);
        showToast('ZIPを保存しました', 'success');
      } else {
        const r = await shareOrDownload(files, s.title);
        if (r === 'needs-gesture') setPendingShare(files);
        else if (r !== 'cancelled') showToast('書き出しました', 'success');
      }
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const shareAvailable = typeof navigator !== 'undefined' && canShareFiles([new File([''], 'a.txt', { type: 'text/plain' })]);

  return (
    <Sheet
      title={<span className="mono small muted">#{String(s.serial).padStart(3, '0')}</span>}
      onClose={() => {
        commitText();
        onClose();
      }}
      full
    >
      <div className="field">
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={commitText} style={{ fontSize: 18, fontWeight: 700 }} />
      </div>

      {/* 録音 */}
      <div className="card">
        <div className="row" style={{ marginBottom: s.hasAudio ? 8 : 0 }}>
          <h2 style={{ margin: 0 }}>録音</h2>
          <div className="spacer" />
          <button className="btn sm" onClick={() => setRecorderOpen(true, s.id)}>
            <IconMic /> {s.hasAudio ? '録り直す' : '録音を追加'}
          </button>
        </div>
        {s.hasAudio && (
          <>
            <div className="row" style={{ marginBottom: 8 }}>
              <button className={'play-btn' + (pb.fileId === s.id ? ' on' : '')} onClick={playAudio} disabled={busy === 'audio'}>
                {busy === 'audio' ? '…' : pb.fileId === s.id ? <IconPause /> : <IconPlay />}
              </button>
              <span className="mono small muted">{(s.audioDuration ?? 0).toFixed(1)} 秒</span>
              <div className="spacer" />
              <button
                className="btn sm icon danger"
                aria-label="録音を削除"
                onClick={() => confirm('録音データを削除しますか？（コードやメモは残ります）') && void removeAudio(s.id)}
              >
                <IconTrash />
              </button>
            </div>
            <Waveform peaks={peaks} progress={fileIsThis ? pb.fileProgress : 0} onSeek={(r) => fileIsThis && filePlayer.seek(r)} />
            {!peaks.length && s.remoteAudioRev && <p className="small muted">再生するとクラウドから録音を読み込みます</p>}
          </>
        )}
      </div>

      {/* 情報 */}
      <div className="card">
        <div className="field">
          <label>ステータス</label>
          <div className="chips">
            {(Object.keys(SKETCH_STATUS_LABEL) as SketchStatus[]).map((k) => (
              <button key={k} className={'chip' + (s.status === k ? ' on' : '')} onClick={() => update(s.id, { status: k })}>
                {SKETCH_STATUS_LABEL[k]}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label>セクション</label>
          <div className="chips">
            {SECTION_TAGS.map((t) => (
              <button key={t} className={'chip' + (s.sectionTag === t ? ' on' : '')} onClick={() => update(s.id, { sectionTag: s.sectionTag === t ? '' : t })}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="grid3">
          <div className="field">
            <label>BPM</label>
            <input
              type="number"
              inputMode="numeric"
              defaultValue={s.bpm ?? ''}
              key={`bpm${s.bpm}`}
              onBlur={(e) => {
                const v = Number(e.target.value);
                void update(s.id, { bpm: v >= 30 && v <= 300 ? Math.round(v) : null });
              }}
            />
          </div>
          <div className="field">
            <label>キー</label>
            <select
              value={s.musicalKey ?? ''}
              onChange={(e) => update(s.id, { musicalKey: e.target.value === '' ? null : Number(e.target.value), scale: s.scale ?? 'major' })}
            >
              <option value="">なし</option>
              {(s.scale === 'minor' ? KEY_NAMES_MINOR : KEY_NAMES_MAJOR).map((n, i) => (
                <option key={i} value={i}>{n}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>スケール</label>
            <select value={s.scale ?? ''} onChange={(e) => update(s.id, { scale: (e.target.value || null) as ScaleType | null })}>
              <option value="">なし</option>
              <option value="major">メジャー</option>
              <option value="minor">マイナー</option>
            </select>
          </div>
        </div>
        <div className="field">
          <label>メモ</label>
          <textarea value={memo} onChange={(e) => setMemo(e.target.value)} onBlur={commitText} placeholder="歌詞、アイデア、PCでやること など" />
        </div>
        {linkedSongs.length > 0 && (
          <div className="small muted">曲メモ：{linkedSongs.map((x) => x.title).join('、')}</div>
        )}
      </div>

      {/* コード・メロディ */}
      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>コード進行・メロディ</h2>
          <div className="spacer" />
          {hasMidi && (
            <button className={'btn sm icon' + (pb.seqOwner === s.id ? ' primary' : '')} onClick={playSeq} aria-label="再生">
              {pb.seqOwner === s.id ? <IconStop /> : <IconPlay />}
            </button>
          )}
          <button
            className="btn sm"
            onClick={() => {
              if (workspace.dirty && workspace.sketchId !== s.id && !confirm('コード画面の未保存の変更は破棄されます。よろしいですか？')) return;
              loadIntoWorkspace(s.id);
              openSketch(null);
              setTab('chords');
            }}
          >
            <IconEdit /> コード画面で編集
          </button>
        </div>
        {s.chordProgression.length > 0 ? (
          <>
            <div className="mono" style={{ fontSize: 15, lineHeight: 1.7, wordBreak: 'break-word' }}>{progressionText(s, ts)}</div>
            {s.musicalKey != null && s.scale && (
              <div className="small muted" style={{ marginTop: 4 }}>
                {s.chordProgression.map((c) => romanNumeral(c, s.musicalKey!, s.scale!)).join(' - ')}
              </div>
            )}
          </>
        ) : (
          <p className="small muted" style={{ margin: 0 }}>コード進行はまだありません</p>
        )}
        {s.melody.length > 0 && <div className="small" style={{ marginTop: 8 }}>🎵 {melodyText(s)}</div>}
      </div>

      {/* 書き出し */}
      <div className="card">
        <h2>Fender Studio へ書き出し</h2>
        <p className="small muted" style={{ marginTop: 0 }}>ファイル名：<span className="mono">{base}</span></p>
        <div className="grid2">
          <button className="btn" disabled={!s.hasAudio || !!busy} onClick={() => exportOne('wav')}>
            <IconDownload /> 録音 WAV
          </button>
          <button className="btn" disabled={!hasMidi || !!busy} onClick={() => exportOne('mid')}>
            <IconDownload /> MIDI (.mid)
          </button>
          <button className="btn" disabled={!hasMidi || !!busy} onClick={() => exportOne('render')}>
            <IconDownload /> 進行を音源でWAV
          </button>
          <button className="btn" disabled={!!busy} onClick={() => exportOne('txt')}>
            <IconDownload /> メモ TXT
          </button>
          <button className="btn" disabled={!!busy} onClick={() => exportOne('json')}>
            <IconDownload /> データ JSON
          </button>
          {shareAvailable ? (
            <button className="btn primary" disabled={!!busy} onClick={() => exportAll(false)}>
              <IconShare /> まとめて共有
            </button>
          ) : (
            <button className="btn primary" disabled={!!busy} onClick={() => exportAll(true)}>
              <IconDownload /> まとめてZIP
            </button>
          )}
        </div>
        {busy && busy !== 'audio' && <p className="small muted">書き出し中…</p>}
        {pendingShare && (
          <button
            className="btn teal block"
            style={{ marginTop: 10 }}
            onClick={async () => {
              const files = pendingShare;
              setPendingShare(null);
              await shareOrDownload(files, s.title);
            }}
          >
            <IconShare /> 準備できました：タップして共有（{pendingShare.length}ファイル）
          </button>
        )}
        {s.status !== 'imported' && (
          <button className="btn sm ghost block" style={{ marginTop: 10 }} onClick={() => update(s.id, { status: 'imported' })}>
            ✓ PC投入済にする
          </button>
        )}
      </div>

      <div className="grid2" style={{ marginTop: 4 }}>
        <button
          className="btn"
          onClick={async () => {
            const c = await dup(s.id);
            if (c) {
              showToast('複製しました', 'success');
              openSketch(c.id);
            }
          }}
        >
          <IconCopy /> 複製
        </button>
        <button
          className="btn danger"
          onClick={async () => {
            if (!confirm(`「${s.title}」を削除しますか？（同期先からも削除されます）`)) return;
            filePlayer.stop();
            await del(s.id);
            onClose();
            showToast('削除しました');
          }}
        >
          <IconTrash /> 削除
        </button>
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>
        作成 {new Date(s.createdAt).toLocaleString('ja-JP')} ／ 更新 {new Date(s.updatedAt).toLocaleString('ja-JP')} ／{' '}
        {s.syncStatus === 'synced' ? '同期済' : s.syncStatus === 'pending' ? '同期待ち' : 'この端末のみ'}
      </p>
    </Sheet>
  );
}

import { useState } from 'react';
import { useApp, uid } from '../store';
import type { ChordEvent, MelodyNote, ScaleType, Sketch, SongSection, SongStructure } from '../types';
import { KEY_NAMES_MAJOR, KEY_NAMES_MINOR, keyName } from '../lib/music/theory';
import { buildTimeline } from '../lib/audio/timeline';
import { baseFileName, makeZip, midiFile, sanitize, shareOrDownload, sketchToMidi, songToText, textFile, downloadBlob, canShareFiles } from '../lib/export';
import { ensureAudio } from '../lib/sync';
import { Sheet } from './Sheet';
import { SketchRow } from './SketchList';
import { IconClose, IconDown, IconShare, IconTrash, IconUp } from './Icons';

const SECTION_PRESETS = ['Intro', 'Verse', 'Aメロ', 'Bメロ', 'Pre-Chorus', 'Chorus', 'サビ', 'Interlude', 'Bridge', 'Cメロ', 'Solo', 'Outro'];

export function SongsView() {
  const songs = useApp((s) => s.songs);
  const sketches = useApp((s) => s.sketches);
  const createSong = useApp((s) => s.createSong);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = songs.find((s) => s.id === openId) ?? null;

  return (
    <div>
      <button
        className="btn primary block"
        style={{ marginBottom: 12 }}
        onClick={async () => {
          const s = await createSong('');
          setOpenId(s.id);
        }}
      >
        ＋ 新しい曲メモ
      </button>
      {songs.length === 0 && (
        <div className="empty">
          <div className="big">🎼</div>
          <p>曲ごとにセクション（Intro / Verse / Chorus…）を並べて、スケッチを紐づけられます。</p>
        </div>
      )}
      {songs.map((song) => {
        const count = song.sections.reduce((a, s) => a + s.sketchIds.length, 0);
        return (
          <div key={song.id} className="card" role="button" onClick={() => setOpenId(song.id)}>
            <div className="row">
              <span className={`sync-dot ${song.syncStatus}`} />
              <b style={{ fontSize: 16 }}>{song.title}</b>
              <div className="spacer" />
              {song.bpm && <span className="badge">{song.bpm} BPM</span>}
              {song.musicalKey != null && song.scale && <span className="badge">{keyName(song.musicalKey, song.scale)}</span>}
            </div>
            <div className="small muted" style={{ marginTop: 6 }}>
              {song.sections.map((s) => s.name).join(' → ') || 'セクションなし'}
            </div>
            <div className="small muted">スケッチ {count} 件 ・ 更新 {new Date(song.updatedAt).toLocaleDateString('ja-JP')}</div>
          </div>
        );
      })}
      {open && <SongEditor song={open} sketches={sketches} onClose={() => setOpenId(null)} />}
    </div>
  );
}

/** 曲全体（セクション順に並べたスケッチ）のコード・メロディを1つにつなげる */
function combineSong(song: SongStructure, sketches: Sketch[], timeSig: [number, number]) {
  const byId = new Map(sketches.map((s) => [s.id, s]));
  const chords: ChordEvent[] = [];
  const melody: MelodyNote[] = [];
  for (const sec of song.sections) {
    for (const id of sec.sketchIds) {
      const s = byId.get(id);
      if (!s || (!s.chordProgression.length && !s.melody.length)) continue;
      const tl = buildTimeline(s.chordProgression, s.melody, timeSig);
      const chordLen = s.chordProgression.reduce((a, c) => a + c.beats, 0);
      const cs: ChordEvent[] = s.chordProgression.map((c) => ({ ...c, id: uid() }));
      if (chordLen < tl.lengthBeats) cs.push({ id: uid(), root: 0, quality: '', bass: null, beats: tl.lengthBeats - chordLen, inversion: -1, rest: true });
      chords.push(...cs);
      const melLen = s.melody.reduce((a, n) => a + n.beats, 0);
      melody.push(...s.melody.map((n) => ({ ...n, id: uid() })));
      if (melLen < tl.lengthBeats) melody.push({ id: uid(), pitch: null, beats: tl.lengthBeats - melLen });
    }
  }
  return { chords, melody };
}

function SongEditor({ song, sketches, onClose }: { song: SongStructure; sketches: Sketch[]; onClose(): void }) {
  const updateSong = useApp((s) => s.updateSong);
  const deleteSong = useApp((s) => s.deleteSong);
  const openSketch = useApp((s) => s.openSketch);
  const settings = useApp((s) => s.settings);
  const sb = useApp((s) => s.supabase);
  const showToast = useApp((s) => s.showToast);
  const [title, setTitle] = useState(song.title);
  const [memo, setMemo] = useState(song.memo);
  const [picker, setPicker] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const byId = new Map(sketches.map((s) => [s.id, s]));

  const setSections = (sections: SongSection[]) => updateSong(song.id, { sections });
  const updSec = (id: string, patch: Partial<SongSection>) => setSections(song.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= song.sections.length) return;
    const next = song.sections.slice();
    [next[i], next[j]] = [next[j], next[i]];
    void setSections(next);
  };

  const linkedSketches = song.sections.flatMap((sec) => sec.sketchIds.map((id) => byId.get(id)).filter(Boolean) as Sketch[]);

  const exportSong = async (zip: boolean) => {
    setBusy(true);
    try {
      const prefix = sanitize(song.title);
      const files: File[] = [textFile(songToText(song, sketches), `${prefix}_曲メモ.txt`)];
      const ts = settings.timeSig;
      const combined = combineSong(song, sketches, ts);
      if (combined.chords.length || combined.melody.length) {
        const fake: Sketch = {
          ...(linkedSketches[0] ?? ({} as Sketch)),
          title: song.title,
          bpm: song.bpm ?? linkedSketches[0]?.bpm ?? settings.defaultBpm,
          musicalKey: song.musicalKey ?? linkedSketches[0]?.musicalKey ?? null,
          scale: song.scale ?? linkedSketches[0]?.scale ?? null,
          timeSig: ts,
          chordProgression: combined.chords,
          melody: combined.melody,
        };
        files.push(midiFile(sketchToMidi(fake, settings), `${prefix}_全体.mid`));
      }
      let idx = 0;
      for (const sec of song.sections) {
        idx++;
        for (const id of sec.sketchIds) {
          const s = byId.get(id);
          if (!s) continue;
          const pre = `${String(idx).padStart(2, '0')}_${sanitize(sec.name)}_`;
          if (s.hasAudio) {
            const blob = await ensureAudio(s, sb());
            if (blob) files.push(new File([blob], `${pre}${baseFileName(s)}.wav`, { type: 'audio/wav' }));
          }
          if (s.chordProgression.length || s.melody.length) files.push(midiFile(sketchToMidi(s, settings), `${pre}${baseFileName(s)}.mid`));
        }
      }
      if (zip) {
        downloadBlob(await makeZip(files), `${prefix}.zip`);
        showToast('ZIPを保存しました', 'success');
      } else {
        const r = await shareOrDownload(files, song.title);
        if (r === 'needs-gesture') {
          downloadBlob(await makeZip(files), `${prefix}.zip`);
        }
      }
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const shareAvailable = canShareFiles([new File([''], 'a.txt', { type: 'text/plain' })]);

  return (
    <Sheet
      title="曲メモ"
      full
      onClose={() => {
        if (title !== song.title || memo !== song.memo) void updateSong(song.id, { title: title.trim() || song.title, memo });
        onClose();
      }}
    >
      <div className="field">
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => updateSong(song.id, { title: title.trim() || song.title })} style={{ fontSize: 18, fontWeight: 700 }} />
      </div>
      <div className="grid3">
        <div className="field">
          <label>BPM</label>
          <input
            type="number"
            inputMode="numeric"
            defaultValue={song.bpm ?? ''}
            onBlur={(e) => {
              const v = Number(e.target.value);
              void updateSong(song.id, { bpm: v >= 30 && v <= 300 ? Math.round(v) : null });
            }}
          />
        </div>
        <div className="field">
          <label>キー</label>
          <select value={song.musicalKey ?? ''} onChange={(e) => updateSong(song.id, { musicalKey: e.target.value === '' ? null : Number(e.target.value), scale: song.scale ?? 'major' })}>
            <option value="">なし</option>
            {(song.scale === 'minor' ? KEY_NAMES_MINOR : KEY_NAMES_MAJOR).map((n, i) => (
              <option key={i} value={i}>{n}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>スケール</label>
          <select value={song.scale ?? ''} onChange={(e) => updateSong(song.id, { scale: (e.target.value || null) as ScaleType | null })}>
            <option value="">なし</option>
            <option value="major">メジャー</option>
            <option value="minor">マイナー</option>
          </select>
        </div>
      </div>
      <div className="field">
        <label>曲全体のメモ</label>
        <textarea value={memo} onChange={(e) => setMemo(e.target.value)} onBlur={() => updateSong(song.id, { memo })} placeholder="テーマ、参考曲、アレンジの方向性など" />
      </div>

      <div className="section-title">構成</div>
      {song.sections.map((sec, i) => (
        <div key={sec.id} className="section-block">
          <div className="row">
            <span className="mono muted small">{i + 1}</span>
            <input type="text" value={sec.name} onChange={(e) => updSec(sec.id, { name: e.target.value })} style={{ fontWeight: 700 }} list="section-presets" />
            <button className="btn sm icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label="上へ"><IconUp /></button>
            <button className="btn sm icon" onClick={() => move(i, 1)} disabled={i === song.sections.length - 1} aria-label="下へ"><IconDown /></button>
            <button
              className="btn sm icon danger"
              aria-label="セクション削除"
              onClick={() => confirm(`「${sec.name}」を削除しますか？`) && setSections(song.sections.filter((s) => s.id !== sec.id))}
            >
              <IconTrash />
            </button>
          </div>
          <textarea
            style={{ marginTop: 6, minHeight: 50 }}
            defaultValue={sec.memo}
            placeholder="このセクションのメモ（歌詞・展開など）"
            onBlur={(e) => e.target.value !== sec.memo && updSec(sec.id, { memo: e.target.value })}
          />
          {sec.sketchIds.map((id) => {
            const s = byId.get(id);
            if (!s) return null;
            return (
              <div key={id} className="row" style={{ marginTop: 6 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <SketchRow s={s} compact onOpen={() => openSketch(s.id)} />
                </div>
                <button className="btn sm icon" aria-label="紐づけ解除" onClick={() => updSec(sec.id, { sketchIds: sec.sketchIds.filter((x) => x !== id) })}>
                  <IconClose />
                </button>
              </div>
            );
          })}
          <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => setPicker(sec.id)}>
            ＋ スケッチを紐づけ
          </button>
        </div>
      ))}
      <datalist id="section-presets">
        {SECTION_PRESETS.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <div className="chips" style={{ margin: '8px 0 16px' }}>
        {SECTION_PRESETS.map((p) => (
          <button key={p} className="chip" onClick={() => setSections([...song.sections, { id: uid(), name: p, memo: '', sketchIds: [] }])}>
            ＋{p}
          </button>
        ))}
      </div>

      <div className="card">
        <h2>書き出し</h2>
        <p className="small muted" style={{ marginTop: 0 }}>
          曲メモTXT、全セクションをつなげたMIDI（全体.mid）、各スケッチのWAV/MIDIをまとめて出力します。
        </p>
        <div className="grid2">
          {shareAvailable && (
            <button className="btn primary" disabled={busy} onClick={() => exportSong(false)}>
              <IconShare /> 共有
            </button>
          )}
          <button className={'btn' + (shareAvailable ? '' : ' primary')} disabled={busy} onClick={() => exportSong(true)}>
            ZIPで保存
          </button>
        </div>
        {busy && <p className="small muted">準備中…</p>}
      </div>

      <button
        className="btn danger block"
        onClick={async () => {
          if (!confirm(`曲メモ「${song.title}」を削除しますか？（スケッチ自体は残ります）`)) return;
          await deleteSong(song.id);
          onClose();
        }}
      >
        <IconTrash /> 曲メモを削除
      </button>

      {picker && (
        <SketchPicker
          sketches={sketches}
          selected={song.sections.find((s) => s.id === picker)?.sketchIds ?? []}
          onClose={() => setPicker(null)}
          onDone={(ids) => {
            updSec(picker, { sketchIds: ids });
            setPicker(null);
          }}
        />
      )}
    </Sheet>
  );
}

function SketchPicker(props: { sketches: Sketch[]; selected: string[]; onClose(): void; onDone(ids: string[]): void }) {
  const [sel, setSel] = useState<string[]>(props.selected);
  const [q, setQ] = useState('');
  const list = props.sketches.filter((s) => !q || (s.title + s.memo + s.sectionTag).toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet
      title="スケッチを選ぶ"
      onClose={props.onClose}
      full
      actions={
        <button className="btn sm primary" onClick={() => props.onDone(sel)}>
          決定（{sel.length}）
        </button>
      }
    >
      <input type="search" placeholder="検索" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 8 }} />
      {list.map((s) => {
        const on = sel.includes(s.id);
        return (
          <label key={s.id} className="list-row">
            <input type="checkbox" checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== s.id) : [...sel, s.id])} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>
                <span className="mono small muted">#{String(s.serial).padStart(3, '0')}</span> {s.title}
              </div>
              <div className="small muted">
                {[s.sectionTag, s.hasAudio ? '🎙録音' : '', s.chordProgression.length ? `🎹${s.chordProgression.length}コード` : ''].filter(Boolean).join(' ・ ')}
              </div>
            </div>
          </label>
        );
      })}
    </Sheet>
  );
}

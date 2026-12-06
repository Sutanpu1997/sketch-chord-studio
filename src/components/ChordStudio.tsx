import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, uid } from '../store';
import type { ChordEvent, Instrument, MelodyNote, PlayStyle, ScaleType } from '../types';
import {
  CHORD_QUALITIES,
  KEY_NAMES_MAJOR,
  KEY_NAMES_MINOR,
  QUALITY_KEYS,
  chordName,
  chordPitchClasses,
  diatonicSevenths,
  diatonicTriads,
  midiNoteName,
  mod12,
  parseChordSymbol,
  romanNumeral,
  scaleFit,
  scaleIntervals,
  spellNote,
  transposeChord,
  voiceProgression,
} from '../lib/music/theory';
import { CATEGORY_LABELS, suggest, type ChordSpec, type SuggestCategory, type Suggestion } from '../lib/music/suggest';
import { GENRES, PROGRESSION_TEMPLATES, templateTonic } from '../lib/music/progressions';
import { beatsPerBar, buildTimeline } from '../lib/audio/timeline';
import { player } from '../lib/audio/player';
import { playSequence, previewChords, previewNote } from '../lib/audio/preview';
import { usePlaybackState } from '../lib/audio/filePlayer';
import { INSTRUMENT_LABELS, STYLE_LABELS } from '../lib/audio/synth';
import { Keyboard } from './Keyboard';
import { Sheet } from './Sheet';
import { IconCopy, IconLeft, IconLoop, IconMetronome, IconPlay, IconRight, IconStop, IconTrash, IconUndo } from './Icons';

const OWNER = 'studio';

export function ChordStudio() {
  const ws = useApp((s) => s.workspace);
  const setWs = useApp((s) => s.setWorkspace);
  const settings = useApp((s) => s.settings);
  const updateSettings = useApp((s) => s.updateSettings);
  const saveWorkspace = useApp((s) => s.saveWorkspace);
  const newWorkspace = useApp((s) => s.newWorkspace);
  const showToast = useApp((s) => s.showToast);
  const openSketch = useApp((s) => s.openSketch);
  const linked = useApp((s) => (ws.sketchId ? s.sketches.find((x) => x.id === ws.sketchId) : null));

  const [sel, setSel] = useState<number | null>(null);
  const [mode, setMode] = useState<'chords' | 'melody'>('chords');
  const [loop, setLoop] = useState(true);
  const [metro, setMetro] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showSoundOpts, setShowSoundOpts] = useState(false);
  const [history, setHistory] = useState<{ chords: ChordEvent[]; melody: MelodyNote[]; key: number }[]>([]);
  const [follow, setFollow] = useState(true);
  const pb = usePlaybackState();
  const playing = pb.seqOwner === OWNER;
  const [pos, setPos] = useState<number | null>(null);

  const { key, scale, chords, melody, bpm, timeSig } = ws;
  const bar = beatsPerBar(timeSig);

  // 再生位置のハイライト
  useEffect(() => {
    if (!playing) {
      setPos(null);
      return;
    }
    let raf = 0;
    const tick = () => {
      setPos(player.positionBeats(bpm));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, bpm]);

  // 編集の取り消し用
  const commit = (patch: { chords?: ChordEvent[]; melody?: MelodyNote[]; key?: number }) => {
    setHistory((h) => [...h.slice(-40), { chords, melody, key }]);
    setWs(patch);
  };

  // キー変更（移調）：「コードも移調」がオンなら進行とメロディも一緒に動かす
  const changeKey = (nk: number) => {
    nk = mod12(nk);
    if (nk === key) return;
    if (follow && (chords.length || melody.length)) {
      let d = mod12(nk - key);
      if (d > 6) d -= 12;
      commit({
        key: nk,
        chords: chords.map((c) => transposeChord(c, d)),
        melody: melody.map((n) => (n.pitch == null ? n : { ...n, pitch: Math.min(108, Math.max(21, n.pitch + d)) })),
      });
    } else setWs({ key: nk });
  };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setWs({ chords: last.chords, melody: last.melody, key: last.key });
    setSel(null);
  };

  const timeline = useMemo(() => buildTimeline(chords, melody, timeSig), [chords, melody, timeSig]);
  const nowChord = pos != null && pos >= 0 ? timeline.chords.find((c) => pos >= c.start && pos < c.start + c.dur)?.index ?? null : null;
  const nowNote = pos != null && pos >= 0 ? timeline.melody.find((n) => pos >= n.start && pos < n.start + n.dur)?.index ?? null : null;

  const schedOpts = {
    bpm,
    timeSig,
    instrument: settings.instrument,
    style: settings.playStyle,
    addBass: settings.addBassOnPlay,
    metronome: metro,
    metronomeVolume: settings.metronomeVolume,
  };

  const togglePlay = async () => {
    if (playing) return player.stop();
    if (!chords.length && !melody.length && !metro) {
      showToast('コードかメロディを追加してください');
      return;
    }
    await playSequence(timeline, { ...schedOpts, loop, ownerId: OWNER });
  };

  // 再生中に内容が変わったら新しい内容で鳴らし直す
  const sig = JSON.stringify([chords, melody, bpm, timeSig, settings.instrument, settings.playStyle, settings.addBassOnPlay, metro, loop]);
  const lastSig = useRef(sig);
  useEffect(() => {
    if (lastSig.current === sig) return;
    lastSig.current = sig;
    if (player.playing && player.ownerId === OWNER) void playSequence(timeline, { ...schedOpts, loop, ownerId: OWNER });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const insertAt = sel != null ? sel + 1 : chords.length;
  const ctxPrev = sel != null ? chords[sel] ?? null : chords[chords.length - 1] ?? null;
  const ctxPrev2 = sel != null ? chords[sel - 1] ?? null : chords[chords.length - 2] ?? null;
  const prevVoicing = useMemo(() => {
    const idx = sel != null ? sel : chords.length - 1;
    if (idx < 0) return null;
    return voiceProgression(chords.slice(0, idx + 1))[idx] ?? null;
  }, [chords, sel]);

  const addChords = (specs: ChordSpec[], beatsEach?: number) => {
    const each = beatsEach ?? (specs.length > 1 ? bar / 2 : bar);
    const items: ChordEvent[] = specs.map((c) => ({ id: uid(), root: c.root, quality: c.quality, bass: c.bass, beats: each, inversion: -1 }));
    const next = [...chords.slice(0, insertAt), ...items, ...chords.slice(insertAt)];
    commit({ chords: next });
    setSel(insertAt + items.length - 1);
  };

  /** 選択中のコードを候補で置き換える（2コードの候補なら長さを分け合う） */
  const replaceSel = (specs: ChordSpec[]) => {
    if (sel == null || !chords[sel]) return;
    const cur = chords[sel];
    const each = cur.beats / specs.length;
    const items: ChordEvent[] = specs.map((sp, k) => ({
      id: k === 0 ? cur.id : uid(),
      root: sp.root,
      quality: sp.quality,
      bass: sp.bass,
      beats: each,
      inversion: k === 0 ? cur.inversion : -1,
    }));
    commit({ chords: [...chords.slice(0, sel), ...items, ...chords.slice(sel + 1)] });
  };

  const preview = (specs: ChordSpec[]) =>
    void previewChords(
      specs.map((s) => ({ ...s, inversion: -1 })),
      { instrument: settings.instrument, style: settings.playStyle, addBass: settings.addBassOnPlay, bpm, beatsEach: specs.length > 1 ? 1.5 : 2.5, prev: prevVoicing },
    );

  const doSave = async (asNew = false) => {
    if (!chords.length && !melody.length) {
      showToast('保存する内容がありません');
      return;
    }
    const s = await saveWorkspace(asNew);
    showToast(`「${s.title}」に保存しました`, 'success');
  };

  return (
    <div>
      <div className="card">
        <div className="field">
          <input
            type="text"
            placeholder={linked ? linked.title : 'タイトル（保存時に自動で付きます）'}
            value={ws.title}
            onChange={(e) => setWs({ title: e.target.value })}
          />
        </div>
        <div className="row wrap">
          <div className="stepper" aria-label="キー">
            <button onClick={() => changeKey(key - 1)} aria-label="半音下へ移調">−</button>
            <select className="key-select" value={key} onChange={(e) => changeKey(Number(e.target.value))} aria-label="キー">
              {(scale === 'major' ? KEY_NAMES_MAJOR : KEY_NAMES_MINOR).map((n, i) => (
                <option key={i} value={i}>
                  {n}
                </option>
              ))}
            </select>
            <button onClick={() => changeKey(key + 1)} aria-label="半音上へ移調">＋</button>
          </div>
          <div className="seg">
            {(['major', 'minor'] as ScaleType[]).map((s) => (
              <button key={s} className={scale === s ? 'on' : ''} onClick={() => setWs({ scale: s })}>
                {s === 'major' ? 'メジャー' : 'マイナー'}
              </button>
            ))}
          </div>
          <button className={'chip' + (follow ? ' on' : '')} onClick={() => setFollow(!follow)} title="キーを変えたときにコード進行とメロディも移調する">
            コードも移調
          </button>
          <div className="stepper">
            <button onClick={() => setWs({ bpm: Math.max(40, bpm - 1) })}>−</button>
            <span onClick={() => {
              const v = prompt('BPM', String(bpm));
              if (v && Number(v) >= 30 && Number(v) <= 300) setWs({ bpm: Math.round(Number(v)) });
            }}>{bpm}</span>
            <button onClick={() => setWs({ bpm: Math.min(300, bpm + 1) })}>＋</button>
          </div>
          <select
            value={timeSig.join('/')}
            onChange={(e) => setWs({ timeSig: e.target.value.split('/').map(Number) as [number, number] })}
            style={{ width: 76 }}
            aria-label="拍子"
          >
            {['4/4', '3/4', '6/8', '2/4', '5/4', '12/8'].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="row" style={{ marginBottom: 4 }}>
        <span className="section-title" style={{ margin: 0 }}>
          コード進行 <span className="mono">{chords.length ? `${Math.ceil(chords.reduce((a, c) => a + c.beats, 0) / bar)}小節` : ''}</span>
        </span>
        <div className="spacer" />
        <button className="btn sm ghost" onClick={() => setShowTemplates(true)}>
          定番進行
        </button>
        <button
          className="btn sm ghost"
          onClick={() => {
            if ((chords.length || melody.length) && ws.dirty && !confirm('保存していない変更があります。新しく始めますか？')) return;
            player.stop();
            newWorkspace();
            setHistory([]);
            setSel(null);
          }}
        >
          新規
        </button>
      </div>

      <div className="transport">
        <div className="row">
          <button className={'btn icon ' + (playing ? 'primary' : 'teal')} onClick={togglePlay} aria-label="再生">
            {playing ? <IconStop /> : <IconPlay />}
          </button>
          <button className={'btn icon sm' + (loop ? ' primary' : '')} onClick={() => setLoop(!loop)} aria-label="ループ">
            <IconLoop />
          </button>
          <button className={'btn icon sm' + (metro ? ' primary' : '')} onClick={() => setMetro(!metro)} aria-label="メトロノーム">
            <IconMetronome />
          </button>
          <button className="btn sm" onClick={() => setShowSoundOpts(true)}>
            {INSTRUMENT_LABELS[settings.instrument]}
          </button>
          <div className="spacer" />
          <button className="btn icon sm" onClick={undo} disabled={!history.length} aria-label="元に戻す">
            <IconUndo />
          </button>
          <button className="btn sm primary" onClick={() => doSave(false)}>
            {ws.sketchId ? (ws.dirty ? '保存*' : '保存済') : '保存'}
          </button>
        </div>
      <div className="prog-bar">
        {chords.map((c, i) => (
          <button
            key={c.id}
            className={
              'prog-chord' +
              (sel === i ? ' sel' : '') +
              (nowChord === i ? ' now' : '') +
              ' fit-' + scaleFit([c], key, scale).fit
            }
            style={{ minWidth: Math.max(52, c.beats * 14) }}
            onClick={() => {
              if (sel === i) setSel(null);
              else {
                setSel(i);
                const v = voiceProgression(chords.slice(0, i + 1));
                void previewChords([c], {
                  instrument: settings.instrument,
                  style: settings.playStyle,
                  addBass: settings.addBassOnPlay,
                  bpm,
                  beatsEach: 2,
                  prev: v[i - 1] ?? null,
                });
              }
            }}
          >
            <span className="nm">{chordName(c, key, scale)}</span>
            <span className="rn">
              {romanNumeral(c, key, scale)}
              {c.beats !== bar ? ` · ${c.beats}拍` : ''}
            </span>
          </button>
        ))}
        {chords.length === 0 && (
          <div className="muted small" style={{ padding: '10px 4px' }}>
            下の候補やパッドからコードを追加
          </div>
        )}
      </div>
      </div>
      {linked && (
        <div className="small muted" style={{ marginBottom: 8 }}>
          編集中：<a style={{ color: 'var(--accent)' }} onClick={() => openSketch(linked.id)}>#{String(linked.serial).padStart(3, '0')} {linked.title}</a>
          <button className="btn sm ghost" style={{ marginLeft: 8 }} onClick={() => doSave(true)}>
            別スケッチとして保存
          </button>
        </div>
      )}

      {sel != null && chords[sel] && (
        <SelectedChordEditor
          chord={chords[sel]}
          index={sel}
          count={chords.length}
          keyPc={key}
          scale={scale}
          bar={bar}
          onChange={(c) => commit({ chords: chords.map((x, i) => (i === sel ? c : x)) })}
          onMove={(d) => {
            const j = sel + d;
            if (j < 0 || j >= chords.length) return;
            const next = chords.slice();
            [next[sel], next[j]] = [next[j], next[sel]];
            commit({ chords: next });
            setSel(j);
          }}
          onDuplicate={() => {
            const next = chords.slice();
            next.splice(sel + 1, 0, { ...chords[sel], id: uid() });
            commit({ chords: next });
            setSel(sel + 1);
          }}
          onDelete={() => {
            commit({ chords: chords.filter((_, i) => i !== sel) });
            setSel(chords.length > 1 ? Math.max(0, sel - 1) : null);
          }}
        />
      )}

      <div className="seg" style={{ margin: '6px 0 10px', width: '100%' }}>
        <button style={{ flex: 1 }} className={mode === 'chords' ? 'on' : ''} onClick={() => setMode('chords')}>
          コード提案・パッド
        </button>
        <button style={{ flex: 1 }} className={mode === 'melody' ? 'on' : ''} onClick={() => setMode('melody')}>
          メロディ打ち込み
        </button>
      </div>

      {mode === 'chords' ? (
        <>
          <SuggestionPanel
            keyPc={key}
            scale={scale}
            prev={ctxPrev}
            prev2={ctxPrev2}
            selected={sel != null ? chords[sel] ?? null : null}
            selPrev={sel != null ? chords[sel - 1] ?? null : null}
            selPrev2={sel != null ? chords[sel - 2] ?? null : null}
            selNext={sel != null ? chords[sel + 1] ?? null : null}
            onPreview={(specs, mode) => {
              if (mode === 'replace' && sel != null) {
                // 前後のコードと一緒に鳴らして、流れの中で確認できるようにする
                const seq: ChordSpec[] = [];
                if (chords[sel - 1]) seq.push(chords[sel - 1]);
                seq.push(...specs);
                if (chords[sel + 1]) seq.push(chords[sel + 1]);
                void previewChords(
                  seq.map((c) => ({ ...c, inversion: -1 })),
                  { instrument: settings.instrument, style: settings.playStyle, addBass: settings.addBassOnPlay, bpm, beatsEach: 1.5 },
                );
              } else preview(specs);
            }}
            onAdd={(s) => {
              addChords(s.chords);
              preview(s.chords);
            }}
            onReplace={(s) => replaceSel(s.chords)}
          />
          <DiatonicPads keyPc={key} scale={scale} onPlay={(c) => preview([c])} onAdd={(c) => addChords([c])} />
          <ChordInput keyPc={key} scale={scale} onAdd={(c) => { addChords([c]); preview([c]); }} />
          <div className="card">
            <h2>試奏用鍵盤 {sel != null && chords[sel] ? `（${chordName(chords[sel], key, scale)} の構成音を表示）` : ''}</h2>
            <Keyboard
              low={48}
              high={83}
              highlightPcs={sel != null && chords[sel] ? chordPitchClasses(chords[sel]) : []}
              scalePcs={scaleIntervals(scale).map((i) => mod12(key + i))}
              onNote={(m) => void previewNote(m, settings.instrument, 0.8)}
            />
          </div>
        </>
      ) : (
        <MelodyEditor
          melody={melody}
          keyPc={key}
          scale={scale}
          chordBeats={chords.reduce((a, c) => a + c.beats, 0)}
          bar={bar}
          nowIndex={nowNote}
          onChange={(m) => commit({ melody: m })}
        />
      )}

      {showTemplates && (
        <TemplatesSheet
          keyPc={key}
          scale={scale}
          onClose={() => setShowTemplates(false)}
          onPreview={(items) =>
            void previewChords(
              items.map((it) => ({ ...it.spec, inversion: -1 })),
              { instrument: settings.instrument, style: settings.playStyle, addBass: settings.addBassOnPlay, bpm: Math.max(bpm, 110), beatsEach: 1.5 },
            )
          }
          onApply={(items, replace) => {
            const evs: ChordEvent[] = items.map((it) => ({ id: uid(), ...it.spec, beats: it.beats ?? bar, inversion: -1 }));
            commit({ chords: replace ? evs : [...chords, ...evs] });
            setSel(null);
            setShowTemplates(false);
          }}
        />
      )}
      {showSoundOpts && (
        <Sheet title="音色・奏法" onClose={() => setShowSoundOpts(false)}>
          <div className="section-title">音色</div>
          <div className="chips" style={{ marginBottom: 12 }}>
            {(Object.keys(INSTRUMENT_LABELS) as Instrument[]).map((k) => (
              <button key={k} className={'chip' + (settings.instrument === k ? ' on' : '')} onClick={() => updateSettings({ instrument: k })}>
                {INSTRUMENT_LABELS[k]}
              </button>
            ))}
          </div>
          <div className="section-title">奏法</div>
          <div className="chips" style={{ marginBottom: 12 }}>
            {(Object.keys(STYLE_LABELS) as PlayStyle[]).map((k) => (
              <button key={k} className={'chip' + (settings.playStyle === k ? ' on' : '')} onClick={() => updateSettings({ playStyle: k })}>
                {STYLE_LABELS[k]}
              </button>
            ))}
          </div>
          <label className="row">
            <input type="checkbox" checked={settings.addBassOnPlay} onChange={(e) => updateSettings({ addBassOnPlay: e.target.checked })} />
            ベース音を鳴らす
          </label>
          <button className="btn block teal" style={{ marginTop: 14 }} onClick={() => preview([{ root: key, quality: scale === 'major' ? 'maj7' : 'm7', bass: null }])}>
            試聴
          </button>
        </Sheet>
      )}
    </div>
  );
}

// ---------- 選択中のコード ----------
function SelectedChordEditor(props: {
  chord: ChordEvent;
  index: number;
  count: number;
  keyPc: number;
  scale: ScaleType;
  bar: number;
  onChange(c: ChordEvent): void;
  onMove(d: number): void;
  onDuplicate(): void;
  onDelete(): void;
}) {
  const { chord: c, keyPc, scale } = props;
  const n = CHORD_QUALITIES[c.quality]?.intervals.length ?? 3;
  const beatOpts = [1, 2, 3, 4, 6, 8].filter((b) => b <= props.bar * 2 || b === props.bar);
  return (
    <div className="card" style={{ border: '1px solid var(--accent)' }}>
      <div className="row" style={{ marginBottom: 8 }}>
        <b style={{ fontSize: 18 }}>{chordName(c, keyPc, scale)}</b>
        <span className="muted small">{romanNumeral(c, keyPc, scale)}</span>
        <div className="spacer" />
        <button className="btn sm icon" onClick={() => props.onMove(-1)} disabled={props.index === 0} aria-label="左へ">
          <IconLeft />
        </button>
        <button className="btn sm icon" onClick={() => props.onMove(1)} disabled={props.index === props.count - 1} aria-label="右へ">
          <IconRight />
        </button>
        <button className="btn sm icon" onClick={props.onDuplicate} aria-label="複製">
          <IconCopy />
        </button>
        <button className="btn sm icon danger" onClick={props.onDelete} aria-label="削除">
          <IconTrash />
        </button>
      </div>
      <div className="row wrap" style={{ marginBottom: 8 }}>
        <span className="small muted" style={{ width: 40 }}>長さ</span>
        <div className="chips">
          {beatOpts.map((b) => (
            <button key={b} className={'chip' + (c.beats === b ? ' on' : '')} onClick={() => props.onChange({ ...c, beats: b })}>
              {b}拍
            </button>
          ))}
        </div>
      </div>
      <div className="row wrap" style={{ marginBottom: 8 }}>
        <span className="small muted" style={{ width: 40 }}>転回</span>
        <div className="chips">
          {[-1, ...Array.from({ length: n }, (_, i) => i)].map((inv) => (
            <button key={inv} className={'chip' + (c.inversion === inv ? ' on' : '')} onClick={() => props.onChange({ ...c, inversion: inv })}>
              {inv === -1 ? '自動' : inv === 0 ? '基本形' : `第${inv}転回`}
            </button>
          ))}
        </div>
      </div>
      <div className="grid3">
        <select value={c.root} onChange={(e) => props.onChange({ ...c, root: Number(e.target.value) })} aria-label="ルート">
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i} value={i}>{spellNote(i, keyPc, scale)}</option>
          ))}
        </select>
        <select value={c.quality} onChange={(e) => props.onChange({ ...c, quality: e.target.value })} aria-label="種類">
          {QUALITY_KEYS.map((q) => (
            <option key={q} value={q}>{q === '' ? 'メジャー' : CHORD_QUALITIES[q].suffix}</option>
          ))}
        </select>
        <select
          value={c.bass ?? ''}
          onChange={(e) => props.onChange({ ...c, bass: e.target.value === '' ? null : Number(e.target.value) })}
          aria-label="ベース"
        >
          <option value="">/ルート</option>
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i} value={i}>/{spellNote(i, keyPc, scale)}</option>
          ))}
        </select>
      </div>
    </div>
  );
}

// ---------- コード提案 ----------
const FIT_LABEL = { in: '', out1: 'スパイス', out2: '慎重に' } as const;

function FitBadge({ specs, keyPc, scale }: { specs: ChordSpec[]; keyPc: number; scale: ScaleType }) {
  const { fit, outside } = scaleFit(specs, keyPc, scale);
  if (fit === 'in') return null;
  return (
    <span className={'fit-badge ' + fit}>
      {FIT_LABEL[fit]}：{outside.map((pc) => spellNote(pc, keyPc, scale)).join(' ')}
    </span>
  );
}

function SuggestionPanel(props: {
  keyPc: number;
  scale: ScaleType;
  prev: ChordEvent | null;
  prev2: ChordEvent | null;
  selected: ChordEvent | null;
  selPrev: ChordEvent | null;
  selPrev2: ChordEvent | null;
  selNext: ChordEvent | null;
  onPreview(c: ChordSpec[], mode: 'next' | 'replace'): void;
  onAdd(s: Suggestion): void;
  onReplace(s: Suggestion): void;
}) {
  const [cat, setCat] = useState<SuggestCategory>('recommend');
  const [mood, setMood] = useState<string | null>(null);
  const [modeRaw, setMode] = useState<'next' | 'replace'>('next');
  const [hideOut2, setHideOut2] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  const { keyPc, scale, selected } = props;
  const mode = selected ? modeRaw : 'next';

  const list = useMemo(() => {
    const ctx =
      mode === 'replace' && selected
        ? { key: keyPc, scale, prev: props.selPrev, prev2: props.selPrev2, next: props.selNext, current: selected }
        : { key: keyPc, scale, prev: props.prev, prev2: props.prev2 };
    return suggest(ctx, cat, cat === 'recommend' ? 12 : 30);
  }, [keyPc, scale, props.prev, props.prev2, props.selPrev, props.selPrev2, props.selNext, selected, cat, mode]);
  const moods = useMemo(() => [...new Set(list.map((s) => s.mood).filter(Boolean) as string[])], [list]);
  const shown = list
    .filter((s) => !mood || s.mood === mood)
    .filter((s) => !hideOut2 || scaleFit(s.chords, keyPc, scale).fit !== 'out2')
    .slice(0, cat === 'recommend' ? 12 : 16);
  const maxScore = Math.max(0.01, ...shown.map((s) => s.score));
  const nm = (c: ChordEvent | null) => (c ? chordName(c, keyPc, scale) : '（なし）');

  return (
    <div className="card">
      <div className="row wrap" style={{ marginBottom: 8, rowGap: 6 }}>
        <h2 style={{ margin: 0, flex: 1, minWidth: 140 }}>
          {mode === 'replace' && selected
            ? `${nm(selected)} の入れ替え候補`
            : props.prev
              ? `${nm(props.prev)} の次の候補`
              : '最初のコード候補'}
        </h2>
        {selected && (
          <div className="seg">
            <button className={mode === 'next' ? 'on' : ''} onClick={() => setMode('next')}>
              次の候補
            </button>
            <button className={mode === 'replace' ? 'on' : ''} onClick={() => setMode('replace')}>
              入れ替え候補
            </button>
          </div>
        )}
      </div>
      {mode === 'replace' && selected && (
        <div className="small muted" style={{ marginBottom: 8 }}>
          前後の流れ：{nm(props.selPrev)} → <b style={{ color: 'var(--accent)' }}>？</b> → {nm(props.selNext)}（タップで前後と一緒に試聴）
        </div>
      )}
      <div className="chips" style={{ marginBottom: 8 }}>
        {(Object.keys(CATEGORY_LABELS) as SuggestCategory[]).map((c) => (
          <button key={c} className={'chip' + (cat === c ? ' on' : '')} onClick={() => { setCat(c); setMood(null); }}>
            {CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>
      {cat === 'tension' && moods.length > 1 && (
        <div className="chips" style={{ marginBottom: 8 }}>
          <button className={'chip' + (mood == null ? ' on' : '')} onClick={() => setMood(null)}>すべて</button>
          {moods.map((m) => (
            <button key={m} className={'chip' + (mood === m ? ' on' : '')} onClick={() => setMood(m)}>
              {m}
            </button>
          ))}
        </div>
      )}
      <div className="sugg-grid">
        {shown.map((s) => {
          const fit = scaleFit(s.chords, keyPc, scale).fit;
          return (
            <div
              key={s.id}
              className={'sugg fit-' + fit + (last === s.id ? ' playing' : '')}
              role="button"
              onClick={() => {
                setLast(s.id);
                props.onPreview(s.chords, mode);
              }}
            >
              <span className="nm" style={{ paddingRight: 36 }}>{s.name}</span>
              <span className="rn">{s.roman}</span>
              <FitBadge specs={s.chords} keyPc={keyPc} scale={scale} />
              <span className="why">{s.reason}</span>
              <div className="score" style={{ width: `${Math.round((s.score / maxScore) * 100)}%` }} />
              <button
                className="add"
                aria-label={mode === 'replace' ? '入れ替え' : '追加'}
                onClick={(e) => {
                  e.stopPropagation();
                  if (mode === 'replace') props.onReplace(s);
                  else props.onAdd(s);
                }}
              >
                {mode === 'replace' ? '⇄' : '+'}
              </button>
            </div>
          );
        })}
      </div>
      <div className="fit-legend">
        <span><i className="dot in" />スケール内</span>
        <span><i className="dot out1" />1音外れ（スパイス）</span>
        <span><i className="dot out2" />2音以上外れ（慎重に）</span>
        <button className={'chip' + (hideOut2 ? ' on' : '')} onClick={() => setHideOut2(!hideOut2)} style={{ minHeight: 28, padding: '2px 10px' }}>
          「慎重に」を隠す
        </button>
      </div>
      <p className="small muted" style={{ margin: '6px 0 0' }}>
        {mode === 'replace'
          ? 'カードをタップで前後と一緒に試聴、⇄で選択中のコードと入れ替え'
          : `カードをタップで試聴、＋で${selected ? '選択中のコードの後ろ' : '末尾'}に追加`}
      </p>
    </div>
  );
}

// ---------- ダイアトニック・パッド ----------
function DiatonicPads(props: { keyPc: number; scale: ScaleType; onPlay(c: ChordSpec): void; onAdd(c: ChordSpec): void }) {
  const [sevenths, setSevenths] = useState(false);
  const [addMode, setAddMode] = useState(false);
  const chords = sevenths ? diatonicSevenths(props.keyPc, props.scale) : diatonicTriads(props.keyPc, props.scale);
  const extra: ChordSpec =
    props.scale === 'major'
      ? { root: mod12(props.keyPc + 4), quality: '7', bass: null }
      : { root: mod12(props.keyPc + 7), quality: '7', bass: null };
  const all = [...chords, extra];
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>ダイアトニック・パッド</h2>
        <div className="spacer" />
        <button className={'chip' + (sevenths ? ' on' : '')} onClick={() => setSevenths(!sevenths)}>7th</button>
        <button className={'chip' + (addMode ? ' on' : '')} onClick={() => setAddMode(!addMode)}>タップで追加</button>
      </div>
      <div className="pads">
        {all.map((c, i) => (
          <button
            key={i}
            className={'pad fit-' + scaleFit([c], props.keyPc, props.scale).fit}
            onPointerDown={(e) => {
              e.preventDefault();
              props.onPlay(c);
              if (addMode) props.onAdd(c);
            }}
          >
            <span className="nm">{chordName(c, props.keyPc, props.scale)}</span>
            <span className="rn">{romanNumeral(c, props.keyPc, props.scale)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- コード名の直接入力 ----------
function ChordInput(props: { keyPc: number; scale: ScaleType; onAdd(c: ChordSpec): void }) {
  const [text, setText] = useState('');
  const parsed = text.trim() ? parseChordSymbol(text) : null;
  return (
    <div className="card">
      <h2>コード名で追加</h2>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!parsed) return;
          props.onAdd(parsed);
          setText('');
        }}
      >
        <input type="text" placeholder="例: F#m7 / Bbmaj7 / C/E" value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="off" autoCorrect="off" />
        <button className="btn primary" disabled={!parsed}>
          追加
        </button>
      </form>
      {text.trim() && (
        <div className="small" style={{ marginTop: 6, color: parsed ? 'var(--ok)' : 'var(--rec)' }}>
          {parsed ? `${chordName(parsed, props.keyPc, props.scale)}（${romanNumeral(parsed, props.keyPc, props.scale)}）` : '読み取れません'}
        </div>
      )}
    </div>
  );
}

// ---------- 定番進行 ----------
type TemplateItem = { spec: ChordSpec; beats?: number };

function TemplatesSheet(props: {
  keyPc: number;
  scale: ScaleType;
  onClose(): void;
  onPreview(items: TemplateItem[]): void;
  onApply(items: TemplateItem[], replace: boolean): void;
}) {
  const [genre, setGenre] = useState<string>(() => localStorage.getItem('tplGenre') ?? GENRES[0]);
  const [onlyScale, setOnlyScale] = useState(false);
  const pick = (g: string) => {
    setGenre(g);
    localStorage.setItem('tplGenre', g);
  };
  const list = PROGRESSION_TEMPLATES.filter((t) => t.genre === genre && (!onlyScale || t.scale === props.scale));
  const resolve = (t: (typeof PROGRESSION_TEMPLATES)[number]): TemplateItem[] => {
    const tonic = templateTonic(t, props.keyPc, props.scale);
    return t.chords.map(([iv, q, beats, b]) => ({
      spec: { root: mod12(tonic + iv), quality: q, bass: b == null ? null : mod12(tonic + b) },
      beats,
    }));
  };
  const relName = (t: (typeof PROGRESSION_TEMPLATES)[number]) => {
    const tonic = templateTonic(t, props.keyPc, props.scale);
    return (t.scale === 'major' ? KEY_NAMES_MAJOR : KEY_NAMES_MINOR)[tonic] + (t.scale === 'minor' ? 'm' : '');
  };

  return (
    <Sheet title="定番進行から追加" onClose={props.onClose} full>
      <div className="row" style={{ marginBottom: 8 }}>
        <select value={genre} onChange={(e) => pick(e.target.value)} aria-label="ジャンル" style={{ flex: 1 }}>
          {GENRES.map((g) => (
            <option key={g} value={g}>
              {g}（{PROGRESSION_TEMPLATES.filter((t) => t.genre === g).length}）
            </option>
          ))}
        </select>
        <button className={'chip' + (onlyScale ? ' on' : '')} onClick={() => setOnlyScale(!onlyScale)}>
          {props.scale === 'major' ? 'メジャーのみ' : 'マイナーのみ'}
        </button>
      </div>
      <div className="chips" style={{ marginBottom: 10 }}>
        {GENRES.map((g) => (
          <button key={g} className={'chip' + (genre === g ? ' on' : '')} onClick={() => pick(g)}>
            {g}
          </button>
        ))}
      </div>
      <p className="small muted" style={{ marginTop: 0 }}>
        現在のキー（{spellNote(props.keyPc, props.keyPc, props.scale)} {props.scale === 'major' ? 'メジャー' : 'マイナー'}）に合わせて入ります。
        スケールが違う進行は平行調で入ります。
      </p>
      {list.length === 0 && <div className="empty">この条件の進行はありません</div>}
      {list.map((t) => {
        const items = resolve(t);
        return (
          <div key={t.id} className="card" style={{ background: 'var(--card)' }}>
            <div className="row wrap">
              <b>{t.name}</b>
              <span className="badge">{t.scale === 'major' ? 'メジャー' : 'マイナー'}</span>
              {t.scale !== props.scale && <span className="badge teal">平行調 {relName(t)} で入力</span>}
            </div>
            <div className="tpl-chords">
              {items.map((it, i) => (
                <span key={i} className={'tpl-chord fit-' + scaleFit([it.spec], templateTonic(t, props.keyPc, props.scale), t.scale).fit}>
                  {chordName(it.spec, props.keyPc, props.scale)}
                  {it.beats != null && <small>{it.beats}</small>}
                </span>
              ))}
            </div>
            <div className="small muted" style={{ marginBottom: 8 }}>{t.description}</div>
            <div className="row">
              <button className="btn sm teal" onClick={() => props.onPreview(items)}>
                <IconPlay /> 試聴
              </button>
              <div className="spacer" />
              <button className="btn sm" onClick={() => props.onApply(items, true)}>置き換え</button>
              <button className="btn sm primary" onClick={() => props.onApply(items, false)}>末尾に追加</button>
            </div>
          </div>
        );
      })}
    </Sheet>
  );
}

// ---------- メロディ打ち込み ----------
const LENGTHS: { beats: number; label: string }[] = [
  { beats: 0.25, label: '16分' },
  { beats: 0.5, label: '8分' },
  { beats: 1, label: '4分' },
  { beats: 2, label: '2分' },
  { beats: 4, label: '全' },
];

function MelodyEditor(props: {
  melody: MelodyNote[];
  keyPc: number;
  scale: ScaleType;
  chordBeats: number;
  bar: number;
  nowIndex: number | null;
  onChange(m: MelodyNote[]): void;
}) {
  const [len, setLen] = useState(1);
  const [dotted, setDotted] = useState(false);
  const [oct, setOct] = useState(0);
  const [input, setInput] = useState(true);
  const [sel, setSel] = useState<number | null>(null);
  const { melody } = props;
  const beats = len * (dotted ? 1.5 : 1);
  const total = melody.reduce((a, n) => a + n.beats, 0);

  const insert = (pitch: number | null) => {
    const note: MelodyNote = { id: uid(), pitch, beats };
    if (sel != null) {
      const next = melody.slice();
      next.splice(sel + 1, 0, note);
      props.onChange(next);
      setSel(sel + 1);
    } else props.onChange([...melody, note]);
  };

  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>メロディ</h2>
        <span className="small muted mono">
          {total}拍 / {Math.ceil(total / props.bar || 0)}小節{props.chordBeats ? `（コード ${props.chordBeats}拍）` : ''}
        </span>
        <div className="spacer" />
        <button className={'chip' + (input ? ' on' : '')} onClick={() => setInput(!input)}>
          {input ? '入力ON' : '試し弾き'}
        </button>
      </div>

      <div className="melody-roll">
        {melody.length === 0 && <span className="small muted">鍵盤をタップして音符を入力（休符も入れられます）</span>}
        {melody.map((n, i) => (
          <div
            key={n.id}
            className={'mnote' + (n.pitch == null ? ' rest' : '') + (sel === i ? ' sel' : '') + (props.nowIndex === i ? ' now' : '')}
            style={{ width: Math.max(26, n.beats * 40), marginBottom: n.pitch == null ? 0 : Math.max(0, (n.pitch - 55) * 1.2) }}
            onClick={() => {
              setSel(sel === i ? null : i);
              if (n.pitch != null) void previewNote(n.pitch);
            }}
          >
            {n.pitch == null ? '休' : midiNoteName(n.pitch).replace(/-?\d+$/, '')}
          </div>
        ))}
      </div>

      <div className="row wrap" style={{ margin: '8px 0' }}>
        <div className="chips">
          {LENGTHS.map((l) => (
            <button
              key={l.beats}
              className={'chip' + (len === l.beats ? ' on' : '')}
              onClick={() => {
                setLen(l.beats);
                if (sel != null) props.onChange(melody.map((n, i) => (i === sel ? { ...n, beats: l.beats * (dotted ? 1.5 : 1) } : n)));
              }}
            >
              {l.label}
            </button>
          ))}
          <button
            className={'chip' + (dotted ? ' on' : '')}
            onClick={() => {
              const d = !dotted;
              setDotted(d);
              if (sel != null) props.onChange(melody.map((n, i) => (i === sel ? { ...n, beats: len * (d ? 1.5 : 1) } : n)));
            }}
          >
            付点
          </button>
        </div>
      </div>
      <div className="row wrap" style={{ marginBottom: 8 }}>
        <button className="btn sm" onClick={() => insert(null)}>休符</button>
        <button
          className="btn sm"
          disabled={!melody.length}
          onClick={() => {
            const idx = sel ?? melody.length - 1;
            props.onChange(melody.filter((_, i) => i !== idx));
            setSel(sel != null ? (idx > 0 ? idx - 1 : null) : null);
          }}
        >
          {sel != null ? '選択を削除' : '最後を削除'}
        </button>
        {sel != null && (
          <>
            <button className="btn sm icon" onClick={() => props.onChange(melody.map((n, i) => (i === sel && n.pitch != null ? { ...n, pitch: n.pitch + 1 } : n)))} aria-label="半音上げ">♯</button>
            <button className="btn sm icon" onClick={() => props.onChange(melody.map((n, i) => (i === sel && n.pitch != null ? { ...n, pitch: n.pitch - 1 } : n)))} aria-label="半音下げ">♭</button>
            <button className="btn sm ghost" onClick={() => setSel(null)}>選択解除</button>
          </>
        )}
        <div className="spacer" />
        <button className="btn sm danger" disabled={!melody.length} onClick={() => confirm('メロディを全て消しますか？') && props.onChange([])}>
          クリア
        </button>
      </div>
      <div className="row" style={{ marginBottom: 6 }}>
        <button className="btn sm" onClick={() => setOct(Math.max(-2, oct - 1))}>オクターブ−</button>
        <span className="small muted">C{4 + oct}〜</span>
        <button className="btn sm" onClick={() => setOct(Math.min(2, oct + 1))}>オクターブ＋</button>
      </div>
      <Keyboard
        low={60 + oct * 12}
        high={84 + oct * 12}
        scalePcs={scaleIntervals(props.scale).map((i) => mod12(props.keyPc + i))}
        highlight={sel != null && melody[sel]?.pitch != null ? [melody[sel].pitch!] : []}
        onNote={(m) => {
          void previewNote(m, 'lead', Math.min(1.2, beats * 0.5));
          if (input) insert(m);
        }}
      />
    </div>
  );
}

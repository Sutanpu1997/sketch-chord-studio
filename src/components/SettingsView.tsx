import { useEffect, useState } from 'react';
import { useApp } from '../store';
import type { Instrument, PlayStyle } from '../types';
import { INSTRUMENT_LABELS, STYLE_LABELS } from '../lib/audio/synth';
import { resolveSupabaseConfig } from '../lib/supabase';
import { getAllSketches, getAllSongs, getAudio, putSketch, putSong } from '../lib/db';
import { baseFileName, downloadBlob, makeZip, midiFile, sketchHasMidiContent, sketchToMidi, sketchToText, textFile } from '../lib/export';
import { IconSync } from './Icons';

const SETUP_DOC = 'https://github.com/Sutanpu1997/sketch-chord-studio/blob/main/docs/SETUP.md';

export function SettingsView() {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  return (
    <div>
      <SyncCard />

      <div className="card">
        <h2>演奏・録音</h2>
        <div className="row" style={{ marginBottom: 10 }}>
          <span style={{ width: 120 }}>標準BPM</span>
          <div className="stepper">
            <button onClick={() => update({ defaultBpm: Math.max(40, settings.defaultBpm - 1) })}>−</button>
            <span>{settings.defaultBpm}</span>
            <button onClick={() => update({ defaultBpm: Math.min(300, settings.defaultBpm + 1) })}>＋</button>
          </div>
        </div>
        <div className="row" style={{ marginBottom: 10 }}>
          <span style={{ width: 120 }}>標準の拍子</span>
          <select value={settings.timeSig.join('/')} onChange={(e) => update({ timeSig: e.target.value.split('/').map(Number) as [number, number] })} style={{ width: 90 }}>
            {['4/4', '3/4', '6/8', '2/4', '5/4', '12/8'].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div className="row" style={{ marginBottom: 10 }}>
          <span style={{ width: 120 }}>メトロノーム音量</span>
          <input type="range" min={0.1} max={1} step={0.05} value={settings.metronomeVolume} onChange={(e) => update({ metronomeVolume: Number(e.target.value) })} style={{ flex: 1 }} />
        </div>
        <div className="section-title" style={{ marginTop: 6 }}>音色</div>
        <div className="chips" style={{ marginBottom: 10 }}>
          {(Object.keys(INSTRUMENT_LABELS) as Instrument[]).map((k) => (
            <button key={k} className={'chip' + (settings.instrument === k ? ' on' : '')} onClick={() => update({ instrument: k })}>
              {INSTRUMENT_LABELS[k]}
            </button>
          ))}
        </div>
        <div className="section-title">奏法</div>
        <div className="chips" style={{ marginBottom: 10 }}>
          {(Object.keys(STYLE_LABELS) as PlayStyle[]).map((k) => (
            <button key={k} className={'chip' + (settings.playStyle === k ? ' on' : '')} onClick={() => update({ playStyle: k })}>
              {STYLE_LABELS[k]}
            </button>
          ))}
        </div>
        <label className="row" style={{ marginBottom: 8 }}>
          <input type="checkbox" checked={settings.addBassOnPlay} onChange={(e) => update({ addBassOnPlay: e.target.checked })} />
          再生時にベース音を鳴らす
        </label>
        <label className="row">
          <input type="checkbox" checked={settings.midiBassTrack} onChange={(e) => update({ midiBassTrack: e.target.checked })} />
          MIDI書き出しにベーストラックを含める
        </label>
      </div>

      <BackupCard />
      <InstallCard />
    </div>
  );
}

function SyncCard() {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const authEmail = useApp((s) => s.authEmail);
  const sync = useApp((s) => s.sync);
  const syncNow = useApp((s) => s.syncNow);
  const sendLoginCode = useApp((s) => s.sendLoginCode);
  const verifyLoginCode = useApp((s) => s.verifyLoginCode);
  const signOut = useApp((s) => s.signOut);
  const showToast = useApp((s) => s.showToast);
  const sketches = useApp((s) => s.sketches);

  const cfg = resolveSupabaseConfig(settings.supabaseUrl, settings.supabaseAnonKey);
  const fromEnv = !settings.supabaseUrl && !!import.meta.env.VITE_SUPABASE_URL;
  const [editCfg, setEditCfg] = useState(!cfg.url);
  const [url, setUrl] = useState(settings.supabaseUrl);
  const [key, setKey] = useState(settings.supabaseAnonKey);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = sketches.filter((s) => s.syncStatus !== 'synced').length;

  return (
    <div className="card">
      <h2>iPhone ⇔ PC 同期（Supabase）</h2>

      {editCfg ? (
        <>
          <p className="small muted" style={{ marginTop: 0 }}>
            Supabase の Project URL と Publishable key（anon key）を入力してください。iPhone と PC の両方で同じ値を入れます。
            <a href={SETUP_DOC} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}> 設定手順</a>
          </p>
          <div className="field">
            <label>Project URL</label>
            <input type="url" placeholder="https://xxxx.supabase.co" value={url} onChange={(e) => setUrl(e.target.value)} autoCapitalize="off" autoCorrect="off" />
          </div>
          <div className="field">
            <label>Publishable key / anon key</label>
            <input type="text" placeholder="sb_publishable_... または eyJ..." value={key} onChange={(e) => setKey(e.target.value)} autoCapitalize="off" autoCorrect="off" />
          </div>
          <div className="row">
            <button
              className="btn primary"
              disabled={!url.trim() || !key.trim()}
              onClick={async () => {
                if (!/^https:\/\/.+/.test(url.trim())) return showToast('URL は https:// で始まる必要があります', 'error');
                await update({ supabaseUrl: url.trim(), supabaseAnonKey: key.trim() });
                setEditCfg(false);
                showToast('保存しました。アプリを再読み込みします');
                setTimeout(() => location.reload(), 800);
              }}
            >
              保存
            </button>
            {cfg.url && (
              <button className="btn ghost" onClick={() => setEditCfg(false)}>
                キャンセル
              </button>
            )}
          </div>
        </>
      ) : !authEmail ? (
        <>
          <p className="small muted" style={{ marginTop: 0 }}>
            メールアドレスに届く6桁のコード（またはリンク）でログインします。iPhone と PC で同じメールアドレスを使ってください。
          </p>
          {!sent ? (
            <form
              className="row"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await sendLoginCode(email.trim());
                  setSent(true);
                  showToast('メールを送信しました', 'success');
                } catch (err) {
                  showToast('送信に失敗しました: ' + (err as Error).message, 'error');
                } finally {
                  setBusy(false);
                }
              }}
            >
              <input type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="off" required />
              <button className="btn primary" disabled={busy || !email.includes('@')}>
                コード送信
              </button>
            </form>
          ) : (
            <>
              <form
                className="row"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  try {
                    await verifyLoginCode(email.trim(), code);
                    showToast('ログインしました', 'success');
                  } catch (err) {
                    showToast('ログインに失敗しました: ' + (err as Error).message, 'error');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <input type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="メールに届いたコード" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
                <button className="btn primary" disabled={busy || code.length < 6}>
                  ログイン
                </button>
              </form>
              <p className="small muted">
                {email} に送信しました。メールにコードがない場合は、メール内のリンクを開いてもログインできます（ホーム画面のアプリではなくSafariで開かれる場合があります）。
                <a style={{ color: 'var(--accent)' }} onClick={() => setSent(false)}> やり直す</a>
              </p>
            </>
          )}
          <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => setEditCfg(true)}>
            接続先の設定{fromEnv ? '（ビルド設定を使用中）' : ''}
          </button>
        </>
      ) : (
        <>
          <div className="row" style={{ marginBottom: 8 }}>
            <span className={`sync-dot ${sync.state === 'error' ? 'pending' : 'synced'}`} />
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{authEmail}</span>
            <button className="btn sm ghost" onClick={() => confirm('ログアウトしますか？（この端末のデータは残ります）') && signOut()}>
              ログアウト
            </button>
          </div>
          <div className="small muted" style={{ marginBottom: 8 }}>
            最終同期：{sync.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleString('ja-JP') : 'まだ'} ／ 未送信 {pending} 件
          </div>
          {sync.error && <div className="banner" style={{ whiteSpace: 'pre-line' }}>{sync.error}</div>}
          <button className="btn teal block" onClick={() => syncNow(false)} disabled={sync.state === 'syncing'}>
            <IconSync /> {sync.state === 'syncing' ? '同期中…' : '今すぐ同期'}
          </button>
          <label className="row" style={{ marginTop: 10 }}>
            <input type="checkbox" checked={settings.autoSync} onChange={(e) => update({ autoSync: e.target.checked })} />
            変更したら自動で同期する
          </label>
        </>
      )}
    </div>
  );
}

function BackupCard() {
  const showToast = useApp((s) => s.showToast);
  const settings = useApp((s) => s.settings);
  const [usage, setUsage] = useState<string>('');
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => {
      if (e.usage != null) setUsage(`${(e.usage / 1024 / 1024).toFixed(1)} MB 使用中`);
    });
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  return (
    <div className="card">
      <h2>データ・バックアップ</h2>
      <p className="small muted" style={{ marginTop: 0 }}>
        {usage} {persisted === true ? '・保存領域は保護されています' : persisted === false ? '・ホーム画面に追加すると消えにくくなります' : ''}
      </p>
      <div className="grid2">
        <button
          className="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const sketches = (await getAllSketches()).filter((s) => !s.deleted);
              const songs = (await getAllSongs()).filter((s) => !s.deleted);
              const files: File[] = [
                new File([JSON.stringify({ version: 1, exportedAt: Date.now(), sketches, songs }, null, 2)], 'backup.json', { type: 'application/json' }),
              ];
              for (const s of sketches) {
                const base = baseFileName(s);
                files.push(textFile(sketchToText(s, songs), `${base}/${base}_メモ.txt`));
                if (sketchHasMidiContent(s)) files.push(midiFile(sketchToMidi(s, settings), `${base}/${base}.mid`));
                const a = await getAudio(s.id);
                if (a) files.push(new File([a.data], `${base}/${base}.wav`, { type: 'audio/wav' }));
              }
              downloadBlob(await makeZip(files), `sketch-chord-backup-${new Date().toISOString().slice(0, 10)}.zip`);
            } catch (e) {
              showToast((e as Error).message, 'error');
            } finally {
              setBusy(false);
            }
          }}
        >
          全データをZIP
        </button>
        <label className="btn">
          バックアップ読込
          <input
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const data = JSON.parse(await f.text());
                const existing = new Set((await getAllSketches()).map((s) => s.id));
                const existingSongs = new Set((await getAllSongs()).map((s) => s.id));
                let n = 0;
                for (const s of data.sketches ?? []) {
                  if (existing.has(s.id)) continue;
                  await putSketch({ ...s, hasAudio: false, audioRev: null, remoteAudioRev: null, syncStatus: 'pending' });
                  n++;
                }
                for (const s of data.songs ?? []) {
                  if (existingSongs.has(s.id)) continue;
                  await putSong({ ...s, syncStatus: 'pending' });
                  n++;
                }
                showToast(`${n} 件を読み込みました（録音は含まれません）`, 'success');
                setTimeout(() => location.reload(), 900);
              } catch {
                showToast('backup.json を選んでください', 'error');
              }
            }}
          />
        </label>
      </div>
    </div>
  );
}

function InstallCard() {
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  return (
    <div className="card">
      <h2>アプリについて</h2>
      {!standalone && (
        <div className="banner teal">
          <b>iPhoneのホーム画面に追加</b>
          <br />
          Safariで開き、下の共有ボタン（□↑）→「ホーム画面に追加」をタップ。アプリのように全画面で使え、オフラインでも起動します。
        </div>
      )}
      <p className="small muted" style={{ margin: 0 }}>
        Sketch &amp; Chord Studio v{__APP_VERSION__}
        <br />
        録音は端末内（IndexedDB）に保存され、ログイン中はSupabaseへ同期されます。
      </p>
    </div>
  );
}

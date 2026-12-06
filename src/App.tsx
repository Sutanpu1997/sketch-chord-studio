import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useApp, type Tab } from './store';
import { SketchList } from './components/SketchList';
import { SketchDetail } from './components/SketchDetail';
import { ChordStudio } from './components/ChordStudio';
import { SongsView } from './components/SongsView';
import { SettingsView } from './components/SettingsView';
import { RecorderSheet } from './components/RecorderSheet';
import { IconGear, IconList, IconPiano, IconSong, IconSync } from './components/Icons';
import { recoverInterruptedRecordings } from './lib/audio/recorder';

const TABS: { id: Tab; label: string; title: string; icon: () => JSX.Element }[] = [
  { id: 'sketches', label: 'スケッチ', title: 'スケッチ一覧', icon: IconList },
  { id: 'chords', label: 'コード', title: 'コード＆鍵盤', icon: IconPiano },
  { id: 'songs', label: '曲メモ', title: '曲メモ', icon: IconSong },
  { id: 'settings', label: '設定・同期', title: '設定・同期', icon: IconGear },
];

export default function App() {
  const loaded = useApp((s) => s.loaded);
  const tab = useApp((s) => s.tab);
  const setTab = useApp((s) => s.setTab);
  const openSketchId = useApp((s) => s.openSketchId);
  const recorderOpen = useApp((s) => s.recorderOpen);
  const setRecorderOpen = useApp((s) => s.setRecorderOpen);
  const toast = useApp((s) => s.toast);
  const sync = useApp((s) => s.sync);
  const authEmail = useApp((s) => s.authEmail);
  const syncNow = useApp((s) => s.syncNow);

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true });

  useEffect(() => {
    void useApp.getState().init();
  }, []);

  // 前回保存できなかった録音を復元
  useEffect(() => {
    if (!loaded) return;
    void (async () => {
      const recovered = await recoverInterruptedRecordings(null);
      const st = useApp.getState();
      for (const r of recovered) {
        await st.saveRecording(r, { title: `復元された録音 ${new Date(r.startedAt).toLocaleString('ja-JP')}`, memo: '前回保存前に中断された録音を自動で復元しました' });
      }
      if (recovered.length) st.showToast(`中断された録音を ${recovered.length} 件復元しました`, 'success');
    })();
  }, [loaded]);

  const current = TABS.find((t) => t.id === tab)!;

  return (
    <div className="app">
      <header className="topbar">
        <h1>{current.title}</h1>
        {authEmail && (
          <button
            className="btn sm ghost"
            onClick={() => syncNow(false)}
            aria-label="同期"
            style={{ color: sync.state === 'error' ? 'var(--warn)' : sync.state === 'syncing' ? 'var(--accent2)' : 'var(--sub)' }}
          >
            <span className={sync.state === 'syncing' ? 'pulse' : ''} style={{ display: 'inline-flex' }}>
              <IconSync />
            </span>
            <span className="small">{sync.state === 'syncing' ? '同期中' : sync.state === 'error' ? '要確認' : '同期'}</span>
          </button>
        )}
      </header>

      <main className="main">
        {needRefresh && (
          <div className="banner teal row">
            <span style={{ flex: 1 }}>新しいバージョンがあります</span>
            <button className="btn sm teal" onClick={() => updateServiceWorker(true)}>
              更新
            </button>
          </div>
        )}
        {!loaded ? (
          <div className="empty">読み込み中…</div>
        ) : tab === 'sketches' ? (
          <SketchList />
        ) : tab === 'chords' ? (
          <ChordStudio />
        ) : tab === 'songs' ? (
          <SongsView />
        ) : (
          <SettingsView />
        )}
      </main>

      <button className="rec-fab" onClick={() => setRecorderOpen(true)} aria-label="録音" />

      <nav className="tabbar">
        <div className="tabbar-inner">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
              <t.icon />
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      {openSketchId && <SketchDetail id={openSketchId} />}
      {recorderOpen && <RecorderSheet />}
      {toast && <div className={'toast ' + toast.kind}>{toast.text}</div>}
    </div>
  );
}

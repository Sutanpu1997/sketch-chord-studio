import { create } from 'zustand';
import type { ChordEvent, MelodyNote, ScaleType, Settings, Sketch, SongStructure, SyncStatus } from './types';
import { DEFAULT_SETTINGS } from './types';
import {
  clearRecSession,
  deleteAudio,
  deleteSketchHard,
  deleteSongHard,
  getAllSketches,
  getAllSongs,
  kvGet,
  kvSet,
  putAudio,
  putSketch,
  putSong,
} from './lib/db';
import { getSupabase } from './lib/supabase';
import { syncAll } from './lib/sync';
import type { RecordResult } from './lib/audio/recorder';

export type Tab = 'sketches' | 'chords' | 'songs' | 'settings';

export function uid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export interface Workspace {
  sketchId: string | null;
  title: string;
  key: number;
  scale: ScaleType;
  bpm: number;
  timeSig: [number, number];
  chords: ChordEvent[];
  melody: MelodyNote[];
  dirty: boolean;
}

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error' | 'success';
}

interface SyncState {
  state: 'off' | 'idle' | 'syncing' | 'error';
  lastSyncAt: number | null;
  error: string | null;
}

interface AppState {
  loaded: boolean;
  sketches: Sketch[];
  songs: SongStructure[];
  settings: Settings;
  tab: Tab;
  openSketchId: string | null;
  recorderOpen: boolean;
  /** 既存スケッチに録音を付ける場合の ID */
  recorderTarget: string | null;
  toast: Toast | null;
  workspace: Workspace;
  authEmail: string | null;
  sync: SyncState;

  init(): Promise<void>;
  setTab(t: Tab): void;
  openSketch(id: string | null): void;
  setRecorderOpen(v: boolean, target?: string | null): void;
  showToast(text: string, kind?: Toast['kind']): void;

  createSketch(partial: Partial<Sketch>): Promise<Sketch>;
  updateSketch(id: string, patch: Partial<Sketch>): Promise<void>;
  deleteSketch(id: string): Promise<void>;
  duplicateSketch(id: string): Promise<Sketch | null>;
  saveRecording(r: RecordResult, meta: Partial<Sketch>, attachTo?: string | null): Promise<Sketch>;
  removeAudio(id: string): Promise<void>;

  createSong(title: string): Promise<SongStructure>;
  updateSong(id: string, patch: Partial<SongStructure>): Promise<void>;
  deleteSong(id: string): Promise<void>;

  updateSettings(patch: Partial<Settings>): Promise<void>;

  setWorkspace(patch: Partial<Workspace>, markDirty?: boolean): void;
  newWorkspace(): void;
  loadIntoWorkspace(id: string): void;
  saveWorkspace(asNew?: boolean): Promise<Sketch>;

  supabase(): ReturnType<typeof getSupabase>;
  syncNow(silent?: boolean): Promise<void>;
  scheduleSync(): void;
  sendLoginCode(email: string): Promise<void>;
  verifyLoginCode(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;
}

function defaultWorkspace(settings: Settings): Workspace {
  return {
    sketchId: null,
    title: '',
    key: 0,
    scale: 'major',
    bpm: settings.defaultBpm,
    timeSig: settings.timeSig,
    chords: [],
    melody: [],
    dirty: false,
  };
}

let toastId = 0;
let syncTimer: number | null = null;
let wsTimer: number | null = null;

const sortSketches = (list: Sketch[]) => list.filter((s) => !s.deleted).sort((a, b) => b.createdAt - a.createdAt);
const sortSongs = (list: SongStructure[]) => list.filter((s) => !s.deleted).sort((a, b) => b.updatedAt - a.updatedAt);

export const useApp = create<AppState>((set, get) => {
  const dirtyStatus = (): SyncStatus => (get().authEmail ? 'pending' : 'local');

  async function reload() {
    const [sk, so] = await Promise.all([getAllSketches(), getAllSongs()]);
    set({ sketches: sortSketches(sk), songs: sortSongs(so) });
  }

  async function nextSerial() {
    const all = await getAllSketches();
    const stored = (await kvGet<number>('serial')) ?? 0;
    const n = Math.max(stored, ...all.map((s) => s.serial || 0)) + 1;
    await kvSet('serial', n);
    return n;
  }

  return {
    loaded: false,
    sketches: [],
    songs: [],
    settings: DEFAULT_SETTINGS,
    tab: 'sketches',
    openSketchId: null,
    recorderOpen: false,
    recorderTarget: null,
    toast: null,
    workspace: defaultWorkspace(DEFAULT_SETTINGS),
    authEmail: null,
    sync: { state: 'off', lastSyncAt: null, error: null },

    async init() {
      const settings = { ...DEFAULT_SETTINGS, ...((await kvGet<Settings>('settings')) ?? {}) };
      const ws = (await kvGet<Workspace>('workspace')) ?? defaultWorkspace(settings);
      const lastSyncAt = (await kvGet<number>('lastSyncAt')) ?? null;
      const tab = ((await kvGet<Tab>('tab')) ?? 'sketches') as Tab;
      set({ settings, workspace: ws, tab, sync: { state: 'off', lastSyncAt, error: null } });
      await reload();
      set({ loaded: true });

      // 永続ストレージを要求（iOS で自動削除されにくくする）
      try {
        await navigator.storage?.persist?.();
      } catch {
        /* noop */
      }

      const sb = get().supabase();
      if (sb) {
        const { data } = await sb.auth.getSession();
        set({ authEmail: data.session?.user.email ?? null, sync: { ...get().sync, state: data.session ? 'idle' : 'off' } });
        sb.auth.onAuthStateChange((_ev, session) => {
          const email = session?.user.email ?? null;
          const was = get().authEmail;
          set({ authEmail: email, sync: { ...get().sync, state: email ? (get().sync.state === 'off' ? 'idle' : get().sync.state) : 'off' } });
          if (email && !was) void get().syncNow(true);
        });
        if (data.session) void get().syncNow(true);
      }

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && get().authEmail && get().settings.autoSync) void get().syncNow(true);
      });
      window.addEventListener('online', () => {
        if (get().authEmail && get().settings.autoSync) void get().syncNow(true);
      });
    },

    setTab(t) {
      set({ tab: t });
      void kvSet('tab', t);
    },
    openSketch(id) {
      set({ openSketchId: id });
    },
    setRecorderOpen(v, target = null) {
      set({ recorderOpen: v, recorderTarget: v ? target : null });
    },
    showToast(text, kind = 'info') {
      const id = ++toastId;
      set({ toast: { id, text, kind } });
      setTimeout(() => {
        if (get().toast?.id === id) set({ toast: null });
      }, kind === 'error' ? 5000 : 2600);
    },

    async createSketch(partial) {
      const now = Date.now();
      const s: Sketch = {
        id: uid(),
        title: '',
        createdAt: now,
        updatedAt: now,
        bpm: get().settings.defaultBpm,
        musicalKey: null,
        scale: null,
        timeSig: get().settings.timeSig,
        sectionTag: 'アイデア',
        memo: '',
        status: 'unsorted',
        chordProgression: [],
        melody: [],
        hasAudio: false,
        audioDuration: null,
        audioRev: null,
        remoteAudioRev: null,
        serial: await nextSerial(),
        syncStatus: dirtyStatus(),
        ...partial,
      };
      if (!s.title) s.title = `スケッチ ${String(s.serial).padStart(3, '0')}`;
      await putSketch(s);
      await reload();
      get().scheduleSync();
      return s;
    },

    async updateSketch(id, patch) {
      const cur = get().sketches.find((s) => s.id === id);
      if (!cur) return;
      const next: Sketch = { ...cur, ...patch, updatedAt: Date.now(), syncStatus: dirtyStatus() };
      set({ sketches: sortSketches(get().sketches.map((s) => (s.id === id ? next : s))) });
      await putSketch(next);
      get().scheduleSync();
    },

    async deleteSketch(id) {
      const cur = get().sketches.find((s) => s.id === id);
      if (!cur) return;
      if (cur.syncStatus === 'local' && !get().authEmail) {
        await deleteSketchHard(id);
      } else {
        await putSketch({ ...cur, deleted: true, updatedAt: Date.now(), syncStatus: 'pending' });
        await deleteAudio(id);
      }
      // 曲メモからの参照も外す
      for (const song of get().songs) {
        if (song.sections.some((sec) => sec.sketchIds.includes(id))) {
          await get().updateSong(song.id, {
            sections: song.sections.map((sec) => ({ ...sec, sketchIds: sec.sketchIds.filter((x) => x !== id) })),
          });
        }
      }
      if (get().workspace.sketchId === id) get().setWorkspace({ sketchId: null }, true);
      await reload();
      get().scheduleSync();
    },

    async duplicateSketch(id) {
      const cur = get().sketches.find((s) => s.id === id);
      if (!cur) return null;
      const { id: _id, serial: _serial, syncStatus: _st, createdAt: _c, updatedAt: _u, ...rest } = cur;
      void [_id, _serial, _st, _c, _u];
      return get().createSketch({
        ...rest,
        title: cur.title + ' (コピー)',
        hasAudio: false,
        audioDuration: null,
        audioRev: null,
        remoteAudioRev: null,
      });
    },

    async saveRecording(r, meta, attachTo) {
      const rev = uid();
      const data = await r.wav.arrayBuffer();
      let sketch: Sketch;
      if (attachTo) {
        const cur = get().sketches.find((s) => s.id === attachTo)!;
        await putAudio({ sketchId: attachTo, data, mime: 'audio/wav', rev, peaks: r.peaks });
        await get().updateSketch(attachTo, { ...meta, hasAudio: true, audioDuration: r.duration, audioRev: rev });
        sketch = { ...cur, ...meta, hasAudio: true, audioDuration: r.duration, audioRev: rev };
      } else {
        const id = uid();
        await putAudio({ sketchId: id, data, mime: 'audio/wav', rev, peaks: r.peaks });
        sketch = await get().createSketch({ id, ...meta, hasAudio: true, audioDuration: r.duration, audioRev: rev });
      }
      await clearRecSession(r.session);
      return sketch;
    },

    async removeAudio(id) {
      await deleteAudio(id);
      await get().updateSketch(id, { hasAudio: false, audioDuration: null, audioRev: null });
    },

    async createSong(title) {
      const now = Date.now();
      const song: SongStructure = {
        id: uid(),
        title: title || '新しい曲',
        memo: '',
        bpm: get().settings.defaultBpm,
        musicalKey: null,
        scale: null,
        sections: ['Intro', 'Verse', 'Chorus'].map((name) => ({ id: uid(), name, memo: '', sketchIds: [] })),
        createdAt: now,
        updatedAt: now,
        syncStatus: dirtyStatus(),
      };
      await putSong(song);
      await reload();
      get().scheduleSync();
      return song;
    },

    async updateSong(id, patch) {
      const cur = get().songs.find((s) => s.id === id);
      if (!cur) return;
      const next: SongStructure = { ...cur, ...patch, updatedAt: Date.now(), syncStatus: dirtyStatus() };
      set({ songs: sortSongs(get().songs.map((s) => (s.id === id ? next : s))) });
      await putSong(next);
      get().scheduleSync();
    },

    async deleteSong(id) {
      const cur = get().songs.find((s) => s.id === id);
      if (!cur) return;
      if (cur.syncStatus === 'local' && !get().authEmail) await deleteSongHard(id);
      else await putSong({ ...cur, deleted: true, updatedAt: Date.now(), syncStatus: 'pending' });
      await reload();
      get().scheduleSync();
    },

    async updateSettings(patch) {
      const settings = { ...get().settings, ...patch };
      set({ settings });
      await kvSet('settings', settings);
    },

    setWorkspace(patch, markDirty = true) {
      const workspace = { ...get().workspace, ...patch, dirty: markDirty ? true : get().workspace.dirty };
      set({ workspace });
      if (wsTimer) clearTimeout(wsTimer);
      wsTimer = window.setTimeout(() => void kvSet('workspace', get().workspace), 400);
    },

    newWorkspace() {
      const ws = get().workspace;
      set({ workspace: { ...defaultWorkspace(get().settings), key: ws.key, scale: ws.scale, bpm: ws.bpm } });
      void kvSet('workspace', get().workspace);
    },

    loadIntoWorkspace(id) {
      const s = get().sketches.find((x) => x.id === id);
      if (!s) return;
      const settings = get().settings;
      set({
        workspace: {
          sketchId: s.id,
          title: s.title,
          key: s.musicalKey ?? 0,
          scale: s.scale ?? 'major',
          bpm: s.bpm ?? settings.defaultBpm,
          timeSig: s.timeSig ?? settings.timeSig,
          chords: s.chordProgression,
          melody: s.melody,
          dirty: false,
        },
      });
      void kvSet('workspace', get().workspace);
    },

    async saveWorkspace(asNew = false) {
      const ws = get().workspace;
      const patch: Partial<Sketch> = {
        musicalKey: ws.key,
        scale: ws.scale,
        bpm: ws.bpm,
        timeSig: ws.timeSig,
        chordProgression: ws.chords,
        melody: ws.melody,
      };
      let sketch: Sketch;
      const existing = ws.sketchId ? get().sketches.find((s) => s.id === ws.sketchId) : null;
      if (existing && !asNew) {
        await get().updateSketch(existing.id, { ...patch, title: ws.title || existing.title });
        sketch = get().sketches.find((s) => s.id === existing.id)!;
      } else {
        sketch = await get().createSketch({ ...patch, title: ws.title, sectionTag: 'アイデア' });
      }
      set({ workspace: { ...get().workspace, sketchId: sketch.id, title: sketch.title, dirty: false } });
      await kvSet('workspace', get().workspace);
      return sketch;
    },

    supabase() {
      const s = get().settings;
      return getSupabase(s.supabaseUrl, s.supabaseAnonKey);
    },

    async syncNow(silent = false) {
      const sb = get().supabase();
      if (!sb || !get().authEmail) {
        if (!silent) get().showToast('同期するには設定タブでログインしてください', 'error');
        return;
      }
      if (get().sync.state === 'syncing') return;
      if (!navigator.onLine) {
        set({ sync: { ...get().sync, state: 'error', error: 'オフラインです' } });
        return;
      }
      set({ sync: { ...get().sync, state: 'syncing', error: null } });
      try {
        const rep = await syncAll(sb);
        await reload();
        const err = rep.errors.length ? rep.errors.join('\n') : null;
        set({ sync: { state: err ? 'error' : 'idle', lastSyncAt: Date.now(), error: err } });
        if (err) get().showToast('一部の同期に失敗しました：' + rep.errors[0], 'error');
        else if (!silent) get().showToast(`同期しました（受信 ${rep.pulled} / 送信 ${rep.pushed}）`, 'success');
      } catch (e) {
        set({ sync: { ...get().sync, state: 'error', error: (e as Error).message } });
        if (!silent) get().showToast((e as Error).message, 'error');
      }
    },

    scheduleSync() {
      if (!get().authEmail || !get().settings.autoSync) return;
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = window.setTimeout(() => void get().syncNow(true), 3000);
    },

    async sendLoginCode(email) {
      const sb = get().supabase();
      if (!sb) throw new Error('Supabase の URL とキーを先に保存してください');
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true, emailRedirectTo: location.origin + import.meta.env.BASE_URL },
      });
      if (error) throw new Error(error.message);
    },

    async verifyLoginCode(email, code) {
      const sb = get().supabase();
      if (!sb) throw new Error('Supabase が未設定です');
      const { data, error } = await sb.auth.verifyOtp({ email, token: code.trim(), type: 'email' });
      if (error) throw new Error(error.message);
      set({ authEmail: data.user?.email ?? email, sync: { ...get().sync, state: 'idle' } });
      await get().syncNow(false);
    },

    async signOut() {
      const sb = get().supabase();
      await sb?.auth.signOut();
      set({ authEmail: null, sync: { ...get().sync, state: 'off' } });
    },
  };
});

export type { AppState };

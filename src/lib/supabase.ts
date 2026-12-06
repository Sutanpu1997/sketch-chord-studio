import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;
let clientKey = '';

/** ビルド時の環境変数、または設定画面で入力した値で Supabase に接続 */
export function resolveSupabaseConfig(url: string, key: string) {
  return {
    url: (url || import.meta.env.VITE_SUPABASE_URL || '').trim(),
    key: (key || import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim(),
  };
}

export function getSupabase(url: string, key: string): SupabaseClient | null {
  const cfg = resolveSupabaseConfig(url, key);
  if (!cfg.url || !cfg.key) return null;
  const k = cfg.url + '|' + cfg.key;
  if (client && clientKey === k) return client;
  try {
    client = createClient(cfg.url, cfg.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
    });
    clientKey = k;
    return client;
  } catch {
    return null;
  }
}

export function currentClient() {
  return client;
}

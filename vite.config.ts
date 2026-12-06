import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages では /<リポジトリ名>/ 配下で配信されるため、ビルド時に VITE_BASE で指定する
const base = process.env.VITE_BASE || '/';

export default defineConfig({
  base,
  build: { chunkSizeWarningLimit: 1200 },
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '1.0.0'),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/apple-touch-icon.png', 'icons/favicon.svg'],
      manifest: {
        name: 'Sketch & Chord Studio',
        short_name: 'Sketch&Chord',
        description: '作曲スケッチ：録音・コード進行・メロディを残してWAV/MIDIで書き出し',
        lang: 'ja',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#101216',
        theme_color: '#101216',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: 'index.html',
        // Supabase への通信はキャッシュしない
        navigateFallbackDenylist: [/^\/auth/],
      },
    }),
  ],
});

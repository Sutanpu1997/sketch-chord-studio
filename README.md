# Sketch & Chord Studio

Windows の Fender Studio での作曲を補完する、iPhone 向けの作曲スケッチ PWA です。

**アプリ：https://sutanpu1997.github.io/sketch-chord-studio/**

## できること

- **ワンタップ録音**：どの画面からでも右下の赤ボタンで録音。BPM、カウントイン、メトロノーム、コード進行の伴奏つきで録れます。録音中も数秒ごとに自動保存され、途中でアプリが落ちても次回起動時に復元されます。
- **コード提案**：キーと直前のコードから、次のコード候補を提案します。カテゴリは「おすすめ / 王道・安定 / ムード・テンション / 借用・転調 / 代理・経過」の5つ。タップで試聴、＋で追加できます。定番進行（王道進行・カノン・小室進行・Just the Two of Us など）も入れられます。
- **メロディ打ち込み**：鍵盤をタップしてメロディを入力し、コードと一緒に再生できます。
- **曲メモ**：Intro / Verse / Chorus などのセクションを並べ、スケッチを紐づけます。
- **Fender Studio 向けの書き出し**：WAV（録音）、MIDI（コード / ベース / メロディの3トラック、テンポ・拍子・調号・コード名マーカー付き）、メモ TXT、JSON、ZIP。ファイル名は `007_サビ案_120bpm_Am_Chorus.mid` のような形式です。曲メモからは、全セクションをつなげた MIDI も出力できます。
- **iPhone ⇔ PC 同期**：Supabase（無料枠）経由。メールのコードでログインします。

## セットアップ

[docs/SETUP.md](docs/SETUP.md) を参照してください。

## 開発（Windows / Mac / Linux 共通）

```bash
npm install
npm run dev      # 開発サーバー（同じ Wi-Fi の iPhone から http://PCのIP:5173 で確認可。ただしマイクは HTTPS が必要）
npm test         # 単体テスト
npm run build    # 本番ビルド（dist/）
```

`main` ブランチに push すると、GitHub Actions が自動で GitHub Pages に公開します。

## 構成

- React + TypeScript + Vite、vite-plugin-pwa（オフライン起動）
- Web Audio API（内蔵シンセ、AudioWorklet での PCM 録音、OfflineAudioContext での WAV 書き出し）
- 自前の Standard MIDI File 生成（`src/lib/midi.ts`）
- IndexedDB（`idb`）でローカル保存、Supabase（Postgres + Storage、行レベルセキュリティ）で同期

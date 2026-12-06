# セットアップ手順

所要時間：20分ほど。費用：0円（GitHub と Supabase の無料枠）。

---

## 1. GitHub Pages を有効にする（最初の1回だけ）

1. https://github.com/Sutanpu1997/sketch-chord-studio/settings/pages を開く
2. 「Build and deployment」の **Source** を **GitHub Actions** に変更
3. https://github.com/Sutanpu1997/sketch-chord-studio/actions を開き、「Deploy to GitHub Pages」が失敗していたら、開いて「Re-run all jobs」を押す

数分後、次の URL でアプリが開けます：

**https://sutanpu1997.github.io/sketch-chord-studio/**

> この時点で、録音・コード作成・WAV/MIDI 書き出しはすべて使えます。同期を使う場合だけ、次の 2〜4 に進んでください。

---

## 2. Supabase のプロジェクトを作る（同期用）

1. https://supabase.com にアクセスし、「Start your project」から GitHub アカウント等でサインアップ（カード登録は不要）
2. 「New project」を作成
   - Name：`sketch-chord-studio`（何でも可）
   - Database Password：自動生成のままで OK（このアプリでは使いません）
   - Region：**Northeast Asia (Tokyo)**
3. 作成が終わるまで 1〜2 分待つ

### テーブルと保存場所を作る

1. 左メニューの **SQL Editor** を開く
2. このリポジトリの [`supabase/setup.sql`](../supabase/setup.sql) の中身を全部コピーして貼り付け、**Run**
3. 「Success」と表示されれば OK

### ログイン用メールにコードを入れる

ホーム画面に追加したアプリでは、メールのリンクを開くと Safari 側でログインしてしまうことがあります。確実にアプリ側でログインできるよう、メールに 6 桁のコードを載せます。

1. 左メニュー **Authentication** → **Emails**（または Email Templates）→ **Magic Link** を開く
2. 本文（Message body）を次のように書き換えて保存

```html
<h2>Sketch & Chord Studio ログイン</h2>
<p>ログインコード：<strong>{{ .Token }}</strong></p>
<p>または <a href="{{ .ConfirmationURL }}">こちらのリンク</a> からログイン</p>
```

### リダイレクト先を設定する

1. **Authentication** → **URL Configuration**
2. **Site URL** に `https://sutanpu1997.github.io/sketch-chord-studio/` を入力して保存
3. **Redirect URLs** にも同じ URL を追加

---

## 3. アプリに接続先を入れる

Supabase の **Project Settings → API Keys**（または Data API）で、次の 2 つを確認します。

- **Project URL**（`https://xxxx.supabase.co`）
- **Publishable key**（`sb_publishable_...`）。古い画面では **anon public** key（`eyJ...`）

どちらかの方法で設定します。

**方法A：各端末で入力する（簡単）**
アプリの「設定・同期」タブで、上の 2 つを入力して保存します。iPhone と PC の両方で行ってください。

**方法B：ビルドに埋め込む（入力不要になる）**
GitHub の Settings → Secrets and variables → Actions → **Variables** タブで、次の 2 つを追加します。

- `SUPABASE_URL` = Project URL
- `SUPABASE_ANON_KEY` = Publishable key

追加したら、Actions タブで「Deploy to GitHub Pages」を **Run workflow** してください。
（Publishable/anon key は公開しても問題ない鍵です。データは「本人しか読めない」ルールで守られています。）

---

## 4. ログインして同期

1. iPhone の Safari でアプリを開く → 共有ボタン → **ホーム画面に追加**
2. ホーム画面のアプリを開き、「設定・同期」でメールアドレスを入力 → **コード送信**
3. 届いたメールのコードを入力 → **ログイン**
4. PC のブラウザでも同じ URL を開き、**同じメールアドレス**でログイン

これで、iPhone で保存したスケッチが PC の一覧に出てきて、そのまま WAV / MIDI / メモをダウンロードできます。

---

## 注意点

- **Supabase の無料プロジェクトは、7日間アクセスがないと一時停止します。** 停止したら Supabase のダッシュボードを開き「Restore」を押すと再開します（データは残ります）。停止中も、アプリは端末内のデータで普通に使えます。
- 無料枠の保存容量は **1GB** です。録音はモノラル WAV で 1 分あたり約 5.8MB なので、合計 170 分ほど保存できます。
- 1 回の録音は約 8 分まで同期できます（それより長い録音は端末内に保存されますが、同期でエラーになります）。
- Supabase の標準メール送信は 1 時間に数通までに制限されています。コードが届かないときは少し待ってから再送してください。
- iPhone では、ホーム画面のアプリと Safari のデータは別々に保存されます。普段使いはホーム画面のアプリにそろえてください。

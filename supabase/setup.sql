-- Sketch & Chord Studio 用の Supabase 設定
-- Supabase ダッシュボード > SQL Editor に全文を貼り付けて「Run」してください。
-- 何度実行しても問題ありません。

-- スケッチ
create table if not exists public.sketches (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  data jsonb not null,
  audio_rev text,
  deleted boolean not null default false,
  updated_at timestamptz not null
);

-- 曲メモ
create table if not exists public.songs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null
);

alter table public.sketches enable row level security;
alter table public.songs enable row level security;

-- 本人のデータだけ読み書きできる
drop policy if exists "own sketches" on public.sketches;
create policy "own sketches" on public.sketches
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own songs" on public.songs;
create policy "own songs" on public.songs
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 録音ファイル用の非公開バケット（1ファイル 50MB まで = モノラル約8分）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('audio', 'audio', false, 52428800, array['audio/wav'])
on conflict (id) do nothing;

-- 自分のフォルダ（ユーザーID）の中だけ読み書きできる
drop policy if exists "audio select own" on storage.objects;
create policy "audio select own" on storage.objects for select to authenticated
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "audio insert own" on storage.objects;
create policy "audio insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "audio update own" on storage.objects;
create policy "audio update own" on storage.objects for update to authenticated
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "audio delete own" on storage.objects;
create policy "audio delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);

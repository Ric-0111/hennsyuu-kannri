-- ============================================================
-- 【C】画像添付用の保存場所を作るSQL（追加のみ・1回だけ実行）
--
-- ・「eb-images」という名前の【非公開】の保存場所（バケット）を新しく作ります。
-- ・各ユーザーは、自分のフォルダ（ユーザーIDの名前のフォルダ）の中だけ
--   読み書きできます。他の人の画像は見えません。
-- ・既存のバケットやファイルには一切触れません。
-- ・画像を使わないなら、このSQLは実行しなくても大丈夫です（その他の機能は動きます）。
-- ・エラーが出たら全体が取り消されるので、そのまま私に画面を見せてください。
-- ============================================================

begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('eb-images', 'eb-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

-- 見る
create policy eb_images_select on storage.objects
  for select to authenticated
  using (bucket_id = 'eb-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- アップロードする
create policy eb_images_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'eb-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 削除する
create policy eb_images_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'eb-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;

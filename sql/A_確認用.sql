-- ============================================================
-- 【A】事前確認用SQL（読み取り専用・データは一切変更されません）
-- Supabase の「SQL Editor」に貼り付けて「Run」を押してください。
-- ============================================================

-- 1) 既存のテーブル一覧（public スキーマ）
--    → 自分の既存アプリのテーブル名が並びます。内容を控えておいてください。
select table_name
from information_schema.tables
where table_schema = 'public'
order by table_name;

-- 2) 「eb_」で始まる名前が既に使われていないか確認
--    → 結果が 0 行ならOK（名前の衝突なし）。1行以上あれば中止して教えてください。
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name like 'eb\_%';

-- 3) 既存の関数名に衝突がないか確認
--    → 結果が 0 行ならOK。
select routine_name
from information_schema.routines
where routine_schema = 'public'
  and routine_name like 'eb\_%';

-- 4) Postgres のバージョン（参考）
select version();

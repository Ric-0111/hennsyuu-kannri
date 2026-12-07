-- ============================================================
-- 【B】編集者・出版社帳 専用テーブル作成SQL（追加のみ）
--
-- ・既存のテーブル／データには一切触れません（create だけ。drop / alter / delete なし）
-- ・全体を begin 〜 commit で囲んでいるため、途中でエラーが出ると
--   「すべて取り消されて何も変わらない」状態になります。
-- ・先に【A】確認用SQLを実行し、eb_ の衝突がないことを確認してから実行してください。
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 共通：更新日時を自動で書き換える関数（eb_ 専用）
-- ------------------------------------------------------------
create function eb_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ------------------------------------------------------------
-- 1) 出版社
-- ------------------------------------------------------------
create table eb_publishers (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null check (char_length(btrim(name)) > 0),
  rating     smallint check (rating between 1 and 5),   -- null = 未評価
  url        text,
  memo       text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)                                  -- 他テーブルが「同じ持ち主」か確認するため
);

-- ------------------------------------------------------------
-- 2) 編集者
-- ------------------------------------------------------------
create table eb_editors (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name         text not null check (char_length(btrim(name)) > 0),
  publisher_id uuid references eb_publishers(id) on delete set null,  -- 出版社を消しても編集者は残る
  contact      text,
  email        text,
  urls         text,       -- SNS・関連URL（改行区切りで複数OK）
  rating       smallint check (rating between 1 and 5),
  memo         text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, user_id)
);

-- ------------------------------------------------------------
-- 3) やり取り履歴
-- ------------------------------------------------------------
create table eb_interactions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  editor_id     uuid not null,
  interacted_on date not null default current_date,
  body          text not null default '',
  image_path    text,      -- 画像添付用（STEP 3 で使用。今は空でOK）
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- 他人の編集者に履歴をぶら下げられないよう「同じ持ち主」で結合
  foreign key (editor_id, user_id) references eb_editors(id, user_id) on delete cascade
);

-- ------------------------------------------------------------
-- 4) タグ
-- ------------------------------------------------------------
create table eb_tags (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null check (char_length(btrim(name)) > 0),
  created_at timestamptz not null default now(),
  unique (user_id, name),   -- 同じ名前のタグを重複して作れない
  unique (id, user_id)
);

-- ------------------------------------------------------------
-- 5) 編集者 × タグ
-- ------------------------------------------------------------
create table eb_editor_tags (
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  editor_id uuid not null,
  tag_id    uuid not null,
  primary key (editor_id, tag_id),
  foreign key (editor_id, user_id) references eb_editors(id, user_id) on delete cascade,
  foreign key (tag_id,    user_id) references eb_tags(id,    user_id) on delete cascade
);

-- ------------------------------------------------------------
-- 6) 出版社 × タグ
-- ------------------------------------------------------------
create table eb_publisher_tags (
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  publisher_id uuid not null,
  tag_id       uuid not null,
  primary key (publisher_id, tag_id),
  foreign key (publisher_id, user_id) references eb_publishers(id, user_id) on delete cascade,
  foreign key (tag_id,       user_id) references eb_tags(id,       user_id) on delete cascade
);

-- ------------------------------------------------------------
-- 更新日時の自動更新トリガー
-- ------------------------------------------------------------
create trigger eb_publishers_updated   before update on eb_publishers   for each row execute function eb_set_updated_at();
create trigger eb_editors_updated      before update on eb_editors      for each row execute function eb_set_updated_at();
create trigger eb_interactions_updated before update on eb_interactions for each row execute function eb_set_updated_at();

-- ------------------------------------------------------------
-- 検索・一覧を速くするための索引（インデックス）
-- ------------------------------------------------------------
create index eb_publishers_user_idx     on eb_publishers(user_id);
create index eb_editors_user_idx        on eb_editors(user_id);
create index eb_editors_publisher_idx   on eb_editors(publisher_id);
create index eb_interactions_editor_idx on eb_interactions(editor_id, interacted_on desc);
create index eb_interactions_user_idx   on eb_interactions(user_id);
create index eb_tags_user_idx           on eb_tags(user_id);
create index eb_editor_tags_tag_idx     on eb_editor_tags(tag_id);
create index eb_publisher_tags_tag_idx  on eb_publisher_tags(tag_id);

-- ============================================================
-- RLS（行レベルセキュリティ）：本人のデータだけ読み書きできる設定
-- ============================================================
alter table eb_publishers     enable row level security;
alter table eb_editors        enable row level security;
alter table eb_interactions   enable row level security;
alter table eb_tags           enable row level security;
alter table eb_editor_tags    enable row level security;
alter table eb_publisher_tags enable row level security;

-- 未ログイン（anon）には一切アクセスさせない
revoke all on eb_publishers, eb_editors, eb_interactions, eb_tags,
              eb_editor_tags, eb_publisher_tags from anon;

-- 出版社
create policy eb_publishers_own on eb_publishers
  for all to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 編集者（紐付ける出版社も「自分のもの」に限定）
create policy eb_editors_own on eb_editors
  for all to authenticated
  using      (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      publisher_id is null
      or exists (
        select 1 from eb_publishers p
        where p.id = publisher_id and p.user_id = (select auth.uid())
      )
    )
  );

-- やり取り履歴
create policy eb_interactions_own on eb_interactions
  for all to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- タグ
create policy eb_tags_own on eb_tags
  for all to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 編集者×タグ
create policy eb_editor_tags_own on eb_editor_tags
  for all to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 出版社×タグ
create policy eb_publisher_tags_own on eb_publisher_tags
  for all to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

commit;

-- ============================================================
-- 実行後の確認（任意）：6つのテーブルすべてで rowsecurity が true ならOK
-- select tablename, rowsecurity from pg_tables
-- where schemaname = 'public' and tablename like 'eb\_%' order by 1;
-- ============================================================

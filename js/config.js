// ============================================================
// 設定ファイル：書き換えるのは、このファイルだけです。
//
// Supabase の管理画面 → Project Settings → API（または Connect）で
//   ・Project URL
//   ・anon public キー（新しい表示では publishable キー）
// を見つけて、下の2か所に貼り付けてください。
//
// ★絶対に貼ってはいけないもの：service_role キー（secret キー）
//   → これは「何でもできる鍵」なので、公開されるこのファイルには置きません。
//   anon / publishable キーは、公開前提の鍵なので置いて大丈夫です
//   （データの安全は RLS が守ります）。
// ============================================================
window.EB_CONFIG = {
  SUPABASE_URL: 'https://bvvnqwozovhgpelcthrq.supabase.co/',
  SUPABASE_ANON_KEY: 'sb_publishable_2m2JQfic7On3W7niEARpIg_sved24RQ'
};

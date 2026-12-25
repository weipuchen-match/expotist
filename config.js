// ─────────────────────────────────────────────────────────────
// expotist 部署設定（選填）
// 填入你的 Supabase 專案資訊後推上 GitHub Pages，
// 所有裝置打開網址、用同一個 Email 登入即可自動同步。
// anon / publishable key 本來就是公開金鑰，資料安全由資料庫 RLS 保護，可以放在這裡。
// 留空也沒關係：可以在 App「設定 → 雲端同步」裡個別填寫。
// ─────────────────────────────────────────────────────────────
window.EXPOTIST_CONFIG = {
  supabaseUrl: '',      // 例：https://abcdefghijklmn.supabase.co
  supabaseAnonKey: '',  // 例：eyJhbGciOi...  或  sb_publishable_...
  googleClientId: '',   // 選填：匯出到 Google Drive / Sheets 用（例：123456-xxx.apps.googleusercontent.com）
};

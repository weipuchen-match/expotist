// ─────────────────────────────────────────────────────────────
// expotist 部署設定（選填）
// 填入你的 Supabase 專案資訊後推上 GitHub Pages，
// 所有裝置打開網址、用同一個 Email 登入即可自動同步。
// anon / publishable key 本來就是公開金鑰，資料安全由資料庫 RLS 保護，可以放在這裡。
//
// ⚠️ 絕對不要把 Gemini API Key、Supabase service_role/secret key 或 Google Client Secret 寫在這裡！
//    Gemini API Key 請透過 Supabase Secrets 交給 gemini-proxy Edge Function 保管（見 SECURITY_SETUP.md）。
// ─────────────────────────────────────────────────────────────
window.EXPOTIST_CONFIG = {
  supabaseUrl: '',      // 例：https://abcdefghijklmn.supabase.co
  supabaseAnonKey: '',  // 例：eyJhbGciOi...  或  sb_publishable_...
  googleClientId: '',   // 選填：匯出到 Google Drive / Sheets 用（例：123456-xxx.apps.googleusercontent.com）
  useProxy: true,       // 預設 true：登入 Supabase 後自動走伺服器代理，瀏覽器不存任何 API Key
};

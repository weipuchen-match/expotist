# expotist 最高等級安全架構設定（Zero-Key Proxy）

目標：**讓瀏覽器與 GitHub 完全不保存任何 Gemini API Key**。

```
瀏覽器 / 手機 PWA（僅持有登入 JWT）
   │  Authorization: Bearer <Supabase JWT>
   ▼
Supabase Edge Function：gemini-proxy
   ├─ 驗證 JWT（未登入 → 401）
   ├─ 嚴格 CORS 來源白名單（ALLOWED_ORIGINS）
   ├─ 模型白名單、檔案 MIME 與大小上限（8 MB）
   ├─ 原子性每日額度控管（public.api_usage，僅 service_role 可寫）
   └─ 使用加密環境變數 GEMINI_API_KEY 代為呼叫 Gemini
```

---

## 步驟 1：更新資料庫（啟用最小權限與額度控管）
打開 Supabase 後台 → **SQL Editor → `+` 新分頁**，完整貼上專案中的 [supabase-setup.sql](supabase-setup.sql) 並按 **Run**。

此 SQL 會確保：
- `public.records` 撤銷未登入 `anon` 權限，只允許已登入 `authenticated` 存取自己的資料列（RLS）。
- 建立 `public.api_usage` 與 `consume_ai_quota` 函式，**撤銷所有前端角色存取權**，僅伺服器端 `service_role` 可呼叫。

---

## 步驟 2：部署 `gemini-proxy` Edge Function
在專案根目錄（`cardlink/`）執行（需先安裝 [Supabase CLI](https://supabase.com/docs/guides/cli)）：

```powershell
# 1. 登入並連結專案（把 <PROJECT_REF> 換成你網址裡的專案 ID）
supabase login
supabase link --project-ref <PROJECT_REF>

# 2. 設定伺服器端加密機密（請換成你的真實值）
# ⚠️ 強烈建議先去 Google AI Studio 重新產生一組全新 API Key，作廢舊的瀏覽器 Key！
supabase secrets set GEMINI_API_KEY="AIza你的全新金鑰"
supabase secrets set ALLOWED_ORIGINS="https://你的帳號.github.io,http://localhost:8080"
supabase secrets set DAILY_LIMIT="120"

# 3. 部署 Edge Function
supabase functions deploy gemini-proxy
```

> **不想裝 CLI？** 也可直接到 Supabase 後台：
> 1. **Edge Functions → Deploy a new function → Via Editor**，名稱填 `gemini-proxy`，貼上 `supabase/functions/gemini-proxy/index.ts` 全部內容並部署。
> 2. **Edge Functions → Secrets**，新增三個機密：`GEMINI_API_KEY`、`ALLOWED_ORIGINS`、`DAILY_LIMIT`。

---

## 步驟 3：更新前端並徹底清除瀏覽器中的舊 Key
1. 確認 [config.js](config.js) 中 `useProxy: true`（預設已是 `true`）。
2. 將專案推上 GitHub Pages（已包含 `.gitignore`，可避免誤傳 `.env` 或備份 `.json`）。
3. 打開手機與電腦上的 **expotist v7.0**，登入 Supabase 後：
   - App 會自動切換為 **「零金鑰安全代理模式」**（瀏覽器不送、不存任何 API Key）。
   - 到 **設定 → AI 設定**，如果偵測到瀏覽器裡還留有舊金鑰，按 **「立即清除瀏覽器中的舊 API Key」**。
4. 最後一步：**回到 [Google AI Studio](https://aistudio.google.com/apikey) 把以前填在瀏覽器裡的舊 API Key 刪除/作廢**，並確認新 Key 有設定每月消費上限（Billing Budget Alert）。

---

## 安全檢查清單
- [x] `GEMINI_API_KEY` 只存在 Supabase Secrets，不在前端、不在 `localStorage`、不在 GitHub。
- [x] Edge Function 強制驗證 JWT，並以 CORS 白名單阻擋不明網域。
- [x] 伺服器端強制限制模型白名單、MIME 類型、請求大小（8 MB）與 `maxOutputTokens`（4096）。
- [x] 每位使用者每日額度由資料庫原子函式 `consume_ai_quota` 控管，前端無法竄改。
- [x] 前端加入嚴格 Content Security Policy（`script-src` 禁用 `'unsafe-inline'`）、`referrer: no-referrer` 與外部連結 `https://` / `http://` 驗證。
- [x] 不記錄 prompt、名片圖片、語音內容或金鑰。
- [ ] **請定期輪換（Rotate）** `GEMINI_API_KEY` 並在 Google Cloud 帳單設定預算警報。
- [ ] **公開販售前建議再補強**：開啟 Supabase 密碼強度與 MFA（2FA）、加上 Cloudflare Turnstile 防機器人註冊、以及將 `googleClientId` 限縮在正式網域。

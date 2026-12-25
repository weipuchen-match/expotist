# expotist 雲端同步設定（約 5 分鐘）

未啟用同步時，資料只存在**各自裝置的瀏覽器**裡，所以手機拍的名片不會出現在電腦上。
以下步驟會建立一個**免費的 Supabase 雲端資料庫**（PostgreSQL + 檔案儲存），手機和電腦用同一個 Email 登入後就會自動同步。

## 1. 建立 Supabase 專案
1. 到 https://supabase.com 註冊（可用 GitHub 帳號登入）。
2. 點 **New project**。Region 建議選 **Northeast Asia (Tokyo)** 或 **Southeast Asia (Singapore)**，資料庫密碼請自行保存。
3. 等待約 1–2 分鐘，專案建立完成。

## 2. 建立資料表與照片空間
1. 左側選單 → **SQL Editor** → **New query**。
2. 打開專案裡的 `supabase-setup.sql`，複製全部內容貼上，按 **Run**。
3. 看到 `Success. No rows returned` 就完成了。

## 3. 設定登入方式（Email 驗證碼）
1. 左側 **Authentication** → **URL Configuration**：
   - **Site URL**：填你的 GitHub Pages 網址，例如 `https://xxx-chen-match.github.io/cardlink/`
   - **Redirect URLs**：加入同一個網址（本機測試再加 `http://localhost:8080/`）
2. **Authentication** → **Emails**（或 Email Templates）→ **Magic Link**，在內容裡加入一行驗證碼：
   ```html
   <h2>expotist 登入驗證碼：{{ .Token }}</h2>
   ```
   > 手機在 LINE 或 Gmail 裡點連結時，常會開在 App 內建的瀏覽器，跟你平常用的瀏覽器不同，登入狀態不會共用。**直接在 expotist 輸入 6 位數驗證碼最穩定。**

## 4. 取得連線資訊
左側 **Project Settings** → **API**（或 **API Keys**），複製以下兩項：
- **Project URL**：`https://xxxxxxxx.supabase.co`
- **anon public key**（新版顯示為 **publishable key**，以 `sb_publishable_` 開頭）

> ⚠️ 請**不要**使用 `service_role` / `secret` key。anon / publishable key 本來就可以公開，資料安全由資料庫的 RLS 規則保護：每個人只能讀寫自己的資料。

## 5. 填入 App（二選一）
**A. 推薦：寫進 `config.js` 再部署**（之後所有裝置只要登入即可）
```js
window.EXPOTIST_CONFIG = {
  supabaseUrl: 'https://xxxxxxxx.supabase.co',
  supabaseAnonKey: 'sb_publishable_xxx 或 eyJhbGciOi...',
};
```
推上 GitHub 後，等 1–2 分鐘讓 GitHub Pages 更新。

**B. 在 App 內設定**：「設定 → ☁️ 雲端同步」填入 URL 和 Key，然後按「儲存並連線」。
登入後按「📲 複製手機設定連結」，把連結用 LINE 傳給自己，在手機的 **Safari / Chrome** 開啟，就會自動套用設定。

## 6. 登入與同步
1. 電腦：設定 → 雲端同步 → 輸入 Email → **寄送登入信** → 輸入信中的驗證碼。
2. 手機：同樣用**同一個 Email** 登入。
3. 完成後，兩邊原有的本機資料都會上傳並合併。之後會在以下時機自動同步：
   - 儲存或修改資料後約 2 秒
   - 切回 App 時
   - 恢復網路時
   - 每 45 秒一次

   也可以隨時按「🔄 立即同步」。頂欄的 ☁️ 表示已同步，🔄 表示同步中，⚠️ 表示同步失敗。

## 常見問題
| 狀況 | 解法 |
|---|---|
| 收不到登入信 | Supabase 內建寄信服務每小時只能寄少量信件，請稍等後再試，並檢查垃圾郵件匣。正式使用時建議在 Authentication → SMTP 設定自己的寄信服務。 |
| `relation "records" does not exist` | 第 2 步的 SQL 還沒執行成功。 |
| `new row violates row-level security` | 還沒登入，或 SQL 中的 policy 沒有建立。 |
| 照片沒出現 | 拍照的那台裝置需要連上網路，照片上傳完成後，另一台裝置才會下載。 |
| 免費專案暫停 | Supabase 免費專案超過 7 天沒有使用會自動暫停，到後台按 Restore 即可恢復，資料不會遺失。 |
| 手機畫面還是舊版 | 確認所有檔案都已推上 GitHub；在 LINE 裡點右上角「⋯ → 以預設瀏覽器開啟」，然後重新整理兩次。 |

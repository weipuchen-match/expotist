# expotist 匯出到 Google Drive / Google Sheets 設定（約 5 分鐘）

此功能會把聯絡人、交流紀錄與待辦匯出成一份 **Google 試算表**（三個分頁），並把所有名片照片、錄音與完整備份存到你自己的 **Google Drive**（`expotist/` 資料夾）。
權限只使用 `drive.file`：**本 App 只能讀寫自己建立的檔案，完全看不到你 Drive 裡的其他資料。**

## 1. 建立 Google Cloud 專案並啟用 API
1. 前往 https://console.cloud.google.com/ ，左上角建立一個新專案（例：`expotist`）。
2. 左側選單 → **API 和服務** → **程式庫（Library）**，分別搜尋並點「**啟用**」以下兩個 API：
   - **Google Drive API**
   - **Google Sheets API**

## 2. 設定 OAuth 同意畫面
1. 左側 **Google Auth Platform（或 OAuth 同意畫面）**：
   - 應用程式名稱：`expotist`
   - 使用者類型：**外部（External）**
   - 支援電子郵件 / 開發人員聯絡資訊：填你自己的 Gmail
2. 在 **對象（Audience）→ 測試使用者（Test users）** 中，按 **Add Users**，把你自己的 Gmail 加進去（不需送審核，自己就能用）。

## 3. 建立 OAuth 用戶端 ID（Client ID）
1. 左側 **用戶端（Clients）→ 建立用戶端（Create Client）**，類型選 **網頁應用程式（Web application）**。
2. 在 **已授權的 JavaScript 來源（Authorized JavaScript origins）** 加入你的網址（不要加結尾斜線）：
   - 你的 GitHub Pages 網址，例如 `https://xxx-chen-match.github.io`
   - 若要在本機測試，再加 `http://localhost:8080`
3. 按「建立」，複製產生的 **用戶端 ID**（格式像 `1234567890-xxxxx.apps.googleusercontent.com`）。

> 只需複製 **Client ID**，不需要 Client Secret。

## 4. 填入 App（二選一）
- **方式 A（推薦）**：貼進 `config.js` 的 `googleClientId`，推上 GitHub Pages，所有裝置都能直接用。
- **方式 B**：直接到 App「設定 → 📊 匯出到 Google Drive / Sheets」貼上 Client ID（登入 Supabase 同步後也會自動同步到其他裝置）。

## 5. 開始匯出
按 **「🚀 一鍵匯出（Sheets + Drive）」**，跳出 Google 授權視窗時點「繼續」（因為沒送審核，Google 會顯示未驗證警告，點「進階 → 前往 expotist」即可）：
- **Google Drive**：建立 `expotist/` 資料夾，裡面有 `名片照片與錄音/`（已上傳過的照片不會重複傳）與 `expotist-backup.json`。
- **Google Sheets**：建立 `expotist 人脈資料庫`，包含 **聯絡人**（含照片連結）、**交流紀錄**、**待辦事項** 三個分頁。之後每次再按都會直接更新同一份試算表。

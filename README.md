# CardLink · 展会名片扫描 + 人脉追踪（Web App 原型）

纯前端、零依赖、可离线的 PWA。数据存在浏览器本机（IndexedDB），AI 处理使用 Google Gemini API（可选）。

## 功能
| 页面 | 功能 |
|---|---|
| 📷 采集 | 拍名片正反面 + 人/摊位照片、语音备忘（录音 + 即时转文字）、热度与关系标签，一键保存后直接扫下一位 |
| 👥 联系人 | 全文搜索（含对话内容）、按热度/展会筛选；详情页包含记忆提示、联系方式、待办、交流时间线、录音回放 |
| ✅ 跟进 | 今日复盘、逾期/今天/接下来的待办、高潜力但“正在冷却”的关系 |
| 📊 分析 | KPI、各展会/行业/热度分布、高频需求、供需配对（可牵线），以及用自然语言提问的 AI 人脉问答 |
| ⚙️ 设置 | Gemini API Key、我的背景、导出 CSV / 完整备份 / 导入、示例数据 |

AI 会自动完成以下工作：识别名片字段、整理对话摘要、提取需求与可提供的资源、把承诺事项变成带日期的待办、生成记忆提示语，并合并重复出现的同一个人。它也能根据聊过的内容生成个性化的跟进邮件或微信消息。

## 本地运行
```powershell
cd C:\Users\user\.gemini\antigravity\scratch\cardlink
node serve.js
# 打开 http://localhost:8080
```
首次使用时：先到「设置」点「加载示例数据」看效果，再填写 Gemini API Key（https://aistudio.google.com/apikey）。

## 在手机上使用（展会现场）
手机浏览器只有在 **HTTPS** 下才能使用麦克风和离线功能。把整个文件夹部署到任意静态托管服务即可：
- Netlify Drop（把文件夹拖进 https://app.netlify.com/drop）
- GitHub Pages / Cloudflare Pages / Vercel

打开网址后选择「添加到主屏幕」，就能像 App 一样全屏使用；展馆断网时也能继续采集，恢复网络后 AI 会自动补处理。

## 文件
- `index.html` / `styles.css` / `app.js`：应用本体
- `sw.js` / `manifest.webmanifest` / `icon.svg`：PWA 离线与安装
- `serve.js`：零依赖本地服务器

## 原型限制与下一步
- API Key 保存在浏览器端，只适合个人使用；团队版需要加后端代理来保管 Key。
- 目前没有云同步，换手机需要先导出备份再导入；下一步可以接 Supabase 或 Firebase。
- 可扩展：CRM 同步（HubSpot / Salesforce）、展会胸牌 QR 扫描、团队共享人脉、日历集成。

## 手機 ⇄ 電腦雲端同步
請依 SYNC_SETUP.md 連接免費的 Supabase（約 5 分鐘）。未設定時，資料只存在各裝置的瀏覽器中。

每次更新部署時，把 index.html 和 sw.js 裡的 ?v=3 版本號加 1，手機才會載入新版。

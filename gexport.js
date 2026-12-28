'use strict';
/* =========================================================
 * expotist → Google Drive / Google Sheets 匯出
 * - 權限只用 drive.file：只能存取本 App 自己建立的檔案
 * - Drive：expotist/ 資料夾
 *     ├─ 名片照片與錄音/   （每個檔案以 appProperties.mid 對應，不會重複上傳）
 *     └─ expotist-backup.json（每次覆寫為最新）
 * - Sheets：「expotist 人脈資料庫」三個分頁：聯絡人 / 交流紀錄 / 待辦（每次覆寫為最新）
 * ========================================================= */
const GExport = (() => {
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const DRIVE = 'https://www.googleapis.com/drive/v3/files';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
  const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
  let token = null, tokenExp = 0, tokenClient = null, gisLoading = null, busy = false;

  const clientId = () => String(settings.googleClientId || (window.EXPOTIST_CONFIG || {}).googleClientId || '').trim();
  const enc = encodeURIComponent;
  const clean = s => String(s || '').replace(/[\\/:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
  const ext = type => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' }[String(type).split(';')[0]] || 'bin');
  const J = a => (a || []).filter(Boolean).join(', ');

  /* ---------- Google 登入（Google Identity Services） ---------- */
  function loadGIS() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    if (gisLoading) return gisLoading;
    gisLoading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = window.EXPOTIST_GIS_URL || 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => res();
      s.onerror = () => { gisLoading = null; rej(new Error(t('gx.loadFail'))); };
      document.head.appendChild(s);
    });
    return gisLoading;
  }
  function initClient() {
    if (tokenClient || !clientId() || !(window.google && google.accounts && google.accounts.oauth2)) return;
    tokenClient = google.accounts.oauth2.initTokenClient({ client_id: clientId(), scope: SCOPE, callback: () => {} });
  }
  // 預先載入：iPhone 必須在「使用者點擊的當下」開授權視窗，所以元件要先準備好
  function preload() { if (clientId()) loadGIS().then(initClient).catch(() => {}); }

  function getToken() {
    if (token && Date.now() < tokenExp - 60000) return Promise.resolve(token);
    initClient();
    if (!tokenClient) return loadGIS().then(() => { initClient(); if (!tokenClient) throw new Error(t('gx.loadFail')); return requestToken(); });
    return requestToken();
  }
  function requestToken() {
    return new Promise((res, rej) => {
      tokenClient.callback = r => {
        if (r.error) return rej(new Error(r.error_description || r.error));
        token = r.access_token; tokenExp = Date.now() + (Number(r.expires_in) || 3600) * 1000; res(token);
      };
      tokenClient.error_callback = e => rej(new Error((e && (e.message || e.type)) || 'popup_closed'));
      tokenClient.requestAccessToken({ prompt: '' });
    });
  }

  async function api(url, opt = {}) {
    const headers = Object.assign({ Authorization: 'Bearer ' + token }, opt.body && typeof opt.body === 'string' ? { 'Content-Type': 'application/json' } : {}, opt.headers || {});
    const r = await fetch(url, Object.assign({}, opt, { headers }));
    if (r.status === 401) { token = null; throw new Error(t('gx.expired')); }
    if (!r.ok) throw new Error(`Google ${r.status}: ${(await r.text()).slice(0, 220)}`);
    return r.status === 204 ? null : r.json();
  }

  /* ---------- Google Drive ---------- */
  async function findOne(query) {
    const d = await api(`${DRIVE}?q=${enc(query + ' and trashed=false')}&fields=files(id,name,webViewLink)&pageSize=1`);
    return (d.files || [])[0] || null;
  }
  async function ensureFolder(key, name, parent) {
    const f = await findOne(`appProperties has { key='expotist' and value='${key}' } and mimeType='application/vnd.google-apps.folder'`);
    if (f) return f;
    const meta = { name, mimeType: 'application/vnd.google-apps.folder', appProperties: { expotist: key } };
    if (parent) meta.parents = [parent];
    return api(`${DRIVE}?fields=id,name,webViewLink`, { method: 'POST', body: JSON.stringify(meta) });
  }
  async function listChildren(folderId) {
    const out = []; let page = '';
    do {
      const d = await api(`${DRIVE}?q=${enc(`'${folderId}' in parents and trashed=false`)}&fields=nextPageToken,files(id,webViewLink,appProperties)&pageSize=1000${page ? '&pageToken=' + enc(page) : ''}`);
      out.push(...(d.files || [])); page = d.nextPageToken;
    } while (page);
    return out;
  }
  function uploadFile(meta, blob, existingId) {
    const boundary = 'expotist' + Math.random().toString(36).slice(2);
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`,
      blob, `\r\n--${boundary}--`]);
    const url = existingId ? `${UPLOAD}/${existingId}?uploadType=multipart&fields=id,webViewLink` : `${UPLOAD}?uploadType=multipart&fields=id,webViewLink`;
    return api(url, { method: existingId ? 'PATCH' : 'POST', body, headers: { 'Content-Type': `multipart/related; boundary=${boundary}` } });
  }
  async function blobOf(id) {
    const m = await DB.get('media', id);
    if (m && m.blob) return m.blob;
    return Sync.download(id); // 這台裝置沒有 → 從 Supabase 取
  }
  function mediaItems() {
    const items = [];
    for (const c of S.contacts) {
      const base = [localDate(c.createdAt), c.name || displayName(c), c.company].filter(Boolean).join('_');
      c.cardImages.forEach((id, i) => items.push({ id, name: `${base}_${i === 0 ? t('cap.front') : i === 1 ? t('cap.back') : t('cap.front') + (i + 1)}` }));
      if (c.facePhoto) items.push({ id: c.facePhoto, name: `${base}_${t('cap.face')}` });
      c.interactions.forEach((ix, j) => { if (ix.audioId) items.push({ id: ix.audioId, name: `${base}_${t('gx.audio')}${j + 1}` }); });
    }
    return items;
  }
  async function existingLinks() {
    const root = await findOne(`appProperties has { key='expotist' and value='photos' } and mimeType='application/vnd.google-apps.folder'`);
    if (!root) return new Map();
    return new Map((await listChildren(root.id)).filter(f => f.appProperties && f.appProperties.mid).map(f => [f.appProperties.mid, f.webViewLink]));
  }
  async function exportDrive(progress) {
    const root = await ensureFolder('root', 'expotist');
    const photos = await ensureFolder('photos', t('gx.photosFolder'), root.id);
    const existing = await listChildren(photos.id);
    const links = new Map(existing.filter(f => f.appProperties && f.appProperties.mid).map(f => [f.appProperties.mid, f.webViewLink]));
    const todo = mediaItems().filter(m => !links.has(m.id));
    let i = 0;
    for (const m of todo) {
      progress(t('gx.uploading', { i: ++i, n: todo.length }));
      const blob = await blobOf(m.id);
      if (!blob) continue;
      const f = await uploadFile({ name: `${clean(m.name)}.${ext(blob.type)}`, parents: [photos.id], appProperties: { mid: m.id } }, blob);
      links.set(m.id, f.webViewLink);
    }
    progress(t('gx.backingUp'));
    const json = new Blob([JSON.stringify({ app: 'expotist', version: 1, exportedAt: new Date().toISOString(), contacts: S.contacts, tasks: S.tasks })], { type: 'application/json' });
    const bk = await findOne(`appProperties has { key='expotist' and value='backup' }`);
    await uploadFile(bk ? { name: 'expotist-backup.json' } : { name: 'expotist-backup.json', parents: [root.id], appProperties: { expotist: 'backup' } }, json, bk && bk.id);
    settings.gdriveFolderUrl = root.webViewLink || `https://drive.google.com/drive/folders/${root.id}`;
    return links;
  }

  /* ---------- Google Sheets ---------- */
  const str = v => (v == null ? '' : String(v));
  function contactRows(links) {
    const head = [...t('csv'), t('gx.colPhotos'), t('gx.colId')];
    const rows = [...S.contacts].sort((a, b) => lastAt(b).localeCompare(lastAt(a))).map(c => {
      const last = c.interactions[c.interactions.length - 1] || {};
      const media = [...c.cardImages, c.facePhoto, ...c.interactions.map(i => i.audioId)].filter(Boolean).map(id => links.get(id)).filter(Boolean);
      return [c.name, c.title, c.company, c.industry, J(c.phones), J(c.emails), c.website, c.wechat, c.address,
        t('w.' + (c.warmth || 'none')), c.score, J(c.tags), c.memoryHook, J(uniq(c.interactions.map(i => i.event))),
        J(uniq(c.interactions.flatMap(i => i.needs))), J(uniq(c.interactions.flatMap(i => i.offers))), last.summary || last.memo,
        S.tasks.filter(x => x.contactId === c.id && !x.done).map(x => x.action).join('; '), localDate(lastAt(c)), media.join('\n'), c.id].map(str);
    });
    return [head, ...rows];
  }
  function ixRows() {
    const rows = S.contacts.flatMap(c => c.interactions.map(i => ({ c, i }))).sort((a, b) => b.i.at.localeCompare(a.i.at))
      .map(({ c, i }) => [fmtDate(i.at), c.name, c.company, i.event, i.booth, i.summary, i.business, J(i.needs), J(i.offers), J(i.painPoints), J(i.topics), i.memo, i.transcript].map(str));
    return [t('gx.colsIx'), ...rows];
  }
  function taskRows() {
    const rows = [...S.tasks].sort(byDue).map(x => {
      const c = getC(x.contactId) || {};
      return [x.done ? '✅' : '⬜', x.action, c.name, c.company, x.due, x.owner === 'them' ? t('gx.them') : t('gx.me'), x.doneAt ? localDate(x.doneAt) : ''].map(str);
    });
    return [t('gx.colsTasks'), ...rows];
  }
  async function exportSheets(links, progress) {
    progress(t('gx.writingSheet'));
    // 跨語言別名對應：無論切換繁中 / 英文 / 簡中，永遠重用原本那 3 個分頁，不重複新增
    const tabGroups = [
      { key: 'gx.tabContacts', aliases: ['聯絡人', 'Contacts', '联系人'] },
      { key: 'gx.tabIx', aliases: ['交流紀錄', 'Interactions', '交流记录'] },
      { key: 'gx.tabTasks', aliases: ['待辦事項', 'Tasks', '待办事项'] },
    ];
    const desired = tabGroups.map(g => t(g.key));
    const F = 'fields=spreadsheetId,spreadsheetUrl,sheets.properties';
    let meta = null;
    if (settings.googleSheetId) { try { meta = await api(`${SHEETS}/${settings.googleSheetId}?${F}`); } catch (e) { if (/expired|過期|过期/i.test(e.message)) throw e; meta = null; } }
    if (!meta) {
      meta = await api(`${SHEETS}?${F}`, { method: 'POST', body: JSON.stringify({ properties: { title: t('gx.sheetTitle') }, sheets: desired.map(title => ({ properties: { title, gridProperties: { frozenRowCount: 1 } } })) }) });
      settings.googleSheetId = meta.spreadsheetId;
    }
    const resolveTab = g => meta.sheets.find(s => g.aliases.includes(s.properties.title));
    const missing = tabGroups.filter(g => !resolveTab(g)).map(g => t(g.key));
    if (missing.length) {
      await api(`${SHEETS}/${meta.spreadsheetId}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests: missing.map(title => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } })) }) });
      meta = await api(`${SHEETS}/${meta.spreadsheetId}?${F}`);
    }
    const tabs = tabGroups.map(g => resolveTab(g).properties.title);
    const id = meta.spreadsheetId;
    const data = [contactRows(links), ixRows(), taskRows()];
    const rng = tab => `'${tab.replace(/'/g, "''")}'`;
    await api(`${SHEETS}/${id}/values:batchClear`, { method: 'POST', body: JSON.stringify({ ranges: tabs.map(rng) }) });
    await api(`${SHEETS}/${id}/values:batchUpdate`, { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data: tabs.map((tab, k) => ({ range: `${rng(tab)}!A1`, values: data[k] })) }) });
    const sid = tab => meta.sheets.find(s => s.properties.title === tab).properties.sheetId;
    const requests = tabs.flatMap((tab, k) => {
      const r = [
        { repeatCell: { range: { sheetId: sid(tab), startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } }, backgroundColor: { red: 0.145, green: 0.388, blue: 0.922 } } }, fields: 'userEnteredFormat(textFormat,backgroundColor)' } },
        { updateSheetProperties: { properties: { sheetId: sid(tab), gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
      ];
      if (k !== 1) r.push({ autoResizeDimensions: { dimensions: { sheetId: sid(tab), dimension: 'COLUMNS', startIndex: 0, endIndex: data[k][0].length } } });
      return r;
    });
    await api(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests }) });
    settings.googleSheetUrl = meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${id}/edit`;
  }

  /* ---------- 主流程 ---------- */
  // mode: 'all'（照片 + 備份 + 試算表）| 'sheets'（只更新試算表）| 'drive'（只備份到 Drive）
  async function run(mode, onStatus) {
    if (busy) return;
    if (!clientId()) { onStatus(t('gx.fail') + t('gx.noId'), 'err'); return; }
    busy = true;
    const tokenP = getToken(); // 必須在點擊當下立即呼叫，才不會被手機瀏覽器擋下視窗
    try {
      onStatus(t('gx.authing'));
      await tokenP;
      const links = mode === 'sheets' ? await existingLinks() : await exportDrive(onStatus);
      if (mode !== 'drive') await exportSheets(links, onStatus);
      settings.gexportAt = new Date().toISOString();
      savePrefs();
      onStatus(t('gx.done', { t: fmtDate(settings.gexportAt) }), 'ok');
    } catch (e) {
      onStatus(t('gx.fail') + ((e && e.message) || e), 'err');
    }
    busy = false;
  }

  return { run, preload, clientId, isBusy: () => busy };
})();

'use strict';
/* =========================================================
 * expotist · 展會名片掃描 + 人脈追蹤 Web App 原型
 * 純前端：IndexedDB 本機儲存 + Gemini API（可選）做 AI 處理
 * ========================================================= */

/* ---------- 工具函式 ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const localDate = (d = new Date()) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const today = () => localDate();
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return localDate(d); };
const daysAgoISO = (n, h = 10) => {
  const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, Math.floor(Math.random() * 60));
  if (d > new Date()) return new Date(Date.now() - Math.random() * 36e5).toISOString();
  return d.toISOString();
};
const fmtDate = iso => iso ? new Date(iso).toLocaleString(dict()._locale || 'zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const arr = v => Array.isArray(v) ? v.filter(Boolean).map(x => String(x).trim()).filter(Boolean) : (v ? [String(v)] : []);
const split = s => String(s || '').split(/[,，、;；\n]/).map(x => x.trim()).filter(Boolean);
const uniq = a => [...new Set(a)];
const TAG_KEYS = ['client', 'supplier', 'partner', 'distributor', 'investor', 'media', 'peer'];
const ICONS = {
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  flip: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 1 0-16 0"/>',
  mic: '<rect x="9" y="2" width="6" height="11" rx="3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  bldg: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M8 10h.01M16 10h.01M8 14h.01M16 14h.01"/>',
  tag: '<path d="M12 2H2v10l9.29 9.29a1 1 0 0 0 1.42 0l7.58-7.58a1 1 0 0 0 0-1.42L12 2Z"/><circle cx="7" cy="7" r="1"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4Z"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  merge: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  spark: '<path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2Z"/>',
};
const ic = name => `<svg class="ic" viewBox="0 0 24 24">${ICONS[name] || ''}</svg>`;
const prioBadge = w => w && ['hot', 'warm', 'cold'].includes(w) ? `<span class="prio prio-${w}"><i></i>${t('w.' + w)}</span>` : '';
const prioDot = w => `<i class="pdot ${w}"></i>`;
const isDemoContact = c => !!(c.demo || (c.emails || []).some(e => /-demo\./i.test(e)));
async function clearDemoData() {
  const demos = S.contacts.filter(isDemoContact);
  if (!demos.length) return;
  for (const c of demos) await deleteContact(c.id);
  toast(t('demo.cleared', { n: demos.length }));
  route();
}

/* ---------- 設定與多語系 ---------- */
const SETTINGS_KEY = 'expotist.settings';
const settings = Object.assign(
  { apiKey: '', model: 'gemini-flash-latest', event: '', uiLang: 'zh-TW', lang: 'zh-TW', myProfile: '', useProxy: (window.EXPOTIST_CONFIG || {}).useProxy !== false, useOcr: true },
  JSON.parse(localStorage.getItem(SETTINGS_KEY) || localStorage.getItem('cardlink.settings') || '{}'));
if (settings.model === 'gemini-2.5-flash') settings.model = 'gemini-flash-latest';
if (typeof settings.useProxy !== 'boolean') settings.useProxy = (window.EXPOTIST_CONFIG || {}).useProxy !== false;
if (typeof settings.useOcr !== 'boolean') settings.useOcr = true;
if (!I18N[settings.uiLang]) settings.uiLang = 'zh-TW';
// 僅允許 http/https 連結，防止 javascript: 等惡意協定
const safeUrl = u => { const s = String(u || '').trim(); return /^https?:\/\//i.test(s) ? s : ''; };
const proxyActive = () => !!(settings.useProxy && Sync.state().configured && Sync.state().user);
const aiReady = () => proxyActive() || !!settings.apiKey;
let aiQuota = null;
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
const DEVICE_ID = localStorage.getItem('expotist.device') || (() => { const d = uid(); localStorage.setItem('expotist.device', d); return d; })();
// 會跨裝置同步的偏好（我的背景、模型、目前展會）
function savePrefs() { settings.prefsAt = new Date().toISOString(); saveSettings(); Sync.mark('prefs', 'prefs'); }

const dict = () => I18N[settings.uiLang] || I18N['zh-TW'];
function t(k, vars) {
  let s = dict()[k] ?? I18N['zh-TW'][k] ?? k;
  if (vars && typeof s === 'string') {
    for (const [vk, vv] of Object.entries(vars)) s = s.replaceAll('{' + vk + '}', vv ?? '');
  }
  return s;
}
function applyLang() {
  document.documentElement.lang = settings.uiLang;
  $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  const lp = $('#lang-pill');
  if (lp) lp.textContent = { 'zh-TW': '繁', en: 'EN', 'zh-CN': '简' }[settings.uiLang] || '繁';
  $('#event-pill').title = t('top.setEvent');
}

function toast(msg, ms = 2600) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(el._h); el._h = setTimeout(() => el.classList.remove('show'), ms);
}
function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function md(text) {
  return esc(text).split('\n').map(l => {
    l = l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    if (/^#{1,6}\s/.test(l)) return `<h4>${l.replace(/^#+\s/, '')}</h4>`;
    return l.replace(/^\s*[-*]\s/, '• ');
  }).join('\n');
}

/* ---------- IndexedDB ---------- */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('cardlink', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        ['contacts', 'tasks', 'media'].forEach(n => d.objectStoreNames.contains(n) || d.createObjectStore(n, { keyPath: 'id' }));
      };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  req(store, mode, fn) {
    return new Promise((res, rej) => {
      const tx = this.db.transaction(store, mode);
      const r = fn(tx.objectStore(store));
      tx.oncomplete = () => res(r && r.result);
      tx.onerror = () => rej(tx.error);
    });
  },
  all(s) { return this.req(s, 'readonly', st => st.getAll()); },
  get(s, id) { return this.req(s, 'readonly', st => st.get(id)); },
  put(s, v) { return this.req(s, 'readwrite', st => st.put(v)); },
  del(s, id) { return this.req(s, 'readwrite', st => st.delete(id)); },
  clear(s) { return this.req(s, 'readwrite', st => st.clear()); },
};

/* ---------- 狀態 / 資料模型 ---------- */
const S = { contacts: [], tasks: [] };
const getC = id => S.contacts.find(c => c.id === id);

function normContact(c) {
  return Object.assign({
    id: uid(), createdAt: new Date().toISOString(), updatedAt: '', status: 'done', error: '',
    name: '', title: '', company: '', phones: [], emails: [], website: '', address: '', wechat: '',
    industry: '', companySummary: '', memoryHook: '', warmth: 'warm', score: null, tags: [],
    cardImages: [], facePhoto: null, interactions: [],
  }, c, {
    interactions: (c.interactions || []).map(i => Object.assign({
      id: uid(), at: new Date().toISOString(), event: '', booth: '', memo: '', transcript: '', audioId: null,
      summary: '', business: '', needs: [], offers: [], painPoints: [], topics: [],
    }, i)),
  });
}
const displayName = c => c.name || (c.status === 'done' ? t('c.unnamed') : t('c.pendingCard'));
const lastAt = c => c.interactions.map(i => i.at).sort().pop() || c.createdAt;

async function saveContact(c) {
  c.updatedAt = new Date().toISOString();
  const i = S.contacts.findIndex(x => x.id === c.id);
  if (i < 0) S.contacts.unshift(c); else S.contacts[i] = c;
  await DB.put('contacts', c);
  Sync.mark('contact', c.id);
}
async function saveTask(tObj) {
  tObj.updatedAt = new Date().toISOString();
  const i = S.tasks.findIndex(x => x.id === tObj.id);
  if (i < 0) S.tasks.push(tObj); else S.tasks[i] = tObj;
  await DB.put('tasks', tObj);
  Sync.mark('task', tObj.id);
}
async function deleteContact(id, keepMedia = false) {
  const c = getC(id); if (!c) return;
  if (!keepMedia) {
    const mids = [...c.cardImages, c.facePhoto, ...c.interactions.map(i => i.audioId)].filter(Boolean);
    for (const m of mids) await DB.del('media', m);
    Sync.removeMedia(mids);
  }
  for (const tk of S.tasks.filter(x => x.contactId === id)) { await DB.del('tasks', tk.id); Sync.mark('task', tk.id, true); }
  S.tasks = S.tasks.filter(x => x.contactId !== id);
  S.contacts = S.contacts.filter(x => x.id !== id);
  await DB.del('contacts', id);
  Sync.mark('contact', id, true);
}

/* ---------- 媒體（照片 / 錄音） ---------- */
const urlCache = new Map();
async function putMedia(blob) { const id = uid(); await DB.put('media', { id, blob }); Sync.markMedia(id); return id; }
async function mediaURL(id) {
  if (!id) return '';
  if (urlCache.has(id)) return urlCache.get(id);
  let m = await DB.get('media', id);
  if (!m) { const blob = await Sync.download(id); if (blob) m = { blob }; } // 本機沒有 → 從雲端下載
  if (!m) return '';
  const u = URL.createObjectURL(m.blob); urlCache.set(id, u); return u;
}
function hydrate(root = document) {
  $$('[data-media]', root).forEach(async el => { const u = await mediaURL(el.dataset.media); if (u) el.src = u; });
}
const b64 = blob => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob);
});
async function compress(file, max = 1200, q = 0.72) {
  try {
    const img = await createImageBitmap(file);
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(r, 'image/jpeg', q));
  } catch { return file; }
}
function avatar(c, cls = 'avatar') {
  const pic = c.facePhoto || c.cardImages[0];
  if (pic) return `<img class="${cls}" data-media="${pic}" alt="">`;
  const ch = (c.name || c.company || '?').trim().slice(0, 1).toUpperCase();
  const hue = [...c.id].reduce((a, x) => a + x.charCodeAt(0), 0) % 360;
  return `<div class="${cls} initials" style="background:hsl(${hue} 55% 42%)">${esc(ch)}</div>`;
}

/* ---------- Gemini API（優先走零金鑰安全代理，否則退回本機模式） ---------- */
async function gemini(parts, json = true) {
  if (!navigator.onLine) throw new Error(t('ai.offline'));
  let text = '';
  if (proxyActive()) {
    const token = await Sync.accessToken();
    if (!token) throw new Error(t('ai.noKey'));
    const r = await fetch(Sync.fnUrl('gemini-proxy'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token,
        'apikey': Sync.cfg().key,
      },
      body: JSON.stringify({ model: settings.model, parts, json }),
    });
    const d = await r.json().catch(() => ({}));
    if (d && d.quota) aiQuota = d.quota;
    if (r.status === 404) throw new Error(t('proxy.notFound'));
    if (!r.ok) throw new Error(d.error ? `${d.error}${d.detail ? ': ' + d.detail : ''}` : `Proxy ${r.status}`);
    text = String(d.text || '');
  } else {
    if (!settings.apiKey) throw new Error(t('ai.noKey'));
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.model)}:generateContent`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.apiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: json ? { responseMimeType: 'application/json', temperature: 0.2 } : { temperature: 0.6 },
      }),
    });
    if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const d = await r.json();
    text = (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  }
  if (!json) return text;
  try { return JSON.parse(text); }
  catch { const m = text.match(/\{[\s\S]*\}/); if (m) return JSON.parse(m[0]); throw new Error(t('ai.badJson')); }
}

function extractPrompt(c, it) {
  const aiLang = dict()._aiLang || 'Traditional Chinese';
  return `You are a professional trade-show networking assistant. Today is ${today()}. Current event: ${it.event || 'unspecified'}${it.booth ? ', location: ' + it.booth : ''}.
Based on the business card images (front/back, any language or layout) and my conversation memo (text or voice), output one JSON object with these exact keys:
{
 "name": "Person name (keep original script)", "title": "Job title", "company": "Full company name",
 "phones": ["phone"], "emails": ["email"], "website": "", "address": "", "wechat": "LINE/WeChat/WhatsApp handle",
 "industry": "Short industry label",
 "company_summary": "One-sentence company overview from card (leave blank if unsure)",
 "business": "Their main business / role",
 "needs": ["Short items they need"], "offers": ["Short items they can offer"], "pain_points": ["Their pain points"],
 "topics": ["2-5 keywords"],
 "commitments": [{"action": "Actionable to-do starting with a verb", "due_date": "YYYY-MM-DD", "owner": "me or them"}],
 "next_followup_date": "YYYY-MM-DD",
 "summary": "2-3 sentence conversation summary",
 "memory_hook": "One vivid sentence to help me remember this person later (place, look, key topic)",
 "warmth_score": integer 1-5 (partnership potential),
 "transcript": "Transcript if audio was provided, else empty string"
}
Rules:
- Never invent contact details not present on the card or memo.
- Convert relative dates ("next week", "end of month") into YYYY-MM-DD; default next_followup_date to 3 days from today if unspecified.
- Keep person name and company name in original script; write all other fields in ${aiLang}.
My background: ${settings.myProfile || '(not provided)'}
My warmth tag: ${c.warmth || 'warm'}; Relationship tags: ${c.tags.join(', ') || 'none'}
My memo: ${(it.memo || '').trim() || '(no text memo)'}`;
}

/* ---------- AI 處理佇列 ---------- */
let busy = false;
async function processQueue() {
  if (busy || !aiReady() || !navigator.onLine) return;
  busy = true;
  try {
    for (;;) {
      const c = S.contacts.find(x => x.status === 'pending' &&
        (!x.origin || x.origin === DEVICE_ID || Date.now() - Date.parse(x.updatedAt || x.createdAt) > 6e5));
      if (!c) break;
      await processContact(c.id);
    }
  } finally { busy = false; updateTop(); }
}

async function processContact(id, force = false, skipOcr = false) {
  let c = getC(id); if (!c) return;
  c.status = 'processing'; c.error = '';
  await saveContact(c); refresh();
  try {
    const it = c.interactions[c.interactions.length - 1] || {};
    const imgBlobs = [];
    for (const mid of c.cardImages) {
      let m = await DB.get('media', mid);
      if (!m) { const b = await Sync.download(mid); if (b) m = { blob: b }; }
      if (m && m.blob) imgBlobs.push(m.blob);
    }

    // Step 1: 先用開源 Tesseract.js OCR 讀文字 + 正規表示式零成本擷取 Email/電話/網址（skipOcr=true 時跳過，直接交給 AI 視覺模型）
    let ocrResult = { text: '', confidence: 0, basics: { emails: [], phones: [], website: '' }, ok: false };
    if (!skipOcr && settings.useOcr && imgBlobs.length && typeof LocalOCR !== 'undefined') {
      try {
        ocrResult = await LocalOCR.recognizeBlobs(imgBlobs, settings.uiLang);
        if (ocrResult.text) {
          c.ocrText = ocrResult.text;
          c.ocrConf = ocrResult.confidence || 0;
          if (!c.emails.length && ocrResult.basics.emails.length) c.emails = ocrResult.basics.emails;
          if (!c.phones.length && ocrResult.basics.phones.length) c.phones = ocrResult.basics.phones;
          if (!c.website && ocrResult.basics.website) c.website = ocrResult.basics.website;
          await saveContact(c);
        }
      } catch {
        ocrResult = { text: '', confidence: 0, basics: { emails: [], phones: [], website: '' }, ok: false };
      }
    }

    // Step 2: 混合省流量送 AI — OCR 文字完整時「只傳極小純文字」，不傳圖片！
    const parts = [{ text: extractPrompt(c, it) }];
    if (ocrResult.ok) {
      parts.push({ text: `\n\nPre-extracted business card text (open-source OCR):\n${ocrResult.text}\nRegex hints: ${JSON.stringify(ocrResult.basics)}` });
    } else {
      for (const blob of imgBlobs) {
        const small = await compress(blob, 1024, 0.68);
        parts.push({ inline_data: { mime_type: small.type || 'image/jpeg', data: await b64(small) } });
      }
      if (ocrResult.text) {
        parts.push({ text: `\n\nPartial OCR text (image also attached for accuracy):\n${ocrResult.text}` });
      }
    }

    if (it.audioId && (it.memo || '').trim().length < 15) {
      const m = await DB.get('media', it.audioId);
      if (m && m.blob && m.blob.size < 3 * 1024 * 1024) {
        parts.push({ text: 'Voice memo recorded right after our conversation:' });
        parts.push({ inline_data: { mime_type: (m.blob.type || 'audio/webm').split(';')[0], data: await b64(m.blob) } });
      }
    }
    const r = await gemini(parts);
    c = getC(id); if (!c) return;
    const set = (k, v) => { if (v && (!Array.isArray(v) || v.length) && (force || !c[k] || (Array.isArray(c[k]) && !c[k].length))) c[k] = v; };
    set('name', r.name); set('title', r.title); set('company', r.company);
    set('phones', arr(r.phones)); set('emails', arr(r.emails)); set('website', r.website);
    set('address', r.address); set('wechat', r.wechat); set('industry', r.industry);
    set('companySummary', r.company_summary); set('memoryHook', r.memory_hook);
    if (r.warmth_score) c.score = Math.max(1, Math.min(5, parseInt(r.warmth_score, 10) || 3));
    Object.assign(it, {
      summary: r.summary || it.summary, business: r.business || it.business,
      needs: arr(r.needs), offers: arr(r.offers), painPoints: arr(r.pain_points), topics: arr(r.topics),
      transcript: r.transcript || it.transcript,
    });
    const existing = S.tasks.filter(tk => tk.contactId === c.id).map(tk => tk.action);
    const commits = (Array.isArray(r.commitments) ? r.commitments : []).filter(x => x && x.action && !existing.includes(x.action));
    for (const x of commits) {
      await saveTask({ id: uid(), contactId: c.id, action: x.action, due: /^\d{4}-\d{2}-\d{2}$/.test(x.due_date || '') ? x.due_date : '', owner: x.owner === 'them' ? 'them' : 'me', done: false, createdAt: new Date().toISOString(), ai: true });
    }
    if (!commits.length && !S.tasks.some(tk => tk.contactId === c.id && !tk.done)) {
      await saveTask({ id: uid(), contactId: c.id, action: t('ai.defaultFollow', { name: r.name || t('ai.them') }), due: r.next_followup_date || addDays(3), owner: 'me', done: false, createdAt: new Date().toISOString(), ai: true });
    }
    c.status = 'done';
    await saveContact(c);
    await mergeDuplicates(c);
  } catch (e) {
    c = getC(id);
    if (c) { c.status = 'error'; c.error = e.message; await saveContact(c); }
    toast(t('ai.fail') + e.message.slice(0, 80), 4000);
  }
  refresh();
}

async function mergeInto(dst, src) {
  dst.interactions = [...dst.interactions, ...src.interactions].sort((a, b) => a.at.localeCompare(b.at));
  dst.cardImages = uniq([...dst.cardImages, ...src.cardImages]);
  dst.facePhoto = dst.facePhoto || src.facePhoto;
  for (const k of ['name', 'title', 'company', 'website', 'address', 'wechat', 'industry', 'companySummary', 'memoryHook']) {
    if (src[k]) dst[k] = dst[k] || src[k];
  }
  if (src.title && src.title !== dst.title && lastAt(src) > lastAt(dst)) dst.title = src.title;
  dst.phones = uniq([...dst.phones, ...src.phones]);
  dst.emails = uniq([...dst.emails, ...src.emails]);
  dst.tags = uniq([...dst.tags, ...src.tags]);
  if (src.warmth === 'hot') dst.warmth = 'hot';
  if (src.score && (!dst.score || src.score > dst.score)) dst.score = src.score;
  for (const tk of S.tasks.filter(x => x.contactId === src.id)) { tk.contactId = dst.id; await saveTask(tk); }
  await saveContact(dst);
  await deleteContact(src.id, true);
}

async function mergeDuplicates(c) {
  const norm = p => String(p).replace(/\D/g, '').slice(-9);
  const lc = a => a.map(x => x.toLowerCase());
  const dup = S.contacts.find(o => o.id !== c.id && (
    c.emails.some(e => lc(o.emails).includes(e.toLowerCase())) ||
    c.phones.some(p => norm(p).length >= 7 && o.phones.some(q => norm(q) === norm(p))) ||
    (c.name && c.company && o.name === c.name && o.company === c.company)));
  if (!dup) return;
  await mergeInto(dup, c);
  toast(t('ai.merge', { name: dup.name }), 3500);
  if (location.hash === '#contact/' + c.id) location.hash = '#contact/' + dup.id;
}

/* ---------- 路由 ---------- */
const views = {
  capture: renderCapture, contacts: renderContacts, contact: renderContact,
  tasks: renderTasks, insights: renderInsights, settings: renderSettings,
};
function currentView() { return (location.hash.slice(1) || 'capture').split('/'); }
function route() {
  const [name, arg] = currentView();
  const tab = name === 'contact' ? 'contacts' : name;
  $$('.tabbar a').forEach(a => a.classList.toggle('active', a.dataset.tab === tab));
  (views[name] || renderCapture)(arg);
  updateTop();
}
function refresh() {
  const [name] = currentView();
  if (name === 'capture') updateCaptureStats();
  else if (name === 'contacts') renderContactList();
  else if (name !== 'settings') route();
  updateTop();
}
function updateTop() {
  $('#event-pill').innerHTML = `${ic('pin')}<span>${esc(settings.event || t('top.setEvent'))}</span>`;
  const pending = S.contacts.filter(c => c.status === 'pending' || c.status === 'processing').length;
  const ss = Sync.state();
  const dotCls = !navigator.onLine ? 'off' : ss.status === 'syncing' ? 'sync' : ss.status === 'error' ? 'err' : '';
  const txt = !navigator.onLine ? t('top.offline') : ss.status === 'syncing' ? t('sync.st.syncing') : ss.user ? t('sync.st.idle') : t('top.online');
  $('#net').innerHTML = `<i class="ndot ${dotCls}"></i>${esc(txt)}${pending ? ` (${pending})` : ''}`;
  const due = S.tasks.filter(tk => !tk.done && tk.due && tk.due <= today()).length;
  const a = $('.tabbar a[data-tab=tasks]');
  let dot = $('.dot', a);
  if (due) { if (!dot) { dot = document.createElement('i'); dot.className = 'dot'; a.appendChild(dot); } dot.textContent = due; }
  else if (dot) dot.remove();
}

/* =========================================================
 * 視圖 1：現場採集（目標：每人 15 秒）
 * ========================================================= */
const cap = { front: null, back: null, face: null, audio: null, warmth: 'warm', tags: new Set(), memo: '', booth: '', name: '', company: '', lastSavedId: null };
let rec = null;

function shotHTML(k) {
  const [icon, label] = { front: [ic('card'), t('cap.front')], back: [ic('flip'), t('cap.back')], face: [ic('user'), t('cap.face')] }[k];
  const img = cap[k] ? `<img src="${URL.createObjectURL(cap[k])}" alt="">` : '';
  const sub = k === 'front' && !cap[k] ? `<small>${t('cap.frontSub')}</small>` : '';
  return `<label class="shot ${cap[k] ? 'has' : ''}" data-k="${k}">
    <input type="file" accept="image/*" capture="environment" hidden>${img}
    <div class="ph"><b>${icon}</b>${label}${sub}</div>
    ${cap[k] ? `<button class="x" data-clear="${k}" aria-label="${esc(t('cap.remove'))}">×</button>` : ''}</label>`;
}
function syncCap() {
  const m = $('#c-memo'), b = $('#c-booth'), qn = $('#c-qname'), qc = $('#c-qcomp');
  if (m) cap.memo = m.value;
  if (b) cap.booth = b.value;
  if (qn) cap.name = qn.value;
  if (qc) cap.company = qc.value;
}
function renderCapture() {
  const v = $('#view');
  const welcome = !S.contacts.length ? `<section class="welcome-card">
    <img src="icon.svg" alt="expotist">
    <div class="grow">
      <h3>${t('welcome.title')}</h3>
      <p>${t('welcome.body')}</p>
      <div class="actions" style="margin:0">
        <button id="w-demo">${t('welcome.demo')}</button>
        <a href="#settings" class="btn">${t('welcome.key')}</a>
      </div>
    </div>
  </section>` : '';
  const lastC = cap.lastSavedId ? getC(cap.lastSavedId) : null;
  const savedBanner = lastC ? `<div class="saved-bar" id="saved-bar">
    <span>${t('cap.justSaved', { name: esc(displayName(lastC)) })}${lastC.status === 'processing' ? ' · ' + t('st.processing') : ''}</span>
    <a href="#contact/${lastC.id}">${t('cap.viewNow')}</a></div>` : '';
  const quickManual = !aiReady() ? `<section class="card compact"><div class="grid2">
    <input id="c-qname" value="${esc(cap.name)}" placeholder="${esc(t('cap.quickName'))}">
    <input id="c-qcomp" value="${esc(cap.company)}" placeholder="${esc(t('cap.quickComp'))}">
  </div></section>` : '';
  const phrases = t('cap.phrases');

  v.innerHTML = `<div class="cap-page">${welcome}${savedBanner}
  <section class="shots">${['front', 'back', 'face'].map(shotHTML).join('')}</section>
  ${quickManual}
  <section class="card">
    <div class="rec-row">
      <button id="rec-btn" class="rec ${rec ? 'on' : ''}">${rec ? ic('stop') + ' ' + t('cap.stop') : ic('mic') + ' ' + t('cap.rec')}</button>
      <span id="rec-time"></span>
      <input id="c-booth" class="booth-in" value="${esc(cap.booth)}" placeholder="${esc(t('cap.boothPh'))}">
    </div>
    <textarea id="c-memo" rows="3" placeholder="${esc(t('cap.memoPh'))}">${esc(cap.memo)}</textarea>
    <div class="phrases">${phrases.map(p => `<button type="button" data-ph="${esc(p)}">+ ${esc(p)}</button>`).join('')}</div>
    <audio id="c-audio" controls ${cap.audio ? '' : 'hidden'}></audio>
  </section>
  <section class="card">
    <div class="seg" id="c-warmth">${['hot', 'warm', 'cold'].map(k => `<button data-w="${k}" class="${cap.warmth === k ? 'sel' : ''}">${prioDot(k)}${t('w.' + k)}</button>`).join('')}</div>
    <div class="chips" id="c-tags">${TAG_KEYS.map(k => { const lbl = t('tag.' + k); return `<button class="chip ${cap.tags.has(lbl) ? 'sel' : ''}" data-t="${esc(lbl)}">${esc(lbl)}</button>`; }).join('')}</div>
  </section>
  <p id="cap-stats" class="muted center small"></p></div>
  <div class="save-dock"><div class="save-dock-inner"><button id="c-save" class="primary big">${t('cap.save')}</button></div></div>`;

  if ($('#w-demo')) $('#w-demo').onclick = loadDemo;
  if (cap.audio) $('#c-audio').src = URL.createObjectURL(cap.audio);
  $$('.shot input', v).forEach(inp => inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    syncCap();
    cap[inp.closest('.shot').dataset.k] = await compress(f);
    renderCapture();
  });
  $$('[data-clear]', v).forEach(b => b.onclick = e => {
    e.preventDefault(); e.stopPropagation(); syncCap(); cap[b.dataset.clear] = null; renderCapture();
  });
  $$('[data-ph]', v).forEach(b => b.onclick = () => {
    const m = $('#c-memo'), sep = m.value.trim() ? (settings.uiLang === 'en' ? '; ' : '、') : '';
    m.value = m.value.trim() + sep + b.dataset.ph; cap.memo = m.value;
  });
  $$('#c-warmth button', v).forEach(b => b.onclick = () => {
    cap.warmth = b.dataset.w; $$('#c-warmth button', v).forEach(x => x.classList.toggle('sel', x === b));
  });
  $$('#c-tags button', v).forEach(b => b.onclick = () => {
    const tg = b.dataset.t; cap.tags.has(tg) ? cap.tags.delete(tg) : cap.tags.add(tg); b.classList.toggle('sel');
  });
  $('#c-memo').oninput = () => { cap.memo = $('#c-memo').value; };
  $('#c-booth').oninput = () => { cap.booth = $('#c-booth').value; };
  if ($('#c-qname')) $('#c-qname').oninput = () => { cap.name = $('#c-qname').value; };
  if ($('#c-qcomp')) $('#c-qcomp').oninput = () => { cap.company = $('#c-qcomp').value; };
  $('#rec-btn').onclick = toggleRec;
  $('#c-save').onclick = saveCapture;
  updateCaptureStats();
}
function updateCaptureStats() {
  const el = $('#cap-stats'); if (!el) return;
  const T = today();
  const n = S.contacts.filter(c => c.interactions.some(i => localDate(i.at) === T)).length;
  const p = S.contacts.filter(c => c.status === 'pending' || c.status === 'processing').length;
  el.innerHTML = t('cap.statsToday', { n }) + (p ? t('cap.statsPending', { n: p }) : '') +
    (aiReady() ? '' : ` · <a href="#settings">${t('cap.noKey')}</a>`);
  const sb = $('#saved-bar');
  if (sb && cap.lastSavedId) {
    const lc = getC(cap.lastSavedId);
    if (lc) $('span', sb).textContent = t('cap.justSaved', { name: displayName(lc) }) + (lc.status === 'processing' ? ' · ' + t('st.processing') : '');
  }
}

async function toggleRec() {
  if (rec) return stopRec();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']
      .find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks = [];
    mr.ondataavailable = e => e.data.size && chunks.push(e.data);
    const done = new Promise(r => { mr.onstop = r; });
    mr.start();
    rec = { mr, chunks, stream, done, t0: Date.now(), sr: null };
    rec.timer = setInterval(() => {
      const s = Math.floor((Date.now() - rec.t0) / 1000), el = $('#rec-time');
      if (el) el.textContent = `● ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }, 500);
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {
      const sr = new SR(); sr.lang = settings.lang || dict()._voice; sr.continuous = true; sr.interimResults = true;
      const memoEl = $('#c-memo');
      const base = memoEl.value.trim() ? memoEl.value.trim() + '\n' : '';
      let finalText = '';
      sr.onresult = e => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]; if (r.isFinal) finalText += r[0].transcript + (settings.uiLang === 'en' ? ', ' : '，'); else interim += r[0].transcript;
        }
        const m = $('#c-memo'); if (m) { m.value = base + finalText + interim; cap.memo = m.value; }
      };
      sr.onerror = () => {};
      sr.onend = () => { if (rec && rec.sr === sr) try { sr.start(); } catch { /* ignore */ } };
      try { sr.start(); rec.sr = sr; } catch { /* ignore */ }
    }
    const b = $('#rec-btn'); b.classList.add('on'); b.innerHTML = ic('stop') + ' ' + t('cap.stop');
  } catch (e) { toast(t('cap.micErr') + e.message, 4000); }
}
async function stopRec() {
  if (!rec) return;
  const r = rec; rec = null;
  clearInterval(r.timer);
  try { r.sr && r.sr.stop(); } catch { /* ignore */ }
  r.mr.stop(); await r.done;
  r.stream.getTracks().forEach(tr => tr.stop());
  cap.audio = new Blob(r.chunks, { type: r.mr.mimeType || 'audio/webm' });
  const m = $('#c-memo'); if (m) cap.memo = m.value;
  if ($('#rec-btn')) renderCapture();
}

async function saveCapture() {
  if (rec) await stopRec();
  syncCap();
  if (!cap.front && !cap.back && !cap.face && !cap.memo.trim() && !cap.audio && !cap.name.trim()) return toast(t('cap.needSomething'));
  const btn = $('#c-save'); btn.disabled = true;
  const now = new Date().toISOString();
  const cardImages = [];
  for (const k of ['front', 'back']) if (cap[k]) cardImages.push(await putMedia(cap[k]));
  const c = normContact({
    name: cap.name.trim(), company: cap.company.trim(),
    status: aiReady() || !cap.name.trim() ? 'pending' : 'done',
    origin: DEVICE_ID, warmth: cap.warmth, tags: [...cap.tags], cardImages,
    facePhoto: cap.face ? await putMedia(cap.face) : null,
    interactions: [{ at: now, event: settings.event, booth: cap.booth, memo: cap.memo.trim(), audioId: cap.audio ? await putMedia(cap.audio) : null }],
  });
  await saveContact(c);
  Object.assign(cap, { front: null, back: null, face: null, audio: null, warmth: 'warm', memo: '', name: '', company: '', lastSavedId: c.id });
  cap.tags = new Set();
  toast(aiReady() ? t('cap.savedAI') : t('cap.saved'));
  renderCapture(); window.scrollTo(0, 0);
  processQueue();
}

/* =========================================================
 * 視圖 2：聯絡人列表 & 詳情
 * ========================================================= */
const ui = { q: '', f: 'all', ev: '' };
const allEvents = () => uniq(S.contacts.flatMap(c => c.interactions.map(i => i.event)).filter(Boolean));

function renderContacts() {
  const demoN = S.contacts.filter(isDemoContact).length;
  $('#view').innerHTML = `
  ${demoN ? `<div class="demo-bar"><span>${t('demo.banner', { n: demoN })}</span><button id="clr-demo" type="button">${t('demo.clear')}</button></div>` : ''}
  <div class="searchbar"><input id="q" type="search" placeholder="${esc(t('list.search'))}" value="${esc(ui.q)}"></div>
  <div class="chips" id="flt">
    ${[['all', t('list.all')], ['today', t('list.today')], ['hot', prioDot('hot') + t('w.hot')], ['warm', prioDot('warm') + t('w.warm')], ['cold', prioDot('cold') + t('w.cold')], ['pending', t('list.pending')]].map(([k, lbl]) => `<button class="chip ${ui.f === k ? 'sel' : ''}" data-f="${k}">${lbl}</button>`).join('')}
    <select id="ev" class="chip-select"><option value="">${t('list.allEvents')}</option>${allEvents().map(e => `<option ${ui.ev === e ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select>
  </div>
  <div id="list"></div>`;
  if ($('#clr-demo')) $('#clr-demo').onclick = clearDemoData;
  $('#q').oninput = e => { ui.q = e.target.value; renderContactList(); };
  $$('#flt [data-f]').forEach(b => b.onclick = () => { ui.f = b.dataset.f; renderContacts(); });
  $('#ev').onchange = e => { ui.ev = e.target.value; renderContactList(); };
  renderContactList();
}
function haystack(c) {
  return [c.name, c.title, c.company, c.industry, c.memoryHook, c.companySummary, c.wechat, ...c.tags, ...c.emails, ...c.phones,
    ...c.interactions.flatMap(i => [i.event, i.booth, i.memo, i.transcript, i.summary, i.business, ...i.needs, ...i.offers, ...i.topics])]
    .join(' ').toLowerCase();
}
function renderContactList() {
  const box = $('#list'); if (!box) return;
  const q = ui.q.trim().toLowerCase().split(/\s+/).filter(Boolean), T = today();
  const list = S.contacts.filter(c =>
    (ui.f === 'all' || (ui.f === 'today' ? c.interactions.some(i => localDate(i.at) === T) : ui.f === 'pending' ? c.status !== 'done' : c.warmth === ui.f)) &&
    (!ui.ev || c.interactions.some(i => i.event === ui.ev)) &&
    (!q.length || (h => q.every(w => h.includes(w)))(haystack(c)))
  ).sort((a, b) => lastAt(b).localeCompare(lastAt(a)));
  box.innerHTML = list.length ? list.map(contactRow).join('') :
    `<div class="empty">${S.contacts.length ? t('list.noMatch') : t('list.empty')}</div>`;
  hydrate(box);
  $$('[data-qfu]', box).forEach(b => b.onclick = () => { const c = getC(b.dataset.qfu); if (c) followupModal(c); });
}
function contactRow(c) {
  const st = { pending: `<span class="badge">${t('st.pending')}</span>`, processing: `<span class="badge spin">${t('st.processing')}</span>`, error: `<span class="badge err">${t('st.error')}</span>` }[c.status] || '';
  const open = S.tasks.filter(tk => tk.contactId === c.id && !tk.done).length;
  const av = !c.name && c.cardImages[0] ? `<img class="avatar card-thumb" data-media="${c.cardImages[0]}" alt="">` : avatar(c);
  return `<div class="row-wrap"><a class="row-item" href="#contact/${c.id}">${av}
    <div class="grow">
      <div class="title">${esc(displayName(c))} ${prioBadge(c.warmth)} ${st}</div>
      <div class="sub">${esc([c.title, c.company].filter(Boolean).join(' · '))}</div>
      ${c.memoryHook ? `<div class="hook">${esc(c.memoryHook)}</div>` : ''}
    </div>
    <div class="meta">${esc(localDate(lastAt(c)).slice(5))}${open ? `<br><span class="badge">${t('list.todo', { n: open })}</span>` : ''}</div></a>
    <button class="quick-act" data-qfu="${c.id}" title="${esc(t('act.email'))}">${ic('mail')}</button></div>`;
}

function interactionHTML(i) {
  const chips = (a, cls) => `<div class="chips small">${a.map(x => `<span class="chip ${cls}">${esc(x)}</span>`).join('')}</div>`;
  return `<div class="tl-item">
    <div class="tl-head"><span>${esc(fmtDate(i.at))} · ${esc(i.event || t('tl.noEvent'))}${i.booth ? ' · ' + esc(i.booth) : ''}</span>
      <button type="button" class="tl-edit" data-ix-edit="${esc(i.id)}">${ic('edit')} ${t('tl.edit')}</button></div>
    ${i.summary ? `<p>${esc(i.summary)}</p>` : ''}
    ${i.business ? `<div class="kv"><b>${t('tl.business')}</b><span>${esc(i.business)}</span></div>` : ''}
    ${i.needs.length ? `<div class="kv"><b>${t('tl.needs')}</b>${chips(i.needs, 'need')}</div>` : ''}
    ${i.offers.length ? `<div class="kv"><b>${t('tl.offers')}</b>${chips(i.offers, 'offer')}</div>` : ''}
    ${i.painPoints.length ? `<div class="kv"><b>${t('tl.pains')}</b>${chips(i.painPoints, '')}</div>` : ''}
    ${i.topics.length ? `<div class="kv"><b>${t('tl.topics')}</b>${chips(i.topics, '')}</div>` : ''}
    ${i.memo ? `<details ${i.summary ? '' : 'open'}><summary>${t('tl.memo')}</summary><p class="pre">${esc(i.memo)}</p></details>` : ''}
    ${i.transcript ? `<details><summary>${t('tl.transcript')}</summary><p class="pre">${esc(i.transcript)}</p></details>` : ''}
    ${i.audioId ? `<audio controls data-media="${i.audioId}"></audio>` : ''}
  </div>`;
}
const byDue = (a, b) => (a.done - b.done) || (a.due || '9999').localeCompare(b.due || '9999');
function taskRow(tk, showContact = false) {
  const c = getC(tk.contactId), od = !tk.done && tk.due && tk.due < today();
  return `<label class="task ${tk.done ? 'done' : ''} ${od ? 'overdue' : ''}">
    <input type="checkbox" data-task="${tk.id}" ${tk.done ? 'checked' : ''}>
    <div class="grow"><div>${tk.owner === 'them' ? t('task.waitThem') : ''}${esc(tk.action)}</div>
      ${showContact && c ? `<a href="#contact/${c.id}" class="sub">${esc(displayName(c))}${c.company ? ' · ' + esc(c.company) : ''}</a>` : ''}</div>
    <span class="due">${esc(tk.due ? (tk.due === today() ? t('task.today') : tk.due.slice(5)) : '')}</span></label>`;
}
function bindTaskChecks(root) {
  $$('[data-task]', root).forEach(cb => cb.onchange = async () => {
    const tk = S.tasks.find(x => x.id === cb.dataset.task);
    tk.done = cb.checked; tk.doneAt = cb.checked ? new Date().toISOString() : null;
    await saveTask(tk); route();
  });
}

function renderContact(id) {
  const c = getC(id);
  if (!c) { location.hash = '#contacts'; return; }
  const tasks = S.tasks.filter(tk => tk.contactId === id).sort(byDue);
  const web = c.website ? safeUrl(/^https?:/i.test(c.website) ? c.website : 'https://' + c.website) : '';
  const info = [
    [ic('phone'), c.phones.map(p => `<a href="tel:${esc(p.replace(/[^\d+]/g, ''))}">${esc(p)}</a>`).join('<br>')],
    [ic('mail'), c.emails.map(e => `<a href="mailto:${esc(e)}">${esc(e)}</a>`).join('<br>')],
    [ic('globe'), web ? `<a href="${esc(web)}" target="_blank" rel="noopener">${esc(c.website)}</a>` : ''],
    [ic('msg'), esc(c.wechat)], [ic('pin'), esc(c.address)], [ic('tag'), esc(c.industry)], [ic('bldg'), esc(c.companySummary)],
  ].filter(x => x[1]);
  $('#view').innerHTML = `
  <a href="#contacts" class="back">${t('d.back')}</a>
  <section class="card hero">${avatar(c, 'avatar lg')}
    <div class="grow">
      <h2>${esc(displayName(c))} ${prioBadge(c.warmth)}</h2>
      <div class="sub">${esc([c.title, c.company].filter(Boolean).join(' · '))}</div>
      <div class="chips small">${c.tags.map(tg => `<span class="chip sel">${esc(tg)}</span>`).join('')}${c.score ? `<span class="chip">${t('d.potential')} ${'★'.repeat(c.score)}${'☆'.repeat(5 - c.score)}</span>` : ''}</div>
    </div>
  </section>
  ${c.status === 'error' ? `<div class="alert">${t('d.aiErr')}${esc(c.error)}</div>` : ''}
  ${c.status === 'processing' ? `<div class="alert info">${t('d.aiRunning')}</div>` : ''}
  ${c.status === 'pending' ? `<div class="alert info">${t('d.waiting')}${aiReady() ? '' : t('d.waitingNoKey')}</div>` : ''}
  ${c.memoryHook ? `<div class="hook big">${esc(c.memoryHook)}</div>` : ''}
  <div class="actions">
    <button data-act="email">${ic('mail')} ${t('act.email')}</button>
    <button data-act="note">${ic('plus')} ${t('act.note')}</button>
    <button data-act="edit">${ic('edit')} ${t('act.edit')}</button>
    <button data-act="ai">${ic('spark')} ${t('act.ai')}</button>
    ${c.cardImages.length ? `<button data-act="vision">${ic('card')} ${t('act.vision')}</button>` : ''}
    <button data-act="vcf">${ic('card')} ${t('act.vcf')}</button>
    <button data-act="merge">${ic('merge')} ${t('act.merge')}</button>
    <button data-act="del" class="danger" title="${esc(t('act.del'))}">${ic('trash')}</button>
  </div>
  ${(c.cardImages.length || c.facePhoto) ? `<div class="gallery">${[...c.cardImages, c.facePhoto].filter(Boolean).map(m => `<img data-media="${m}" data-zoom alt="">`).join('')}</div>` : ''}
  ${info.length ? `<section class="card"><div class="info">${info.map(([i, h]) => `<div><span>${i}</span><div>${h}</div></div>`).join('')}</div></section>` : ''}
  <section class="card"><h3>${t('d.tasks')}</h3>
    <div id="ctasks">${tasks.map(tk => taskRow(tk)).join('') || `<div class="muted small">${t('d.none')}</div>`}</div>
    <form id="addtask" class="inline"><input name="a" placeholder="${esc(t('d.taskPh'))}" required><input name="d" type="date" value="${addDays(3)}"><button>${t('d.add')}</button></form>
  </section>
  <h3 class="sec">${t('d.timeline', { n: c.interactions.length })}</h3>
  <div class="timeline">${[...c.interactions].reverse().map(interactionHTML).join('')}</div>`;
  hydrate();
  bindTaskChecks($('#ctasks'));
  $$('[data-zoom]').forEach(img => img.onclick = () => openModal(`<img class="zoom" src="${img.src}" alt="">`));
  $('#addtask').onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.target);
    await saveTask({ id: uid(), contactId: id, action: fd.get('a').trim(), due: fd.get('d'), owner: 'me', done: false, createdAt: new Date().toISOString() });
    route();
  };
  const acts = {
    edit: () => editContact(c),
    email: () => followupModal(c),
    note: () => noteModal(c),
    ai: () => { if (!aiReady()) return toast(t('d.needKey')); processContact(id, true, false); },
    vision: () => { if (!aiReady()) return toast(t('d.needKey')); processContact(id, true, true); },
    vcf: () => vcard(c),
    merge: () => mergeContactModal(c),
    del: async () => { if (confirm(t('d.delConfirm', { name: displayName(c) }))) { await deleteContact(id); location.hash = '#contacts'; } },
  };
  $$('[data-act]').forEach(b => b.onclick = acts[b.dataset.act]);
  $$('[data-ix-edit]').forEach(b => b.onclick = () => {
    const ix = c.interactions.find(x => x.id === b.dataset.ixEdit);
    if (ix) editInteractionModal(c, ix);
  });
}

function editInteractionModal(c, ix) {
  const evs = allEvents();
  const m = openModal(`<h3>${t('tl.editTitle')}</h3><form id="ixf">
    <label class="field"><span>${t('note.event')}</span>
      <input name="event" list="ix-ev-list" value="${esc(ix.event || '')}" placeholder="${esc(t('cap.eventPh'))}">
      <datalist id="ix-ev-list">${evs.map(e => `<option value="${esc(e)}"></option>`).join('')}</datalist>
    </label>
    <label class="field"><span>${t('cap.booth')}</span><input name="booth" value="${esc(ix.booth || '')}" placeholder="${esc(t('cap.boothPh'))}"></label>
    <label class="field"><span>${t('tl.summary')}</span><textarea name="summary" rows="3">${esc(ix.summary || '')}</textarea></label>
    <label class="field"><span>${t('tl.memo')}</span><textarea name="memo" rows="3">${esc(ix.memo || '')}</textarea></label>
    <div class="actions">
      <button type="submit" class="primary grow">${t('save')}</button>
      ${c.interactions.length > 1 ? `<button type="button" id="ix-del" class="danger">${ic('trash')} ${t('act.del')}</button>` : ''}
    </div>
  </form>`);
  $('#ixf', m).onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.target);
    ix.event = String(fd.get('event') || '').trim();
    ix.booth = String(fd.get('booth') || '').trim();
    ix.summary = String(fd.get('summary') || '').trim();
    ix.memo = String(fd.get('memo') || '').trim();
    await saveContact(c); closeModal(); toast(t('set.saved')); route();
  };
  if ($('#ix-del', m)) $('#ix-del', m).onclick = async () => {
    if (!confirm(t('tl.delConfirm'))) return;
    c.interactions = c.interactions.filter(x => x.id !== ix.id);
    await saveContact(c); closeModal(); route();
  };
}

function mergeContactModal(dst) {
  const others = S.contacts.filter(o => o.id !== dst.id).sort((a, b) => {
    const score = o => (dst.name && o.name === dst.name ? 4 : 0) + (dst.company && o.company === dst.company ? 2 : 0);
    return score(b) - score(a) || lastAt(b).localeCompare(lastAt(a));
  });
  const m = openModal(`<h3>${t('merge.title')}</h3>
    <p class="muted small">${t('merge.desc', { name: esc(displayName(dst)) })}</p>
    <input id="mg-q" type="search" placeholder="${esc(t('merge.search'))}" style="margin-bottom:10px">
    <div id="mg-list"></div>`);
  function draw() {
    const q = ($('#mg-q', m).value || '').trim().toLowerCase();
    const list = others.filter(o => !q || haystack(o).includes(q));
    const box = $('#mg-list', m);
    box.innerHTML = list.length ? list.slice(0, 40).map(o => `<div class="ev-row">
      <div class="grow">
        <div class="ev-name">${esc(displayName(o))} ${prioBadge(o.warmth)}</div>
        <div class="small muted">${esc([o.title, o.company].filter(Boolean).join(' · '))}</div>
      </div>
      <div class="ev-acts"><button type="button" data-mg="${o.id}">${t('merge.btn')}</button></div>
    </div>`).join('') : `<p class="muted small">${t('merge.none')}</p>`;
    $$('[data-mg]', box).forEach(b => b.onclick = async () => {
      const src = getC(b.dataset.mg); if (!src) return;
      if (!confirm(t('merge.confirm', { src: displayName(src), dst: displayName(dst) }))) return;
      await mergeInto(dst, src);
      closeModal();
      toast(t('merge.done', { src: displayName(src), dst: displayName(dst) }), 3500);
      route();
    });
  }
  $('#mg-q', m).oninput = draw;
  draw();
}

/* ---------- 彈窗 ---------- */
function openModal(html) {
  const body = $('#modal-body'); body.innerHTML = html;
  $('#modal').classList.remove('hidden'); hydrate(body); return body;
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modal-body').innerHTML = ''; }

function editContact(c) {
  const F = [['name', t('f.name')], ['title', t('f.title')], ['company', t('f.company')], ['industry', t('f.industry')],
    ['phones', t('f.phones')], ['emails', t('f.emails')], ['website', t('f.website')], ['wechat', t('f.wechat')],
    ['address', t('f.address')], ['companySummary', t('f.companySummary')], ['memoryHook', t('f.memoryHook')]];
  const m = openModal(`<h3>${t('edit.title')}</h3><form id="ef">
    ${F.map(([k, l]) => `<label class="field"><span>${l}</span><input name="${k}" value="${esc(Array.isArray(c[k]) ? c[k].join(', ') : c[k])}"></label>`).join('')}
    <label class="field"><span>${t('f.warmth')}</span><select name="warmth">${['hot', 'warm', 'cold'].map(k => `<option value="${k}" ${c.warmth === k ? 'selected' : ''}>${t('w.' + k)}</option>`).join('')}</select></label>
    <label class="field"><span>${t('f.tags')}</span><input name="tags" value="${esc(c.tags.join(', '))}"></label>
    <button class="primary big">${t('save')}</button></form>`);
  $('#ef', m).onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.target);
    for (const [k] of F) c[k] = ['phones', 'emails'].includes(k) ? split(fd.get(k)) : String(fd.get(k)).trim();
    c.warmth = fd.get('warmth'); c.tags = split(fd.get('tags'));
    if (c.status === 'error') c.status = 'done';
    await saveContact(c); closeModal(); route();
  };
}

function noteModal(c) {
  const m = openModal(`<h3>${t('note.title')}</h3>
    <p class="muted small">${t('note.desc')}</p>
    <label class="field"><span>${t('note.event')}</span><input id="n-ev" value="${esc(settings.event)}" placeholder="${esc(t('note.eventPh'))}"></label>
    <label class="field"><span>${t('note.memo')}</span><textarea id="n-memo" rows="6" placeholder="${esc(t('note.memoPh'))}"></textarea></label>
    <button id="n-save" class="primary big">${aiReady() ? t('note.saveAI') : t('note.save')}</button>`);
  $('#n-save', m).onclick = async () => {
    const memo = $('#n-memo', m).value.trim(); if (!memo) return toast(t('note.empty'));
    c.interactions.push(normContact({ interactions: [{ at: new Date().toISOString(), event: $('#n-ev', m).value.trim(), memo }] }).interactions[0]);
    if (aiReady()) { c.status = 'pending'; c.origin = DEVICE_ID; }
    await saveContact(c); closeModal(); route(); processQueue();
  };
}

function compact(c, full = false) {
  return {
    name: c.name, title: c.title, company: c.company, industry: c.industry, warmth: c.warmth, score: c.score, tags: c.tags, memoryHook: c.memoryHook,
    interactions: c.interactions.map(i => ({ date: localDate(i.at), event: i.event, summary: i.summary || (i.memo || '').slice(0, full ? 3000 : 200), needs: i.needs, offers: i.offers })),
    openTasks: S.tasks.filter(tk => tk.contactId === c.id && !tk.done).map(tk => tk.action + (tk.due ? ` (${tk.due})` : '')),
  };
}
function followupModal(c) {
  const CH = { email: 'email (start line 1 with "Subject: ...", blank line, then body)', wechat: 'short chat message (LINE/WhatsApp/WeChat, under 150 words)', linkedin: 'LinkedIn message (under 300 characters)' };
  const m = openModal(`<h3>${t('fu.title', { name: esc(displayName(c)) })}</h3>
    <div class="seg" id="fu-ch"><button data-ch="email" class="sel">${t('fu.email')}</button><button data-ch="wechat">${t('fu.chat')}</button><button data-ch="linkedin">${t('fu.linkedin')}</button></div>
    <div id="fu-out" class="pre muted">${t('fu.hint')}</div>
    <div class="actions"><button id="fu-gen" class="primary">${t('fu.gen')}</button><button id="fu-copy">${t('fu.copy')}</button><a id="fu-mail" class="btn" hidden>${t('fu.send')}</a></div>`);
  let ch = 'email';
  $$('#fu-ch button', m).forEach(b => b.onclick = () => { ch = b.dataset.ch; $$('#fu-ch button', m).forEach(x => x.classList.toggle('sel', x === b)); });
  $('#fu-gen', m).onclick = async () => {
    const out = $('#fu-out', m), btn = $('#fu-gen', m);
    out.textContent = t('fu.writing'); btn.disabled = true;
    try {
      const text = (await gemini([{ text: `Write a post-trade-show follow-up ${CH[ch]}.
Requirements: reference specific topics we discussed and their needs; propose one clear, low-friction next step; warm and professional, no generic fluff; match the contact's language (default to ${dict()._aiLang} if unclear). Output only the message text.
My background: ${settings.myProfile || '(not provided)'}
Contact data: ${JSON.stringify(compact(c, true))}` }], false)).trim();
      out.textContent = text; out.classList.remove('muted');
      const a = $('#fu-mail', m);
      if (ch === 'email' && c.emails[0]) {
        const lines = text.split('\n'); let subj = t('fu.defaultSubj'), body = text;
        if (/^(主題|主题|Subject|件名)\s*[:：]/i.test(lines[0])) { subj = lines[0].replace(/^(主題|主题|Subject|件名)\s*[:：]\s*/i, ''); body = lines.slice(1).join('\n').trim(); }
        a.href = `mailto:${c.emails[0]}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`; a.hidden = false;
      } else a.hidden = true;
    } catch (e) { out.textContent = e.message; }
    btn.disabled = false;
  };
  $('#fu-copy', m).onclick = () => navigator.clipboard.writeText($('#fu-out', m).textContent).then(() => toast(t('copied')), () => toast(t('copyFail')));
}

function vcard(c) {
  const e = s => String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  const note = [c.memoryHook, ...c.interactions.map(i => `${localDate(i.at)} ${i.event}: ${i.summary || i.memo}`)].filter(Boolean).join('\n');
  const L = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${e(c.name || c.company)}`, `N:${e(c.name)};;;;`,
    c.company && `ORG:${e(c.company)}`, c.title && `TITLE:${e(c.title)}`,
    ...c.phones.map(p => `TEL;TYPE=WORK:${p}`), ...c.emails.map(m => `EMAIL;TYPE=WORK:${m}`),
    c.website && `URL:${c.website}`, c.address && `ADR;TYPE=WORK:;;${e(c.address)};;;;`, note && `NOTE:${e(note)}`, 'END:VCARD'].filter(Boolean);
  download(`${c.name || c.company || 'contact'}.vcf`, L.join('\r\n'), 'text/vcard');
}

/* =========================================================
 * 視圖 3：跟進（待辦 + 今日回顧）
 * ========================================================= */
function renderTasks() {
  const T = today();
  const open = S.tasks.filter(tk => !tk.done).sort(byDue);
  const done = S.tasks.filter(tk => tk.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const groups = [[t('tasks.overdue'), open.filter(tk => tk.due && tk.due < T)], [t('tasks.today'), open.filter(tk => tk.due === T)],
    [t('tasks.upcoming'), open.filter(tk => tk.due && tk.due > T)], [t('tasks.nodate'), open.filter(tk => !tk.due)]];
  const todays = S.contacts.filter(c => c.interactions.some(i => localDate(i.at) === T));
  const hot = todays.filter(c => c.warmth === 'hot');
  const deckList = todays.length ? todays : S.contacts.filter(c => c.warmth === 'hot').slice(0, 10);
  const cooling = S.contacts.filter(c => c.warmth === 'hot' && (Date.now() - new Date(lastAt(c))) / 864e5 > 45);
  $('#view').innerHTML = `
  <section class="card review"><h3>${t('tasks.review')}</h3>
    <p>${t('tasks.reviewBody', { n: todays.length, h: hot.length })}</p>
    ${deckList.length ? `<div class="actions"><button id="start-deck" class="primary">${t('tasks.startDeck', { n: deckList.length })}</button></div>` : ''}
    ${hot.slice(0, 12).map(c => `<a class="mini" href="#contact/${c.id}">${esc(displayName(c))}<span>${esc(c.company || '')}</span></a>`).join('')}
  </section>
  ${cooling.length ? `<section class="card"><h3>${t('tasks.cooling')}</h3>${cooling.map(c => `<a class="mini" href="#contact/${c.id}">${esc(displayName(c))}<span>${esc(localDate(lastAt(c)))}</span></a>`).join('')}</section>` : ''}
  ${groups.filter(g => g[1].length).map(([h, l]) => `<h3 class="sec">${h} <span class="muted">${l.length}</span></h3><div class="card list">${l.map(tk => taskRow(tk, true)).join('')}</div>`).join('') || `<div class="empty">${t('tasks.empty')}</div>`}
  ${done.length ? `<details class="sec"><summary>${t('tasks.done', { n: done.length })}</summary><div class="card list">${done.slice(0, 50).map(tk => taskRow(tk, true)).join('')}</div></details>` : ''}`;
  bindTaskChecks($('#view'));
  if ($('#start-deck')) $('#start-deck').onclick = () => reviewDeckModal(deckList);
}

function reviewDeckModal(list) {
  let idx = 0;
  function show() {
    if (idx >= list.length) { closeModal(); toast(t('tasks.deckDone'), 3000); route(); return; }
    const c = getC(list[idx].id) || list[idx];
    const last = c.interactions[c.interactions.length - 1] || {};
    const pic = c.cardImages[0] || c.facePhoto;
    const m = openModal(`<h3>${t('tasks.deckTitle', { i: idx + 1, n: list.length })}</h3>
      ${pic ? `<img class="deck-img" data-media="${pic}" alt="">` : ''}
      <div class="hero" style="margin-bottom:10px"><div class="grow">
        <h2 style="margin:0;font-size:18px">${esc(displayName(c))}</h2>
        <div class="sub">${esc([c.title, c.company].filter(Boolean).join(' · '))}</div>
      </div><a href="#contact/${c.id}" class="btn" id="dk-open">${t('act.edit')}</a></div>
      ${c.memoryHook ? `<div class="hook big">${esc(c.memoryHook)}</div>` : ''}
      ${(last.summary || last.memo) ? `<p class="small">${esc(last.summary || last.memo)}</p>` : ''}
      <div class="seg" id="dk-w" style="margin-bottom:10px">${['hot', 'warm', 'cold'].map(k => `<button data-w="${k}" class="${c.warmth === k ? 'sel' : ''}">${prioDot(k)}${t('w.' + k)}</button>`).join('')}</div>
      <div id="fu-out" class="pre muted">${t('fu.hint')}</div>
      <div class="actions">
        <button id="dk-gen" class="primary">${t('fu.gen')}</button>
        <button id="dk-copy">${t('tasks.deckCopyNext')}</button>
        <button id="dk-skip">${t('tasks.deckSkip')}</button>
      </div>`);
    $('#dk-open', m).onclick = () => closeModal();
    $$('#dk-w button', m).forEach(b => b.onclick = async () => {
      c.warmth = b.dataset.w; await saveContact(c);
      $$('#dk-w button', m).forEach(x => x.classList.toggle('sel', x === b));
    });
    let generated = '';
    $('#dk-gen', m).onclick = async () => {
      const out = $('#fu-out', m), btn = $('#dk-gen', m);
      out.textContent = t('fu.writing'); btn.disabled = true;
      try {
        generated = (await gemini([{ text: `Write a short, warm post-trade-show follow-up message (under 150 words, suitable for LINE/WhatsApp/Email) referencing what we discussed and proposing one clear next step. Match the contact's language (default ${dict()._aiLang}). Output only the message.\nMy background: ${settings.myProfile || '(not provided)'}\nContact: ${JSON.stringify(compact(c, true))}` }], false)).trim();
        out.textContent = generated; out.classList.remove('muted');
      } catch (e) { out.textContent = e.message; }
      btn.disabled = false;
    };
    $('#dk-copy', m).onclick = async () => {
      if (generated) navigator.clipboard.writeText(generated).catch(() => {});
      const openTk = S.tasks.find(tk => tk.contactId === c.id && !tk.done);
      if (openTk) { openTk.done = true; openTk.doneAt = new Date().toISOString(); await saveTask(openTk); }
      toast(t('tasks.deckMarked', { name: displayName(c) }));
      idx++; show();
    };
    $('#dk-skip', m).onclick = () => { idx++; show(); };
  }
  show();
}

/* =========================================================
 * 視圖 4：分析（KPI、分布、供需配對、AI 問答）
 * ========================================================= */
const countBy = items => { const m = new Map(); items.forEach(x => x && m.set(x, (m.get(x) || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1]); };
function bars(title, entries) {
  if (!entries.length) return '';
  const max = Math.max(...entries.map(e => e[1]));
  return `<section class="card"><h3>${title}</h3>${entries.map(([l, n]) =>
    `<div class="bar"><span class="bl" title="${esc(l)}">${esc(l)}</span><div class="bt"><i style="width:${(n / max * 100).toFixed(1)}%"></i></div><b>${n}</b></div>`).join('')}</section>`;
}
function grams(s) {
  s = String(s).toLowerCase(); const out = new Set();
  (s.match(/[a-z0-9]+/g) || []).forEach(w => w.length > 1 && out.add(w));
  s.replace(/[^\u4e00-\u9fff]/g, ' ').split(/\s+/).forEach(h => { for (let i = 0; i < h.length - 1; i++) out.add(h.slice(i, i + 2)); });
  return out;
}
function findMatches() {
  const items = S.contacts.map(c => ({ c, needs: uniq(c.interactions.flatMap(i => i.needs)), offers: uniq(c.interactions.flatMap(i => i.offers)) }));
  const best = new Map();
  for (const A of items) for (const need of A.needs) {
    const gn = grams(need); if (!gn.size) continue;
    for (const B of items) {
      if (A === B) continue;
      for (const offer of B.offers) {
        const go = grams(offer); if (!go.size) continue;
        let inter = 0; gn.forEach(g => go.has(g) && inter++);
        if (!inter || (inter < 2 && Math.min(gn.size, go.size) > 1)) continue;
        const score = inter / Math.sqrt(gn.size * go.size);
        if (score < 0.3) continue;
        const key = A.c.id + '>' + B.c.id;
        if (!best.has(key) || best.get(key).score < score) best.set(key, { a: A.c, b: B.c, need, offer, score });
      }
    }
  }
  return [...best.values()].sort((x, y) => y.score - x.score).slice(0, 12);
}
function renderInsights() {
  const C = S.contacts, T = S.tasks;
  const followed = C.filter(c => T.some(tk => tk.contactId === c.id && tk.done)).length;
  const kpis = [[t('ins.contacts'), C.length], [t('ins.hot'), C.filter(c => c.warmth === 'hot').length], [t('ins.open'), T.filter(tk => !tk.done).length], [t('ins.rate'), C.length ? Math.round(followed / C.length * 100) + '%' : '–']];
  const matches = findMatches();
  const presets = t('ins.presets');
  $('#view').innerHTML = `
  <div class="kpis">${kpis.map(([l, n]) => `<div class="kpi"><b>${n}</b><span>${l}</span></div>`).join('')}</div>
  <section class="card ai-box"><h3>${t('ins.ask')}</h3>
    <form id="ask" class="inline"><input name="q" placeholder="${esc(t('ins.askPh'))}" required><button class="primary">${t('ins.askBtn')}</button></form>
    <div class="chips small">${presets.map(q => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <div id="ask-out" class="pre md"></div>
  </section>
  <section class="card"><h3>${t('ins.match')}</h3>
    ${matches.length ? matches.map((m, idx) => `<div class="match"><a href="#contact/${m.a.id}">${esc(displayName(m.a))}</a> <span class="muted small">${esc(m.a.company)}</span> ${t('ins.needs')} <span class="chip need">${esc(m.need)}</span><br>
      ↔ <a href="#contact/${m.b.id}">${esc(displayName(m.b))}</a> <span class="muted small">${esc(m.b.company)}</span> ${t('ins.offers')} <span class="chip offer">${esc(m.offer)}</span>
      <div class="match-act"><button data-intro="${idx}">${t('ins.introBtn')}</button></div></div>`).join('')
      : `<div class="muted small">${t('ins.noMatch')}</div>`}
  </section>
  ${bars(t('ins.byEvent'), countBy(C.flatMap(c => uniq(c.interactions.map(i => i.event || t('ins.unspecified'))))))}
  ${bars(t('ins.byWarmth'), countBy(C.map(c => c.warmth ? t('w.' + c.warmth) : t('w.none'))))}
  ${bars(t('ins.byIndustry'), countBy(C.map(c => c.industry || t('ins.unknown'))).slice(0, 8))}
  ${bars(t('ins.topNeeds'), countBy(C.flatMap(c => c.interactions.flatMap(i => i.needs))).slice(0, 10))}
  ${bars(t('ins.topics'), countBy(C.flatMap(c => c.interactions.flatMap(i => i.topics))).slice(0, 12))}
  ${bars(t('ins.tags'), countBy(C.flatMap(c => c.tags)))}`;
  const out = $('#ask-out');
  const ask = async q => {
    if (!C.length) return toast(t('ins.noData'));
    out.textContent = t('ins.thinking');
    try {
      const text = await gemini([{ text: `You are my networking & business opportunity analyst. Today is ${today()}.
My background: ${settings.myProfile || '(not provided)'}
My network data (JSON):
${JSON.stringify(C.slice(0, 300).map(c => compact(c)))}

Question: ${q}

Reply in ${dict()._aiLang}. Name specific people (Name + Company) with clear reasons, give actionable next steps, and use clean bullet points.` }], false);
      out.innerHTML = md(text.trim());
    } catch (e) { out.textContent = e.message; }
  };
  $('#ask').onsubmit = e => { e.preventDefault(); ask(new FormData(e.target).get('q')); };
  $$('[data-q]').forEach(b => b.onclick = () => { $('#ask input').value = b.dataset.q; ask(b.dataset.q); });
  $$('[data-intro]').forEach(b => b.onclick = () => introModal(matches[Number(b.dataset.intro)]));
}

function introModal(m) {
  if (!m) return;
  const CH = { chat: 'short LINE/WhatsApp/WeChat message (under 180 words)', email: 'email (line 1 "Subject: ...", blank line, then body)' };
  const box = openModal(`<h3>${t('ins.introTitle')}</h3>
    <p class="small"><b>${esc(displayName(m.a))}</b> (${esc(m.a.company)}) ↔ <b>${esc(displayName(m.b))}</b> (${esc(m.b.company)})</p>
    <div class="seg" id="in-ch"><button data-ch="chat" class="sel">${t('fu.chat')}</button><button data-ch="email">${t('fu.email')}</button></div>
    <div id="fu-out" class="pre muted">${t('ins.introHint')}</div>
    <div class="actions"><button id="in-gen" class="primary">${t('fu.gen')}</button><button id="in-copy">${t('fu.copy')}</button></div>`);
  let ch = 'chat';
  $$('#in-ch button', box).forEach(b => b.onclick = () => { ch = b.dataset.ch; $$('#in-ch button', box).forEach(x => x.classList.toggle('sel', x === b)); });
  $('#in-gen', box).onclick = async () => {
    const out = $('#fu-out', box), btn = $('#in-gen', box);
    out.textContent = t('fu.writing'); btn.disabled = true;
    try {
      const text = (await gemini([{ text: `Write a warm, concise double-sided business introduction ${CH[ch]} introducing Person A and Person B whom I met at a trade show.
Person A: ${displayName(m.a)}, ${m.a.title} at ${m.a.company} — looking for: ${m.need}
Person B: ${displayName(m.b)}, ${m.b.title} at ${m.b.company} — offers: ${m.offer}
My background: ${settings.myProfile || '(not provided)'}
Reply in ${dict()._aiLang}. Output only the message.` }], false)).trim();
      out.textContent = text; out.classList.remove('muted');
    } catch (e) { out.textContent = e.message; }
    btn.disabled = false;
  };
  $('#in-copy', box).onclick = () => navigator.clipboard.writeText($('#fu-out', box).textContent).then(() => toast(t('copied')), () => toast(t('copyFail')));
}

/* =========================================================
 * 視圖 5：設定 & 資料
 * ========================================================= */
function renderSettings() {
  const ss = Sync.state(), pOn = proxyActive(), aiOn = aiReady(), gxOn = !!GExport.clientId(), demoN = S.contacts.filter(isDemoContact).length;
  const syncBadge = ss.status === 'error' ? t('st.error') : ss.user ? t('set.stOn') : ss.configured ? t('set.stWait') : t('set.stOff');
  $('#view').innerHTML = `
  <section class="card"><h3>${t('set.overview')}</h3>
    <div class="status-grid">
      <button type="button" class="st-pill ${aiOn ? 'on' : ''}" data-jump="#sec-basic"><b>AI</b><span>${aiOn ? t('set.stOn') : t('set.stOff')}</span></button>
      <button type="button" class="st-pill ${ss.user && ss.status !== 'error' ? 'on' : ''}" data-jump="#fold-sync"><b>Cloud Sync</b><span>${syncBadge}</span></button>
      <button type="button" class="st-pill ${gxOn ? 'on' : ''}" data-jump="#fold-gx"><b>Google Export</b><span>${gxOn ? t('set.stOn') : t('set.stOff')}</span></button>
    </div>
  </section>
  <section class="card" id="sec-basic"><h3>${t('set.basic')}</h3>
    <label class="field"><span>${t('set.uiLang')}</span><select id="s-uiLang">${Object.entries(LANGS).map(([k, lbl]) => `<option value="${k}" ${settings.uiLang === k ? 'selected' : ''}>${lbl}</option>`).join('')}</select></label>
    ${pOn ? `<div class="alert info"><b>${t('set.proxyOn')}</b><br>${t('set.proxyDesc')}${aiQuota ? `<br><span class="small">${t('set.proxyQuota', { r: aiQuota.remaining, l: aiQuota.limit })}</span>` : ''}</div>` : ''}
    ${pOn && settings.apiKey ? `<div class="alert">${t('set.legacyWarn')}<div class="actions" style="margin:8px 0 0"><button type="button" id="s-purge" class="danger">${t('set.purgeKey')}</button></div></div>` : ''}
    <div class="actions"><button id="s-test">${t('set.test')}</button> <span id="s-test-out" class="small muted"></span></div>
    <label class="field"><span>${t('set.profile')}</span><textarea id="s-profile" rows="3" placeholder="${esc(t('set.profilePh'))}">${esc(settings.myProfile)}</textarea></label>
  </section>
  <details class="card fold sync-card" id="fold-sync" ${(syncSent || ss.status === 'error' || (ss.configured && !ss.user)) ? 'open' : ''}>
    <summary>${t('sync.title')} <span class="badge">${syncBadge}</span></summary>
    <div class="fold-body" id="sync-card">${syncCardHTML()}</div>
  </details>
  <details class="card fold gexport-card" id="fold-gx">
    <summary>${t('gx.title')} <span class="badge">${gxOn ? t('set.stOn') : t('set.stOff')}</span></summary>
    <div class="fold-body" id="gx-card">${gexportCardHTML()}</div>
  </details>
  <details class="card fold" id="fold-ai" ${!pOn && !settings.apiKey ? 'open' : ''}>
    <summary>${t('set.advAI')}</summary>
    <div class="fold-body">
      <label class="task" style="padding-top:0;border-bottom:1px solid var(--line);margin-bottom:10px">
        <input id="s-useProxy" type="checkbox" ${settings.useProxy ? 'checked' : ''}>
        <div class="grow"><div>${t('set.useProxyToggle')}</div></div>
      </label>
      <label class="task" style="padding-top:0;border-bottom:1px solid var(--line);margin-bottom:10px">
        <input id="s-useOcr" type="checkbox" ${settings.useOcr ? 'checked' : ''}>
        <div class="grow"><div>${t('set.useOcrToggle')}</div><div class="small muted">${t('set.useOcrHint')}</div></div>
      </label>
      <label class="field"><span>${t('set.model')}</span>
        <div class="inline" style="margin-top:0">
          <select id="s-model">
            ${uniq([settings.model, 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash'].filter(Boolean)).map(m => `<option value="${esc(m)}" ${settings.model === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
          </select>
          <button id="s-models" type="button" style="white-space:nowrap">${t('set.loadModels')}</button>
        </div>
        <span id="s-models-out" class="small muted"></span>
      </label>
      <label class="field"><span>${t('set.voiceLang')}</span><select id="s-lang">${[['zh-TW', '繁體中文（台灣）'], ['zh-CN', '普通话（简体）'], ['yue-Hant-HK', '粵語'], ['en-US', 'English'], ['ja-JP', '日本語'], ['ko-KR', '한국어']].map(([v, l]) => `<option value="${v}" ${settings.lang === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      ${!pOn ? `<hr style="border:none;border-top:1px dashed var(--line);margin:12px 0">
      <div class="small" style="font-weight:600;margin-bottom:4px">${t('set.localKeyTitle')}</div>
      <p class="small" style="color:var(--hot);margin:0 0 8px">${t('set.localKeyWarn')}</p>
      <label class="field"><span>Gemini API Key</span><input id="s-key" type="password" value="${esc(settings.apiKey)}" placeholder="AIza…" autocomplete="off"></label>
      <p class="muted small">${t('set.keyHint')}</p>
      ${settings.apiKey ? `<button type="button" id="s-purge2" class="danger">${t('set.purgeKey')}</button>` : ''}` : ''}
    </div>
  </details>
  <details class="card fold" id="fold-data">
    <summary>${t('set.data')}</summary>
    <div class="fold-body">
      <div class="actions">
        <button id="s-csv">${t('set.csv')}</button>
        <button id="s-json">${t('set.backup')}</button>
        <label class="btn">${t('set.import')}<input id="s-import" type="file" accept=".json,application/json" hidden></label>
        <button id="s-demo">${t('set.demo')}</button>
        ${demoN ? `<button id="s-clrdemo" class="danger">${t('demo.clear')} (${demoN})</button>` : ''}
        <button id="s-clear" class="danger">${t('set.clear')}</button>
      </div>
      <p class="muted small">${t('set.dataNote', { c: S.contacts.length, t: S.tasks.length })}</p>
    </div>
  </details>
  <section class="card"><h3>${t('set.privacy')}</h3>
    <p class="muted small">${t('set.privacyBody')}</p>
  </section>
  <p class="center muted small">${t('set.about')}</p>`;
  $$('[data-jump]').forEach(b => b.onclick = () => {
    const el = $(b.dataset.jump); if (!el) return;
    if (el.tagName === 'DETAILS') el.open = true;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  const purgeKey = () => {
    settings.apiKey = '';
    saveSettings();
    toast(t('set.purgedKey'), 4500);
    renderSettings();
  };
  if ($('#s-purge')) $('#s-purge').onclick = purgeKey;
  if ($('#s-purge2')) $('#s-purge2').onclick = purgeKey;

  const save = () => {
    const prevLang = settings.uiLang, prevProfile = settings.myProfile, prevModel = settings.model, prevProxy = settings.useProxy;
    settings.uiLang = $('#s-uiLang').value;
    settings.useProxy = $('#s-useProxy').checked;
    settings.useOcr = $('#s-useOcr').checked;
    settings.apiKey = $('#s-key') ? $('#s-key').value.trim() : settings.apiKey;
    settings.model = $('#s-model').value.trim() || 'gemini-flash-latest';
    settings.lang = $('#s-lang').value;
    settings.myProfile = $('#s-profile').value;
    if (settings.uiLang !== prevLang) settings.lang = dict()._voice;
    if (settings.myProfile !== prevProfile || settings.model !== prevModel) savePrefs(); else saveSettings();
    applyLang(); updateTop();
    if (settings.uiLang !== prevLang || settings.useProxy !== prevProxy) renderSettings();
  };
  $$('#s-uiLang,#s-useProxy,#s-useOcr,#s-key,#s-model,#s-lang,#s-profile').forEach(el => el.onchange = () => { save(); toast(t('set.saved')); processQueue(); });
  $('#s-models').onclick = async () => {
    save();
    const o = $('#s-models-out') || $('#s-test-out'); o.textContent = t('set.testing');
    try {
      let ms = [];
      if (proxyActive()) {
        const token = await Sync.accessToken();
        if (!token) throw new Error(t('ai.noKey'));
        const r = await fetch(Sync.fnUrl('gemini-proxy'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token, 'apikey': Sync.cfg().key },
          body: JSON.stringify({ action: 'models' }),
        });
        const d = await r.json().catch(() => ({}));
        if (r.status === 404) throw new Error(t('proxy.notFound'));
        if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
        ms = Array.isArray(d.models) ? d.models : [];
      } else {
        if (!settings.apiKey) throw new Error(t('ai.noKey'));
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models', { headers: { 'x-goog-api-key': settings.apiKey } });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        ms = (d.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, '')).filter(n => /gemini/i.test(n));
      }
      if (ms.length) {
        const sel = $('#s-model');
        const nextVal = ms.includes(settings.model) ? settings.model : (ms.find(n => /flash-latest/i.test(n)) || ms.find(n => /flash/i.test(n)) || ms[0]);
        sel.innerHTML = ms.map(n => `<option value="${esc(n)}" ${n === nextVal ? 'selected' : ''}>${esc(n)}</option>`).join('');
        if (nextVal !== settings.model) { sel.value = nextVal; save(); }
      }
      o.textContent = t('set.modelsLoaded', { n: ms.length });
    } catch (e) { o.textContent = e.message.slice(0, 120); }
  };
  $('#s-test').onclick = async () => {
    save(); const o = $('#s-test-out'); o.textContent = t('set.testing');
    try { const tx = await gemini([{ text: 'Reply only "OK"' }], false); o.textContent = t('set.testOk') + tx.trim().slice(0, 20); processQueue(); }
    catch (e) { o.textContent = '❌ ' + e.message.slice(0, 120); }
  };
  $('#s-csv').onclick = exportCSV;
  $('#s-json').onclick = exportJSON;
  $('#s-import').onchange = e => e.target.files[0] && importJSON(e.target.files[0]);
  $('#s-demo').onclick = loadDemo;
  if ($('#s-clrdemo')) $('#s-clrdemo').onclick = clearDemoData;
  $('#s-clear').onclick = async () => {
    const cloud = !!Sync.state().user;
    if (!confirm(t('set.clearConfirm') + (cloud ? t('sync.clearCloud') : ''))) return;
    if (cloud) {
      S.contacts.forEach(c => Sync.mark('contact', c.id, true));
      S.tasks.forEach(tk => Sync.mark('task', tk.id, true));
      Sync.removeMedia(S.contacts.flatMap(c => [...c.cardImages, c.facePhoto, ...c.interactions.map(i => i.audioId)].filter(Boolean)));
    }
    await Promise.all(['contacts', 'tasks', 'media'].map(s => DB.clear(s)));
    S.contacts = []; S.tasks = []; urlCache.clear(); toast(t('set.cleared')); route();
  };
  bindSyncCard();
  bindGExportCard();
}

/* ---------- Google Drive / Sheets 匯出卡片 ---------- */
function gexportCardHTML() {
  const cid = GExport.clientId();
  const hasCfg = !!((window.EXPOTIST_CONFIG || {}).googleClientId || '').trim();
  return `<p class="muted small">${t('gx.desc')}</p>
    ${!hasCfg ? `<label class="field"><span>${t('gx.clientId')}</span><input id="gx-cid" value="${esc(settings.googleClientId || '')}" placeholder="123456789-xxxx.apps.googleusercontent.com" autocomplete="off"></label>` : ''}
    <div class="actions">
      <button id="gx-all" class="primary">${t('gx.btnAll')}</button>
      <button id="gx-sheets">${t('gx.btnSheets')}</button>
      <button id="gx-drive">${t('gx.btnDrive')}</button>
    </div>
    <p id="gx-status" class="small muted">${settings.gexportAt ? esc(t('gx.last', { t: fmtDate(settings.gexportAt) })) : ''}</p>
    ${(safeUrl(settings.googleSheetUrl) || safeUrl(settings.gdriveFolderUrl)) ? `<div class="actions">
      ${safeUrl(settings.googleSheetUrl) ? `<a class="btn" href="${esc(safeUrl(settings.googleSheetUrl))}" target="_blank" rel="noopener noreferrer">${t('gx.openSheet')}</a>` : ''}
      ${safeUrl(settings.gdriveFolderUrl) ? `<a class="btn" href="${esc(safeUrl(settings.gdriveFolderUrl))}" target="_blank" rel="noopener noreferrer">${t('gx.openDrive')}</a>` : ''}
    </div>` : ''}
    ${!cid ? `<p class="muted small">${t('gx.guide')}</p>` : ''}`;
}
function bindGExportCard() {
  const box = $('#gx-card'); if (!box) return;
  GExport.preload();
  const inp = $('#gx-cid', box);
  if (inp) inp.onchange = () => { settings.googleClientId = inp.value.trim(); savePrefs(); GExport.preload(); toast(t('set.saved')); };
  const run = mode => () => {
    if (inp && inp.value.trim() !== (settings.googleClientId || '')) { settings.googleClientId = inp.value.trim(); savePrefs(); }
    const st = $('#gx-status', box);
    const btns = $$('#gx-all,#gx-sheets,#gx-drive', box);
    btns.forEach(b => { b.disabled = true; });
    GExport.run(mode, (msg, kind) => {
      if (st) { st.textContent = msg; st.style.color = kind === 'err' ? 'var(--hot)' : kind === 'ok' ? 'var(--ok)' : ''; }
      if (kind === 'ok' || kind === 'err') {
        btns.forEach(b => { b.disabled = false; });
        if (kind === 'ok') { box.innerHTML = gexportCardHTML(); bindGExportCard(); $('#gx-status', box).textContent = msg; $('#gx-status', box).style.color = 'var(--ok)'; }
      }
    });
  };
  $('#gx-all', box).onclick = run('all');
  $('#gx-sheets', box).onclick = run('sheets');
  $('#gx-drive', box).onclick = run('drive');
}

/* ---------- 雲端同步卡片 ---------- */
let syncEmail = '', syncSent = false;
function syncCardHTML() {
  const s = Sync.state();
  if (!s.configured) {
    const c = Sync.cfg();
    return `<p class="muted small">${t('sync.desc')}</p>
      <label class="field"><span>${t('sync.url')}</span><input id="sy-url" value="${esc(c.url)}" placeholder="https://xxxx.supabase.co" autocomplete="off"></label>
      <label class="field"><span>${t('sync.key')}</span><input id="sy-key" value="${esc(c.key)}" placeholder="eyJhbGciOi… / sb_publishable_…" autocomplete="off"></label>
      <button id="sy-save" class="primary">${t('sync.saveCfg')}</button>
      <p class="muted small">${t('sync.guide')}</p>`;
  }
  const stLine = `<p class="small" id="sync-status">${syncStatusText(s)}</p>`;
  if (!s.user) {
    return `${stLine}
      <label class="field"><span>${t('sync.email')}</span><input id="sy-email" type="email" value="${esc(syncEmail)}" placeholder="you@example.com" autocomplete="email"></label>
      <label class="field"><span>${t('sync.pw')}</span><input id="sy-pw" type="password" placeholder="••••••" autocomplete="current-password"></label>
      <div class="actions">
        <button id="sy-login" class="primary">${t('sync.loginPw')}</button>
        <button id="sy-reg">${t('sync.regPw')}</button>
        <button id="sy-send">${t('sync.sendLink')}</button>
      </div>
      <p class="muted small">${t('sync.pwHint')}</p>
      ${syncSent ? `<p class="alert info">${t('sync.sent')}</p>
      <div class="inline"><input id="sy-code" inputmode="numeric" placeholder="${esc(t('sync.code'))}" maxlength="10"><button id="sy-verify">${t('sync.verify')}</button></div>` : ''}
      <div class="actions"><button id="sy-reset" class="danger">${t('sync.reset')}</button></div>`;
  }
  return `<p><b>${t('sync.signedIn', { email: esc(s.user.email || '') })}</b></p>${stLine}
    <div class="actions">
      <button id="sy-now" class="primary">${t('sync.now')}</button>
      <button id="sy-share">${t('sync.share')}</button>
      <button id="sy-out">${t('sync.signOut')}</button>
      <button id="sy-wipe" class="danger">${t('sync.signOutWipe')}</button>
    </div>`;
}
function syncStatusText(s = Sync.state()) {
  let txt = t('sync.st.' + s.status) || s.status;
  if (s.status === 'error') txt += esc(String(s.error).slice(0, 160));
  if (s.lastSync && s.user) txt += ' · ' + t('sync.last', { t: esc(fmtDate(s.lastSync)) });
  if (s.pending && s.user) txt += ' · ' + t('sync.pending', { n: s.pending });
  return txt;
}
function bindSyncCard() {
  const box = $('#sync-card'); if (!box) return;
  const on = (sel, fn) => { const el = $(sel, box); if (el) el.onclick = fn; };
  on('#sy-save', () => {
    const url = $('#sy-url', box).value.trim(), key = $('#sy-key', box).value.trim();
    if (!/^https:\/\/.+/.test(url) || key.length < 20) return toast('URL / Key ❌');
    Sync.saveConfig(url, key); toast(t('sync.cfgSaved'));
    setTimeout(() => location.reload(), 400);
  });
  on('#sy-login', async () => {
    syncEmail = $('#sy-email', box).value.trim();
    const pw = $('#sy-pw', box).value;
    if (!/^\S+@\S+\.\S+$/.test(syncEmail) || pw.length < 6) return toast(t('sync.pw'));
    const b = $('#sy-login', box); b.disabled = true;
    try { await Sync.signInPw(syncEmail, pw); toast(t('sync.st.idle')); }
    catch (e) { toast(e.message, 5000); b.disabled = false; }
  });
  on('#sy-reg', async () => {
    syncEmail = $('#sy-email', box).value.trim();
    const pw = $('#sy-pw', box).value;
    if (!/^\S+@\S+\.\S+$/.test(syncEmail) || pw.length < 6) return toast(t('sync.pw'));
    const b = $('#sy-reg', box); b.disabled = true;
    try {
      const signedIn = await Sync.signUpPw(syncEmail, pw);
      if (!signedIn) toast(t('sync.needConfirm'), 6000);
    } catch (e) { toast(e.message, 5000); b.disabled = false; }
  });
  on('#sy-send', async () => {
    syncEmail = $('#sy-email', box).value.trim();
    if (!/^\S+@\S+\.\S+$/.test(syncEmail)) return toast(t('sync.email') + ' ❌');
    const b = $('#sy-send', box); b.disabled = true;
    try { await Sync.signIn(syncEmail); syncSent = true; rerenderSyncCard(); }
    catch (e) { toast('❌ ' + e.message, 5000); b.disabled = false; }
  });
  on('#sy-verify', async () => {
    const code = $('#sy-code', box).value.trim(); if (!code) return;
    try { await Sync.verify(syncEmail, code); syncSent = false; toast('✅'); }
    catch (e) { toast('❌ ' + e.message, 5000); }
  });
  on('#sy-reset', () => { if (confirm(t('sync.resetConfirm'))) { Sync.resetConfig(); location.reload(); } });
  on('#sy-now', () => Sync.syncNow());
  on('#sy-share', () => navigator.clipboard.writeText(Sync.shareLink()).then(() => toast(t('sync.shareDone'), 6000), () => prompt('Link', Sync.shareLink())));
  on('#sy-out', async () => { await Sync.signOut(); rerenderSyncCard(); updateGate(); });
  on('#sy-wipe', async () => {
    if (!confirm(t('sync.wipeConfirm'))) return;
    await Promise.all(['contacts', 'tasks', 'media'].map(s => DB.clear(s)));
    S.contacts = []; S.tasks = []; urlCache.clear();
    Object.assign(settings, { apiKey: '', myProfile: '', event: '', googleClientId: '', googleSheetId: '', googleSheetUrl: '', gdriveFolderUrl: '', gexportAt: '', prefsAt: '' });
    localStorage.removeItem(SETTINGS_KEY);
    Sync.clearLocalState();
    aiQuota = null;
    await Sync.signOut();
    toast(t('set.cleared'));
    updateGate();
  });
}
function rerenderSyncCard() {
  const box = $('#sync-card'); if (!box) return;
  const em = $('#sy-email', box); if (em) syncEmail = em.value;
  box.innerHTML = syncCardHTML(); bindSyncCard();
}

function exportCSV() {
  const cols = t('csv');
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = S.contacts.map(c => {
    const last = c.interactions[c.interactions.length - 1] || {};
    return [c.name, c.title, c.company, c.industry, c.phones.join(' / '), c.emails.join(' / '), c.website, c.wechat, c.address,
      t('w.' + (c.warmth || 'none')), c.score, c.tags.join(', '), c.memoryHook, uniq(c.interactions.map(i => i.event)).join(', '),
      uniq(c.interactions.flatMap(i => i.needs)).join(', '), uniq(c.interactions.flatMap(i => i.offers)).join(', '),
      last.summary || last.memo, S.tasks.filter(tk => tk.contactId === c.id && !tk.done).map(tk => tk.action).join('; '), localDate(lastAt(c))].map(q).join(',');
  });
  download(`expotist-${today()}.csv`, '\ufeff' + [cols.map(q).join(','), ...rows].join('\r\n'), 'text/csv');
}
async function exportJSON() {
  toast(t('set.packing'));
  const media = [];
  for (const m of await DB.all('media')) media.push({ id: m.id, type: m.blob.type, data: await b64(m.blob) });
  const { apiKey, ...safeSettings } = settings;
  download(`expotist-backup-${today()}.json`, JSON.stringify({ app: 'expotist', version: 1, exportedAt: new Date().toISOString(), settings: safeSettings, contacts: S.contacts, tasks: S.tasks, media }), 'application/json');
}
async function importJSON(file) {
  try {
    const d = JSON.parse(await file.text());
    if (!['expotist', 'cardlink'].includes(d.app)) throw new Error(t('set.notBackup'));
    for (const m of d.media || []) {
      const bin = Uint8Array.from(atob(m.data), ch => ch.charCodeAt(0));
      await DB.put('media', { id: m.id, blob: new Blob([bin], { type: m.type }) });
      Sync.markMedia(m.id);
    }
    for (const c of d.contacts || []) await saveContact(normContact(c));
    for (const tk of d.tasks || []) await saveTask(tk);
    toast(t('set.imported', { n: (d.contacts || []).length })); route();
  } catch (e) { toast(t('set.importFail') + e.message, 4000); }
}

/* ---------- 示範資料（依目前語言產生） ---------- */
const DEMO_META = [
  { phones: ['+86 138 0013 8000'], emails: ['liming@huachi-demo.com'], website: 'huachi-demo.com', wechat: 'liming_hc', warmth: 'hot', score: 5, tagKeys: ['client', 'partner'], days: [92, 0] },
  { phones: ['+60 12-345 6789'], emails: ['weiming@klauto-demo.my'], warmth: 'hot', score: 4, tagKeys: ['distributor'], days: [0] },
  { emails: ['k.sato@osaka-seimitsu-demo.jp'], warmth: 'warm', score: 3, tagKeys: ['client'], days: [1] },
  { phones: ['+86 139 1234 5678'], emails: ['chenjing@xunban-demo.cn'], wechat: 'cj_pcb', warmth: 'warm', score: 3, tagKeys: ['supplier'], days: [1] },
  { emails: ['sarah@greenfield-demo.vc'], warmth: 'warm', score: 4, tagKeys: ['investor'], days: [93] },
  { phones: ['+86 137 0000 1111'], warmth: 'cold', score: 2, tagKeys: ['supplier'], days: [91] },
  { emails: ['yating@zhilian-demo.tw'], wechat: 'yating_iot', warmth: 'hot', score: 4, tagKeys: ['partner', 'client'], days: [0] },
  { emails: ['zhaolei@gongkong-demo.com'], warmth: 'cold', score: 2, tagKeys: ['media'], days: [92] },
];
async function loadDemo() {
  const D = DEMO[settings.uiLang] || DEMO['zh-TW'];
  const evA = D.events[0], evB = settings.event || D.events[1];
  const created = [];
  for (let idx = 0; idx < D.people.length; idx++) {
    const p = D.people[idx], m = DEMO_META[idx];
    const c = normContact({
      demo: true,
      name: p.name, title: p.title, company: p.company, industry: p.industry, memoryHook: p.hook,
      phones: m.phones || [], emails: m.emails || [], website: m.website || '', wechat: m.wechat || '',
      warmth: m.warmth, score: m.score, tags: m.tagKeys.map(k => t('tag.' + k)), status: 'done',
      interactions: p.ix.map((ix, j) => Object.assign({}, ix, {
        at: daysAgoISO(m.days[j], 9 + Math.floor(Math.random() * 8)),
        event: m.days[j] > 30 ? evA : evB,
      })),
    });
    await saveContact(c); created.push(c);
  }
  const [li, tan, sato, chen, sarah, , lin] = created;
  const taskSpecs = [
    [li, 0, 5, 'me'], [li, 1, 20, 'me'], [tan, 2, 2, 'me'], [tan, 3, 0, 'me'],
    [sato, 4, -2, 'me'], [chen, 5, 7, 'them'], [sarah, 6, -60, 'me', true], [lin, 7, 1, 'me'],
  ];
  for (const [c, ti, dueDays, owner, done] of taskSpecs) {
    await saveTask({ id: uid(), contactId: c.id, action: D.tasks[ti], due: addDays(dueDays), owner, done: !!done, doneAt: done ? daysAgoISO(85) : null, createdAt: new Date().toISOString() });
  }
  if (!settings.event) { settings.event = evB; saveSettings(); }
  toast(t('set.demoLoaded')); location.hash = '#contacts'; route();
}

/* ---------- 啟動 ---------- */
(async function init() {
  Sync.consumeLink();
  const authReturn = /access_token|error_description|[?&]code=/.test(location.hash + location.search);
  await DB.open();
  const [cs, ts] = await Promise.all([DB.all('contacts'), DB.all('tasks')]);
  S.contacts = cs.map(normContact).map(c => (c.status === 'processing' ? Object.assign(c, { status: 'pending' }) : c));
  S.tasks = ts;
  applyLang();
  // 雲端同步與登入閘門
  Sync.on(() => {
    updateTop();
    updateGate();
    const st = $('#sync-status');
    const card = $('#sync-card');
    if (card && (!st || card.dataset.user !== String(!!Sync.state().user))) { rerenderSyncCard(); card.dataset.user = String(!!Sync.state().user); }
    else if (st) st.innerHTML = syncStatusText();
  });
  window.addEventListener('expotist:synced', () => { urlCache.clear(); refresh(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') Sync.syncNow(); });
  setInterval(() => { if (document.visibilityState === 'visible') Sync.syncNow(); }, 45000);
  if (authReturn) {
    await Sync.init();
    history.replaceState(null, '', location.pathname + '#settings');
  } else await Sync.init();
  window.addEventListener('hashchange', route);
  window.addEventListener('online', () => { updateTop(); processQueue(); Sync.syncNow(); });
  window.addEventListener('offline', updateTop);
  $('#modal').onclick = e => { if (e.target.id === 'modal' || e.target.classList.contains('modal-x')) closeModal(); };
  $('#event-pill').onclick = eventManagerModal;
  $('#lang-pill').onclick = () => {
    const order = ['zh-TW', 'en', 'zh-CN'];
    settings.uiLang = order[(order.indexOf(settings.uiLang) + 1) % order.length];
    settings.lang = dict()._voice;
    saveSettings(); applyLang(); route();
  };
  route();
  updateGate();
  processQueue();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js?v=7.4').catch(() => {});
})();

/* ---------- 登入閘門（僅在已設定雲端且未登入時鎖定介面） ---------- */
let gateRendered = '';
function updateGate() {
  const gate = $('#auth-gate');
  if (!gate) return;
  const ss = Sync.state();
  const locked = ss.configured && !ss.user;
  document.body.classList.toggle('gated', locked);
  gate.classList.toggle('hidden', !locked);
  if (!locked) { gateRendered = ''; return; }
  const key = `${settings.uiLang}|${ss.status}|${syncSent}|${ss.error}`;
  if (gateRendered === key && gate.innerHTML) return;
  gateRendered = key;
  const langLabel = { 'zh-TW': '繁', en: 'EN', 'zh-CN': '简' }[settings.uiLang] || '繁';
  if (ss.status === 'loading') {
    gate.innerHTML = `<div class="auth-card"><div class="auth-head">
      <img src="icon.svg" alt="expotist"><h1>${t('gate.title')}</h1><small>${t('gate.sub')}</small>
      <p>${t('gate.loading')}</p></div></div>`;
    return;
  }
  gate.innerHTML = `<div class="auth-card">
    <div class="auth-top"><button type="button" id="gt-lang" class="lang-btn">${langLabel}</button></div>
    <div class="auth-head">
      <img src="icon.svg" alt="expotist"><h1>${t('gate.title')}</h1><small>${t('gate.sub')}</small>
      <p>${t('gate.desc')}</p>
    </div>
    ${ss.status === 'error' ? `<div class="alert">${esc(String(ss.error).slice(0, 160))}</div>` : ''}
    <form id="gt-form">
      <label class="field"><span>${t('sync.email')}</span><input id="gt-email" type="email" value="${esc(syncEmail)}" placeholder="you@example.com" autocomplete="email" required></label>
      <label class="field"><span>${t('sync.pw')}</span><input id="gt-pw" type="password" placeholder="••••••" autocomplete="current-password"></label>
      <div class="actions">
        <button type="submit" id="gt-login" class="primary grow">${t('sync.loginPw')}</button>
        <button type="button" id="gt-reg">${t('sync.regPw')}</button>
      </div>
    </form>
    ${syncSent ? `<p class="alert info">${t('sync.sent')}</p>
      <div class="inline"><input id="gt-code" inputmode="numeric" placeholder="${esc(t('sync.code'))}" maxlength="10"><button type="button" id="gt-verify">${t('sync.verify')}</button></div>` : ''}
    <div class="actions" style="margin-top:8px;justify-content:space-between">
      <button type="button" id="gt-otp" style="font-size:12.5px">${t('sync.sendLink')}</button>
      <button type="button" id="gt-reset" class="danger" style="font-size:12.5px">${t('gate.reset')}</button>
    </div>
    <p class="muted small center" style="margin:14px 0 0">${t('gate.offlineNote')}</p>
  </div>`;
  $('#gt-lang', gate).onclick = () => {
    const order = ['zh-TW', 'en', 'zh-CN'];
    settings.uiLang = order[(order.indexOf(settings.uiLang) + 1) % order.length];
    settings.lang = dict()._voice;
    saveSettings(); applyLang(); gateRendered = ''; updateGate();
  };
  $('#gt-form', gate).onsubmit = async e => {
    e.preventDefault();
    syncEmail = $('#gt-email', gate).value.trim();
    const pw = $('#gt-pw', gate).value;
    if (!/^\S+@\S+\.\S+$/.test(syncEmail) || pw.length < 6) return toast(t('sync.pw'));
    const b = $('#gt-login', gate); b.disabled = true;
    try { await Sync.signInPw(syncEmail, pw); toast(t('sync.st.idle')); }
    catch (err) { toast(err.message, 5000); b.disabled = false; }
  };
  $('#gt-reg', gate).onclick = async () => {
    syncEmail = $('#gt-email', gate).value.trim();
    const pw = $('#gt-pw', gate).value;
    if (!/^\S+@\S+\.\S+$/.test(syncEmail) || pw.length < 6) return toast(t('sync.pw'));
    const b = $('#gt-reg', gate); b.disabled = true;
    try {
      const signedIn = await Sync.signUpPw(syncEmail, pw);
      if (!signedIn) toast(t('sync.needConfirm'), 6000);
    } catch (err) { toast(err.message, 5000); b.disabled = false; }
  };
  $('#gt-otp', gate).onclick = async () => {
    syncEmail = $('#gt-email', gate).value.trim();
    if (!/^\S+@\S+\.\S+$/.test(syncEmail)) return toast(t('sync.email') + ' ❌');
    const b = $('#gt-otp', gate); b.disabled = true;
    try { await Sync.signIn(syncEmail); syncSent = true; gateRendered = ''; updateGate(); }
    catch (err) { toast('❌ ' + err.message, 5000); b.disabled = false; }
  };
  if ($('#gt-verify', gate)) $('#gt-verify', gate).onclick = async () => {
    const code = $('#gt-code', gate).value.trim(); if (!code) return;
    try { await Sync.verify(syncEmail, code); syncSent = false; toast('✅'); }
    catch (err) { toast('❌ ' + err.message, 5000); }
  };
  $('#gt-reset', gate).onclick = () => { if (confirm(t('sync.resetConfirm'))) { Sync.resetConfig(); location.reload(); } };
}

/* ---------- 展會管理彈窗（切換 / 新增 / 批次重新命名） ---------- */
function eventManagerModal() {
  const counts = new Map();
  S.contacts.forEach(c => uniq(c.interactions.map(i => i.event).filter(Boolean)).forEach(ev => counts.set(ev, (counts.get(ev) || 0) + 1)));
  if (settings.event && !counts.has(settings.event)) counts.set(settings.event, 0);
  const events = [...counts.entries()].sort((a, b) => (a[0] === settings.event ? -1 : b[0] === settings.event ? 1 : b[1] - a[1]));
  const m = openModal(`<h3>${t('ev.title')}</h3>
    <label class="field"><span>${t('ev.current')}</span>
      <div class="inline" style="margin-top:0">
        <input id="ev-in" value="${esc(settings.event)}" placeholder="${esc(t('cap.eventPh'))}">
        <button id="ev-apply" class="primary" style="white-space:nowrap">${t('ev.apply')}</button>
      </div>
    </label>
    <p class="small muted" style="margin:14px 0 6px">${t('ev.list')}</p>
    <div>${events.length ? events.map(([name, n]) => `<div class="ev-row">
      <div class="grow"><div class="ev-name">${esc(name)} ${name === settings.event ? `<span class="badge">${t('ev.active')}</span>` : ''}</div>
      <div class="small muted">${t('ev.count', { n })}</div></div>
      <div class="ev-acts">
        ${name !== settings.event ? `<button data-ev-sw="${esc(name)}">${t('ev.switch')}</button>` : ''}
        <button data-ev-rn="${esc(name)}">${t('ev.rename')}</button>
      </div></div>`).join('') : `<p class="muted small">${t('ev.none')}</p>`}</div>`);
  $('#ev-apply', m).onclick = () => {
    settings.event = $('#ev-in', m).value.trim(); savePrefs(); closeModal(); route();
  };
  $$('[data-ev-sw]', m).forEach(b => b.onclick = () => {
    settings.event = b.dataset.evSw; savePrefs(); closeModal(); route();
  });
  $$('[data-ev-rn]', m).forEach(b => b.onclick = async () => {
    const oldName = b.dataset.evRn;
    const next = prompt(t('ev.renamePrompt', { old: oldName }), oldName);
    if (!next || !next.trim() || next.trim() === oldName) return;
    const newName = next.trim();
    let changed = 0;
    for (const c of S.contacts) {
      let hit = false;
      c.interactions.forEach(i => { if (i.event === oldName) { i.event = newName; hit = true; } });
      if (hit) { await saveContact(c); changed++; }
    }
    if (settings.event === oldName) { settings.event = newName; savePrefs(); }
    toast(t('ev.renamed', { n: changed }));
    eventManagerModal(); route();
  });
}

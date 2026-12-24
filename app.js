'use strict';
/* =========================================================
 * CardLink · 展会名片扫描 + 人脉追踪 Web App 原型
 * 纯前端：IndexedDB 本地存储 + Gemini API（可选）做 AI 处理
 * ========================================================= */

/* ---------- 工具函数 ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const localDate = (d = new Date()) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const today = () => localDate();
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return localDate(d); };
const daysAgoISO = (n, h = 10) => {
  const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, Math.floor(Math.random() * 60));
  if (d > new Date()) return new Date(Date.now() - Math.random() * 36e5).toISOString(); // 不产生未来时间
  return d.toISOString();
};
const fmtDate = iso => iso ? new Date(iso).toLocaleString('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const arr = v => Array.isArray(v) ? v.filter(Boolean).map(x => String(x).trim()).filter(Boolean) : (v ? [String(v)] : []);
const split = s => String(s || '').split(/[,，、;；\n]/).map(x => x.trim()).filter(Boolean);
const uniq = a => [...new Set(a)];
const WARMTH = { hot: { e: '🔥', t: '热' }, warm: { e: '🌤', t: '温' }, cold: { e: '❄️', t: '冷' } };
const TAGS = ['客户', '供应商', '合作伙伴', '代理商', '投资人', '媒体', '同行'];

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms);
}
function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
// 极简 Markdown → HTML（用于 AI 回答）
function md(text) {
  return esc(text).split('\n').map(l => {
    l = l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    if (/^#{1,6}\s/.test(l)) return `<h4>${l.replace(/^#+\s/, '')}</h4>`;
    return l.replace(/^\s*[-*]\s/, '• ');
  }).join('\n');
}

/* ---------- 设置 ---------- */
const SETTINGS_KEY = 'cardlink.settings';
const settings = Object.assign(
  { apiKey: '', model: 'gemini-2.5-flash', event: '', lang: 'zh-CN', myProfile: '' },
  JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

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

/* ---------- 状态 / 数据模型 ---------- */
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
const displayName = c => c.name || (c.status === 'done' ? '（未识别姓名）' : '待识别名片');
const lastAt = c => c.interactions.map(i => i.at).sort().pop() || c.createdAt;

async function saveContact(c) {
  c.updatedAt = new Date().toISOString();
  const i = S.contacts.findIndex(x => x.id === c.id);
  if (i < 0) S.contacts.unshift(c); else S.contacts[i] = c;
  await DB.put('contacts', c);
}
async function saveTask(t) {
  const i = S.tasks.findIndex(x => x.id === t.id);
  if (i < 0) S.tasks.push(t); else S.tasks[i] = t;
  await DB.put('tasks', t);
}
async function deleteContact(id, keepMedia = false) {
  const c = getC(id); if (!c) return;
  if (!keepMedia) {
    for (const m of [...c.cardImages, c.facePhoto, ...c.interactions.map(i => i.audioId)].filter(Boolean)) await DB.del('media', m);
  }
  for (const t of S.tasks.filter(t => t.contactId === id)) await DB.del('tasks', t.id);
  S.tasks = S.tasks.filter(t => t.contactId !== id);
  S.contacts = S.contacts.filter(x => x.id !== id);
  await DB.del('contacts', id);
}

/* ---------- 媒体（照片 / 录音） ---------- */
const urlCache = new Map();
async function putMedia(blob) { const id = uid(); await DB.put('media', { id, blob }); return id; }
async function mediaURL(id) {
  if (!id) return '';
  if (urlCache.has(id)) return urlCache.get(id);
  const m = await DB.get('media', id); if (!m) return '';
  const u = URL.createObjectURL(m.blob); urlCache.set(id, u); return u;
}
function hydrate(root = document) {
  $$('[data-media]', root).forEach(async el => { const u = await mediaURL(el.dataset.media); if (u) el.src = u; });
}
const b64 = blob => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob);
});
async function compress(file, max = 1600, q = 0.85) {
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
  return `<div class="${cls} initials" style="background:hsl(${hue} 45% 35%)">${esc(ch)}</div>`;
}

/* ---------- Gemini API ---------- */
async function gemini(parts, json = true) {
  if (!settings.apiKey) throw new Error('请先在「设置」中填写 Gemini API Key');
  if (!navigator.onLine) throw new Error('当前离线，恢复网络后会自动处理');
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
  const text = (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  if (!json) return text;
  try { return JSON.parse(text); }
  catch { const m = text.match(/\{[\s\S]*\}/); if (m) return JSON.parse(m[0]); throw new Error('AI 返回格式无法解析'); }
}

function extractPrompt(c, it) {
  return `你是一位专业的展会商务助理。今天是 ${today()}。当前活动：${it.event || '未指定'}${it.booth ? '，地点：' + it.booth : ''}。
请根据【名片图片】（可能有正反面，可能是中/英/日/韩文、直式或横式）以及【我的交流备忘】（文字或语音），输出一个 JSON 对象，字段如下：
{
 "name": "姓名（保留原文）", "title": "职称", "company": "公司全称",
 "phones": ["电话"], "emails": ["邮箱"], "website": "", "address": "", "wechat": "微信/LINE/WhatsApp 等",
 "industry": "行业（简短，如：汽车零部件）",
 "company_summary": "公司一句话简介（依据名片内容；不确定就留空）",
 "business": "对方的主营业务 / 角色",
 "needs": ["对方需要什么（每条简短）"], "offers": ["对方能提供什么"], "pain_points": ["对方的痛点"],
 "topics": ["2~5 个关键词"],
 "commitments": [{"action": "具体待办，动词开头", "due_date": "YYYY-MM-DD", "owner": "me 或 them"}],
 "next_followup_date": "YYYY-MM-DD",
 "summary": "2~3 句交流摘要",
 "memory_hook": "一句帮助我日后想起此人的描述（地点、特征、关键话题）",
 "warmth_score": 1~5 的整数（合作潜力）,
 "transcript": "如果提供了音频，给出转写文字；否则为空字符串"
}
规则：
- 名片上没有的联系方式一律留空，绝不编造。
- “下周”“月底”等相对时间换算成具体日期；若备忘没提到跟进时间，next_followup_date 默认为 3 天后。
- 除姓名、公司名保留原文外，其余内容用简体中文。
我的背景：${settings.myProfile || '（未提供）'}
我标注的热度：${WARMTH[c.warmth]?.t || '未标'}；关系标签：${c.tags.join('、') || '无'}
我的交流备忘：${(it.memo || '').trim() || '（无文字备忘）'}`;
}

/* ---------- AI 处理队列 ---------- */
let busy = false;
async function processQueue() {
  if (busy || !settings.apiKey || !navigator.onLine) return;
  busy = true;
  try {
    for (;;) {
      const c = S.contacts.find(x => x.status === 'pending');
      if (!c) break;
      await processContact(c.id);
    }
  } finally { busy = false; updateTop(); }
}

async function processContact(id, force = false) {
  let c = getC(id); if (!c) return;
  c.status = 'processing'; c.error = '';
  await saveContact(c); refresh();
  try {
    const it = c.interactions[c.interactions.length - 1] || {};
    const parts = [{ text: extractPrompt(c, it) }];
    for (const mid of c.cardImages) {
      const m = await DB.get('media', mid);
      if (m) parts.push({ inline_data: { mime_type: m.blob.type || 'image/jpeg', data: await b64(m.blob) } });
    }
    if (it.audioId && (it.memo || '').trim().length < 15) {
      const m = await DB.get('media', it.audioId);
      if (m) {
        parts.push({ text: '以下是我在交流后录下的语音备忘：' });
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
    // 承诺事项 → 待办
    const existing = S.tasks.filter(t => t.contactId === c.id).map(t => t.action);
    const commits = (Array.isArray(r.commitments) ? r.commitments : []).filter(x => x && x.action && !existing.includes(x.action));
    for (const x of commits) {
      await saveTask({ id: uid(), contactId: c.id, action: x.action, due: /^\d{4}-\d{2}-\d{2}$/.test(x.due_date || '') ? x.due_date : '', owner: x.owner === 'them' ? 'them' : 'me', done: false, createdAt: new Date().toISOString(), ai: true });
    }
    if (!commits.length && !S.tasks.some(t => t.contactId === c.id && !t.done)) {
      await saveTask({ id: uid(), contactId: c.id, action: `跟进 ${r.name || '对方'}：发送问候并确认下一步`, due: r.next_followup_date || addDays(3), owner: 'me', done: false, createdAt: new Date().toISOString(), ai: true });
    }
    c.status = 'done';
    await saveContact(c);
    await mergeDuplicates(c);
  } catch (e) {
    c = getC(id);
    if (c) { c.status = 'error'; c.error = e.message; await saveContact(c); }
    toast('AI 处理失败：' + e.message.slice(0, 80), 4000);
  }
  refresh();
}

// 同一人多次出现（不同展会、重复扫描）→ 自动合并为一条时间线
async function mergeDuplicates(c) {
  const norm = p => String(p).replace(/\D/g, '').slice(-9);
  const lc = a => a.map(x => x.toLowerCase());
  const dup = S.contacts.find(o => o.id !== c.id && (
    c.emails.some(e => lc(o.emails).includes(e.toLowerCase())) ||
    c.phones.some(p => norm(p).length >= 7 && o.phones.some(q => norm(q) === norm(p))) ||
    (c.name && c.company && o.name === c.name && o.company === c.company)));
  if (!dup) return;
  dup.interactions = [...dup.interactions, ...c.interactions].sort((a, b) => a.at.localeCompare(b.at));
  dup.cardImages = uniq([...dup.cardImages, ...c.cardImages]);
  dup.facePhoto = dup.facePhoto || c.facePhoto;
  for (const k of ['title', 'company', 'website', 'address', 'wechat', 'industry', 'companySummary']) if (c[k]) dup[k] = dup[k] || c[k];
  if (c.title && c.title !== dup.title) dup.title = c.title; // 职称以最新名片为准
  dup.phones = uniq([...dup.phones, ...c.phones]); dup.emails = uniq([...dup.emails, ...c.emails]);
  dup.tags = uniq([...dup.tags, ...c.tags]);
  if (c.warmth === 'hot') dup.warmth = 'hot';
  for (const t of S.tasks.filter(t => t.contactId === c.id)) { t.contactId = dup.id; await saveTask(t); }
  await saveContact(dup);
  await deleteContact(c.id, true);
  toast(`🤝 认出老朋友：${dup.name}，已合并交流记录`, 3500);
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
// 后台数据变化时的局部刷新（避免打断输入）
function refresh() {
  const [name] = currentView();
  if (name === 'capture') updateCaptureStats();
  else if (name === 'contacts') renderContactList();
  else if (name !== 'settings') route();
  updateTop();
}
function updateTop() {
  $('#event-pill').textContent = '📍 ' + (settings.event || '点击设定当前展会');
  const pending = S.contacts.filter(c => c.status === 'pending' || c.status === 'processing').length;
  $('#net').textContent = (navigator.onLine ? '🟢' : '🔴 离线') + (pending ? ` ⏳${pending}` : '');
  const due = S.tasks.filter(t => !t.done && t.due && t.due <= today()).length;
  const a = $('.tabbar a[data-tab=tasks]');
  let dot = $('.dot', a);
  if (due) { if (!dot) { dot = document.createElement('i'); dot.className = 'dot'; a.appendChild(dot); } dot.textContent = due; }
  else if (dot) dot.remove();
}

/* =========================================================
 * 视图 1：现场采集（目标：每人 15 秒）
 * ========================================================= */
const cap = { front: null, back: null, face: null, audio: null, warmth: 'warm', tags: new Set(), memo: '', booth: '' };
let rec = null;

function shotHTML(k) {
  const [icon, label] = { front: ['📇', '名片正面'], back: ['🔄', '名片反面'], face: ['🙂', '人 / 摊位'] }[k];
  const img = cap[k] ? `<img src="${URL.createObjectURL(cap[k])}" alt="">` : '';
  return `<label class="shot ${cap[k] ? 'has' : ''}" data-k="${k}">
    <input type="file" accept="image/*" capture="environment" hidden>${img}
    <div class="ph"><b>${icon}</b>${label}</div>
    ${cap[k] ? `<button class="x" data-clear="${k}" aria-label="移除">×</button>` : ''}</label>`;
}
function syncCap() {
  const m = $('#c-memo'), b = $('#c-booth'), e = $('#c-event');
  if (m) cap.memo = m.value;
  if (b) cap.booth = b.value;
  if (e && e.value.trim() !== settings.event) { settings.event = e.value.trim(); saveSettings(); updateTop(); }
}
function renderCapture() {
  const v = $('#view');
  v.innerHTML = `
  <section class="card compact"><div class="grid2">
    <label class="field"><span>展会 / 活动</span><input id="c-event" value="${esc(settings.event)}" placeholder="如：2026 深圳工博会"></label>
    <label class="field"><span>摊位 / 地点</span><input id="c-booth" value="${esc(cap.booth)}" placeholder="如：3 号馆 B12"></label>
  </div></section>
  <section class="shots">${['front', 'back', 'face'].map(shotHTML).join('')}</section>
  <section class="card">
    <div class="rec-row">
      <button id="rec-btn" class="rec ${rec ? 'on' : ''}">${rec ? '⏹ 停止录音' : '🎙 语音备忘'}</button>
      <span id="rec-time"></span>
    </div>
    <textarea id="c-memo" rows="4" placeholder="说或写：对方做什么？需要什么？我们聊了什么？答应了什么？何时跟进？">${esc(cap.memo)}</textarea>
    <audio id="c-audio" controls ${cap.audio ? '' : 'hidden'}></audio>
  </section>
  <section class="card">
    <div class="seg" id="c-warmth">${Object.entries(WARMTH).map(([k, w]) => `<button data-w="${k}" class="${cap.warmth === k ? 'sel' : ''}">${w.e} ${w.t}</button>`).join('')}</div>
    <div class="chips" id="c-tags">${TAGS.map(t => `<button class="chip ${cap.tags.has(t) ? 'sel' : ''}" data-t="${t}">${t}</button>`).join('')}</div>
  </section>
  <button id="c-save" class="primary big">保存，下一位 →</button>
  <p id="cap-stats" class="muted center small"></p>`;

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
  $$('#c-warmth button', v).forEach(b => b.onclick = () => {
    cap.warmth = b.dataset.w; $$('#c-warmth button', v).forEach(x => x.classList.toggle('sel', x === b));
  });
  $$('#c-tags button', v).forEach(b => b.onclick = () => {
    const t = b.dataset.t; cap.tags.has(t) ? cap.tags.delete(t) : cap.tags.add(t); b.classList.toggle('sel');
  });
  $('#c-event').onchange = syncCap;
  $('#c-memo').oninput = () => { cap.memo = $('#c-memo').value; };
  $('#c-booth').oninput = () => { cap.booth = $('#c-booth').value; };
  $('#rec-btn').onclick = toggleRec;
  $('#c-save').onclick = saveCapture;
  updateCaptureStats();
}
function updateCaptureStats() {
  const el = $('#cap-stats'); if (!el) return;
  const T = today();
  const n = S.contacts.filter(c => c.interactions.some(i => localDate(i.at) === T)).length;
  const p = S.contacts.filter(c => c.status === 'pending' || c.status === 'processing').length;
  el.innerHTML = `今天已采集 <b>${n}</b> 位` + (p ? ` · AI 待处理 ${p}` : '') +
    (settings.apiKey ? '' : ' · <a href="#settings">设置 API Key 以启用 AI 自动整理</a>');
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
    // 浏览器即时语音转文字（Chrome / Edge / Safari 支持）
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {
      const sr = new SR(); sr.lang = settings.lang; sr.continuous = true; sr.interimResults = true;
      const memoEl = $('#c-memo');
      const base = memoEl.value.trim() ? memoEl.value.trim() + '\n' : '';
      let finalText = '';
      sr.onresult = e => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]; if (r.isFinal) finalText += r[0].transcript + '，'; else interim += r[0].transcript;
        }
        const m = $('#c-memo'); if (m) { m.value = base + finalText + interim; cap.memo = m.value; }
      };
      sr.onerror = () => {};
      sr.onend = () => { if (rec && rec.sr === sr) try { sr.start(); } catch { /* ignore */ } };
      try { sr.start(); rec.sr = sr; } catch { /* ignore */ }
    }
    const b = $('#rec-btn'); b.classList.add('on'); b.textContent = '⏹ 停止录音';
  } catch (e) { toast('无法使用麦克风：' + e.message, 4000); }
}
async function stopRec() {
  if (!rec) return;
  const r = rec; rec = null;
  clearInterval(r.timer);
  try { r.sr && r.sr.stop(); } catch { /* ignore */ }
  r.mr.stop(); await r.done;
  r.stream.getTracks().forEach(t => t.stop());
  cap.audio = new Blob(r.chunks, { type: r.mr.mimeType || 'audio/webm' });
  const m = $('#c-memo'); if (m) cap.memo = m.value;
  if ($('#rec-btn')) renderCapture();
}

async function saveCapture() {
  if (rec) await stopRec();
  syncCap();
  if (!cap.front && !cap.back && !cap.face && !cap.memo.trim() && !cap.audio) return toast('请至少拍名片或留下备忘');
  const btn = $('#c-save'); btn.disabled = true;
  const now = new Date().toISOString();
  const cardImages = [];
  for (const k of ['front', 'back']) if (cap[k]) cardImages.push(await putMedia(cap[k]));
  const c = normContact({
    status: 'pending', warmth: cap.warmth, tags: [...cap.tags], cardImages,
    facePhoto: cap.face ? await putMedia(cap.face) : null,
    interactions: [{ at: now, event: settings.event, booth: cap.booth, memo: cap.memo.trim(), audioId: cap.audio ? await putMedia(cap.audio) : null }],
  });
  await saveContact(c);
  Object.assign(cap, { front: null, back: null, face: null, audio: null, warmth: 'warm', memo: '' });
  cap.tags = new Set(); // 摊位号保留，方便同一摊位连续扫多人
  toast(settings.apiKey ? '✅ 已保存，AI 正在后台整理' : '✅ 已保存（未设置 AI，可稍后手动编辑）');
  renderCapture(); window.scrollTo(0, 0);
  processQueue();
}

/* =========================================================
 * 视图 2：联系人列表 & 详情
 * ========================================================= */
const ui = { q: '', f: 'all', ev: '' };
const allEvents = () => uniq(S.contacts.flatMap(c => c.interactions.map(i => i.event)).filter(Boolean));

function renderContacts() {
  $('#view').innerHTML = `
  <div class="searchbar"><input id="q" type="search" placeholder="🔍 搜索姓名、公司、需求、聊过的内容…" value="${esc(ui.q)}"></div>
  <div class="chips" id="flt">
    ${[['all', '全部'], ['hot', '🔥 热'], ['warm', '🌤 温'], ['cold', '❄️ 冷'], ['pending', '⏳ 待处理']].map(([k, t]) => `<button class="chip ${ui.f === k ? 'sel' : ''}" data-f="${k}">${t}</button>`).join('')}
    <select id="ev" class="chip-select"><option value="">所有展会</option>${allEvents().map(e => `<option ${ui.ev === e ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select>
  </div>
  <div id="list"></div>`;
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
  const q = ui.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = S.contacts.filter(c =>
    (ui.f === 'all' || (ui.f === 'pending' ? c.status !== 'done' : c.warmth === ui.f)) &&
    (!ui.ev || c.interactions.some(i => i.event === ui.ev)) &&
    (!q.length || (h => q.every(w => h.includes(w)))(haystack(c)))
  ).sort((a, b) => lastAt(b).localeCompare(lastAt(a)));
  box.innerHTML = list.length ? list.map(contactRow).join('') :
    `<div class="empty">${S.contacts.length ? '没有符合条件的联系人' : '还没有联系人。<br>去「采集」扫第一张名片，或到「设置」加载示例数据看看效果。'}</div>`;
  hydrate(box);
}
function contactRow(c) {
  const st = { pending: '<span class="badge">⏳ 待 AI</span>', processing: '<span class="badge spin">AI 处理中</span>', error: '<span class="badge err">⚠ 失败</span>' }[c.status] || '';
  const open = S.tasks.filter(t => t.contactId === c.id && !t.done).length;
  return `<a class="row-item" href="#contact/${c.id}">${avatar(c)}
    <div class="grow">
      <div class="title">${esc(displayName(c))} ${WARMTH[c.warmth]?.e || ''} ${st}</div>
      <div class="sub">${esc([c.title, c.company].filter(Boolean).join(' · '))}</div>
      ${c.memoryHook ? `<div class="hook">💡 ${esc(c.memoryHook)}</div>` : ''}
    </div>
    <div class="meta">${esc(localDate(lastAt(c)).slice(5))}${open ? `<br><span class="badge">${open} 待办</span>` : ''}</div></a>`;
}

function interactionHTML(i) {
  const chips = (a, cls) => `<div class="chips small">${a.map(x => `<span class="chip ${cls}">${esc(x)}</span>`).join('')}</div>`;
  return `<div class="tl-item">
    <div class="tl-head">${esc(fmtDate(i.at))} · ${esc(i.event || '未指定活动')}${i.booth ? ' · ' + esc(i.booth) : ''}</div>
    ${i.summary ? `<p>${esc(i.summary)}</p>` : ''}
    ${i.business ? `<div class="kv"><b>业务</b><span>${esc(i.business)}</span></div>` : ''}
    ${i.needs.length ? `<div class="kv"><b>需求</b>${chips(i.needs, 'need')}</div>` : ''}
    ${i.offers.length ? `<div class="kv"><b>可提供</b>${chips(i.offers, 'offer')}</div>` : ''}
    ${i.painPoints.length ? `<div class="kv"><b>痛点</b>${chips(i.painPoints, '')}</div>` : ''}
    ${i.topics.length ? `<div class="kv"><b>话题</b>${chips(i.topics, '')}</div>` : ''}
    ${i.memo ? `<details ${i.summary ? '' : 'open'}><summary>我的备忘</summary><p class="pre">${esc(i.memo)}</p></details>` : ''}
    ${i.transcript ? `<details><summary>语音转写</summary><p class="pre">${esc(i.transcript)}</p></details>` : ''}
    ${i.audioId ? `<audio controls data-media="${i.audioId}"></audio>` : ''}
  </div>`;
}
const byDue = (a, b) => (a.done - b.done) || (a.due || '9999').localeCompare(b.due || '9999');
function taskRow(t, showContact = false) {
  const c = getC(t.contactId), od = !t.done && t.due && t.due < today();
  return `<label class="task ${t.done ? 'done' : ''} ${od ? 'overdue' : ''}">
    <input type="checkbox" data-task="${t.id}" ${t.done ? 'checked' : ''}>
    <div class="grow"><div>${t.owner === 'them' ? '⏳ 等对方：' : ''}${esc(t.action)}</div>
      ${showContact && c ? `<a href="#contact/${c.id}" class="sub">${esc(displayName(c))}${c.company ? ' · ' + esc(c.company) : ''}</a>` : ''}</div>
    <span class="due">${esc(t.due ? (t.due === today() ? '今天' : t.due.slice(5)) : '')}</span></label>`;
}
function bindTaskChecks(root) {
  $$('[data-task]', root).forEach(cb => cb.onchange = async () => {
    const t = S.tasks.find(x => x.id === cb.dataset.task);
    t.done = cb.checked; t.doneAt = cb.checked ? new Date().toISOString() : null;
    await saveTask(t); route();
  });
}

function renderContact(id) {
  const c = getC(id);
  if (!c) { location.hash = '#contacts'; return; }
  const tasks = S.tasks.filter(t => t.contactId === id).sort(byDue);
  const web = c.website ? (/^https?:/i.test(c.website) ? c.website : 'https://' + c.website) : '';
  const info = [
    ['📞', c.phones.map(p => `<a href="tel:${esc(p.replace(/[^\d+]/g, ''))}">${esc(p)}</a>`).join('<br>')],
    ['✉️', c.emails.map(e => `<a href="mailto:${esc(e)}">${esc(e)}</a>`).join('<br>')],
    ['🌐', web ? `<a href="${esc(web)}" target="_blank" rel="noopener">${esc(c.website)}</a>` : ''],
    ['💬', esc(c.wechat)], ['📍', esc(c.address)], ['🏭', esc(c.industry)], ['🏢', esc(c.companySummary)],
  ].filter(x => x[1]);
  $('#view').innerHTML = `
  <a href="#contacts" class="back">← 联系人</a>
  <section class="card hero">${avatar(c, 'avatar lg')}
    <div class="grow">
      <h2>${esc(displayName(c))} ${WARMTH[c.warmth]?.e || ''}</h2>
      <div class="sub">${esc([c.title, c.company].filter(Boolean).join(' · '))}</div>
      <div class="chips small">${c.tags.map(t => `<span class="chip sel">${esc(t)}</span>`).join('')}${c.score ? `<span class="chip">潜力 ${'★'.repeat(c.score)}${'☆'.repeat(5 - c.score)}</span>` : ''}</div>
    </div>
  </section>
  ${c.status === 'error' ? `<div class="alert">AI 处理失败：${esc(c.error)}</div>` : ''}
  ${c.status === 'processing' ? '<div class="alert info">🤖 AI 正在识别名片与整理备忘…</div>' : ''}
  ${c.status === 'pending' ? `<div class="alert info">⏳ 等待 AI 处理${settings.apiKey ? '' : '（请先到「设置」填写 API Key，或点「编辑」手动填写）'}</div>` : ''}
  ${c.memoryHook ? `<div class="hook big">💡 ${esc(c.memoryHook)}</div>` : ''}
  <div class="actions">
    <button data-act="email">✉️ 跟进消息</button>
    <button data-act="note">➕ 新交流</button>
    <button data-act="edit">✏️ 编辑</button>
    <button data-act="ai">🤖 重新识别</button>
    <button data-act="vcf">📇 存到通讯录</button>
    <button data-act="del" class="danger">🗑</button>
  </div>
  ${(c.cardImages.length || c.facePhoto) ? `<div class="gallery">${[...c.cardImages, c.facePhoto].filter(Boolean).map(m => `<img data-media="${m}" data-zoom alt="">`).join('')}</div>` : ''}
  ${info.length ? `<section class="card"><div class="info">${info.map(([i, h]) => `<div><span>${i}</span><div>${h}</div></div>`).join('')}</div></section>` : ''}
  <section class="card"><h3>✅ 跟进待办</h3>
    <div id="ctasks">${tasks.map(t => taskRow(t)).join('') || '<div class="muted small">暂无</div>'}</div>
    <form id="addtask" class="inline"><input name="a" placeholder="新增待办，如：寄送样品" required><input name="d" type="date" value="${addDays(3)}"><button>添加</button></form>
  </section>
  <h3 class="sec">🕓 交流时间线（${c.interactions.length}）</h3>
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
    ai: () => { if (!settings.apiKey) return toast('请先在「设置」填写 Gemini API Key'); processContact(id, true); },
    vcf: () => vcard(c),
    del: async () => { if (confirm(`确定删除「${displayName(c)}」及其所有记录？`)) { await deleteContact(id); location.hash = '#contacts'; } },
  };
  $$('[data-act]').forEach(b => b.onclick = acts[b.dataset.act]);
}

/* ---------- 弹窗 ---------- */
function openModal(html) {
  const body = $('#modal-body'); body.innerHTML = html;
  $('#modal').classList.remove('hidden'); hydrate(body); return body;
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modal-body').innerHTML = ''; }

function editContact(c) {
  const F = [['name', '姓名'], ['title', '职称'], ['company', '公司'], ['industry', '行业'], ['phones', '电话（多个用逗号分隔）'],
    ['emails', '邮箱（多个用逗号分隔）'], ['website', '网站'], ['wechat', '微信 / LINE / WhatsApp'], ['address', '地址'],
    ['companySummary', '公司简介'], ['memoryHook', '💡 记忆提示']];
  const m = openModal(`<h3>✏️ 编辑联系人</h3><form id="ef">
    ${F.map(([k, l]) => `<label class="field"><span>${l}</span><input name="${k}" value="${esc(Array.isArray(c[k]) ? c[k].join(', ') : c[k])}"></label>`).join('')}
    <label class="field"><span>热度</span><select name="warmth">${Object.entries(WARMTH).map(([k, w]) => `<option value="${k}" ${c.warmth === k ? 'selected' : ''}>${w.e} ${w.t}</option>`).join('')}</select></label>
    <label class="field"><span>关系标签（逗号分隔）</span><input name="tags" value="${esc(c.tags.join(', '))}"></label>
    <button class="primary big">保存</button></form>`);
  $('#ef', m).onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.target);
    for (const [k] of F) c[k] = ['phones', 'emails'].includes(k) ? split(fd.get(k)) : String(fd.get(k)).trim();
    c.warmth = fd.get('warmth'); c.tags = split(fd.get('tags'));
    if (c.status === 'error') c.status = 'done';
    await saveContact(c); closeModal(); route();
  };
}

function noteModal(c) {
  const m = openModal(`<h3>➕ 记录新的交流</h3>
    <p class="muted small">电话、会面、微信聊天或再次在展会相遇，都可以记下来，AI 会整理成时间线并提取待办。</p>
    <label class="field"><span>活动 / 场合</span><input id="n-ev" value="${esc(settings.event)}" placeholder="如：电话沟通、拜访工厂"></label>
    <label class="field"><span>交流内容</span><textarea id="n-memo" rows="6" placeholder="聊了什么、对方新的需求、达成的共识、下一步…"></textarea></label>
    <button id="n-save" class="primary big">保存${settings.apiKey ? '并 AI 整理' : ''}</button>`);
  $('#n-save', m).onclick = async () => {
    const memo = $('#n-memo', m).value.trim(); if (!memo) return toast('请输入内容');
    c.interactions.push(normContact({ interactions: [{ at: new Date().toISOString(), event: $('#n-ev', m).value.trim(), memo }] }).interactions[0]);
    if (settings.apiKey) c.status = 'pending';
    await saveContact(c); closeModal(); route(); processQueue();
  };
}

function compact(c, full = false) {
  return {
    姓名: c.name, 职称: c.title, 公司: c.company, 行业: c.industry, 热度: WARMTH[c.warmth]?.t, 潜力: c.score, 标签: c.tags, 记忆提示: c.memoryHook,
    交流: c.interactions.map(i => ({ 日期: localDate(i.at), 场合: i.event, 摘要: i.summary || (i.memo || '').slice(0, full ? 3000 : 200), 需求: i.needs, 可提供: i.offers })),
    未完成待办: S.tasks.filter(t => t.contactId === c.id && !t.done).map(t => t.action + (t.due ? ` (${t.due})` : '')),
  };
}
function followupModal(c) {
  const CH = { email: '邮件（第一行以“主题：”开头，接着空一行写正文）', wechat: '微信 / LINE 消息（口语、简短，150 字以内）', linkedin: 'LinkedIn 消息（300 字符以内）' };
  const m = openModal(`<h3>✉️ AI 跟进消息 · ${esc(displayName(c))}</h3>
    <div class="seg" id="fu-ch"><button data-ch="email" class="sel">邮件</button><button data-ch="wechat">微信/LINE</button><button data-ch="linkedin">LinkedIn</button></div>
    <div id="fu-out" class="pre muted">AI 会引用你们聊过的具体内容，避免千篇一律的“很高兴认识您”。</div>
    <div class="actions"><button id="fu-gen" class="primary">✨ 生成</button><button id="fu-copy">📋 复制</button><a id="fu-mail" class="btn" hidden>📨 用邮件发送</a></div>`);
  let ch = 'email';
  $$('#fu-ch button', m).forEach(b => b.onclick = () => { ch = b.dataset.ch; $$('#fu-ch button', m).forEach(x => x.classList.toggle('sel', x === b)); });
  $('#fu-gen', m).onclick = async () => {
    const out = $('#fu-out', m), btn = $('#fu-gen', m);
    out.textContent = '✍️ AI 撰写中…'; btn.disabled = true;
    try {
      const text = (await gemini([{ text: `请帮我写一则展会后的跟进${CH[ch]}。
要求：具体引用我们聊过的内容和对方的需求；提出一个明确、低门槛的下一步（如约 15 分钟电话、寄送资料）；语气专业友好，不要空洞套话；根据对方姓名与公司判断使用中文、英文或日文。只输出消息本身。
我的背景：${settings.myProfile || '（未提供）'}
对方资料：${JSON.stringify(compact(c, true))}` }], false)).trim();
      out.textContent = text; out.classList.remove('muted');
      const a = $('#fu-mail', m);
      if (ch === 'email' && c.emails[0]) {
        const lines = text.split('\n'); let subj = '很高兴在展会认识您', body = text;
        if (/^(主题|Subject|件名)\s*[:：]/i.test(lines[0])) { subj = lines[0].replace(/^(主题|Subject|件名)\s*[:：]\s*/i, ''); body = lines.slice(1).join('\n').trim(); }
        a.href = `mailto:${c.emails[0]}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`; a.hidden = false;
      } else a.hidden = true;
    } catch (e) { out.textContent = e.message; }
    btn.disabled = false;
  };
  $('#fu-copy', m).onclick = () => navigator.clipboard.writeText($('#fu-out', m).textContent).then(() => toast('已复制'), () => toast('复制失败'));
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
 * 视图 3：跟进（待办 + 今日复盘）
 * ========================================================= */
function renderTasks() {
  const T = today();
  const open = S.tasks.filter(t => !t.done).sort(byDue);
  const done = S.tasks.filter(t => t.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const groups = [['⚠️ 已逾期', open.filter(t => t.due && t.due < T)], ['📌 今天', open.filter(t => t.due === T)],
    ['🗓 接下来', open.filter(t => t.due && t.due > T)], ['📝 未定日期', open.filter(t => !t.due)]];
  const todays = S.contacts.filter(c => c.interactions.some(i => localDate(i.at) === T));
  const hot = todays.filter(c => c.warmth === 'hot');
  const cooling = S.contacts.filter(c => c.warmth === 'hot' && (Date.now() - new Date(lastAt(c))) / 864e5 > 45);
  $('#view').innerHTML = `
  <section class="card review"><h3>🌙 今日复盘</h3>
    <p>今天认识 <b>${todays.length}</b> 位，其中 🔥 <b>${hot.length}</b> 位值得优先跟进。</p>
    ${hot.slice(0, 12).map(c => `<a class="mini" href="#contact/${c.id}">${esc(displayName(c))}<span>${esc(c.company || '')}</span></a>`).join('')}
  </section>
  ${cooling.length ? `<section class="card"><h3>🧊 关系正在冷却（高潜力但超过 45 天未联系）</h3>${cooling.map(c => `<a class="mini" href="#contact/${c.id}">${esc(displayName(c))}<span>${esc(localDate(lastAt(c)))}</span></a>`).join('')}</section>` : ''}
  ${groups.filter(g => g[1].length).map(([h, l]) => `<h3 class="sec">${h} <span class="muted">${l.length}</span></h3><div class="card list">${l.map(t => taskRow(t, true)).join('')}</div>`).join('') || '<div class="empty">🎉 没有待办事项</div>'}
  ${done.length ? `<details class="sec"><summary>已完成 ${done.length}</summary><div class="card list">${done.slice(0, 50).map(t => taskRow(t, true)).join('')}</div></details>` : ''}`;
  bindTaskChecks($('#view'));
}

/* =========================================================
 * 视图 4：分析（KPI、分布、供需配对、AI 问答）
 * ========================================================= */
const countBy = items => { const m = new Map(); items.forEach(x => x && m.set(x, (m.get(x) || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1]); };
function bars(title, entries) {
  if (!entries.length) return '';
  const max = Math.max(...entries.map(e => e[1]));
  return `<section class="card"><h3>${title}</h3>${entries.map(([l, n]) =>
    `<div class="bar"><span class="bl" title="${esc(l)}">${esc(l)}</span><div class="bt"><i style="width:${(n / max * 100).toFixed(1)}%"></i></div><b>${n}</b></div>`).join('')}</section>`;
}
// 中文按二字切分 + 英文单词，用于需求 ↔ 供给的模糊配对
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
  const followed = C.filter(c => T.some(t => t.contactId === c.id && t.done)).length;
  const kpis = [['联系人', C.length], ['🔥 热门', C.filter(c => c.warmth === 'hot').length], ['未完成待办', T.filter(t => !t.done).length], ['已跟进率', C.length ? Math.round(followed / C.length * 100) + '%' : '–']];
  const matches = findMatches();
  const presets = ['本场展会复盘：谁最值得优先跟进？为什么？', '把所有人的需求聚类，找出 3 个市场机会', '哪些人适合互相介绍认识？', '我的人脉在哪些行业/地区还有缺口？'];
  $('#view').innerHTML = `
  <div class="kpis">${kpis.map(([l, n]) => `<div class="kpi"><b>${n}</b><span>${l}</span></div>`).join('')}</div>
  <section class="card ai-box"><h3>🤖 问问你的人脉</h3>
    <form id="ask" class="inline"><input name="q" placeholder="如：去年认识、做新能源、想找代理的人有哪些？" required><button class="primary">提问</button></form>
    <div class="chips small">${presets.map(q => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <div id="ask-out" class="pre md"></div>
  </section>
  <section class="card"><h3>🤝 供需配对 · 可以牵线的机会</h3>
    ${matches.length ? matches.map(m => `<div class="match"><a href="#contact/${m.a.id}">${esc(displayName(m.a))}</a> <span class="muted small">${esc(m.a.company)}</span> 需要 <span class="chip need">${esc(m.need)}</span><br>
      ↔ <a href="#contact/${m.b.id}">${esc(displayName(m.b))}</a> <span class="muted small">${esc(m.b.company)}</span> 可提供 <span class="chip offer">${esc(m.offer)}</span></div>`).join('')
      : '<div class="muted small">暂无。AI 从对话中整理出更多“需求 / 可提供”后，会自动出现在这里。</div>'}
  </section>
  ${bars('📅 各展会认识人数', countBy(C.flatMap(c => uniq(c.interactions.map(i => i.event || '未指定')))))}
  ${bars('🌡 热度分布', countBy(C.map(c => WARMTH[c.warmth] ? `${WARMTH[c.warmth].e} ${WARMTH[c.warmth].t}` : '未标')))}
  ${bars('🏭 行业分布', countBy(C.map(c => c.industry || '未知')).slice(0, 8))}
  ${bars('🎯 高频需求', countBy(C.flatMap(c => c.interactions.flatMap(i => i.needs))).slice(0, 10))}
  ${bars('🏷 话题关键词', countBy(C.flatMap(c => c.interactions.flatMap(i => i.topics))).slice(0, 12))}
  ${bars('🔖 关系类型', countBy(C.flatMap(c => c.tags)))}`;
  const out = $('#ask-out');
  const ask = async q => {
    if (!C.length) return toast('还没有联系人数据');
    out.textContent = '🤖 AI 分析中…';
    try {
      const text = await gemini([{ text: `你是我的人脉与商机分析助理。今天是 ${today()}。
我的背景：${settings.myProfile || '（未提供）'}
以下是我的人脉资料（JSON 数组）：
${JSON.stringify(C.slice(0, 300).map(c => compact(c)))}

问题：${q}

请用简体中文回答：具体点名相关的人（姓名 + 公司）并说明理由，给出可执行的建议，条理清晰、使用列表。` }], false);
      out.innerHTML = md(text.trim());
    } catch (e) { out.textContent = e.message; }
  };
  $('#ask').onsubmit = e => { e.preventDefault(); ask(new FormData(e.target).get('q')); };
  $$('[data-q]').forEach(b => b.onclick = () => { $('#ask input').value = b.dataset.q; ask(b.dataset.q); });
}

/* =========================================================
 * 视图 5：设置 & 数据
 * ========================================================= */
function renderSettings() {
  $('#view').innerHTML = `
  <section class="card"><h3>🤖 AI 设置（Google Gemini）</h3>
    <label class="field"><span>Gemini API Key</span><input id="s-key" type="password" value="${esc(settings.apiKey)}" placeholder="AIza…" autocomplete="off"></label>
    <p class="muted small">在 <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a> 申请。Key 只保存在这台设备的浏览器里。</p>
    <label class="field"><span>模型</span><input id="s-model" value="${esc(settings.model)}"></label>
    <label class="field"><span>语音即时识别语言</span><select id="s-lang">${[['zh-CN', '普通话（简体）'], ['zh-TW', '国语（繁体）'], ['yue-Hant-HK', '粤语'], ['en-US', 'English'], ['ja-JP', '日本語'], ['ko-KR', '한국어']].map(([v, l]) => `<option value="${v}" ${settings.lang === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <button id="s-test">🔌 测试连接</button> <span id="s-test-out" class="small muted"></span>
  </section>
  <section class="card"><h3>👤 我的背景（让 AI 更懂你）</h3>
    <textarea id="s-profile" rows="4" placeholder="例：我是 XX 科技的业务总监，主营工业 IoT 传感器，正在寻找东南亚代理商和汽车行业客户。">${esc(settings.myProfile)}</textarea>
  </section>
  <section class="card"><h3>💾 数据</h3>
    <div class="actions">
      <button id="s-csv">📄 导出 CSV（Excel）</button>
      <button id="s-json">🗄 完整备份（含照片）</button>
      <label class="btn">📥 导入备份<input id="s-import" type="file" accept=".json,application/json" hidden></label>
      <button id="s-demo">🧪 加载示例数据</button>
      <button id="s-clear" class="danger">🗑 清空所有数据</button>
    </div>
    <p class="muted small">共 ${S.contacts.length} 位联系人、${S.tasks.length} 项待办。所有数据（含照片、录音）保存在本机浏览器中，不经过任何服务器；只有在 AI 处理时，相关内容才会发送给 Gemini。建议定期备份。</p>
  </section>
  <section class="card"><h3>🔒 合规提醒</h3>
    <p class="muted small">拍摄对方照片或录音前请先取得同意。建议录下<b>自己事后的口述备忘</b>，而不是录对方的对话。处理个人信息请遵守《个人信息保护法》、GDPR 等相关法规。</p>
  </section>`;
  const save = () => {
    settings.apiKey = $('#s-key').value.trim(); settings.model = $('#s-model').value.trim() || 'gemini-2.5-flash';
    settings.lang = $('#s-lang').value; settings.myProfile = $('#s-profile').value; saveSettings(); updateTop();
  };
  $$('#s-key,#s-model,#s-lang,#s-profile').forEach(el => el.onchange = () => { save(); toast('已保存'); processQueue(); });
  $('#s-test').onclick = async () => {
    save(); const o = $('#s-test-out'); o.textContent = '测试中…';
    try { const t = await gemini([{ text: '只回复“OK”' }], false); o.textContent = '✅ 连接成功：' + t.trim().slice(0, 20); processQueue(); }
    catch (e) { o.textContent = '❌ ' + e.message.slice(0, 120); }
  };
  $('#s-csv').onclick = exportCSV;
  $('#s-json').onclick = exportJSON;
  $('#s-import').onchange = e => e.target.files[0] && importJSON(e.target.files[0]);
  $('#s-demo').onclick = loadDemo;
  $('#s-clear').onclick = async () => {
    if (!confirm('确定清空所有联系人、待办、照片与录音？此操作无法复原。')) return;
    await Promise.all(['contacts', 'tasks', 'media'].map(s => DB.clear(s)));
    S.contacts = []; S.tasks = []; urlCache.clear(); toast('已清空'); route();
  };
}

function exportCSV() {
  const cols = ['姓名', '职称', '公司', '行业', '电话', '邮箱', '网站', '微信', '地址', '热度', '潜力', '标签', '记忆提示', '展会', '需求', '可提供', '最近摘要', '未完成待办', '最后互动'];
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = S.contacts.map(c => {
    const last = c.interactions[c.interactions.length - 1] || {};
    return [c.name, c.title, c.company, c.industry, c.phones.join(' / '), c.emails.join(' / '), c.website, c.wechat, c.address,
      WARMTH[c.warmth]?.t, c.score, c.tags.join('、'), c.memoryHook, uniq(c.interactions.map(i => i.event)).join('、'),
      uniq(c.interactions.flatMap(i => i.needs)).join('、'), uniq(c.interactions.flatMap(i => i.offers)).join('、'),
      last.summary || last.memo, S.tasks.filter(t => t.contactId === c.id && !t.done).map(t => t.action).join('；'), localDate(lastAt(c))].map(q).join(',');
  });
  download(`cardlink-${today()}.csv`, '\ufeff' + [cols.map(q).join(','), ...rows].join('\r\n'), 'text/csv');
}
async function exportJSON() {
  toast('正在打包…');
  const media = [];
  for (const m of await DB.all('media')) media.push({ id: m.id, type: m.blob.type, data: await b64(m.blob) });
  const { apiKey, ...safeSettings } = settings;
  download(`cardlink-backup-${today()}.json`, JSON.stringify({ app: 'cardlink', version: 1, exportedAt: new Date().toISOString(), settings: safeSettings, contacts: S.contacts, tasks: S.tasks, media }), 'application/json');
}
async function importJSON(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== 'cardlink') throw new Error('不是 CardLink 备份文件');
    for (const m of d.media || []) {
      const bin = Uint8Array.from(atob(m.data), ch => ch.charCodeAt(0));
      await DB.put('media', { id: m.id, blob: new Blob([bin], { type: m.type }) });
    }
    for (const c of d.contacts || []) await saveContact(normContact(c));
    for (const t of d.tasks || []) await saveTask(t);
    toast(`✅ 已导入 ${(d.contacts || []).length} 位联系人`); route();
  } catch (e) { toast('导入失败：' + e.message, 4000); }
}

/* ---------- 示例数据 ---------- */
async function loadDemo() {
  const A = '2026 深圳国际工业博览会', B = settings.event || '2026 新加坡亚洲电子展';
  const P = (name, title, company, industry, extra) => normContact(Object.assign({ name, title, company, industry, status: 'done' }, extra));
  const I = (days, event, booth, summary, business, needs, offers, topics, memo = '') => ({ at: daysAgoISO(days, 9 + Math.floor(Math.random() * 8)), event, booth, summary, business, needs, offers, topics, memo });
  const list = [
    P('李明', '海外业务总监', '深圳华驰线束科技有限公司', '汽车零部件', {
      phones: ['+86 138 0013 8000'], emails: ['liming@huachi-demo.com'], website: 'huachi-demo.com', wechat: 'liming_hc', warmth: 'hot', score: 5, tags: ['客户', '合作伙伴'],
      memoryHook: '戴黑框眼镜、说话很快的李总，EV 线束厂，正在开拓马来西亚市场',
      interactions: [
        I(92, A, '6 号馆 C08', '初次见面，对方是比亚迪二级供应商，年产能 300 万套线束，有意出海。', '新能源汽车高压线束 OEM', ['东南亚市场调研'], ['新能源汽车高压线束'], ['新能源', '出海']),
        I(0, B, 'Hall 2 · A15', '再次相遇！他们已决定进入马来西亚，正在找当地代理商，希望我们下周提供方案报价，月底前可安排工厂参观。', '新能源汽车高压线束 OEM', ['马来西亚代理商', '东南亚渠道'], ['新能源汽车线束', '定制线束开发'], ['马来西亚', '代理', '报价'],
          '李总又见面了，这次确定要进马来西亚，在找代理，让我下周发报价，月底可以去他们工厂看看'),
      ] }),
    P('Tan Wei Ming', 'Managing Director', 'KL Auto Parts Distribution Sdn Bhd', '汽车零部件分销', {
      phones: ['+60 12-345 6789'], emails: ['weiming@klauto-demo.my'], warmth: 'hot', score: 4, tags: ['代理商'],
      memoryHook: '马来西亚华人，会说粤语，分销网络覆盖 200 家修理厂',
      interactions: [I(0, B, 'Hall 1 · D02', '吉隆坡零部件分销商，正积极寻找中国新能源零部件品牌做独家代理。', '汽车零部件进口与分销', ['中国新能源零部件供应商'], ['马来西亚汽车零部件分销渠道', '东南亚代理网络'], ['马来西亚', '分销', '新能源'])] }),
    P('佐藤 健', '調達部 課長', '大阪精密工業株式会社', '精密制造', {
      emails: ['k.sato@osaka-seimitsu-demo.jp'], warmth: 'warm', score: 3, tags: ['客户'],
      memoryHook: '很客气、递名片会鞠躬的佐藤先生，在找便宜的 PCB 打样',
      interactions: [I(1, B, 'Hall 3 · J20', '日本精密模具厂，希望降低 PCB 打样成本与交期，下个月会来中国考察。', '精密模具与零件加工', ['低成本 PCB 打样', '缩短交期'], ['精密模具'], ['PCB', '日本', '降本'])] }),
    P('陈静', '销售经理', '苏州迅板电子有限公司', 'PCB 制造', {
      phones: ['+86 139 1234 5678'], emails: ['chenjing@xunban-demo.cn'], wechat: 'cj_pcb', warmth: 'warm', score: 3, tags: ['供应商'],
      memoryHook: '短发、很爽快的陈经理，24 小时 PCB 快速打样',
      interactions: [I(1, B, 'Hall 3 · J05', 'PCB 快板厂，24 小时出样，希望开拓日本客户。', 'PCB 快速打样与小批量生产', ['日本客户'], ['PCB 快速打样', '小批量 PCB 生产'], ['PCB', '快板'])] }),
    P('Sarah Johnson', 'Partner', 'Greenfield Ventures', '风险投资', {
      emails: ['sarah@greenfield-demo.vc'], warmth: 'warm', score: 4, tags: ['投资人'],
      memoryHook: '在论坛演讲的美国女投资人，关注硬科技 A 轮',
      interactions: [I(93, A, '主论坛', '关注工业 AI 与硬科技早期项目，可以引荐美国市场客户。', '硬科技早期投资', ['硬科技早期项目', '工业 AI 项目'], ['A 轮投资', '美国市场资源'], ['投资', '硬科技'])] }),
    P('王强', '大客户经理', '杭州云仓物流有限公司', '跨境物流', {
      phones: ['+86 137 0000 1111'], warmth: 'cold', score: 2, tags: ['供应商'],
      memoryHook: '主动来摊位推销的物流业务员，穿蓝色外套',
      interactions: [I(91, A, '摊位来访', '跨境物流与海外仓服务，在美国、德国、马来西亚都有仓。', '跨境物流 / 海外仓', ['电子产品出口客户'], ['跨境物流', '海外仓'], ['物流', '海外仓'])] }),
    P('林雅婷', '创办人 & CEO', '台北智联科技股份有限公司', '物联网', {
      emails: ['yating@zhilian-demo.tw'], wechat: 'yating_iot', warmth: 'hot', score: 4, tags: ['合作伙伴', '客户'],
      memoryHook: '台湾 IoT 新创 CEO，聊到海外仓储痛点很有共鸣',
      interactions: [I(0, B, 'Hall 2 · B11', 'IoT 模组新创，出货到欧美时物流成本太高，正在找跨境物流和海外仓伙伴；对我方传感器也有兴趣。', 'IoT 模组与智慧仓储方案', ['跨境物流合作伙伴', '海外仓'], ['IoT 模组', '智慧仓储方案'], ['IoT', '物流', '欧美市场'])] }),
    P('赵磊', '主编', '工控网', '媒体', {
      emails: ['zhaolei@gongkong-demo.com'], warmth: 'cold', score: 2, tags: ['媒体'],
      memoryHook: '拿着相机到处拍的媒体主编',
      interactions: [I(92, A, '媒体区', '行业媒体，可免费刊登新品发布稿。', '工业自动化行业媒体', ['新品发布素材'], ['行业媒体曝光'], ['媒体', '曝光'])] }),
  ];
  for (const c of list) await saveContact(c);
  const [li, tan, sato, chen, sarah, , lin] = list;
  const tasks = [
    [li, '发送马来西亚代理方案报价', addDays(5), 'me'], [li, '安排月底工厂参观', addDays(20), 'me'],
    [tan, '介绍李明（华驰线束）给 Tan 认识', addDays(2), 'me'], [tan, '寄送产品目录', today(), 'me'],
    [sato, '提供 PCB 打样合作伙伴名单', addDays(-2), 'me'], [chen, '对方寄送 PCB 样品', addDays(7), 'them'],
    [sarah, '发送公司简介与融资计划', addDays(-60), 'me'], [lin, '约 30 分钟线上会议讨论传感器合作', addDays(1), 'me'],
  ];
  for (const [c, action, due, owner] of tasks) await saveTask({ id: uid(), contactId: c.id, action, due, owner, done: false, createdAt: new Date().toISOString() });
  const sTask = S.tasks.find(t => t.action.startsWith('发送公司简介')); if (sTask) { sTask.done = true; sTask.doneAt = daysAgoISO(85); await saveTask(sTask); }
  if (!settings.event) { settings.event = B; saveSettings(); }
  toast('🧪 已加载 8 位示例联系人'); location.hash = '#contacts'; route();
}

/* ---------- 启动 ---------- */
(async function init() {
  await DB.open();
  const [cs, ts] = await Promise.all([DB.all('contacts'), DB.all('tasks')]);
  S.contacts = cs.map(normContact).map(c => (c.status === 'processing' ? Object.assign(c, { status: 'pending' }) : c));
  S.tasks = ts;
  window.addEventListener('hashchange', route);
  window.addEventListener('online', () => { updateTop(); processQueue(); });
  window.addEventListener('offline', updateTop);
  $('#modal').onclick = e => { if (e.target.id === 'modal' || e.target.classList.contains('modal-x')) closeModal(); };
  $('#event-pill').onclick = () => {
    const v = prompt('当前展会 / 活动名称', settings.event);
    if (v !== null) { settings.event = v.trim(); saveSettings(); route(); }
  };
  route();
  processQueue();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

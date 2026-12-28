'use strict';
/* =========================================================
 * expotist 雲端同步（Supabase）
 * - 資料：public.records（每筆聯絡人 / 待辦 / 偏好設定一列，JSONB）
 * - 照片與錄音：Storage bucket「media」，路徑 <user_id>/<media_id>
 * - 衝突處理：以 updatedAt 為準，後寫入者勝（Last-Write-Wins）
 * - 離線時照常使用；恢復網路、回到 App、每 45 秒都會自動同步
 * ========================================================= */
const Sync = (() => {
  const SDK = window.EXPOTIST_SDK_URL || 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
  const LS = k => 'expotist.sync.' + k;
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(LS(k))); return v ?? d; } catch { return d; } };
  const store = (k, v) => localStorage.setItem(LS(k), JSON.stringify(v));
  const ts = s => (s ? Date.parse(s) || 0 : 0);

  let sb = null, user = null, status = 'off', lastError = '', timer = null, running = false, again = false, loggedFor = null;
  const listeners = new Set();
  const emit = () => listeners.forEach(f => { try { f(); } catch { /* ignore */ } });
  const setStatus = (s, err = '') => { status = s; lastError = err; emit(); };

  function cfg() {
    const c = load('cfg', null) || {};
    const g = window.EXPOTIST_CONFIG || {};
    return { url: String(c.url || g.supabaseUrl || '').trim().replace(/\/+$/, ''), key: String(c.key || g.supabaseAnonKey || '').trim() };
  }
  const configured = () => { const c = cfg(); return !!(c.url && c.key); };
  const dirty = () => load('dirty', {});
  const pendingMedia = () => load('media', []);
  const mediaIdsOf = c => [...(c.cardImages || []), c.facePhoto, ...(c.interactions || []).map(i => i.audioId)].filter(Boolean);

  /* ---------- 初始化 / 登入 ---------- */
  function consumeLink() {
    const m = location.hash.match(/^#sync=(.+)$/);
    if (!m) return false;
    try {
      const c = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(m[1])))));
      if (c.url && c.key) store('cfg', { url: c.url, key: c.key });
    } catch { /* ignore */ }
    history.replaceState(null, '', location.pathname + location.search + '#settings');
    return true;
  }
  function shareLink() {
    const json = JSON.stringify(cfg());
    return location.origin + location.pathname + '#sync=' + encodeURIComponent(btoa(unescape(encodeURIComponent(json))));
  }
  function saveConfig(url, key) { store('cfg', { url: url.trim(), key: key.trim() }); }
  function resetConfig() { localStorage.removeItem(LS('cfg')); }

  async function init() {
    if (!configured()) { setStatus('off'); return; }
    setStatus('loading');
    try {
      const { url, key } = cfg();
      const mod = await import(SDK);
      sb = mod.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'expotist-auth' } });
      const { data } = await sb.auth.getSession();
      user = data.session?.user || null;
      sb.auth.onAuthStateChange((_e, session) => {
        user = session?.user || null;
        if (user) onLogin(); else { loggedFor = null; setStatus('signedout'); }
      });
      if (user) onLogin(); else setStatus('signedout');
    } catch (e) { setStatus('error', (e && e.message) || String(e)); }
  }

  function onLogin() {
    if (!user || loggedFor === user.id) return;
    loggedFor = user.id;
    if (load('user', null) !== user.id) {
      // 這台裝置第一次登入此帳號：上傳本機全部資料，並重新下載雲端全部資料
      const d = dirty();
      const v = Date.now();
      S.contacts.forEach(c => { d['contact:' + c.id] = { kind: 'contact', id: c.id, v }; });
      S.tasks.forEach(tk => { d['task:' + tk.id] = { kind: 'task', id: tk.id, v }; });
      if (settings.myProfile) d['prefs:prefs'] = { kind: 'prefs', id: 'prefs', v };
      store('dirty', d);
      store('media', [...new Set([...pendingMedia(), ...S.contacts.flatMap(mediaIdsOf)])]);
      store('lastPull', null);
      store('user', user.id);
    }
    setStatus('idle');
    syncNow();
  }

  async function signIn(email) {
    if (!sb) throw new Error(t('sync.loadFail'));
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: true } });
    if (error) throw error;
  }
  async function signInPw(email, password) {
    if (!sb) throw new Error(t('sync.loadFail'));
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }
  async function signUpPw(email, password) {
    if (!sb) throw new Error(t('sync.loadFail'));
    const { data, error } = await sb.auth.signUp({ email, password });
    if (error) throw error;
    return !!(data && data.session);
  }
  async function verify(email, token) {
    const { error } = await sb.auth.verifyOtp({ email, token: token.trim(), type: 'email' });
    if (error) throw error;
  }
  async function signOut() {
    if (sb) await sb.auth.signOut();
    user = null; loggedFor = null; setStatus('signedout');
  }
  function clearLocalState() {
    ['dirty', 'media', 'lastPull', 'lastSync', 'user'].forEach(k => localStorage.removeItem(LS(k)));
  }

  /* ---------- 標記變更 ---------- */
  function mark(kind, id, deleted = false) {
    if (!configured() || !id) return;
    const d = dirty();
    d[kind + ':' + id] = { kind, id, deleted, v: Date.now() + Math.random() };
    store('dirty', d);
    schedule();
  }
  function markMedia(id) {
    if (!configured() || !id) return;
    const m = pendingMedia();
    if (!m.includes(id)) { m.push(id); store('media', m); }
  }
  function removeMedia(ids) {
    if (!sb || !user || !ids.length) return;
    sb.storage.from('media').remove(ids.map(id => `${user.id}/${id}`)).catch(() => {});
  }
  function schedule(ms = 2500) {
    if (!user) return;
    clearTimeout(timer); timer = setTimeout(syncNow, ms);
  }

  /* ---------- 同步主流程 ---------- */
  async function syncNow() {
    if (!sb || !user || !navigator.onLine) return;
    if (running) { again = true; return; }
    running = true; setStatus('syncing');
    try {
      await pushMedia();          // 先傳照片/錄音，避免另一台裝置拿到資料卻缺圖
      await pushRecords();
      const changed = await pull();
      store('lastSync', new Date().toISOString());
      setStatus('idle');
      if (changed) window.dispatchEvent(new CustomEvent('expotist:synced'));
    } catch (e) {
      setStatus('error', (e && (e.message || e.error_description)) || String(e));
    }
    running = false;
    if (again) { again = false; schedule(300); }
  }

  function prefsData() {
    return {
      myProfile: settings.myProfile, model: settings.model, event: settings.event,
      googleClientId: settings.googleClientId || '', googleSheetId: settings.googleSheetId || '',
      googleSheetUrl: settings.googleSheetUrl || '', gdriveFolderUrl: settings.gdriveFolderUrl || '',
      gexportAt: settings.gexportAt || '', updatedAt: settings.prefsAt || new Date().toISOString(),
    };
  }

  async function pushRecords() {
    const d = dirty();
    const keys = Object.keys(d);
    if (!keys.length) return;
    const now = new Date().toISOString();
    const rows = keys.map(k => {
      const x = d[k];
      let data = null, at = now, deleted = !!x.deleted;
      if (!deleted) {
        const rec = x.kind === 'contact' ? getC(x.id)
          : x.kind === 'task' ? S.tasks.find(tk => tk.id === x.id)
          : x.kind === 'prefs' ? prefsData() : null;
        if (!rec) deleted = true;
        else { data = rec; at = rec.updatedAt || now; }
      }
      return { user_id: user.id, id: x.id, kind: x.kind, data, deleted, updated_at: at };
    });
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await sb.from('records').upsert(rows.slice(i, i + 200), { onConflict: 'user_id,id' });
      if (error) throw error;
    }
    // 只移除推送期間沒有再被修改的項目
    const cur = dirty();
    keys.forEach(k => { if (cur[k] && cur[k].v === d[k].v) delete cur[k]; });
    store('dirty', cur);
  }

  async function pushMedia() {
    const ids = pendingMedia();
    if (!ids.length) return;
    const done = [];
    for (const id of ids) {
      const m = await DB.get('media', id);
      if (!m) { done.push(id); continue; }
      const { error } = await sb.storage.from('media').upload(`${user.id}/${id}`, m.blob, { upsert: true, contentType: m.blob.type || 'application/octet-stream' });
      if (error && !/exist/i.test(error.message || '')) throw error;
      done.push(id);
    }
    store('media', pendingMedia().filter(x => !done.includes(x)));
  }

  async function pull() {
    const last = load('lastPull', null);
    // 往回重疊 2 分鐘，避免交易延遲提交造成漏抓（套用是冪等的）
    let cursor = last ? new Date(ts(last) - 120000).toISOString() : null;
    let changed = false, maxAt = last;
    for (;;) {
      let q = sb.from('records').select('id,kind,data,deleted,updated_at,server_at').order('server_at', { ascending: true }).limit(500);
      if (cursor) q = q.gt('server_at', cursor);
      const { data, error } = await q;
      if (error) throw error;
      for (const r of data) {
        if (await apply(r)) changed = true;
        if (!maxAt || ts(r.server_at) > ts(maxAt)) maxAt = r.server_at;
      }
      if (data.length < 500) break;
      cursor = data[data.length - 1].server_at;
    }
    if (maxAt) store('lastPull', maxAt);
    return changed;
  }

  async function apply(r) {
    if (r.kind === 'prefs') {
      if (r.deleted || !r.data || ts(r.data.updatedAt) <= ts(settings.prefsAt)) return false;
      if (typeof r.data.myProfile === 'string') settings.myProfile = r.data.myProfile;
      if (r.data.model) settings.model = r.data.model;
      if (typeof r.data.event === 'string') settings.event = r.data.event;
      for (const k of ['googleClientId', 'googleSheetId', 'googleSheetUrl', 'gdriveFolderUrl', 'gexportAt']) {
        if (typeof r.data[k] === 'string' && r.data[k]) settings[k] = r.data[k];
      }
      settings.prefsAt = r.data.updatedAt;
      saveSettings();
      return true;
    }
    if (r.kind !== 'contact' && r.kind !== 'task') return false;
    const isC = r.kind === 'contact';
    const list = isC ? S.contacts : S.tasks;
    const storeName = isC ? 'contacts' : 'tasks';
    const idx = list.findIndex(x => x.id === r.id);
    const local = idx >= 0 ? list[idx] : null;
    const remoteAt = r.deleted ? ts(r.updated_at) : ts((r.data && r.data.updatedAt) || r.updated_at);
    if (local && ts(local.updatedAt) >= remoteAt) return false;
    if (r.deleted) {
      if (!local) return false;
      list.splice(idx, 1);
      await DB.del(storeName, r.id);
      return true;
    }
    if (!r.data) return false;
    const rec = isC ? normContact(r.data) : r.data;
    if (isC && rec.status === 'processing') rec.status = 'pending';
    if (idx >= 0) list[idx] = rec; else (isC ? list.unshift(rec) : list.push(rec));
    await DB.put(storeName, rec);
    return true;
  }

  /* ---------- 下載缺少的照片 / 錄音 ---------- */
  const inflight = new Map(), failed = new Map();
  function download(id) {
    if (!sb || !user || !id) return Promise.resolve(null);
    if (failed.has(id) && Date.now() - failed.get(id) < 60000) return Promise.resolve(null);
    if (inflight.has(id)) return inflight.get(id);
    const p = (async () => {
      const { data, error } = await sb.storage.from('media').download(`${user.id}/${id}`);
      if (error || !data) { failed.set(id, Date.now()); return null; }
      await DB.put('media', { id, blob: data });
      return data;
    })().catch(() => { failed.set(id, Date.now()); return null; }).finally(() => inflight.delete(id));
    inflight.set(id, p);
    return p;
  }

  async function accessToken() {
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data?.session?.access_token || null;
  }
  function fnUrl(name) {
    const c = cfg();
    return c.url ? `${c.url}/functions/v1/${encodeURIComponent(name)}` : '';
  }

  return {
    init, consumeLink, shareLink, saveConfig, resetConfig, configured, cfg,
    signIn, signInPw, signUpPw, verify, signOut, clearLocalState, mark, markMedia, removeMedia, schedule, syncNow, download,
    accessToken, fnUrl,
    on: f => listeners.add(f),
    state: () => ({ status, error: lastError, user, configured: configured(), lastSync: load('lastSync', null), pending: Object.keys(dirty()).length + pendingMedia().length }),
  };
})();

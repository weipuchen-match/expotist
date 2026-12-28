// 離線快取：展館網路差時 App 仍可開啟並採集（AI 與雲端同步會在恢復網路後自動進行）
const CACHE = 'expotist-v7.3';
const SHELL = ['./', './index.html', './styles.css?v=7.3', './i18n.js?v=7.3', './config.js?v=7.3', './sync.js?v=7.3', './gexport.js?v=7.3', './ocr.js?v=7.3', './app.js?v=7.3', './manifest.webmanifest', './icon.svg'];
const CDN = 'https://cdn.jsdelivr.net';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // 同步元件（Supabase SDK）：快取優先，離線也能載入
  if (url.origin === CDN) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
    })));
    return;
  }
  if (url.origin !== location.origin) return; // AI、Supabase API 不快取
  // App 本體：網路優先（拿到最新版），失敗時回退快取
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(r => {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});

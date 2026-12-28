'use strict';
/* =========================================================
 * expotist · 瀏覽器端開源 OCR（Tesseract.js，Apache-2.0，零伺服器成本）
 * - V7.3 強化：
 *     1. 影像前處理：灰階化 + 百分位對比度拉升（減少反光與彩底干擾）
 *     2. 直式名片自動重試：低信心或字數少時，旋轉 90° 再辨識一次
 *     3. 信心度閘門：confidence ≥ 70 且字數 ≥ 25 才「純文字送 AI」，否則自動補傳小圖
 * ========================================================= */
const LocalOCR = (() => {
  const CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
  const MIN_CHARS = 25;
  const MIN_CONF = 70;
  let loadP = null;
  let worker = null;
  let workerLang = '';

  function loadScript() {
    if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') return Promise.resolve();
    if (loadP) return loadP;
    loadP = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = window.EXPOTIST_TESSERACT_URL || CDN;
      s.async = true;
      s.onload = () => res();
      s.onerror = () => { loadP = null; rej(new Error('Tesseract.js load failed')); };
      document.head.appendChild(s);
    });
    return loadP;
  }

  function langFor(uiLang) {
    if (uiLang === 'en') return 'eng';
    if (uiLang === 'zh-CN') return 'eng+chi_sim';
    return 'eng+chi_tra';
  }

  async function ensureWorker(lang) {
    await loadScript();
    if (worker && workerLang === lang) return worker;
    if (worker) { try { await worker.terminate(); } catch { /* ignore */ } worker = null; }
    worker = await window.Tesseract.createWorker(lang, 1, { logger: () => {} });
    workerLang = lang;
    return worker;
  }

  function withTimeout(promise, ms, label) {
    let tid;
    const to = new Promise((_, rej) => { tid = setTimeout(() => rej(new Error(label || 'OCR timeout')), ms); });
    return Promise.race([promise, to]).finally(() => clearTimeout(tid));
  }

  // 灰階化 + 2%~98% 百分位對比度拉升 + 可選 90° 旋轉
  async function preprocessImage(blob, rotateDeg = 0, maxEdge = 1400) {
    try {
      const img = await createImageBitmap(blob);
      const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const rot = rotateDeg === 90 || rotateDeg === 270;
      const c = document.createElement('canvas');
      c.width = rot ? h : w;
      c.height = rot ? w : h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.save();
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((rotateDeg * Math.PI) / 180);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();

      const id = ctx.getImageData(0, 0, c.width, c.height);
      const d = id.data;
      const hist = new Uint32Array(256);
      const total = c.width * c.height;
      for (let i = 0; i < d.length; i += 4) {
        const lum = Math.min(255, Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]));
        d[i] = lum;
        hist[lum]++;
      }
      // 找 2% 與 98% 分位點做對比度拉升
      let lo = 0, hi = 255, acc = 0;
      const loTarget = total * 0.02, hiTarget = total * 0.98;
      for (let v = 0; v < 256; v++) {
        acc += hist[v];
        if (lo === 0 && acc >= loTarget) lo = v;
        if (acc >= hiTarget) { hi = v; break; }
      }
      const span = Math.max(24, hi - lo);
      for (let i = 0; i < d.length; i += 4) {
        let g = Math.round(((d[i] - lo) * 255) / span);
        if (g < 0) g = 0; else if (g > 255) g = 255;
        d[i] = g; d[i + 1] = g; d[i + 2] = g;
      }
      ctx.putImageData(id, 0, 0);
      const out = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.88));
      return out || blob;
    } catch {
      return blob;
    }
  }

  function scoreResult(txt, conf) {
    const len = Math.min(String(txt || '').replace(/\s+/g, '').length, 120);
    return (Number(conf) || 0) * (len / 20);
  }

  // 對多張名片圖片執行前處理 + 開源 OCR（含直式 90° 自動重試）
  async function recognizeBlobs(blobs, uiLang, timeoutMs = 40000) {
    const valid = (blobs || []).filter(Boolean);
    if (!valid.length) return { text: '', confidence: 0, basics: { emails: [], phones: [], website: '' }, ok: false };
    const lang = langFor(uiLang);
    const texts = [];
    const confs = [];
    await withTimeout((async () => {
      const w = await ensureWorker(lang);
      for (const blob of valid) {
        const pre0 = await preprocessImage(blob, 0);
        const r0 = await w.recognize(pre0);
        let bestTxt = String(r0?.data?.text || '').trim();
        let bestConf = Number(r0?.data?.confidence || 0);
        const len0 = bestTxt.replace(/\s+/g, '').length;

        // 若文字少或信心偏低，嘗試旋轉 90°（直式名片）
        if (len0 < MIN_CHARS || bestConf < 62) {
          const pre90 = await preprocessImage(blob, 90);
          const r90 = await w.recognize(pre90);
          const txt90 = String(r90?.data?.text || '').trim();
          const conf90 = Number(r90?.data?.confidence || 0);
          if (scoreResult(txt90, conf90) > scoreResult(bestTxt, bestConf)) {
            bestTxt = txt90;
            bestConf = conf90;
          }
        }
        if (bestTxt) { texts.push(bestTxt); confs.push(bestConf); }
      }
    })(), timeoutMs, 'OCR timeout');

    const text = texts.join('\n---\n').trim();
    const compactLen = text.replace(/\s+/g, '').length;
    const confidence = confs.length ? Math.round(confs.reduce((a, b) => a + b, 0) / confs.length) : 0;
    return {
      text,
      confidence,
      basics: extractBasics(text),
      ok: compactLen >= MIN_CHARS && confidence >= MIN_CONF,
    };
  }

  // 純程式零成本擷取常見聯絡欄位
  function extractBasics(text) {
    const src = String(text || '');
    const emails = [...new Set((src.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []).map(e => e.toLowerCase()))];
    const phoneRaw = src.match(/(?:\+?\d[\d\s().\-]{6,18}\d)/g) || [];
    const phones = [...new Set(phoneRaw.map(p => p.trim()).filter(p => {
      const digits = p.replace(/\D/g, '');
      return digits.length >= 7 && digits.length <= 15 && !/^(19|20)\d{2}$/.test(digits);
    }))].slice(0, 5);
    const urlMatch = src.match(/\b(?:https?:\/\/|www\.)[a-zA-Z0-9\-]+(?:\.[a-zA-Z0-9\-]+)+(?:\/[^\s,;]*)?/i);
    return { emails, phones, website: urlMatch ? urlMatch[0] : '' };
  }

  return { recognizeBlobs, preprocessImage, extractBasics, langFor, MIN_CHARS, MIN_CONF };
})();

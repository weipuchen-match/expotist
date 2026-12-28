// =========================================================
// expotist · Zero-Key Gemini API Proxy (Supabase Edge Function)
//
// 輕量零依賴版（徹底解決 Supabase 546 WORKER_LIMIT / OOM）：
// - 移除肥大的 supabase-js import，直接以 fetch 驗證 JWT 與呼叫 consume_ai_quota
// - 零多餘字串拷貝（原地驗證 parts），記憶體與 CPU 消耗大幅降低
//
// 安全設計（最高等級）：
// 1. GEMINI_API_KEY 僅存在 Supabase Secrets，永不回傳給瀏覽器
// 2. 強制呼叫 /auth/v1/user 驗證 JWT（未登入 → 401）
// 3. 嚴格 CORS 白名單（ALLOWED_ORIGINS，自動正規化純網域）
// 4. 模型白名單 + 大小上限（4 MB）+ MIME 驗證 + maxOutputTokens 上限
// 5. 原子性每日額度控管（consume_ai_quota RPC，僅 service_role 可呼叫）
// 6. 不記錄 prompt / 圖片 / 音訊 / 金鑰，錯誤訊息去識別化
// =========================================================

const DEFAULT_MODELS = ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash'];
const MAX_BODY_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_OUTPUT_TOKENS = 4096;
const MAX_PARTS = 12;
const MAX_TEXT_CHARS = 120_000;
const ALLOWED_MIME = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
  'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav', 'audio/aac', 'audio/flac',
]);

function normalizeOrigin(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  try {
    return new URL(s).origin.toLowerCase();
  } catch {
    return s.replace(/\/+$/, '').toLowerCase();
  }
}

function getEnvList(name: string, fallback: string[] = []): string[] {
  const raw = (Deno.env.get(name) || '').trim();
  if (!raw) return fallback;
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

function getAllowedOrigins(): string[] {
  return getEnvList('ALLOWED_ORIGINS').map(normalizeOrigin).filter(Boolean);
}

function corsHeaders(req: Request): Headers {
  const origin = normalizeOrigin(req.headers.get('origin') || '');
  const allowed = getAllowedOrigins();
  const h = new Headers({
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, content-type, x-client-info, apikey',
    'Access-Control-Expose-Headers': 'x-quota-remaining, x-quota-limit',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  if (origin && allowed.includes(origin)) {
    h.set('Access-Control-Allow-Origin', origin);
  }
  return h;
}

function jsonResp(req: Request, status: number, body: Record<string, unknown>, extra?: Record<string, string>) {
  const headers = corsHeaders(req);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  if (extra) {
    for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

// 原地驗證並正規化 mime_type，避免複製數 MB 的 base64 字串導致記憶體爆量 (546)
function validatePartsInPlace(parts: unknown): { ok: true } | { ok: false; error: string } {
  if (!Array.isArray(parts) || parts.length === 0 || parts.length > MAX_PARTS) {
    return { ok: false, error: 'Invalid parts array' };
  }
  let textTotal = 0;
  for (const p of parts) {
    if (!p || typeof p !== 'object') return { ok: false, error: 'Invalid part entry' };
    const part = p as Record<string, unknown>;
    if (typeof part.text === 'string') {
      textTotal += part.text.length;
      if (textTotal > MAX_TEXT_CHARS) return { ok: false, error: 'Text payload too large' };
    } else if (part.inline_data && typeof part.inline_data === 'object') {
      const id = part.inline_data as Record<string, unknown>;
      const mime = String(id.mime_type || '').toLowerCase().split(';')[0].trim();
      const data = id.data;
      if (!ALLOWED_MIME.has(mime)) return { ok: false, error: 'Unsupported media type' };
      if (typeof data !== 'string' || !data || data.length > MAX_BODY_BYTES) {
        return { ok: false, error: 'Invalid or oversized media data' };
      }
      id.mime_type = mime;
    } else {
      return { ok: false, error: 'Unsupported part shape' };
    }
  }
  return { ok: true };
}

Deno.serve(async (req: Request) => {
  // 1) CORS preflight
  if (req.method === 'OPTIONS') {
    const h = corsHeaders(req);
    if (h.has('Access-Control-Allow-Origin')) {
      return new Response(null, { status: 204, headers: h });
    }
    h.set('Content-Type', 'application/json; charset=utf-8');
    return new Response(JSON.stringify({
      error: 'Origin not allowed in ALLOWED_ORIGINS',
      origin: normalizeOrigin(req.headers.get('origin') || ''),
      configuredCount: getAllowedOrigins().length,
    }), { status: 403, headers: h });
  }
  if (req.method !== 'POST') {
    return jsonResp(req, 405, { error: 'Method not allowed' });
  }

  // 2) Origin check
  const origin = normalizeOrigin(req.headers.get('origin') || '');
  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.length > 0 && origin && !allowedOrigins.includes(origin)) {
    return jsonResp(req, 403, { error: 'Origin not allowed', origin });
  }

  // 3) Required server secrets
  const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const supabaseAnon = Deno.env.get('SUPABASE_ANON_KEY') || '';
  const supabaseService = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!geminiKey || !supabaseUrl || !supabaseAnon || !supabaseService) {
    return jsonResp(req, 503, { error: 'Server proxy not fully configured' });
  }

  // 4) Verify Supabase JWT via lightweight fetch (no heavy SDK import)
  const authHeader = req.headers.get('authorization') || '';
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!jwt) return jsonResp(req, 401, { error: 'Authentication required' });

  let userId = '';
  try {
    const ur = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { 'Authorization': `Bearer ${jwt}`, 'apikey': supabaseAnon },
    });
    if (!ur.ok) return jsonResp(req, 401, { error: 'Invalid or expired session' });
    const u = await ur.json();
    userId = String(u?.id || '');
    if (!userId) return jsonResp(req, 401, { error: 'Invalid session user' });
  } catch {
    return jsonResp(req, 502, { error: 'Auth verification unreachable' });
  }

  // 5) Enforce payload size cap & parse JSON directly
  const contentLen = Number(req.headers.get('content-length') || '0');
  if (contentLen > MAX_BODY_BYTES) {
    return jsonResp(req, 413, { error: 'Payload too large (max 4 MB)' });
  }
  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResp(req, 400, { error: 'Invalid JSON body' });
  }

  const allowedModels = getEnvList('ALLOWED_MODELS', DEFAULT_MODELS);
  if (payload.action === 'models') {
    return jsonResp(req, 200, { models: allowedModels });
  }

  // 6) Validate model & parts in place
  const requestedModel = typeof payload.model === 'string' && payload.model.trim()
    ? payload.model.trim()
    : allowedModels[0];
  if (!allowedModels.includes(requestedModel)) {
    return jsonResp(req, 400, { error: 'Model not permitted', allowed: allowedModels });
  }
  const checked = validatePartsInPlace(payload.parts);
  if (!checked.ok) {
    return jsonResp(req, 400, { error: checked.error });
  }
  const wantsJson = payload.json !== false;
  const temperature = wantsJson ? 0.2 : 0.6;

  // 7) Atomic server-side daily quota via REST RPC
  const dailyLimit = Math.max(1, Number(Deno.env.get('DAILY_LIMIT') || '120') || 120);
  let remaining = 0;
  try {
    const qr = await fetch(`${supabaseUrl}/rest/v1/rpc/consume_ai_quota`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${supabaseService}`,
        'apikey': supabaseService,
      },
      body: JSON.stringify({ p_user_id: userId, p_limit: dailyLimit }),
    });
    if (!qr.ok) return jsonResp(req, 500, { error: 'Quota check failed' });
    const qData = await qr.json();
    const row = Array.isArray(qData) ? qData[0] : qData;
    if (!row || !row.allowed) {
      return jsonResp(req, 429, { error: 'Daily AI quota exceeded', limit: dailyLimit, remaining: 0 },
        { 'x-quota-limit': String(dailyLimit), 'x-quota-remaining': '0' });
    }
    remaining = Math.max(0, Number(row.remaining ?? 0));
  } catch {
    return jsonResp(req, 500, { error: 'Quota service unreachable' });
  }

  // 8) Forward to Gemini API with automatic 503 fallback across allowed models (key never leaves server)
  const candidates = [requestedModel, ...allowedModels.filter((m) => m !== requestedModel)];
  const reqBody = JSON.stringify({
    contents: [{ role: 'user', parts: payload.parts }],
    generationConfig: wantsJson
      ? { responseMimeType: 'application/json', temperature, maxOutputTokens: MAX_OUTPUT_TOKENS }
      : { temperature, maxOutputTokens: MAX_OUTPUT_TOKENS },
  });

  let upstreamResp: Response | null = null;
  let usedModel = requestedModel;
  let lastStatus = 502;
  let lastDetail = '';

  for (const model of candidates) {
    usedModel = model;
    const upstreamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    try {
      const r = await fetch(upstreamUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
        },
        body: reqBody,
      });
      if (r.ok) {
        upstreamResp = r;
        break;
      }
      lastStatus = r.status;
      lastDetail = (await r.text()).slice(0, 240).replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]');
      // 僅在 503（暫時塞車）時自動切換下一個備援模型重試
      if (r.status !== 503) break;
    } catch {
      lastStatus = 502;
      lastDetail = 'Upstream AI service unreachable';
      break;
    }
  }

  if (!upstreamResp) {
    return jsonResp(req, lastStatus === 429 ? 429 : 502, {
      error: `Upstream error (${lastStatus})`,
      detail: lastDetail,
    }, { 'x-quota-limit': String(dailyLimit), 'x-quota-remaining': String(remaining) });
  }

  const upstreamJson = await upstreamResp.json();
  const text = (upstreamJson?.candidates?.[0]?.content?.parts || [])
    .map((p: { text?: string }) => p.text || '')
    .join('');

  return jsonResp(req, 200, {
    text,
    model: usedModel,
    quota: { limit: dailyLimit, remaining },
  }, { 'x-quota-limit': String(dailyLimit), 'x-quota-remaining': String(remaining) });
});

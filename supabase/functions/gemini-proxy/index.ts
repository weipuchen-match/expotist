// =========================================================
// expotist · Zero-Key Gemini API Proxy (Supabase Edge Function)
//
// 安全設計（最高等級）：
// 1. GEMINI_API_KEY 僅存在 Supabase Secrets（伺服器端加密環境變數），永不回傳給瀏覽器
// 2. 強制驗證 Supabase JWT（未登入直接回傳 401）
// 3. 嚴格 CORS 白名單（ALLOWED_ORIGINS，禁止萬用字元 *）
// 4. 模型白名單 + 請求大小上限（8 MB）+ MIME 類型驗證 + maxOutputTokens 上限
// 5. 伺服器端原子性每日額度控管（consume_ai_quota RPC，僅限 service_role 呼叫）
// 6. 不記錄 prompt / 圖片 / 音訊 / 金鑰，錯誤訊息去識別化
// =========================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const DEFAULT_MODELS = ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash'];
const MAX_BODY_BYTES = 8 * 1024 * 1024; // 8 MB
const MAX_OUTPUT_TOKENS = 4096;
const MAX_PARTS = 12;
const MAX_TEXT_CHARS = 120_000;
const ALLOWED_MIME_PREFIXES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav', 'audio/aac', 'audio/flac'];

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
  // 僅允許白名單來源（正規化為純 origin，避免路徑或尾斜線造成誤判）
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

function validateParts(parts: unknown): { ok: true; parts: unknown[] } | { ok: false; error: string } {
  if (!Array.isArray(parts) || parts.length === 0 || parts.length > MAX_PARTS) {
    return { ok: false, error: 'Invalid parts array' };
  }
  let textTotal = 0;
  const clean: unknown[] = [];
  for (const p of parts) {
    if (!p || typeof p !== 'object') return { ok: false, error: 'Invalid part entry' };
    const part = p as Record<string, unknown>;
    if (typeof part.text === 'string') {
      textTotal += part.text.length;
      if (textTotal > MAX_TEXT_CHARS) return { ok: false, error: 'Text payload too large' };
      clean.push({ text: part.text });
    } else if (part.inline_data && typeof part.inline_data === 'object') {
      const id = part.inline_data as Record<string, unknown>;
      const mime = String(id.mime_type || '').toLowerCase().split(';')[0].trim();
      const data = typeof id.data === 'string' ? id.data : '';
      if (!ALLOWED_MIME_PREFIXES.includes(mime)) return { ok: false, error: 'Unsupported media type' };
      if (!data || data.length > MAX_BODY_BYTES) return { ok: false, error: 'Invalid or oversized media data' };
      clean.push({ inline_data: { mime_type: mime, data } });
    } else {
      return { ok: false, error: 'Unsupported part shape' };
    }
  }
  return { ok: true, parts: clean };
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

  // 2) Origin check (defense in depth)
  const origin = normalizeOrigin(req.headers.get('origin') || '');
  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.length > 0 && origin && !allowedOrigins.includes(origin)) {
    return jsonResp(req, 403, { error: 'Origin not allowed', origin });
  }

  // 3) Check required server secrets
  const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const supabaseAnon = Deno.env.get('SUPABASE_ANON_KEY') || '';
  const supabaseService = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!geminiKey || !supabaseUrl || !supabaseAnon || !supabaseService) {
    return jsonResp(req, 503, { error: 'Server proxy not fully configured' });
  }

  // 4) Verify Supabase JWT (zero trust)
  const authHeader = req.headers.get('authorization') || '';
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!jwt) return jsonResp(req, 401, { error: 'Authentication required' });

  const userClient = createClient(supabaseUrl, supabaseAnon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser(jwt);
  if (userErr || !userData?.user) {
    return jsonResp(req, 401, { error: 'Invalid or expired session' });
  }
  const userId = userData.user.id;

  // 5) Enforce payload size cap
  const contentLen = Number(req.headers.get('content-length') || '0');
  if (contentLen > MAX_BODY_BYTES) {
    return jsonResp(req, 413, { error: 'Payload too large' });
  }
  const rawBody = await req.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return jsonResp(req, 413, { error: 'Payload too large' });
  }
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return jsonResp(req, 400, { error: 'Invalid JSON body' });
  }

  const allowedModels = getEnvList('ALLOWED_MODELS', DEFAULT_MODELS);
  if (payload.action === 'models') {
    return jsonResp(req, 200, { models: allowedModels });
  }

  // 6) Validate model & parts
  const requestedModel = typeof payload.model === 'string' && payload.model.trim()
    ? payload.model.trim()
    : allowedModels[0];
  if (!allowedModels.includes(requestedModel)) {
    return jsonResp(req, 400, { error: 'Model not permitted', allowed: allowedModels });
  }

  const checked = validateParts(payload.parts);
  if (!checked.ok) {
    return jsonResp(req, 400, { error: checked.error });
  }

  const wantsJson = payload.json !== false;
  const temperature = wantsJson ? 0.2 : 0.6;

  // 7) Atomic server-side daily quota (service_role only)
  const dailyLimit = Math.max(1, Number(Deno.env.get('DAILY_LIMIT') || '120') || 120);
  const adminClient = createClient(supabaseUrl, supabaseService, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: qData, error: qErr } = await adminClient.rpc('consume_ai_quota', {
    p_user_id: userId,
    p_limit: dailyLimit,
  });
  if (qErr) {
    return jsonResp(req, 500, { error: 'Quota check failed' });
  }
  const quotaRow = Array.isArray(qData) ? qData[0] : qData;
  if (!quotaRow || !quotaRow.allowed) {
    return jsonResp(req, 429, {
      error: 'Daily AI quota exceeded',
      limit: dailyLimit,
      remaining: 0,
    }, { 'x-quota-limit': String(dailyLimit), 'x-quota-remaining': '0' });
  }
  const remaining = Math.max(0, Number(quotaRow.remaining ?? 0));

  // 8) Forward to Gemini API (key never leaves the server)
  const upstreamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(requestedModel)}:generateContent`;
  let upstreamResp: Response;
  try {
    upstreamResp = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: checked.parts }],
        generationConfig: wantsJson
          ? { responseMimeType: 'application/json', temperature, maxOutputTokens: MAX_OUTPUT_TOKENS }
          : { temperature, maxOutputTokens: MAX_OUTPUT_TOKENS },
      }),
    });
  } catch {
    return jsonResp(req, 502, { error: 'Upstream AI service unreachable' });
  }

  if (!upstreamResp.ok) {
    // Do not leak raw upstream headers or secret-bearing details
    const errText = (await upstreamResp.text()).slice(0, 240).replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]');
    return jsonResp(req, upstreamResp.status === 429 ? 429 : 502, {
      error: `Upstream error (${upstreamResp.status})`,
      detail: errText,
    }, { 'x-quota-limit': String(dailyLimit), 'x-quota-remaining': String(remaining) });
  }

  const upstreamJson = await upstreamResp.json();
  const text = (upstreamJson?.candidates?.[0]?.content?.parts || [])
    .map((p: { text?: string }) => p.text || '')
    .join('');

  return jsonResp(req, 200, {
    text,
    model: requestedModel,
    quota: { limit: dailyLimit, remaining },
  }, { 'x-quota-limit': String(dailyLimit), 'x-quota-remaining': String(remaining) });
});

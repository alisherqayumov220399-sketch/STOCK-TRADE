// Server yordamchilari: kesh, so‘rovlar chegarasi, tashqi JSON so‘rovi, validatsiya.
// API kalitlari hech qachon log yoki javobga yozilmaydi.

export const SYMBOL_RE = /^[A-Za-z0-9.:\-^]{1,15}$/;
// Oraliq → kerakli kunlik barlar soni (SMA200 va tahlil davri uchun zaxira bilan).
export const RANGES = { '3m': 70, '6m': 130, '1y': 260, '2y': 520, '5y': 1300 };

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Oddiy TTL kesh (eng eski yozuv birinchi chiqariladi). */
export class TTLCache {
  constructor(max = 500) {
    this.max = max;
    this.m = new Map();
  }
  get(k) {
    const e = this.m.get(k);
    if (!e) return undefined;
    if (e.exp < Date.now()) {
      this.m.delete(k);
      return undefined;
    }
    return e.v;
  }
  set(k, v, ttlMs) {
    if (this.m.has(k)) this.m.delete(k);
    else if (this.m.size >= this.max) this.m.delete(this.m.keys().next().value);
    this.m.set(k, { v, exp: Date.now() + ttlMs });
  }
}

/** Sirpanuvchi oyna bo‘yicha so‘rovlar chegarasi (kalit: IP + guruh). */
export class RateLimiter {
  constructor(limit, windowMs) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.hits = new Map();
  }
  allow(key, now = Date.now()) {
    const from = now - this.windowMs;
    const arr = (this.hits.get(key) || []).filter((t) => t > from);
    if (arr.length >= this.limit) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(now);
    this.hits.set(key, arr);
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (!v.length || v[v.length - 1] <= from) this.hits.delete(k);
    return true;
  }
}

/** Tashqi manbadan JSON olish: timeout, HTTP xatolari va noto‘g‘ri JSON o‘zbekcha xabarga aylanadi. */
export async function getJSON(url, { headers = {}, timeoutMs = 10000, fetchImpl = globalThis.fetch } = {}) {
  let r;
  try {
    r = await fetchImpl(url, { headers: { Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    throw new HttpError(504, 'upstream_unreachable', e && e.name === 'TimeoutError' ? 'Ma’lumot manbasi javob bermadi (timeout).' : 'Ma’lumot manbasiga ulanib bo‘lmadi.');
  }
  if (r.status === 429) throw new HttpError(429, 'rate_limited', 'Ma’lumot manbasi so‘rovlar chegarasiga yetdi. Keyinroq urinib ko‘ring.');
  if (r.status === 401 || r.status === 403) throw new HttpError(502, 'upstream_auth', 'Ma’lumot manbasi kalitni qabul qilmadi (.env dagi kalitni tekshiring).');
  if (!r.ok) throw new HttpError(502, 'upstream_error', `Ma’lumot manbasi xatosi (HTTP ${r.status}).`);
  try {
    return await r.json();
  } catch (e) {
    throw new HttpError(502, 'upstream_bad_json', 'Ma’lumot manbasi noto‘g‘ri formatdagi javob qaytardi.');
  }
}

/** Raqamga aylantirish: bo‘sh, "None", "-", "." kabi qiymatlar — null (o‘ylab topilmaydi). */
export const num = (x) => {
  if (x === null || x === undefined) return null;
  if (typeof x === 'string') {
    const s = x.trim();
    if (s === '' || s === 'None' || s === '-' || s === '.' || s === 'NaN') return null;
    x = s;
  }
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
};

export const isDateKey = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
export const dateKey = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Faqat http(s) havolalar o‘tkaziladi. */
export const safeUrl = (u) => {
  try {
    const x = new URL(String(u));
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : null;
  } catch (e) {
    return null;
  }
};

export const clip = (s, n) => String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);

/** Kunlik barlarni sana bo‘yicha saralash, takrorlarni olib tashlash va OHLC izchilligini tekshirish. */
export function cleanBars(bars) {
  const byDate = new Map();
  for (const b of bars) {
    if (!isDateKey(b.t)) continue;
    if (!(b.o > 0 && b.h > 0 && b.l > 0 && b.c > 0)) continue;
    if (b.h < Math.max(b.o, b.c) - 1e-9 || b.l > Math.min(b.o, b.c) + 1e-9) continue;
    byDate.set(b.t, { t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v > 0 ? b.v : 0 });
  }
  return [...byDate.values()].sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
}

export function parseSymbol(v) {
  const s = String(v || '').trim();
  if (!SYMBOL_RE.test(s)) throw new HttpError(400, 'bad_symbol', 'Ticker noto‘g‘ri: faqat lotin harflari, raqamlar va . : - ^ belgilari (1–15 ta).');
  return s.toUpperCase();
}

// AI Stock Market Analysts Office — server tomoni (ixtiyoriy).
// Vazifasi: public/ papkasini xizmat qilish va real ma’lumot manbalariga XAVFSIZ ulanish nuqtalari.
//  • API kalitlari faqat shu serverda (.env); brauzerga hech qachon yuborilmaydi.
//  • Faqat o‘qish: brokerga buyurtma, savdo yoki hisob bilan ishlovchi endpoint YO‘Q.
//  • Standart holatda faqat 127.0.0.1 da tinglaydi.
// Ishga tushirish: node server/server.js  (Node 20.12+; .env bo‘lsa avtomatik o‘qiladi)
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError, TTLCache, RateLimiter, RANGES, parseSymbol } from './lib/util.js';
import * as TD from './providers/twelvedata.js';
import * as AV from './providers/alphavantage.js';
import * as FH from './providers/finnhub.js';
import * as FRED from './providers/fred.js';
import { aiAvailable, validateAIBody, askClaude } from './ai.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PUBLIC_DIR = path.resolve(HERE, '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

/** Qaysi manbalar sozlangan (faqat kalit mavjudligi; kalit qiymati hech qayerga chiqmaydi). */
export function configuredProviders(env = process.env) {
  return {
    prices: env.TWELVEDATA_API_KEY ? TD.label : env.ALPHAVANTAGE_API_KEY ? AV.label : null,
    fundamentals: env.ALPHAVANTAGE_API_KEY ? AV.label : null,
    news: env.FINNHUB_API_KEY ? FH.label : null,
    macro: env.FRED_API_KEY ? FRED.label : null,
  };
}

const TTL = { prices: 10 * 60e3, fundamentals: 12 * 3600e3, news: 15 * 60e3, macro: 6 * 3600e3 };

export function createApp({ env = process.env, fetchImpl = globalThis.fetch, log = console, ai = { available: () => aiAvailable(env), ask: (input) => askClaude(input, env) } } = {}) {
  const cache = new TTLCache(800);
  const inflight = new Map();
  const dataLimiter = new RateLimiter(+env.RATE_LIMIT_PER_MIN || 60, 60e3);
  const aiLimiter = new RateLimiter(+env.AI_RATE_LIMIT_PER_MIN || 10, 60e3);
  const aiDaily = { day: '', count: 0, max: +env.AI_DAILY_LIMIT || 200 };
  const opts = { fetchImpl };

  /** Kesh + bir xil so‘rovlarni birlashtirish (bir vaqtda kelgan takror so‘rovlar manbaga bir marta boradi). */
  const cached = async (key, ttl, fn) => {
    const hit = cache.get(key);
    if (hit) return hit;
    if (inflight.has(key)) return inflight.get(key);
    const p = (async () => {
      try {
        const v = await fn();
        cache.set(key, v, ttl);
        return v;
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, p);
    return p;
  };

  const need = (name, label, keys = name) => {
    if (!env[name]) throw new HttpError(503, 'not_configured', `${label} sozlanmagan: .env faylida ${keys} kerak.`);
    return env[name];
  };

  const routes = {
    'GET /api/health': async () => ({ ok: true, providers: configuredProviders(env), ai: await ai.available(), readOnly: true, orders: false }),

    'GET /api/prices': async (q) => {
      const symbol = parseSymbol(q.get('symbol'));
      const range = q.get('range') || '1y';
      if (!RANGES[range]) throw new HttpError(400, 'bad_range', `range: ${Object.keys(RANGES).join(', ')} dan biri bo‘lishi kerak.`);
      const n = RANGES[range];
      if (env.TWELVEDATA_API_KEY) return cached(`px:td:${symbol}:${range}`, TTL.prices, async () => ({ ...(await TD.fetchPrices(symbol, n, env.TWELVEDATA_API_KEY, opts)), retrievedAt: Date.now() }));
      const key = need('ALPHAVANTAGE_API_KEY', 'Narx manbasi', 'TWELVEDATA_API_KEY yoki ALPHAVANTAGE_API_KEY');
      return cached(`px:av:${symbol}:${range}`, TTL.prices, async () => ({ ...(await AV.fetchPrices(symbol, n, key, opts)), retrievedAt: Date.now() }));
    },

    'GET /api/fundamentals': async (q) => {
      const symbol = parseSymbol(q.get('symbol'));
      const key = need('ALPHAVANTAGE_API_KEY', 'Fundamental manba');
      return cached(`fu:${symbol}`, TTL.fundamentals, async () => ({ ...(await AV.fetchFundamentals(symbol, key, opts)), retrievedAt: Date.now() }));
    },

    'GET /api/news': async (q) => {
      const symbol = parseSymbol(q.get('symbol'));
      const days = Math.round(Number(q.get('days') || 30));
      if (!(days >= 1 && days <= 90)) throw new HttpError(400, 'bad_days', 'days: 1–90 oralig‘ida bo‘lishi kerak.');
      const key = need('FINNHUB_API_KEY', 'Yangiliklar manbasi');
      return cached(`nw:${symbol}:${days}`, TTL.news, async () => ({ ...(await FH.fetchNews(symbol, days, key, opts)), retrievedAt: Date.now() }));
    },

    'GET /api/macro': async () => {
      const key = need('FRED_API_KEY', 'Makro manba');
      return cached('macro', TTL.macro, async () => ({ ...(await FRED.fetchMacro(key, opts)), retrievedAt: Date.now() }));
    },

    'POST /api/ai/messages': async (q, req, body, ip) => {
      if (!aiLimiter.allow(ip)) throw new HttpError(429, 'rate_limited', 'Claude so‘rovlari chegarasi: bir daqiqadan keyin urinib ko‘ring.');
      const today = new Date().toISOString().slice(0, 10);
      if (aiDaily.day !== today) Object.assign(aiDaily, { day: today, count: 0 });
      if (aiDaily.count >= aiDaily.max) throw new HttpError(429, 'rate_limited', 'Bugungi Claude so‘rovlari chegarasi tugadi (AI_DAILY_LIMIT).');
      const input = validateAIBody(body);
      if (!(await ai.available())) throw new HttpError(503, 'not_configured', 'Claude sozlanmagan: .env faylida ANTHROPIC_API_KEY va CLAUDE_MODEL kerak (va npm install @anthropic-ai/sdk).');
      aiDaily.count++;
      return ai.ask(input);
    },
  };
  const API_PATHS = new Set(Object.keys(routes).map((k) => k.split(' ')[1]));

  const send = (res, status, obj, extra = {}) => {
    const s = JSON.stringify(obj);
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
    res.end(s);
  };

  const readBody = (req, limit) =>
    new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > limit) {
          reject(new HttpError(413, 'too_large', 'So‘rov tanasi juda katta.'));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        try {
          resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null);
        } catch (e) {
          reject(new HttpError(400, 'bad_json', 'So‘rov tanasi JSON emas.'));
        }
      });
      req.on('error', reject);
    });

  const serveStatic = async (req, res, pathname) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Faqat GET.', code: 'method' }, { Allow: 'GET, HEAD' });
    let rel;
    try {
      rel = decodeURIComponent(pathname);
    } catch (e) {
      return send(res, 400, { error: 'Noto‘g‘ri manzil.', code: 'bad_path' });
    }
    if (rel.endsWith('/')) rel += 'index.html';
    if (rel.includes('\0') || rel.split('/').some((seg) => seg.startsWith('.'))) return send(res, 404, { error: 'Topilmadi.', code: 'not_found' });
    const file = path.resolve(PUBLIC_DIR, '.' + rel);
    if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 404, { error: 'Topilmadi.', code: 'not_found' });
    let data;
    try {
      const st = await fs.stat(file);
      if (!st.isFile()) throw new Error('not file');
      data = await fs.readFile(file);
    } catch (e) {
      return send(res, 404, { error: 'Topilmadi.', code: 'not_found' });
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300' });
    res.end(req.method === 'HEAD' ? undefined : data);
  };

  return async function handler(req, res) {
    const t0 = Date.now();
    const ip = req.socket.remoteAddress || 'unknown';
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch (e) {
      return send(res, 400, { error: 'Noto‘g‘ri so‘rov.', code: 'bad_request' });
    }
    const p = url.pathname;
    res.on('finish', () => {
      if (p.startsWith('/api/') && log) log.log(`${new Date().toISOString()} ${req.method} ${p} ${res.statusCode} ${Date.now() - t0}ms`);
    });
    if (!p.startsWith('/api/')) return serveStatic(req, res, p);
    const route = routes[`${req.method} ${p}`];
    if (!route) {
      if (API_PATHS.has(p)) return send(res, 405, { error: 'Bu metod qo‘llab-quvvatlanmaydi.', code: 'method' }, { Allow: Object.keys(routes).filter((k) => k.endsWith(' ' + p)).map((k) => k.split(' ')[0]).join(', ') });
      return send(res, 404, { error: 'Bunday API yo‘q. Eslatma: savdo/buyurtma endpointlari ataylab mavjud emas.', code: 'not_found' });
    }
    try {
      if (!dataLimiter.allow(ip)) throw new HttpError(429, 'rate_limited', 'So‘rovlar juda ko‘p: bir daqiqadan keyin urinib ko‘ring.');
      let body = null;
      if (req.method === 'POST') {
        // CSRF himoyasi: boshqa saytdan yuborilgan so‘rovlar rad etiladi.
        const origin = req.headers.origin;
        if (origin && origin !== `http://${req.headers.host}` && origin !== `https://${req.headers.host}`) throw new HttpError(403, 'forbidden_origin', 'Boshqa manbadan so‘rov qabul qilinmaydi.');
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new HttpError(415, 'bad_type', 'Content-Type: application/json kerak.');
        body = await readBody(req, 8 * 1024 * 1024);
      }
      const out = await route(url.searchParams, req, body, ip);
      send(res, 200, out);
    } catch (e) {
      if (e instanceof HttpError) send(res, e.status, { error: e.message, code: e.code });
      else {
        if (log) log.error('Kutilmagan xato:', e && e.message);
        send(res, 500, { error: 'Server ichki xatosi.', code: 'internal' });
      }
    }
  };
}

export function start({ port = +process.env.PORT || 8787, host = process.env.HOST || '127.0.0.1' } = {}) {
  const server = http.createServer(createApp());
  server.requestTimeout = 60e3;
  server.headersTimeout = 15e3;
  server.listen(port, host, () => {
    const pv = configuredProviders();
    console.log(`AI Stock Market Analysts Office: http://${host}:${port}`);
    console.log('Manbalar:', Object.entries(pv).map(([k, v]) => `${k}=${v || 'yo‘q'}`).join(', '));
    console.log('Eslatma: faqat o‘qish rejimi — buyurtma yoki savdo endpointlari yo‘q.');
    if (host !== '127.0.0.1' && host !== 'localhost') console.warn('DIQQAT: server tashqi tarmoqqa ochiq. Autentifikatsiya va HTTPS qo‘shmasdan internetga chiqarmang.');
  });
  return server;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    process.loadEnvFile(path.resolve(HERE, '..', '.env'));
  } catch (e) {
    /* .env bo‘lmasa — muhit o‘zgaruvchilari ishlatiladi */
  }
  start();
}

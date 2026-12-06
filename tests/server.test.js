// Server: provayder normalizatorlari (fixture’lar bilan) va endpointlar (soxta fetch bilan — tarmoqqa chiqilmaydi).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/server.js';
import { HttpError, RateLimiter, TTLCache } from '../server/lib/util.js';
import * as TD from '../server/providers/twelvedata.js';
import * as AV from '../server/providers/alphavantage.js';
import * as FH from '../server/providers/finnhub.js';
import * as FRED from '../server/providers/fred.js';
import { validateAIBody, SYSTEM } from '../server/ai.js';
import * as FX from './helpers/fixtures.js';

const approx = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

/* ---------------- Normalizatorlar ---------------- */
test('Twelve Data: eskidan yangiga saralanadi, raqamga aylanadi, valyuta va birja olinadi', () => {
  const r = TD.normalizeTimeSeries(FX.tdTimeSeries('TEST', 50), 'TEST');
  assert.equal(r.bars.length, 50);
  assert.ok(r.bars.every((b, i) => i === 0 || r.bars[i - 1].t < b.t));
  assert.equal(typeof r.bars[0].c, 'number');
  assert.equal(r.currency, 'USD');
  assert.equal(r.exchange, 'NASDAQ');
  assert.equal(r.source, 'Twelve Data');
});

test('Twelve Data: xato javob HttpError bo‘ladi (bo‘sh ma’lumot “to‘ldirilmaydi”)', () => {
  assert.throws(() => TD.normalizeTimeSeries(FX.tdError, 'XXXX'), (e) => e instanceof HttpError && e.code === 'no_data');
});

test('Twelve Data: OHLC izchil bo‘lmagan qator tashlab yuboriladi', () => {
  const j = FX.tdTimeSeries('TEST', 5);
  j.values[0].high = '1';
  const r = TD.normalizeTimeSeries(j, 'TEST');
  assert.equal(r.bars.length, 4);
  assert.equal(r.dropped, 1);
});

test('Alpha Vantage OVERVIEW: kasrlar, hosila qiymatlar va “None” → null', () => {
  const o = AV.normalizeOverview(FX.avOverview, 'TEST');
  assert.equal(o.asOf, '2026-09-30');
  assert.equal(o.data.sector, 'Texnologiya');
  assert.ok(approx(o.data.grossMargin, 0.44));
  assert.ok(approx(o.data.netIncomeTTM, 9e9));
  assert.equal(o.data.epsTTM, 6.05);
  assert.equal(o.data.revenueGrowth, 0.071);
  assert.equal(o.data.dividendYield, null);
  assert.ok(o.notes.some((n) => /hisoblangan/.test(n)), 'hosila qiymat izohlanadi');
});

test('Alpha Vantage: noma’lum sektor taxmin qilinmaydi', () => {
  const o = AV.normalizeOverview({ ...FX.avOverview, Sector: 'TRADE & SERVICES' }, 'TEST');
  assert.equal(o.data.sector, null);
  assert.ok(o.notes.some((n) => /TRADE & SERVICES/.test(n)));
});

test('Alpha Vantage: balans va erkin pul oqimi (4 chorak)', () => {
  assert.deepEqual(AV.normalizeBalance(FX.avBalance), { asOf: '2026-09-30', totalDebt: 9e9, cash: 14e9 });
  const cf = AV.normalizeCashFlow(FX.avCashFlow);
  assert.ok(approx(cf.fcfTTM, 10.3e9));
  assert.equal(AV.normalizeCashFlow({ quarterlyReports: FX.avCashFlow.quarterlyReports.slice(0, 3) }), null, '4 chorak bo‘lmasa hisoblanmaydi');
});

test('Alpha Vantage: chegara xabari 429 xatoga aylanadi', () => {
  assert.throws(() => AV.normalizeOverview(FX.avThrottle, 'TEST'), (e) => e.status === 429 && e.code === 'rate_limited');
});

test('Finnhub: takrorlar, eski xabarlar va xavfli havolalar olib tashlanadi', () => {
  const now = Date.UTC(2026, 11, 6, 12);
  const items = FH.normalizeNews(FX.fhNews(now), 30, now);
  assert.equal(items.length, 2);
  assert.ok(items[0].date >= items[1].date);
  assert.equal(items.find((x) => /Analyst/.test(x.headline)).url, null, 'javascript: havola o‘tkazilmaydi');
  const cats = FH.normalizeEarnings(FX.fhEarnings(now), now);
  assert.equal(cats.length, 1, 'faqat kelgusi hisobotlar');
  assert.match(cats[0].event, /Q4 2026/);
});

test('FRED: makro ko‘rsatkichlar foizda, “.” qiymatlar o‘tkazib yuboriladi, as-of ehtiyotkor', () => {
  const s = {};
  for (const k of Object.keys(FX.fredSeries)) s[k] = FRED.normalizeObservations(FX.fredSeries[k]);
  const m = FRED.buildMacro(s);
  assert.equal(m.data.policyRate, 4.33);
  assert.equal(m.data.policyRatePrev, 4.58);
  assert.ok(approx(m.data.cpiYoY, (Math.pow(1.0025, 12) - 1) * 100, 1e-3));
  assert.equal(m.data.unemployment, 4.3);
  assert.equal(m.data.unemploymentPrev, 4.1);
  assert.equal(m.data.y10, 4.21);
  assert.equal(m.data.pmi, null);
  assert.equal(m.asOf, '2026-10-01');
});

test('Kesh va so‘rovlar chegarasi', () => {
  const c = new TTLCache(2);
  c.set('a', 1, 1000);
  c.set('b', 2, 1000);
  c.set('c', 3, 1000);
  assert.equal(c.get('a'), undefined);
  assert.equal(c.get('c'), 3);
  const rl = new RateLimiter(2, 1000);
  assert.ok(rl.allow('x', 0) && rl.allow('x', 10));
  assert.equal(rl.allow('x', 20), false);
  assert.ok(rl.allow('x', 1500));
});

test('AI so‘rovini tekshirish', () => {
  assert.throws(() => validateAIBody({}), (e) => e.status === 400);
  assert.throws(() => validateAIBody({ messages: [{ role: 'system', content: 'x' }] }), (e) => e.status === 400);
  assert.throws(() => validateAIBody({ messages: [{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }] }), (e) => e.status === 400);
  assert.throws(() => validateAIBody({ messages: [{ role: 'user', content: 'a' }], image: { media_type: 'image/svg+xml', data: 'AAAA' } }), (e) => e.code === 'bad_image');
  const ok = validateAIBody({ messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }], image: { media_type: 'image/png', data: 'iVBORw0KGgo=' } });
  assert.equal(ok.messages.length, 3);
  assert.match(SYSTEM, /buyurtma yubora olmaysan/);
});

/* ---------------- Endpointlar ---------------- */
const ENV = { TWELVEDATA_API_KEY: 'td-secret-123', ALPHAVANTAGE_API_KEY: 'av-secret-456', FINNHUB_API_KEY: 'fh-secret-789', FRED_API_KEY: 'fred-secret-000' };
const SECRETS = Object.values(ENV);
let server;
let base;
let fetchMock;
let aiCalls = 0;

before(async () => {
  fetchMock = FX.mockFetch();
  const app = createApp({ env: ENV, fetchImpl: fetchMock, log: null, ai: { available: async () => true, ask: async (input) => (aiCalls++, { text: 'Javob (test). ' + input.messages.length, truncated: false }) } });
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server && server.close());

const get = async (p, init) => {
  const r = await fetch(base + p, init);
  const text = await r.text();
  for (const s of SECRETS) assert.ok(!text.includes(s), 'javobda API kaliti bo‘lmasligi kerak: ' + p);
  let body = null;
  try {
    body = JSON.parse(text);
  } catch (e) {
    body = text;
  }
  return { status: r.status, headers: r.headers, body };
};

test('GET /api/health: manbalar ro‘yxati, faqat o‘qish', async () => {
  const r = await get('/api/health');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.providers, { prices: 'Twelve Data', fundamentals: 'Alpha Vantage', news: 'Finnhub', macro: 'FRED (St. Louis Fed)' });
  assert.equal(r.body.orders, false);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
});

test('GET /api/prices: normalizatsiya, kesh, validatsiya', async () => {
  const n0 = fetchMock.calls.length;
  const r = await get('/api/prices?symbol=test&range=1y');
  assert.equal(r.status, 200);
  assert.equal(r.body.source, 'Twelve Data');
  assert.ok(r.body.bars.length > 200 && /^\d{4}-\d{2}-\d{2}$/.test(r.body.bars[0].t));
  assert.ok(Number.isFinite(r.body.retrievedAt));
  const call = fetchMock.calls[n0].url;
  assert.equal(call.searchParams.get('symbol'), 'TEST');
  assert.equal(call.searchParams.get('outputsize'), '260');
  await get('/api/prices?symbol=TEST&range=1y');
  assert.equal(fetchMock.calls.length, n0 + 1, 'ikkinchi so‘rov keshdan');
  assert.equal((await get('/api/prices?symbol=XXXX&range=1y')).body.code, 'no_data');
  assert.equal((await get('/api/prices?symbol=bad!!')).status, 400);
  assert.equal((await get('/api/prices?symbol=TEST&range=10y')).status, 400);
});

test('GET /api/fundamentals, /api/news, /api/macro', async () => {
  const f = await get('/api/fundamentals?symbol=TEST');
  assert.equal(f.status, 200);
  assert.match(f.body.source, /OVERVIEW, BALANCE_SHEET, CASH_FLOW/);
  assert.ok(approx(f.body.data.fcfTTM, 10.3e9));
  const n = await get('/api/news?symbol=TEST&days=30');
  assert.equal(n.status, 200);
  assert.equal(n.body.items.length, 2);
  assert.equal(n.body.catalysts.length, 1);
  const fh = fetchMock.calls.find((c) => c.url.hostname === 'finnhub.io');
  assert.equal(fh.init.headers['X-Finnhub-Token'], ENV.FINNHUB_API_KEY, 'Finnhub kaliti sarlavhada');
  assert.ok(!fh.url.search.includes(ENV.FINNHUB_API_KEY), 'Finnhub kaliti URL’da emas');
  assert.equal((await get('/api/news?symbol=TEST&days=500')).status, 400);
  const m = await get('/api/macro');
  assert.equal(m.status, 200);
  assert.equal(m.body.data.region, 'AQSh');
});

test('Savdo/buyurtma endpointlari yo‘q; noto‘g‘ri metod 405', async () => {
  for (const p of ['/api/orders', '/api/order', '/api/trade', '/api/account']) assert.equal((await get(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 404, p);
  const r = await get('/api/prices', { method: 'DELETE' });
  assert.equal(r.status, 405);
  assert.equal(r.headers.get('allow'), 'GET');
});

test('POST /api/ai/messages: Origin tekshiruvi, Content-Type, validatsiya', async () => {
  const body = JSON.stringify({ messages: [{ role: 'user', content: 'salom' }] });
  assert.equal((await get('/api/ai/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body })).status, 403);
  assert.equal((await get('/api/ai/messages', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body })).status, 415);
  assert.equal((await get('/api/ai/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' })).status, 400);
  const ok = await get('/api/ai/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body });
  assert.equal(ok.status, 200);
  assert.match(ok.body.text, /test/);
  assert.equal(aiCalls, 1);
});

test('Statik fayllar: index, yo‘l aylanib o‘tish va maxfiy fayllar bloklanadi', async () => {
  const idx = await get('/');
  assert.equal(idx.status, 200);
  assert.match(String(idx.body), /<!DOCTYPE html>/);
  for (const p of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/%2e%2e/etc/passwd', '/.env', '/js/../../server/server.js']) assert.equal((await get(p)).status, 404, p);
});

test('Kalitsiz server: aniq “sozlanmagan” xabari', async () => {
  const app = createApp({ env: {}, fetchImpl: FX.mockFetch(), log: null, ai: { available: async () => false, ask: async () => assert.fail('chaqirilmasligi kerak') } });
  const s = http.createServer(app);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const b = `http://127.0.0.1:${s.address().port}`;
  try {
    const h = await (await fetch(b + '/api/health')).json();
    assert.deepEqual(h.providers, { prices: null, fundamentals: null, news: null, macro: null });
    assert.equal(h.ai, false);
    const p = await fetch(b + '/api/prices?symbol=TEST');
    assert.equal(p.status, 503);
    assert.match((await p.json()).error, /TWELVEDATA_API_KEY yoki ALPHAVANTAGE_API_KEY/);
    const a = await fetch(b + '/api/ai/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'x' }] }) });
    assert.equal(a.status, 503);
  } finally {
    s.close();
  }
});

test('Alpha Vantage zaxira narx manbasi: chegara xabari 429 sifatida qaytadi', async () => {
  const app = createApp({ env: { ALPHAVANTAGE_API_KEY: 'k' }, fetchImpl: FX.mockFetch(), log: null, ai: { available: async () => false, ask: async () => null } });
  const s = http.createServer(app);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    const r = await fetch(`http://127.0.0.1:${s.address().port}/api/prices?symbol=TEST&range=2y`);
    assert.equal(r.status, 429);
    assert.equal((await r.json()).code, 'rate_limited');
  } finally {
    s.close();
  }
});

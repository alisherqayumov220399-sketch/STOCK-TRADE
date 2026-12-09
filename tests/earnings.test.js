// IBKR choraklik hisobotlari: tafsilotni o‘qish, TTM, Fundamental agentning cheklangan rejimi va Yangiliklar agenti.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadClient, SETTINGS } from './helpers/client.js';

const AIO = loadClient();
const PV = AIO.providers;
const REAL = JSON.parse(fs.readFileSync(new URL('./fixtures/ibkr-earnings-aapl.json', import.meta.url), 'utf8'));

/** Haqiqiy javob shaklidagi oldingi choraklar (sintetik qiymatlar). */
const quarter = (fp, fy, date, rev, eps, est) =>
  Object.assign(JSON.parse(JSON.stringify(REAL)), {
    id: `${fy}-${fp}`,
    created_at: date,
    reporting_date: date,
    earnings: { fiscal_period: fp, fiscal_year: fy, reporting_date: date, actual_revenue: rev, actual_eps: eps, estimated_eps: est, actual_revenue_yoy: 8, actual_eps_yoy: 10 },
  });
const DETAILS = {
  [REAL.id]: REAL,
  q2: quarter('Q2', '2026', '2026-04-30T20:30:00Z', 95e9, 1.65, 1.6),
  q1: quarter('Q1', '2026', '2026-01-29T21:30:00Z', 124e9, 2.4, 2.35),
  q4: quarter('Q4', '2025', '2025-10-30T20:30:00Z', 102e9, 1.85, 1.9),
};

test('parseInsightDetail: haqiqiy javob, xavfli havolalar tashlanadi', () => {
  const d = PV.parseInsightDetail(REAL);
  assert.equal(d.fiscal, 'Q3 FY2026');
  assert.equal(d.fkey, '2026-Q3');
  assert.equal(d.eps.act, 2.02);
  assert.equal(d.eps.est, 1.89);
  assert.equal(d.rev.act, 109417000000);
  assert.equal(d.rev.yoy, 16.36);
  assert.equal(d.kpis[0].rating, 1);
  assert.equal(d.themes.length, 3);
  assert.deepEqual(d.themes.map((t) => t.rating), [1, 0, -1]);
  assert.equal(d.keyMetrics.length, 2);
  assert.equal(d.citations.length, 1, 'faqat https havolalar');
  assert.equal(PV.parseInsightDetail(JSON.stringify(REAL)).eps.act, 2.02, 'JSON matn ham o‘qiladi');
  const empty = PV.parseInsightDetail({ id: 'x' });
  assert.equal(empty.eps.act, null, 'yo‘q qiymat 0 emas');
});

test('earningsTTM: faqat 4 ta ketma-ket chorak bo‘lsa', () => {
  const qs = [REAL, DETAILS.q2, DETAILS.q1, DETAILS.q4].map(PV.parseInsightDetail);
  const t = PV.earningsTTM(qs);
  assert.ok(Math.abs(t.epsTTM - (2.02 + 1.65 + 2.4 + 1.85)) < 1e-9);
  assert.equal(t.revenueTTM, 109417000000 + 95e9 + 124e9 + 102e9);
  assert.equal(PV.earningsTTM(qs.slice(0, 3)), null);
  assert.equal(PV.earningsTTM([qs[0], qs[0], qs[1], qs[2]]), null, 'takror chorak sanalmaydi');
});

function mockIbkr(insights, details) {
  const calls = [];
  const hist = { time: [], open: [], high: [], low: [], close: [], volume: [] };
  let d = Date.UTC(2024, 11, 2);
  let px = 200;
  while (hist.time.length < 500) {
    const wd = new Date(d).getUTCDay();
    if (wd && wd < 6) {
      px *= 1 + Math.sin(hist.time.length / 9) * 0.008 + 0.0004;
      hist.time.push(new Date(d).toISOString().slice(0, 10) + 'T14:30:00Z');
      hist.open.push(px * 0.996); hist.high.push(px * 1.01); hist.low.push(px * 0.988); hist.close.push(px); hist.volume.push(4e7);
    }
    d += 864e5;
  }
  globalThis.claude = {
    use: async () => ({
      listTools: async () => ({ servers: [{ server: PV.ibkr.SERVER, authStatus: 'ok' }] }),
      callTool: async (srv, tool, input) => {
        calls.push(tool);
        if (tool === 'search_contracts') return { payload: { results: [{ underlying_contract_id: 265598, exchange: 'NASDAQ', symbol: input.query, country_code: 'US', sections: [{ security_type: 'STK' }] }] } };
        if (tool === 'get_price_history') return { payload: hist };
        if (tool === 'get_price_snapshot') return { payload: { last: { price: 280, is_close: true }, 'top-status': { status: 'DELAYED' } } };
        if (tool === 'search_earnings_insights') return { payload: { insights } };
        if (tool === 'get_earnings_insight') return { payload: details[input.id] };
        throw new Error('kutilmagan vosita: ' + tool);
      },
    }),
  };
  PV.resetCaps();
  return calls;
}
const done = () => {
  delete globalThis.claude;
  PV.resetCaps();
};

test('IBKR hisobotlari bilan Fundamental va Yangiliklar agentlari ishlaydi', async () => {
  const list = [
    { id: REAL.id, type: 'recap', title: REAL.title, reporting_date: '2026-07-30T20:30:00Z', created_at: '2026-07-30T22:56:40Z' },
    { id: 'p', type: 'preview', title: 'Preview', reporting_date: '2026-07-30T20:30:00Z', created_at: '2026-07-27T05:10:58Z' },
    { id: 'q2', type: 'recap', title: 'Q2', reporting_date: '2026-04-30T20:30:00Z' },
    { id: 'q1', type: 'recap', title: 'Q1', reporting_date: '2026-01-29T21:30:00Z' },
    { id: 'q4', type: 'recap', title: 'Q4', reporting_date: '2025-10-30T20:30:00Z' },
  ];
  const calls = mockIbkr(list, DETAILS);
  const req = { ticker: 'AAPL', market: 'NASDAQ', benchmark: '', period: '1y', horizon: 'medium', provider: 'ibkr' };
  let ds;
  try {
    ds = await PV.ibkr.load(req, {}, null);
  } finally {
    done();
  }
  assert.equal(calls.filter((t) => t === 'get_earnings_insight').length, 4, 'faqat 4 ta recap tafsiloti');
  assert.ok(calls.every((t) => PV.ibkr.TOOLS.includes(t)));
  assert.equal(ds.earnings.quarters.length, 4);
  assert.equal(ds.fundamentals.derived, 'ibkr-earnings');
  assert.ok(Math.abs(ds.fundamentals.epsTTM - 7.92) < 1e-9);
  assert.ok(ds.news.some((n) => n.sentimentSource === 'IBKR reytingi'));
  assert.ok(ds.sources.some((s) => s.id === 'earn'));
  const run = await AIO.orch.run({ ds, req, settings: SETTINGS, limits: { sample: false, fx: 1 }, portfolio: [], portSeries: {}, providerName: PV.ibkr.name });
  const F = run.res.fundamental;
  assert.equal(F.status, 'done', F.headline);
  assert.equal(F.data.mode, 'earnings');
  assert.ok(/cheklangan/.test(F.headline));
  assert.ok(F.confidence <= 0.45, 'ishonch past');
  assert.ok(F.requests.some((x) => /qarz/.test(x.what)), 'balans ma’lumoti so‘raladi');
  assert.ok(F.uncertainties.some((x) => /Balans/.test(x)));
  assert.ok(F.sources.some((s) => /get_earnings_insight/.test(s.provider)));
  assert.equal(run.res.news.status, 'done', run.res.news.headline);
  assert.ok(run.res.lead.data || run.res.lead.headline);
  const txt = JSON.stringify(AIO.report.build(run));
  assert.ok(!/NaN|undefined|\[object Object\]/.test(txt), 'hisobotda buzilgan qiymat yo‘q');
});

test('hisobot sharhi bo‘lmasa: halol “Ma’lumot kerak” va qo‘lda kiritish taklifi', async () => {
  mockIbkr([], {});
  const req = { ticker: 'TINY', market: 'NASDAQ', benchmark: '', period: '1y', horizon: 'medium', provider: 'ibkr' };
  let ds;
  try {
    ds = await PV.ibkr.load(req, {}, null);
  } finally {
    done();
  }
  assert.equal(ds.earnings, undefined);
  assert.equal(ds.fundamentals, null);
  assert.ok(ds.notes.some((n) => /Qo‘shimcha ma’lumotlar/.test(n)));
  const run = await AIO.orch.run({ ds, req, settings: SETTINGS, limits: { sample: false, fx: 1 }, portfolio: [], portSeries: {}, providerName: PV.ibkr.name });
  assert.equal(run.res.fundamental.status, 'needs_data');
  assert.equal(run.res.news.status, 'needs_data');
});

test('IBKR rejimida siz kiritgan ma’lumot faqat o‘sha ticker uchun qo‘llanadi', async () => {
  const inp = { extraTicker: 'NOK', news: [{ date: Date.UTC(2026, 11, 1), source: 'Kompaniya press-relizi', headline: 'Yangi shartnoma', sentiment: 0.5 }], catalysts: [], fundamentals: {} };
  mockIbkr([], {});
  let a;
  let b;
  try {
    a = await PV.ibkr.load({ ticker: 'NOK', market: 'NYSE', benchmark: '', period: '1y' }, inp, null);
    b = await PV.ibkr.load({ ticker: 'AAPL', market: 'NASDAQ', benchmark: '', period: '1y' }, inp, null);
  } finally {
    done();
  }
  assert.equal(a.news.length, 1);
  assert.equal(b.news.length, 0);
  assert.ok(b.notes.some((n) => /NOK uchun kiritilgan/.test(n)));
});

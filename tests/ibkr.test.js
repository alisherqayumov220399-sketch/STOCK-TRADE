// IBKR connector javoblarini o‘qish: sintetik ma’lumot, lekin IBKR qaytaradigan haqiqiy shakllarda
// (ustunli get_price_history, results[] li search_contracts, ichki obyektli get_price_snapshot, insights[]).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadClient } from './helpers/client.js';

const AIO = loadClient();
const PV = AIO.providers;

function columnar(n, { start = Date.UTC(2025, 0, 2), hour = '14:30', base = 100 } = {}) {
  const out = { chart_step: 86400, source: 'Last', time: [], open: [], high: [], low: [], close: [], volume: [] };
  let d = start;
  let px = base;
  while (out.time.length < n) {
    const wd = new Date(d).getUTCDay();
    if (wd !== 0 && wd !== 6) {
      px = px * (1 + Math.sin(out.time.length / 7) * 0.01);
      out.time.push(new Date(d).toISOString().slice(0, 10) + 'T' + hour + ':00Z');
      out.open.push(+(px * 0.995).toFixed(2));
      out.high.push(+(px * 1.01).toFixed(2));
      out.low.push(+(px * 0.985).toFixed(2));
      out.close.push(+px.toFixed(2));
      out.volume.push(1000000 + out.time.length);
    }
    d += 86400000;
  }
  return out;
}

const CONTRACTS = {
  results: [
    { underlying_contract_id: 38708077, exchange: 'MEXI', symbol: 'AAPL', description: 'APPLE INC', country_code: 'MX', sections: [{ security_type: 'STK' }] },
    { issuer: 'e1432232', description: 'Apple Inc', sections: [{ security_type: 'BOND' }] },
    { underlying_contract_id: 265598, exchange: 'NASDAQ', symbol: 'AAPL', description: 'APPLE INC', country_code: 'US', sections: [{ security_type: 'STK' }, { security_type: 'OPT' }] },
    { underlying_contract_id: 999, exchange: 'NASDAQ', symbol: 'AAPLX', description: 'Other', country_code: 'US', sections: [{ security_type: 'STK' }] },
  ],
  totals: [],
};

test('normalizeBars: ustunli IBKR shakli', () => {
  const bars = PV.normalizeBars(columnar(5));
  assert.equal(bars.length, 5);
  assert.equal(bars[0].t, Date.UTC(2025, 0, 2));
  assert.ok(bars.every((b) => b.h >= b.c && b.l <= b.c && b.v > 0));
});

test('normalizeBars: JSON matn, qator shakli va noto‘g‘ri qiymatlar', () => {
  assert.equal(PV.normalizeBars(JSON.stringify(columnar(3))).length, 3);
  const rows = { data: [{ t: 1735776000000, o: 1, h: 2, l: 0.5, c: 1.5, v: 10 }, { t: 1735862400000, c: 'x' }] };
  assert.equal(PV.normalizeBars(rows).length, 1);
  assert.deepEqual(PV.normalizeBars('not json'), []);
  assert.deepEqual(PV.normalizeBars(null), []);
});

test('barDate: UTC kechqurun boshlanadigan sessiya keyingi kunga o‘tadi', () => {
  assert.equal(PV.barDate('2026-12-01T14:30:00Z'), Date.UTC(2026, 11, 1));
  assert.equal(PV.barDate('2026-12-01T23:00:00Z'), Date.UTC(2026, 11, 2));
  assert.equal(PV.barDate('2026-12-01'), Date.UTC(2026, 11, 1));
});

test('pickContract: aniq ticker, STK, birja ustuvorligi', () => {
  const c = PV.pickContract(CONTRACTS, 'aapl', 'NASDAQ');
  assert.equal(c.conid, 265598);
  assert.equal(c.alternatives, 1);
  assert.equal(PV.pickContract(CONTRACTS, 'AAPL', 'AMEX').conid, 265598, 'AQSh bozori uchun US qatori');
  assert.equal(PV.pickContract(CONTRACTS, 'AAPL', 'OTHER').conid, 38708077, 'aks holda birinchi mos qator');
  assert.equal(PV.pickContract(CONTRACTS, 'MSFT', 'NASDAQ'), null);
  assert.equal(PV.pickContract(JSON.stringify(CONTRACTS), 'AAPL', 'NASDAQ').conid, 265598);
});

test('parseSnapshot: ichki obyektlar, birliklar', () => {
  const s = PV.parseSnapshot({ last: { price: 345.87, is_close: true }, 'misc-statistics': { high_52w: 360.83, low_52w: 242.75 }, 'top-status': { status: 'REALTIME' }, 'prior-close': {}, 'historical-vol': { annual_pct: 0.2878 }, 'dividend-yield': { yield_pct: 0.31 } }, 265598);
  assert.equal(s.last, 345.87);
  assert.equal(s.isClose, true);
  assert.equal(s.status, 'REALTIME');
  assert.equal(s.priorClose, null);
  assert.equal(s.high52, 360.83);
  assert.equal(s.histVol, 0.2878);
  assert.ok(Math.abs(s.divYield - 0.0031) < 1e-12);
  assert.equal(PV.parseSnapshot({ last: {} }).last, null);
});

test('parseInsights: insights[] dan sana va tur', () => {
  const it = PV.parseInsights({ insights: [{ id: 'a', type: 'recap', title: 'Record June Quarter', reporting_date: '2026-07-30T20:30:00Z', created_at: '2026-07-30T22:56:40Z' }] });
  assert.equal(it.length, 1);
  assert.equal(it[0].type, 'recap');
  assert.equal(it[0].date, Date.UTC(2026, 6, 30));
  assert.deepEqual(PV.parseInsights({ insights: [] }), []);
});

test('ibkr.load: to‘liq oqim, faqat o‘qish vositalari chaqiriladi', async () => {
  PV.resetCaps();
  const calls = [];
  const hist = columnar(300);
  globalThis.claude = {
    use: async (name) => {
      assert.equal(name, 'mcp');
      return {
        listTools: async () => ({ servers: [{ server: PV.ibkr.SERVER, authStatus: 'ok' }] }),
        callTool: async (server, tool, input) => {
          calls.push(tool);
          assert.equal(server, PV.ibkr.SERVER);
          if (tool === 'search_contracts') return { payload: input.query === 'SPY' ? { results: [{ underlying_contract_id: 756733, exchange: 'ARCA', symbol: 'SPY', country_code: 'US', sections: [{ security_type: 'STK' }] }] } : CONTRACTS };
          if (tool === 'get_price_history') return { payload: JSON.stringify(hist) };
          if (tool === 'get_price_snapshot') return { payload: { last: { price: 101, is_close: true }, 'top-status': { status: 'DELAYED' }, 'misc-statistics': { high_52w: 120, low_52w: 80 } } };
          if (tool === 'search_earnings_insights') return { payload: { insights: [{ id: '1', type: 'recap', title: 'Q3 recap', reporting_date: '2026-07-30T20:30:00Z' }] } };
          throw new Error('kutilmagan vosita: ' + tool);
        },
      };
    },
  };
  const ds = await PV.ibkr.load({ ticker: 'AAPL', market: 'NASDAQ', benchmark: 'SPY', period: '1y' }, {}, null);
  assert.equal(ds.simulated, false);
  assert.equal(ds.mode, 'ibkr');
  assert.equal(ds.bars.length, 300);
  assert.equal(ds.instrument.conid, 265598);
  assert.equal(ds.benchmark.bars.length, 300);
  assert.equal(ds.snapshot.status, 'DELAYED');
  assert.equal(ds.snapshot.high52, 120);
  assert.equal(ds.news.length, 1);
  assert.ok(ds.sources.some((s) => s.id === 'news'));
  assert.ok(calls.every((t) => PV.ibkr.TOOLS.includes(t)), 'faqat e’lon qilingan o‘qish vositalari');
  assert.ok(!calls.some((t) => /order|alert|watchlist/i.test(t)));
  delete globalThis.claude;
  PV.resetCaps();
});

// ---- Haqiqiy IBKR javoblari bilan to‘liq oqim (tests/fixtures/ibkr-aapl-real.json) ----
import fs from 'node:fs';
const REAL = JSON.parse(fs.readFileSync(new URL('./fixtures/ibkr-aapl-real.json', import.meta.url), 'utf8'));

test('haqiqiy javoblar: parse, SPY tanlovi, priorClose', () => {
  const bars = PV.normalizeBars(REAL.history);
  assert.equal(bars.length, 62);
  assert.equal(bars[61].t, Date.UTC(2026, 11, 4));
  assert.equal(bars[61].c, 345.87);
  assert.equal(bars[0].t, Date.UTC(2026, 8, 9), 'yozgi vaqt (13:30Z) ham to‘g‘ri kunga tushadi');
  const spy = PV.pickContract(REAL.spySearch, 'SPY', 'NASDAQ');
  assert.equal(spy.conid, 756733);
  assert.equal(spy.exchange, 'ARCA');
  const s = PV.parseSnapshot(REAL.snapshot, 265598);
  assert.equal(s.priorClose, 345.87);
  assert.equal(s.status, 'REALTIME');
  assert.equal(s.isClose, false);
});

test('haqiqiy javoblar: 10 agent to‘liq ishlaydi, halol cheklovlar bilan', async () => {
  PV.resetCaps();
  globalThis.claude = {
    use: async () => ({
      listTools: async () => ({ servers: [{ server: PV.ibkr.SERVER, authStatus: 'ok' }] }),
      callTool: async (srv, tool, input) => {
        if (tool === 'search_contracts') return { payload: { results: [{ underlying_contract_id: 265598, exchange: 'NASDAQ', symbol: 'AAPL', description: 'APPLE INC', country_code: 'US', sections: [{ security_type: 'STK' }] }] } };
        if (tool === 'get_price_history') return { payload: REAL.history };
        if (tool === 'get_price_snapshot') return { payload: REAL.snapshot };
        if (tool === 'search_earnings_insights') return { payload: { insights: [] } };
        throw new Error(tool);
      },
    }),
  };
  const req = { ticker: 'AAPL', market: 'NASDAQ', benchmark: '', period: '3m', horizon: 'medium', provider: 'ibkr' };
  const ds = await PV.ibkr.load(req, {}, null);
  delete globalThis.claude;
  PV.resetCaps();
  assert.equal(ds.bars.length, 62, 'haqiqiy tarix ishlatildi');
  assert.equal(ds.snapshot.priorClose, 345.87);
  const { SETTINGS } = await import('./helpers/client.js');
  const run = await AIO.orch.run({ ds, req, settings: SETTINGS, limits: { sample: false, fx: 1 }, portfolio: [], portSeries: {}, providerName: PV.ibkr.name });
  const st = Object.fromEntries(Object.entries(run.res).map(([k, v]) => [k, v.status]));
  assert.equal(Object.keys(st).length, 10, JSON.stringify(st));
  assert.ok(Object.values(st).every((x) => x === 'done' || x === 'needs_data'), JSON.stringify(st));
  assert.equal(run.res.validator.data.simulated, false);
  assert.ok(run.res.validator.data.checks.some((c) => c.id === 'quote'));
  const rep = AIO.report.build(run);
  const txt = JSON.stringify(rep);
  assert.ok(!/NaN|undefined|\[object Object\]/.test(txt), 'hisobotda buzilgan qiymat yo‘q');
  assert.ok(!/100% aniq|kafolatlangan daromad/i.test(txt));
  assert.ok(/IBKR|Interactive Brokers/.test(txt), 'manba ko‘rsatilgan');
  console.log('agent holatlari:', JSON.stringify(st), '| sifat:', run.res.validator.data.score, '| ishonch chegarasi:', run.res.validator.data.cap.toFixed(2), '| bosh xulosa:', run.res.lead.headline);
});

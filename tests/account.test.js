// IBKR hisobi (faqat o‘qish): javoblarni o‘qish, portfelga o‘tkazish va faqat ruxsat etilgan vositalar.
// Ma’lumotlar sintetik, lekin connector javoblarining haqiqiy shakliga mos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadClient } from './helpers/client.js';

const AIO = loadClient();
const AC = AIO.account;
const PV = AIO.providers;

const RAW = {
  summary: { currency: 'USD', net_liquidation: 1250.4, equity_with_loan_value: 150.2, buying_power: 150.2, gross_position_value: 1100.2, total_cash_value: 150.2, available_funds: 150.2, initial_margin: 0, maintenance_margin: 0, excess_liquidity: 150.2, dividends: 1.2, leverage: '0.9' },
  positions: { positions: [
    { contract_id: 2, contract_description: 'XOM', position: 3, market_price: 110, market_value: 330, currency: 'USD', average_price: 120, unrealized_pnl: -30, asset_class: 'STK' },
    { contract_id: 1, contract_description: 'MSFT', position: 1.5, market_price: 400, market_value: 600, currency: 'USD', average_price: 350, unrealized_pnl: 75, daily_pnl: -2.1, asset_class: 'STK' },
    { contract_id: 3, contract_description: 'TINY @PINK', position: 100, market_price: 0.02, market_value: 2, currency: 'USD', average_price: 0.1, unrealized_pnl: -8, asset_class: 'STK' },
  ] },
  balances: { balances: [
    { currency: 'BASE', cash_balance: 150.2, settled_cash: 150.2, net_liquidation_value: 1250.4, stock_market_value: 1100.2, unrealized_pnl: 37, realized_pnl: 0, exchange_rate: 1 },
    { currency: 'USD', cash_balance: 150.2, settled_cash: 150.2, net_liquidation_value: 1250.4, stock_market_value: 1100.2, unrealized_pnl: 37, realized_pnl: 0, exchange_rate: 1 },
  ] },
  allocation: { currency: 'USD', realtime: true, allocations: { SECTOR: { long_positions: { total: { nav: 1250, weight: 1 }, items: [
    { id: '50', name: 'Energy', nav: 330, weight: 0.264 }, { id: '57', name: 'Technology', nav: 600, weight: 0.48 }, { id: 'CA', name: 'Cash', nav: 150.2, weight: 0.12 } ] } } } },
};

test('build: balans, pozitsiyalar, P&L va taqsimot to‘g‘ri o‘qiladi', () => {
  const a = AC.build(RAW, 1765000000000);
  assert.equal(a.currency, 'USD');
  assert.equal(a.summary.nav, 1250.4);
  assert.equal(a.summary.leverage, 0.9);
  assert.deepEqual(a.positions.map((p) => p.ticker), ['MSFT', 'XOM', 'TINY'], 'qiymat bo‘yicha saralangan, @PINK olib tashlangan');
  const m = a.positions[0];
  assert.equal(m.cost, 525);
  assert.ok(Math.abs(m.pnlPct - 75 / 525) < 1e-9);
  assert.ok(a.positions[2].otc);
  assert.equal(a.totals.upnl, 37, 'BASE balansidagi P&L ishlatiladi');
  assert.equal(a.totals.count, 3);
  assert.equal(a.alloc.SECTOR[0].uz, 'Texnologiya');
  assert.equal(a.balances.length, 1, 'BASE alohida ko‘rsatilmaydi');
  assert.ok(a.notes.some((n) => /OTC/.test(n)));
  assert.equal(a.asOf, 1765000000000);
  assert.ok(!JSON.stringify(a).match(/account_?id/i), 'hisob raqami saqlanmaydi');
});

test('build: bo‘sh yoki JSON-matn javoblar xatosiz o‘qiladi', () => {
  const a = AC.build({ summary: JSON.stringify(RAW.summary), positions: { positions: [] }, balances: null, allocation: null }, 1);
  assert.equal(a.summary.nav, 1250.4);
  assert.equal(a.positions.length, 0);
  assert.equal(a.alloc, null);
  assert.equal(a.totals.upnl, 0);
});

test('toPortfolio: naqd pulsiz, avval belgilangan sektor saqlanadi', () => {
  const a = AC.build(RAW, 1);
  const rows = AC.toPortfolio(a, [{ ticker: 'MSFT', sector: 'Texnologiya', value: 1 }]);
  assert.deepEqual(rows, [
    { ticker: 'MSFT', sector: 'Texnologiya', value: 600 },
    { ticker: 'XOM', sector: 'Ko‘rsatilmagan', value: 330 },
    { ticker: 'TINY', sector: 'Ko‘rsatilmagan', value: 2 },
  ]);
});

test('load: faqat to‘rtta o‘qish vositasi chaqiriladi, kesh ishlatilmaydi', async () => {
  const calls = [];
  const mcp = {
    callTool: async (srv, tool, input, opts) => {
      calls.push({ srv, tool, input, stale: opts.cache.staleTime });
      const k = { get_account_summary: 'summary', get_account_positions: 'positions', get_account_balances: 'balances', get_pa_allocation: 'allocation' }[tool];
      return { payload: RAW[k] };
    },
  };
  globalThis.claude = { use: async (n) => (n === 'mcp' ? mcp : null) };
  PV.resetCaps();
  try {
    const a = await AC.load();
    assert.equal(a.positions.length, 3);
    assert.deepEqual(calls.map((c) => c.tool).sort(), [...AC.TOOLS].sort());
    assert.ok(calls.every((c) => c.srv === PV.ibkr.SERVER && c.stale === 0));
    assert.deepEqual(calls.find((c) => c.tool === 'get_pa_allocation').input, { type: 'ALL' });
    assert.ok(!AC.TOOLS.some((t) => /order|alert|watchlist/.test(t)));
  } finally {
    delete globalThis.claude;
    PV.resetCaps();
  }
});

test('load: ixtiyoriy vosita xatosi izohga yoziladi, asosiy ma’lumot qoladi', async () => {
  const mcp = { callTool: async (srv, tool) => {
    if (tool === 'get_pa_allocation') throw { code: 'tool_error', message: 'boom' };
    const k = { get_account_summary: 'summary', get_account_positions: 'positions', get_account_balances: 'balances' }[tool];
    return { payload: RAW[k] };
  } };
  globalThis.claude = { use: async (n) => (n === 'mcp' ? mcp : null) };
  PV.resetCaps();
  try {
    const a = await AC.load();
    assert.equal(a.alloc, null);
    assert.ok(a.notes.some((n) => /Taqsimot/.test(n)));
  } finally {
    delete globalThis.claude;
    PV.resetCaps();
  }
});

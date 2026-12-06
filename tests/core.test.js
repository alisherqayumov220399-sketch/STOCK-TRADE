// Indikatorlar, patternlar, kvant va risk hisob-kitoblari.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadClient, syntheticBars } from './helpers/client.js';

const AIO = loadClient();
const I = AIO.ind;
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('SMA: oyna to‘lmaguncha null, keyin o‘rtacha', () => {
  assert.deepEqual(I.sma([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
});

test('EMA: doimiy qatorda qiymat o‘zgarmaydi', () => {
  const e = I.ema(new Array(30).fill(7), 10);
  assert.equal(e.length, 30);
  assert.ok(e.filter((x) => x !== null).every((x) => close(x, 7)));
});

test('RSI: faqat o‘sish → 100, faqat pasayish → 0', () => {
  const up = I.rsi([...Array(40)].map((_, i) => 10 + i));
  const dn = I.rsi([...Array(40)].map((_, i) => 100 - i));
  assert.equal(up[up.length - 1], 100);
  assert.equal(dn[dn.length - 1], 0);
});

test('ATR: bo‘shliqsiz doimiy diapazon → diapazon kengligi', () => {
  const bars = [...Array(30)].map(() => ({ o: 10, h: 11, l: 9, c: 10 }));
  assert.ok(close(I.atr(bars).at(-1), 2));
});

test('Bollinger: doimiy qatorda yuqori = o‘rta = past', () => {
  const bb = I.bollinger(new Array(30).fill(5), 20, 2);
  const i = 29;
  assert.ok(close(bb.up[i], 5) && close(bb.lo[i], 5));
});

test('Maksimal pasayish va chiziqli regressiya', () => {
  assert.deepEqual(I.maxDrawdown([100, 120, 90, 130]), { mdd: -0.25, peakI: 1, troughI: 2 });
  const lr = I.linreg([1, 3, 5, 7, 9]);
  assert.ok(close(lr.slope, 2) && close(lr.intercept, 1) && close(lr.r2, 1));
});

test('Korrelyatsiya: bir xil → 1, teskari → −1', () => {
  const a = [0.01, -0.02, 0.03, 0.005, -0.01, 0.02];
  assert.ok(close(I.corr(a, a), 1, 1e-12));
  assert.ok(close(I.corr(a, a.map((x) => -x)), -1, 1e-12));
});

test('Pivotlar: har bir pivot o‘z oynasida ekstremum', () => {
  const bars = syntheticBars(260);
  const k = 5;
  const piv = AIO.patterns.pivots(bars, k);
  assert.ok(piv.highs.length > 3 && piv.lows.length > 3);
  for (const p of piv.highs) for (let j = p.i - k; j <= p.i + k; j++) assert.ok(bars[j].h <= p.p);
  for (const p of piv.lows) for (let j = p.i - k; j <= p.i + k; j++) assert.ok(bars[j].l >= p.p);
});

test('Patternlar: 60 bardan kam bo‘lsa aniqlanmaydi; har birida shartlar va bekor bo‘lish darajasi bor', () => {
  const short = syntheticBars(50);
  assert.deepEqual(AIO.patterns.detect(short, AIO.patterns.pivots(short, 5), {}), []);
  const ds = AIO.sim.generate({ ticker: 'DEMO', market: 'NASDAQ', period: '1y', horizon: 'medium', benchmark: 'BENCH', scenario: 'full' }, new Date('2026-12-06T12:00:00Z'));
  const ind = I.computeAll(ds.bars);
  const piv = AIO.patterns.pivots(ds.bars, 5);
  const pats = AIO.patterns.detect(ds.bars, piv, { c: ind.c, atrL: ind.atr14.at(-1), rsi: ind.rsi14, sma50: ind.sma50, sma200: ind.sma200, volAvg20: ind.volAvg20 });
  assert.ok(pats.length > 0, 'simulyatsiyada kamida bitta pattern kutiladi');
  for (const p of pats) {
    assert.ok(['confirmed', 'forming', 'invalidated'].includes(p.status), p.id);
    assert.ok(p.name && Array.isArray(p.conditions) && p.conditions.length > 0, p.id + ': shartlar');
    assert.ok(p.invalid && (Number.isFinite(p.invalid.level) || typeof p.invalid.rule === 'string'), p.id + ': bekor bo‘lish');
    if (p.target) assert.match(p.target.note || '', /prognoz emas|nazariy/i);
  }
});

test('Pozitsiya hajmi: faqat foydalanuvchi chegaralari asosida, maksimal ulush bilan cheklanadi', () => {
  const R = AIO.risk;
  const a = R.sizing({ capital: 10000, riskPct: 1, maxPosPct: 100, entry: 50, stop: 48 });
  assert.equal(a.shares, 50);
  assert.equal(a.riskMoney, 100);
  assert.equal(a.lossAtStop, 100);
  assert.equal(a.capped, false);
  const b = R.sizing({ capital: 10000, riskPct: 1, maxPosPct: 10, entry: 50, stop: 48 });
  assert.equal(b.shares, 20);
  assert.equal(b.capped, true);
  assert.equal(R.sizing({ capital: 10000, riskPct: 1, maxPosPct: 10, entry: 50, stop: 51 }), null, 'stop kirishdan yuqori — hisoblanmaydi');
  assert.equal(R.sizing({ capital: 0, riskPct: 1, maxPosPct: 10, entry: 50, stop: 48 }), null, 'kapital kiritilmagan — o‘ylab topilmaydi');
});

test('VaR/CVaR: 99% ≤ 95% ≤ 0, CVaR ≤ VaR', () => {
  const b = syntheticBars(400, { vol: 0.02 });
  const m = AIO.risk.metrics(b, I.computeAll(b), null, 0.95);
  assert.ok(m.var99 <= m.var95 && m.var95 <= 0, JSON.stringify({ v99: m.var99, v95: m.var95 }));
  assert.ok(m.cvar95 <= m.var95);
});

test('Backtest: komissiya va slippage natijani yaxshilamaydi', () => {
  const b = syntheticBars(600, { vol: 0.02, seed: 5 });
  const ind = I.computeAll(b);
  const free = AIO.quant.backtest(b, ind, 'donchian', { from: 60, costBps: 0, slipBps: 0 });
  const paid = AIO.quant.backtest(b, ind, 'donchian', { from: 60, costBps: 25, slipBps: 25 });
  assert.ok(free.trades > 0);
  assert.ok(paid.total <= free.total + 1e-12);
});

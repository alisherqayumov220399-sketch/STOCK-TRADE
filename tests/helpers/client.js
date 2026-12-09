// Brauzer skriptlarini (IIFE, globalThis.AIO) Node testlarida yuklash.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/js');
export const FILES = [
  'core/util.js',
  'core/indicators.js',
  'core/patterns.js',
  'core/quant.js',
  'core/risk.js',
  'data/csv.js',
  'data/simulation.js',
  'data/providers.js',
  'data/account.js',
  'agents/base.js',
  'agents/data-agents.js',
  'agents/market-agents.js',
  'agents/synthesis.js',
  'agents/orchestrator.js',
  'agents/report.js',
  'ai/voice.js',
];

let loaded = false;
export function loadClient() {
  if (!loaded) {
    for (const f of FILES) vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: 'public/js/' + f });
    loaded = true;
  }
  return globalThis.AIO;
}

export const SETTINGS = { accountCurrency: 'USD', staleDays: 3, pivotK: 5, varLevel: 0.95, costBps: 10, slipBps: 5, rf: 0, newsHalfLife: 7 };

/** Simulyatsiya bilan to‘liq tahlil (10 agent). */
export async function simRun(AIO, { scenario = 'full', horizon = 'medium', now = new Date('2026-12-06T12:00:00Z'), limits, portfolio } = {}) {
  const req = { ticker: 'DEMO', market: 'NASDAQ', period: '1y', horizon, benchmark: 'BENCH', scenario };
  const ds = AIO.sim.generate(req, now);
  const port = portfolio === undefined ? AIO.sim.SAMPLE_PORTFOLIO : portfolio;
  const portSeries = AIO.sim.portfolioSeries(port, ds);
  return AIO.orch.run({ ds, req, settings: SETTINGS, limits: limits || Object.assign({ sample: true }, AIO.sim.SAMPLE_RISK), portfolio: port, portSeries, providerName: 'Simulyatsiya (demo)' });
}

/** Deterministik sintetik OHLCV (test uchun). */
export function syntheticBars(n = 300, { start = Date.UTC(2025, 0, 1), p0 = 100, drift = 0.0004, vol = 0.015, seed = 11 } = {}) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const bars = [];
  let p = p0;
  const d = new Date(start);
  while (bars.length < n) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    const o = p;
    const c = Math.max(1, o * (1 + drift + (rnd() - 0.5) * 2 * vol));
    const h = Math.max(o, c) * (1 + rnd() * 0.006);
    const l = Math.min(o, c) * (1 - rnd() * 0.006);
    bars.push({ t: d.getTime(), o, h, l, c, v: Math.round(1e5 + rnd() * 9e5) });
    p = c;
  }
  return bars;
}

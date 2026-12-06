// TEST FIXTURE’LARI: provayderlar hujjatidagi javob shakliga mos SUN’IY ma’lumot.
// Bu real bozor ma’lumoti emas — faqat normalizatorlar va endpointlarni sinash uchun.

const day = (ms) => new Date(ms).toISOString().slice(0, 10);

export function tdTimeSeries(symbol = 'TEST', n = 300, end = Date.UTC(2026, 11, 4)) {
  const values = [];
  let p = 100;
  const d = new Date(end);
  while (values.length < n) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) {
      const c = p;
      const o = c * 0.998;
      values.push({ datetime: day(d.getTime()), open: o.toFixed(4), high: (Math.max(o, c) * 1.006).toFixed(4), low: (Math.min(o, c) * 0.994).toFixed(4), close: c.toFixed(4), volume: String(500000 + values.length * 10) });
      p = p / (1 + 0.0007 * Math.sin(values.length / 9) + 0.0004);
    }
    d.setUTCDate(d.getUTCDate() - 1);
  }
  // Twelve Data: eng yangi qator birinchi
  return { meta: { symbol, interval: '1day', currency: 'USD', exchange_timezone: 'America/New_York', exchange: 'NASDAQ', mic_code: 'XNGS', type: 'Common Stock' }, values, status: 'ok' };
}

export const tdError = { code: 400, message: '**symbol** not found: XXXX. Please specify it correctly.', status: 'error' };

export const avOverview = {
  Symbol: 'TEST',
  AssetType: 'Common Stock',
  Name: 'Test Corp (fixture)',
  Exchange: 'NASDAQ',
  Currency: 'USD',
  Sector: 'TECHNOLOGY',
  LatestQuarter: '2026-09-30',
  EBITDA: '12000000000',
  EPS: '6.10',
  DilutedEPSTTM: '6.05',
  RevenueTTM: '50000000000',
  GrossProfitTTM: '22000000000',
  ProfitMargin: '0.18',
  OperatingMarginTTM: '0.22',
  QuarterlyRevenueGrowthYOY: '0.071',
  SharesOutstanding: '1500000000',
  DividendYield: 'None',
};

export const avBalance = { symbol: 'TEST', quarterlyReports: [{ fiscalDateEnding: '2026-09-30', shortLongTermDebtTotal: '9000000000', cashAndShortTermInvestments: '14000000000' }] };

export const avCashFlow = {
  symbol: 'TEST',
  quarterlyReports: [
    { fiscalDateEnding: '2026-09-30', operatingCashflow: '4000000000', capitalExpenditures: '1000000000' },
    { fiscalDateEnding: '2026-06-30', operatingCashflow: '3500000000', capitalExpenditures: '900000000' },
    { fiscalDateEnding: '2026-03-31', operatingCashflow: '3000000000', capitalExpenditures: '800000000' },
    { fiscalDateEnding: '2025-12-31', operatingCashflow: '3200000000', capitalExpenditures: '700000000' },
  ],
};

export const avThrottle = { Information: 'Thank you for using Alpha Vantage! Our standard API rate limit is 25 requests per day.' };

export function fhNews(now = Date.now()) {
  const s = (daysAgo) => Math.floor((now - daysAgo * 864e5) / 1000);
  return [
    { category: 'company', datetime: s(1), headline: 'Test Corp publishes quarterly update (fixture)', id: 1, image: '', related: 'TEST', source: 'Fixture Wire', summary: 'Sample summary.', url: 'https://example.com/a' },
    { category: 'company', datetime: s(2), headline: 'Test Corp publishes quarterly update (fixture)', id: 2, image: '', related: 'TEST', source: 'Dup Wire', summary: '', url: 'https://example.com/dup' },
    { category: 'company', datetime: s(3), headline: 'Analyst note on Test Corp (fixture)', id: 3, image: '', related: 'TEST', source: 'Fixture News', summary: '', url: 'javascript:alert(1)' },
    { category: 'company', datetime: s(90), headline: 'Old item outside window (fixture)', id: 4, image: '', related: 'TEST', source: 'Old', summary: '', url: 'https://example.com/old' },
  ];
}

export function fhEarnings(now = Date.now()) {
  return {
    earningsCalendar: [
      { date: day(now + 40 * 864e5), epsActual: null, epsEstimate: 1.62, hour: 'amc', quarter: 4, revenueActual: null, revenueEstimate: 13000000000, symbol: 'TEST', year: 2026 },
      { date: day(now - 30 * 864e5), epsActual: 1.5, epsEstimate: 1.45, hour: 'amc', quarter: 3, revenueActual: 12500000000, revenueEstimate: 12000000000, symbol: 'TEST', year: 2026 },
    ],
  };
}

const monthly = (start, n, f) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(start[0], start[1] - i, 1));
    out.push({ realtime_start: '2026-12-06', realtime_end: '2026-12-06', date: day(d.getTime()), value: String(f(i)) });
  }
  return out;
};
export const fredSeries = {
  FEDFUNDS: { observations: monthly([2026, 10], 6, (i) => (i < 2 ? 4.33 : 4.58)) },
  CPIAUCSL: { observations: monthly([2026, 9], 15, (i) => (330 / Math.pow(1 + 0.0025, i)).toFixed(3)) },
  UNRATE: { observations: monthly([2026, 10], 6, (i) => (i < 3 ? 4.3 : 4.1)) },
  DGS10: { observations: [{ date: '2026-12-04', value: '4.21' }, { date: '2026-12-03', value: '.' }, { date: '2026-12-02', value: '4.18' }] },
  DGS2: { observations: [{ date: '2026-12-04', value: '3.95' }, { date: '2026-12-03', value: '3.97' }] },
};

/** Soxta fetch: URL bo‘yicha fixture qaytaradi va chaqiruvlarni yozib boradi. */
export function mockFetch({ overrides = {} } = {}) {
  const calls = [];
  const json = (obj, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });
  const fn = async (url, init) => {
    const u = new URL(String(url));
    calls.push({ url: u, init });
    const key = u.hostname + u.pathname + (u.searchParams.get('function') ? '#' + u.searchParams.get('function') : '') + (u.searchParams.get('series_id') ? '#' + u.searchParams.get('series_id') : '');
    if (overrides[key]) return overrides[key](u);
    if (u.hostname === 'api.twelvedata.com') return json(u.searchParams.get('symbol') === 'XXXX' ? tdError : tdTimeSeries(u.searchParams.get('symbol')));
    if (u.hostname === 'www.alphavantage.co') {
      const f = u.searchParams.get('function');
      if (f === 'OVERVIEW') return json(avOverview);
      if (f === 'BALANCE_SHEET') return json(avBalance);
      if (f === 'CASH_FLOW') return json(avCashFlow);
      return json(avThrottle);
    }
    if (u.hostname === 'finnhub.io') return json(u.pathname.endsWith('/company-news') ? fhNews() : fhEarnings());
    if (u.hostname === 'api.stlouisfed.org') return json(fredSeries[u.searchParams.get('series_id')] || { observations: [] });
    return json({ error: 'unknown host' }, 404);
  };
  fn.calls = calls;
  return fn;
}

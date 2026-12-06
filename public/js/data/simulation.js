/* SIMULYATSIYA ma’lumotlari generatori.
 * Hamma narsa sintetik va deterministik (ticker + bozor bo‘yicha seed).
 * Narx qatori har doim 100 dan boshlanadi — real narx bilan adashtirmaslik uchun.
 * Bu ma’lumotlar haqiqiy bozor tahlili sifatida ishlatilmasligi kerak. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const S = (AIO.sim = {});

  const SRC = 'Simulyatsiya generatori (sintetik)';
  const SECTORS = ['Texnologiya', 'Moliya', 'Sog‘liqni saqlash', 'Energetika', 'Iste’mol tovarlari', 'Sanoat', 'Kommunikatsiya'];

  S.SAMPLE_PORTFOLIO = [
    { ticker: 'KENG', sector: 'Keng bozor (ETF)', value: 4000 },
    { ticker: 'BANKA', sector: 'Moliya', value: 2200 },
    { ticker: 'ENRG', sector: 'Energetika', value: 1400 },
    { ticker: 'SOGL', sector: 'Sog‘liqni saqlash', value: 1300 },
    { ticker: 'TEXN', sector: 'Texnologiya', value: 1100 },
  ];
  S.SAMPLE_RISK = { capital: 12000, riskPct: 1, maxPosPct: 15, maxDDPct: 20, sectorLimitPct: 30 };

  /** Bozor omili (benchmark) kunlik log-daromadlari — bozor nomi bo‘yicha seed. */
  function marketFactor(key, N) {
    const rand = U.rng(U.hashStr('BENCH|' + key));
    const regimes = [
      { mu: 0.14, sig: 0.12 },
      { mu: -0.28, sig: 0.26 },
      { mu: 0.04, sig: 0.16 },
      { mu: 0.22, sig: 0.1 },
      { mu: -0.08, sig: 0.2 },
    ];
    const out = [];
    let reg = U.pick(rand, regimes);
    let left = 40 + Math.floor(rand() * 100);
    for (let t = 0; t < N; t++) {
      if (left-- <= 0) {
        reg = U.pick(rand, regimes);
        left = 40 + Math.floor(rand() * 100);
      }
      out.push(reg.mu / 252 + (reg.sig / Math.sqrt(252)) * U.gauss(rand));
    }
    return out;
  }
  function sectorFactor(sector, N) {
    const rand = U.rng(U.hashStr('SECTOR|' + sector));
    const out = [];
    for (let t = 0; t < N; t++) out.push((0.12 / Math.sqrt(252)) * U.gauss(rand));
    return out;
  }

  function dates(end, N) {
    const out = new Array(N);
    let t = end;
    for (let i = N - 1; i >= 0; i--) {
      out[i] = t;
      t = U.addBusinessDays(t, -1);
    }
    return out;
  }

  /** Log-daromadlardan OHLCV barlarini yasash. */
  function toBars(ts, logRets, rand, baseVol, jumps) {
    const bars = [];
    let prev = 100;
    for (let i = 0; i < ts.length; i++) {
      const r = logRets[i];
      const sd = Math.max(0.004, Math.abs(r));
      const o = i === 0 ? 100 : prev * Math.exp(0.25 * sd * U.gauss(rand) + (jumps && jumps.has(i) ? r * 0.7 : 0));
      const c = i === 0 ? 100 : prev * Math.exp(r);
      const h = Math.max(o, c) * Math.exp(Math.abs(U.gauss(rand)) * 0.6 * (0.011 + sd * 0.3));
      const l = Math.min(o, c) * Math.exp(-Math.abs(U.gauss(rand)) * 0.6 * (0.011 + sd * 0.3));
      const v = Math.round(baseVol * Math.exp(0.25 * U.gauss(rand)) * (1 + 9 * Math.abs(r)) * (jumps && jumps.has(i) ? 2.4 : 1));
      bars.push({ t: ts[i], o: +o.toFixed(2), h: +h.toFixed(2), l: +l.toFixed(2), c: +c.toFixed(2), v });
      prev = c;
    }
    for (const b of bars) {
      b.h = Math.max(b.h, b.o, b.c);
      b.l = Math.min(b.l, b.o, b.c);
    }
    return bars;
  }

  /** Bitta aktiv uchun sintetik qator (portfel korrelyatsiyasi uchun ham ishlatiladi). */
  S.series = (ticker, sector, marketKey, end, N, opts = {}) => {
    const mf = marketFactor(marketKey, N);
    const sf = sectorFactor(sector || 'Boshqa', N);
    const rand = U.rng(U.hashStr('SER|' + ticker.toUpperCase() + '|' + marketKey));
    const etf = /ETF/i.test(sector || '');
    const beta = etf ? 1 : 0.75 + rand() * 0.85;
    const regimes = [
      { mu: 0.35, sig: 0.22 },
      { mu: -0.3, sig: 0.3 },
      { mu: 0.05, sig: 0.18 },
      { mu: 0.18, sig: 0.26 },
      { mu: -0.1, sig: 0.2 },
    ];
    let reg = U.pick(rand, regimes);
    let left = 30 + Math.floor(rand() * 90);
    const jumps = new Set();
    const lr = [];
    const firstEarn = 15 + Math.floor(rand() * 45);
    for (let t = 0; t < N; t++) {
      if (left-- <= 0) {
        reg = U.pick(rand, regimes);
        left = 30 + Math.floor(rand() * 90);
      }
      let r = beta * mf[t] + (etf ? 0.2 : 0.8) * sf[t] + (etf ? 0.2 : 1) * (reg.mu / 252 + (reg.sig / Math.sqrt(252)) * U.gauss(rand));
      if (!etf && t >= firstEarn && (t - firstEarn) % 63 === 0) {
        r += 0.055 * U.gauss(rand);
        jumps.add(t);
      }
      lr.push(t === 0 ? 0 : r);
    }
    const ts = dates(end, N);
    const baseVol = etf ? 9e6 : (0.6 + rand() * 4) * 1e6;
    return { bars: toBars(ts, lr, rand, baseVol, jumps), beta, jumps: [...jumps].map((i) => ts[i]) };
  };

  S.benchmark = (marketKey, end, N) => {
    const mf = marketFactor(marketKey, N);
    const rand = U.rng(U.hashStr('BENCHBARS|' + marketKey));
    return toBars(dates(end, N), mf.map((x, i) => (i === 0 ? 0 : x)), rand, 7e7, null);
  };

  function fundamentals(rand, price, end) {
    const shares = Math.round((0.3 + rand() * 2.7) * 1e9);
    const mcap = price * shares;
    const ps = 1.2 + rand() * 7.5;
    const revenue = mcap / ps;
    const growth = -0.08 + rand() * 0.4;
    const gm = 0.25 + rand() * 0.47;
    const om = gm - (0.08 + rand() * 0.3);
    const nm = om * 0.78 - rand() * 0.02;
    const ni = revenue * nm;
    const fcf = ni * (0.55 + rand() * 0.8) * (rand() < 0.12 ? -1 : 1);
    const debt = revenue * (0.05 + rand() * 1.1);
    const cash = revenue * (0.05 + rand() * 0.55);
    const ebitda = revenue * (om + 0.03 + rand() * 0.05);
    return {
      period: 'TTM (sintetik)',
      asOf: U.addBusinessDays(end, -(25 + Math.floor(rand() * 35))),
      source: SRC,
      revenueTTM: revenue,
      revenueGrowth: growth,
      grossMargin: gm,
      operatingMargin: om,
      netIncomeTTM: ni,
      fcfTTM: fcf,
      totalDebt: debt,
      cash,
      ebitdaTTM: ebitda,
      interestExpense: debt * (0.03 + rand() * 0.04),
      sharesOut: shares,
      epsTTM: ni / shares,
      dividendYield: rand() < 0.4 ? 0 : rand() * 0.03,
      priceRef: price,
      simulated: true,
    };
  }

  function macro(rand, end) {
    const pr = 2 + rand() * 3.75;
    const prPrev = pr + U.pick(rand, [-0.5, -0.25, 0, 0, 0.25, 0.5]);
    const cpi = 1.8 + rand() * 3.7;
    const un = 3.4 + rand() * 2.8;
    const y10 = 2.8 + rand() * 2.2;
    return {
      asOf: U.addBusinessDays(end, -(4 + Math.floor(rand() * 18))),
      source: SRC,
      policyRate: +pr.toFixed(2),
      policyRatePrev: +prPrev.toFixed(2),
      cpiYoY: +cpi.toFixed(1),
      cpiYoYPrev: +(cpi + (rand() - 0.5) * 0.9).toFixed(1),
      unemployment: +un.toFixed(1),
      unemploymentPrev: +(un + (rand() - 0.5) * 0.6).toFixed(1),
      y10: +y10.toFixed(2),
      y2: +(y10 + (rand() - 0.6) * 1.4).toFixed(2),
      pmi: +(46 + rand() * 10).toFixed(1),
      simulated: true,
    };
  }

  const NEWS_T = [
    ['earnings', 1, 'Choraklik hisobot: daromad kutilganidan yuqori chiqdi'],
    ['earnings', -1, 'Choraklik hisobot: operatsion marja pasaydi'],
    ['guidance', 1, 'Kompaniya yillik daromad prognozini oshirdi'],
    ['guidance', -1, 'Kompaniya keyingi chorak prognozini pasaytirdi'],
    ['product', 1, 'Yangi mahsulot liniyasi taqdim etildi'],
    ['regulatory', -1, 'Regulyator kompaniya amaliyotini tekshirishni boshladi'],
    ['analyst', 1, 'Tahlilchi reytingni “neytral”dan “ijobiy”ga oshirdi'],
    ['analyst', -1, 'Tahlilchi maqsadli narxni pasaytirdi'],
    ['corporate', 0, 'Direktorlar kengashiga yangi a’zo tayinlandi'],
    ['capital', 1, 'Aksiyalarni qaytarib sotib olish dasturi e’lon qilindi'],
    ['legal', -1, 'Patent bo‘yicha sud da’vosi qo‘zg‘atildi'],
    ['supply', -1, 'Ta’minot zanjirida kechikishlar haqida xabar'],
    ['partnership', 1, 'Strategik hamkorlik shartnomasi imzolandi'],
  ];

  function news(rand, end, staleShift) {
    const out = [];
    const used = new Set();
    const count = 6 + Math.floor(rand() * 3);
    for (let k = 0; k < count; k++) {
      let j = Math.floor(rand() * NEWS_T.length);
      while (used.has(j)) j = (j + 1) % NEWS_T.length;
      used.add(j);
      const [type, s, h] = NEWS_T[j];
      out.push({
        date: U.addBusinessDays(end, -(staleShift + 1 + Math.floor(rand() * 38))),
        source: SRC,
        headline: h + ' (namuna)',
        type,
        sentiment: s,
        sentimentSource: 'generator',
        simulated: true,
      });
    }
    return out.sort((a, b) => b.date - a.date);
  }

  function catalysts(rand, end) {
    return [
      { date: U.addBusinessDays(end, 10 + Math.floor(rand() * 40)), event: 'Navbatdagi choraklik hisobot (taxminiy sana)', importance: 'yuqori', source: SRC, simulated: true },
      { date: U.addBusinessDays(end, 4 + Math.floor(rand() * 25)), event: 'Markaziy bank foiz stavkasi bo‘yicha qarori', importance: 'o‘rta', source: SRC, simulated: true },
      { date: U.addBusinessDays(end, 20 + Math.floor(rand() * 50)), event: 'Investorlar kuni / strategiya taqdimoti', importance: 'past', source: SRC, simulated: true },
    ].sort((a, b) => a.date - b.date);
  }

  /** Asosiy generator. scenario: full | stale | missing | conflict */
  S.generate = (req, now = new Date()) => {
    const ticker = (req.ticker || 'DEMO').toUpperCase();
    const market = req.market || 'NASDAQ';
    const scenario = req.scenario || 'full';
    const marketKey = market + '|' + (req.benchmark || 'BENCH');
    let end = U.lastCompletedSession(now);
    if (scenario === 'stale') end = U.addBusinessDays(end, -9);
    const N = scenario === 'missing' ? 150 : 520;
    const isDemo = ticker === 'DEMO';
    const sector = isDemo ? 'Texnologiya' : SECTORS[U.hashStr('SECT|' + ticker) % SECTORS.length];
    const ser = S.series(ticker, sector, marketKey, end, N);
    const rand = U.rng(U.hashStr('META|' + ticker + '|' + market));
    const bars = ser.bars;
    const lastC = bars[bars.length - 1].c;
    const ds = {
      id: U.uid('ds'),
      createdAt: Date.now(),
      mode: 'simulation',
      simulated: true,
      scenario,
      request: Object.assign({}, req, { ticker, market }),
      instrument: {
        ticker,
        name: isDemo ? 'Demo Texnologiya (sintetik kompaniya)' : `${ticker} — sintetik profil (real kompaniya ma’lumoti emas)`,
        sector,
        currency: req.currency || 'USD',
        exchange: market,
      },
      bars,
      benchmark: null,
      snapshot: null,
      secondary: null,
      fundamentals: null,
      macro: null,
      news: [],
      catalysts: [],
      sources: [],
      notes: ['Barcha raqamlar SIMULYATSIYA: sintetik qator 100 dan boshlanadi va real bozorga mos kelmaydi.'],
    };
    const retrievedAt = Date.now();
    ds.sources.push({ id: 'px', label: 'Narx (OHLCV, kunlik)', provider: SRC, kind: 'simulated', asOf: bars[bars.length - 1].t, retrievedAt, note: `${bars.length} ta sintetik bar` });
    if (scenario !== 'missing') {
      const bt = req.benchmark || 'BENCH';
      ds.benchmark = { ticker: bt + ' (sintetik)', bars: S.benchmark(marketKey, end, N), simulated: true };
      ds.sources.push({ id: 'bench', label: `Benchmark (${bt})`, provider: SRC, kind: 'simulated', asOf: end, retrievedAt, note: 'Sintetik bozor omili' });
      ds.fundamentals = fundamentals(rand, lastC, end);
      if (scenario === 'stale') ds.fundamentals.asOf = U.addBusinessDays(end, -140);
      ds.sources.push({ id: 'fund', label: 'Fundamental ko‘rsatkichlar', provider: SRC, kind: 'simulated', asOf: ds.fundamentals.asOf, retrievedAt, note: 'TTM, sintetik' });
      ds.macro = macro(rand, end);
      ds.sources.push({ id: 'macro', label: 'Makro ko‘rsatkichlar', provider: SRC, kind: 'simulated', asOf: ds.macro.asOf, retrievedAt, note: 'Sintetik' });
      ds.news = news(rand, end, scenario === 'stale' ? 15 : 0);
      ds.catalysts = catalysts(rand, end);
      ds.sources.push({ id: 'news', label: 'Yangiliklar va katalizatorlar', provider: SRC, kind: 'simulated', asOf: ds.news.length ? ds.news[0].date : null, retrievedAt, note: `${ds.news.length} ta namuna xabar` });
    } else {
      ds.notes.push('“Yetishmayotgan ma’lumot” ssenariysi: benchmark, fundamental, makro va yangiliklar ataylab berilmagan; narx tarixi qisqa.');
    }
    if (scenario === 'conflict') {
      const sec = bars.map((b, i) => (i >= bars.length - 12 ? { ...b, c: +(b.c * 1.031).toFixed(2), h: +(b.h * 1.031).toFixed(2), l: +(b.l * 1.031).toFixed(2), o: +(b.o * 1.031).toFixed(2) } : b));
      ds.secondary = { source: 'Simulyatsiya: ikkinchi narx manbasi (sintetik)', bars: sec };
      ds.snapshot = { last: +(lastC * 1.036).toFixed(2), asOf: Date.now(), source: 'Simulyatsiya: real vaqt kotirovkasi (sintetik)', status: 'SIMULATED' };
      ds.fundamentals.priceRef = +(lastC * 0.94).toFixed(2);
      ds.sources.push({ id: 'px2', label: 'Ikkinchi narx manbasi', provider: ds.secondary.source, kind: 'simulated', asOf: end, retrievedAt, note: 'Ziddiyatni ko‘rsatish uchun' });
      ds.notes.push('“Ziddiyatli manbalar” ssenariysi: ikkinchi manba oxirgi 12 kunda ~3% farq qiladi.');
    }
    if (scenario === 'stale') ds.notes.push('“Eskirgan ma’lumot” ssenariysi: oxirgi bar 9 ish kuni oldin, fundamental ko‘rsatkichlar ~140 ish kuni eski.');
    return ds;
  };

  /** Portfel aktivlari uchun sintetik qatorlar (faqat simulyatsiya rejimida). */
  S.portfolioSeries = (holdings, ds) => {
    const marketKey = ds.request.market + '|' + (ds.request.benchmark || 'BENCH');
    const end = ds.bars[ds.bars.length - 1].t;
    const N = ds.bars.length;
    const out = {};
    for (const h of holdings) {
      if (!h.ticker) continue;
      out[h.ticker.toUpperCase()] = S.series(h.ticker, h.sector, marketKey, end, N).bars;
    }
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* Ma’lumot provayderlari: simulyatsiya, CSV/qo‘lda, Claude connector (IBKR, faqat o‘qish), o‘z serveringiz API.
 * Front-end hech qachon API kaliti saqlamaydi: connector foydalanuvchi hisobi orqali,
 * server API esa kalitlarni server tomonda (.env) saqlaydi. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const PV = (AIO.providers = {});

  /* ---------- Claude imkoniyatlari (faqat Claude artefakti ichida mavjud) ---------- */
  const capCache = {};
  PV.cap = (name) => {
    if (!capCache[name]) {
      capCache[name] =
        root.claude && typeof root.claude.use === 'function'
          ? Promise.resolve()
              .then(() => root.claude.use(name))
              .catch(() => null)
          : Promise.resolve(null);
    }
    return capCache[name];
  };
  /** Faqat testlar uchun: keshlangan imkoniyatlarni tozalash. */
  PV.resetCaps = () => {
    for (const k of Object.keys(capCache)) delete capCache[k];
  };

  /* ---------- 1. Simulyatsiya ---------- */
  PV.simulation = {
    id: 'simulation',
    name: 'Simulyatsiya (demo)',
    status: async () => ({ available: true, note: 'Sintetik ma’lumot — har doim mavjud' }),
    load: async (req) => AIO.sim.generate(req),
    portfolioSeries: async (holdings, ds) => AIO.sim.portfolioSeries(holdings, ds),
  };

  /* ---------- 2. CSV / qo‘lda kiritish ---------- */
  const pctField = (x) => (U.isNum(x) ? x / 100 : undefined);
  /** Foydalanuvchi kiritgan fundamental, makro, yangilik va katalizatorlar (faqat manba va sana bilan). CSV va IBKR rejimlarida. */
  PV.applyUserData = (ds, inp, retrievedAt) => {
    if (!inp) return ds;
    const f = inp.fundamentals;
    if (f && Object.keys(f).some((k) => U.isNum(f[k]))) {
      if (!f.source || !U.isNum(f.asOf)) ds.notes.push('Fundamental ma’lumotlar manbasi yoki sanasi ko‘rsatilmagan — ular tahlilga kiritilmadi.');
      else {
        ds.fundamentals = {
          period: 'TTM (foydalanuvchi kiritgan)',
          asOf: f.asOf,
          source: f.source,
          revenueTTM: f.revenueTTM,
          revenueGrowth: pctField(f.revenueGrowth),
          grossMargin: pctField(f.grossMargin),
          operatingMargin: pctField(f.operatingMargin),
          netIncomeTTM: f.netIncomeTTM,
          fcfTTM: f.fcfTTM,
          totalDebt: f.totalDebt,
          cash: f.cash,
          ebitdaTTM: f.ebitdaTTM,
          sharesOut: f.sharesOut,
          epsTTM: f.epsTTM,
          dividendYield: pctField(f.dividendYield),
          priceRef: f.priceRef,
        };
        ds.sources.push({ id: 'fund', label: 'Fundamental ko‘rsatkichlar', provider: f.source, kind: 'user', asOf: f.asOf, retrievedAt, note: 'Qo‘lda kiritilgan' });
      }
    }
    const m = inp.macro;
    if (m && Object.keys(m).some((k) => U.isNum(m[k]))) {
      if (!m.source || !U.isNum(m.asOf)) ds.notes.push('Makro ma’lumotlar manbasi yoki sanasi ko‘rsatilmagan — ular tahlilga kiritilmadi.');
      else {
        ds.macro = Object.assign({}, m);
        ds.sources.push({ id: 'macro', label: 'Makro ko‘rsatkichlar', provider: m.source, kind: 'user', asOf: m.asOf, retrievedAt, note: 'Qo‘lda kiritilgan' });
      }
    }
    const news = (inp.news || []).filter((n) => n && n.headline);
    if (news.length) {
      ds.news = (ds.news || []).concat(news.map((n) => ({ date: n.date, source: n.source, headline: n.headline, url: n.url, sentiment: n.sentiment, sentimentSource: U.isNum(n.sentiment) ? 'user' : null, type: n.type || 'other' })));
      ds.sources.push({ id: ds.sources.some((x) => x.id === 'news') ? 'news-user' : 'news', label: 'Yangiliklar (siz kiritgan)', provider: 'Foydalanuvchi kiritgan (har bir xabar o‘z manbasi bilan)', kind: 'user', asOf: Math.max(...news.map((n) => (U.isNum(n.date) ? n.date : 0))) || null, retrievedAt, note: `${news.length} ta xabar` });
    }
    const cats = (inp.catalysts || []).filter((c) => c && c.event && U.isNum(c.date));
    ds.catalysts = (ds.catalysts || []).concat(cats);
    return ds;
  };

  PV.manual = {
    id: 'manual',
    name: 'CSV / qo‘lda kiritish',
    status: async () => ({ available: true, note: 'Foydalanuvchi ma’lumoti — manbani o‘zingiz ko‘rsatasiz' }),
    load: async (req, inp) => {
      const errs = [];
      if (!inp || !inp.csvText) errs.push('OHLCV CSV kiritilmagan.');
      if (!inp || !String(inp.sourceName || '').trim()) errs.push('Narx ma’lumoti manbasining nomini kiriting (masalan, birja sayti yoki broker eksporti).');
      if (errs.length) throw { code: 'input', messages: errs };
      const parsed = AIO.csv.parseOHLCV(inp.csvText);
      if (parsed.errors.length) throw { code: 'input', messages: parsed.errors };
      const retrievedAt = Date.now();
      const bars = parsed.bars;
      const ds = {
        id: U.uid('ds'),
        createdAt: retrievedAt,
        mode: 'manual',
        simulated: false,
        request: req,
        instrument: { ticker: req.ticker, name: inp.companyName || req.ticker, sector: inp.sector || 'Ko‘rsatilmagan', currency: req.currency || 'USD', exchange: req.market },
        bars,
        benchmark: null,
        snapshot: null,
        secondary: null,
        fundamentals: null,
        macro: null,
        news: [],
        catalysts: [],
        sources: [
          {
            id: 'px',
            label: 'Narx (OHLCV, kunlik)',
            provider: String(inp.sourceName).trim() + (inp.csvName ? ` · fayl: ${inp.csvName}` : ''),
            kind: 'user',
            asOf: bars.length ? bars[bars.length - 1].t : null,
            retrievedAt,
            note: `Foydalanuvchi yuklagan; manba avtomatik tekshirilmagan. ${parsed.meta.rows} qator, ajratgich “${parsed.meta.delimiter}”`,
          },
        ],
        notes: parsed.warnings.slice(),
        importMeta: parsed.meta,
      };
      if (inp.benchCsvText) {
        const pb = AIO.csv.parseOHLCV(inp.benchCsvText);
        if (!pb.errors.length && pb.bars.length) {
          ds.benchmark = { ticker: req.benchmark || 'Benchmark', bars: pb.bars };
          ds.sources.push({ id: 'bench', label: `Benchmark (${req.benchmark || 'nomsiz'})`, provider: inp.benchSource || 'Foydalanuvchi CSV', kind: 'user', asOf: U.last(pb.bars).t, retrievedAt, note: 'Foydalanuvchi yuklagan' });
        } else ds.notes.push('Benchmark CSV o‘qilmadi: ' + pb.errors.join(' '));
      }
      if (U.isNum(inp.currentPrice) && inp.currentPrice > 0) {
        ds.snapshot = { last: inp.currentPrice, asOf: inp.currentPriceAsOf || retrievedAt, source: inp.currentPriceSource || 'Foydalanuvchi kiritgan joriy narx', status: 'USER' };
      }
      PV.applyUserData(ds, inp, retrievedAt);
      ds.wideText = inp.wideCsvText || '';
      return ds;
    },
    portfolioSeries: async (holdings, ds) => {
      if (!ds.wideText) return {};
      const w = AIO.csv.parseWide(ds.wideText);
      const out = {};
      for (const h of holdings) {
        const k = String(h.ticker || '').toUpperCase();
        if (w.series[k] && w.series[k].length > 20) out[k] = w.series[k];
      }
      return out;
    },
  };

  /* ---------- 3. Claude connector: Interactive Brokers (IBKR), FAQAT O‘QISH ----------
   * Manifestda faqat bozor ma’lumotini o‘qiydigan vositalar e’lon qilinadi.
   * Buyurtma yaratish/yuborish vositalari umuman ishlatilmaydi va e’lon qilinmaydi. */
  const IB = 'Interactive Brokers (IBKR)';
  const IB_TOOLS = ['search_contracts', 'get_price_history', 'get_price_snapshot', 'search_earnings_insights', 'get_earnings_insight'];

  const MCP_COPY = {
    needs_reauth: 'IBKR ulanishi muddati tugagan. claude.ai → Sozlamalar → Connectors bo‘limida qayta ulang.',
    server_not_connected: 'IBKR connector ulanmagan. claude.ai → Sozlamalar → Connectors orqali qo‘shing.',
    selection_required: 'Bir nechta IBKR connector bor — Claude oynasida bittasini tanlang.',
    not_in_manifest: 'Bu sahifa uchun IBKR ruxsati berilmagan yoki rad etilgan.',
    approval_required: 'IBKR chaqiruvi tasdiqlanmadi. “Tahlilni boshlash”ni qayta bosib, ruxsat bering.',
    blocked_by_policy: 'Tashkilot siyosati bu IBKR vositasini bloklagan.',
    server_unavailable: 'IBKR hozir javob bermayapti (vaqtinchalik). Birozdan so‘ng qayta urinib ko‘ring.',
    response_too_large: 'IBKR javobi juda katta — qisqaroq tahlil davrini tanlang.',
    not_granted: 'Bu ko‘rinishda connectorlardan foydalanish mumkin emas.',
    capability_disabled: 'Bu ko‘rinishda connectorlardan foydalanish mumkin emas.',
    consent_required: 'IBKR uchun ruxsat berilmagan. Qayta urinib, ruxsat bering.',
  };
  PV.mcpMessage = (e) => (e && MCP_COPY[e.code]) || (e && e.code === 'tool_error' ? 'IBKR vositasi xato qaytardi: ' + String(e.message || '').slice(0, 200) : 'Connector xatosi: ' + ((e && (e.code || e.message)) || 'noma’lum'));

  const KEYS = {
    t: ['t', 'time', 'timestamp', 'date', 'datetime', 'ts', 'bar_time'],
    o: ['o', 'open'],
    h: ['h', 'high'],
    l: ['l', 'low'],
    c: ['c', 'close'],
    v: ['v', 'volume', 'vol'],
  };
  const pickKey = (obj, keys) => {
    for (const k of keys) {
      for (const kk of [k, k.toUpperCase(), k[0].toUpperCase() + k.slice(1)]) if (obj[kk] !== undefined) return obj[kk];
    }
    return undefined;
  };
  const num = (x) => (typeof x === 'number' ? x : typeof x === 'string' ? parseFloat(x) : x && typeof x === 'object' ? num(x.price ?? x.value ?? x.last) : NaN);
  /** Faqat haqiqiy son (null, '' va obyekt → null; 0 ga aylantirilmaydi). */
  const fin = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : typeof x === 'string' && x.trim() !== '' && Number.isFinite(+x) ? +x : null);
  /** Connector javobi ba’zan JSON matn ko‘rinishida keladi. */
  PV.asObj = (p) => {
    if (typeof p !== 'string') return p;
    try {
      return JSON.parse(p);
    } catch (e) {
      return null;
    }
  };
  PV.parseTime = (x) => {
    if (typeof x === 'number') {
      const ms = x > 1e12 ? x : x > 1e9 ? x * 1000 : NaN;
      if (!U.isNum(ms)) return NaN;
      const d = new Date(ms);
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    }
    if (typeof x === 'string') {
      if (/^\d{10,13}$/.test(x)) return PV.parseTime(+x);
      return AIO.csv.parseDate(x.replace(/^(\d{8})[-\sT].*$/, '$1'));
    }
    return NaN;
  };
  /** Kunlik bar sanasi. IBKR bar vaqtini sessiya boshlanishi (UTC) bilan beradi: masalan, AQSh uchun 14:30Z.
   * Sessiyasi UTC bo‘yicha kechqurun boshlanadigan bozorlarda (Avstraliya, Yangi Zelandiya) bu mahalliy keyingi kun. */
  PV.barDate = (x) => {
    let ms = NaN;
    if (typeof x === 'number') ms = x > 1e12 ? x : x > 1e9 ? x * 1000 : NaN;
    else if (typeof x === 'string') {
      const s = x.trim();
      if (/^\d{10,13}$/.test(s)) return PV.barDate(+s);
      if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) return PV.parseTime(s);
      ms = Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(s) ? s.replace(' ', 'T') : s.replace(' ', 'T') + 'Z');
    }
    if (!U.isNum(ms)) return NaN;
    const d = new Date(ms);
    const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    return d.getUTCHours() >= 18 ? day + U.DAY : day;
  };
  /** Javob ichidan OHLC ga o‘xshash obyektlar massivini topish. */
  const findArray = (obj, test, depth = 0) => {
    if (!obj || depth > 5) return null;
    if (Array.isArray(obj)) {
      if (obj.length && obj.slice(0, 3).every((x) => x && typeof x === 'object' && test(x))) return obj;
      for (const x of obj) {
        const r = findArray(x, test, depth + 1);
        if (r) return r;
      }
      return null;
    }
    if (typeof obj === 'object') {
      for (const k of Object.keys(obj)) {
        const r = findArray(obj[k], test, depth + 1);
        if (r) return r;
      }
    }
    return null;
  };
  /** Ustunli shakl: { time: [...], open: [...], high: [...], low: [...], close: [...], volume: [...] } — IBKR get_price_history shunday qaytaradi. */
  const COLS = { t: ['time', 't', 'timestamp', 'date', 'datetime'], o: ['open', 'o'], h: ['high', 'h'], l: ['low', 'l'], c: ['close', 'c'], v: ['volume', 'v', 'vol'] };
  const colKey = (obj, keys) => keys.find((k) => Array.isArray(obj[k]));
  const findColumnar = (obj, depth = 0) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || depth > 4) return null;
    const tk = colKey(obj, COLS.t);
    const ck = colKey(obj, COLS.c);
    if (tk && ck && obj[tk].length && obj[tk].length === obj[ck].length) return obj;
    for (const k of Object.keys(obj)) {
      const r = findColumnar(obj[k], depth + 1);
      if (r) return r;
    }
    return null;
  };
  PV.normalizeBars = (raw) => {
    const payload = PV.asObj(raw);
    if (!payload || typeof payload !== 'object') return [];
    const vf = !Array.isArray(payload) && fin(payload.volumeFactor) > 0 ? fin(payload.volumeFactor) : 1;
    const rows = [];
    const col = findColumnar(payload);
    if (col) {
      const at = (keys) => col[colKey(col, keys)] || [];
      const [T, O, H, L, C, Vv] = [at(COLS.t), at(COLS.o), at(COLS.h), at(COLS.l), at(COLS.c), at(COLS.v)];
      for (let i = 0; i < T.length; i++) rows.push({ t: T[i], o: O[i], h: H[i], l: L[i], c: C[i], v: Vv[i] });
    } else {
      const arr = findArray(payload, (x) => pickKey(x, KEYS.c) !== undefined && pickKey(x, KEYS.t) !== undefined);
      if (!arr) return [];
      for (const x of arr) rows.push({ t: pickKey(x, KEYS.t), o: pickKey(x, KEYS.o), h: pickKey(x, KEYS.h), l: pickKey(x, KEYS.l), c: pickKey(x, KEYS.c), v: pickKey(x, KEYS.v) });
    }
    const bars = [];
    for (const x of rows) {
      const t = PV.barDate(x.t);
      const c = num(x.c);
      if (!U.isNum(t) || !U.isNum(c) || c <= 0) continue;
      const o = num(x.o);
      const h = num(x.h);
      const l = num(x.l);
      const v = num(x.v);
      bars.push({ t, o: U.isNum(o) ? o : c, h: U.isNum(h) ? h : c, l: U.isNum(l) ? l : c, c, v: U.isNum(v) ? v * vf : 0 });
    }
    bars.sort((a, b) => a.t - b.t);
    return bars.filter((b, i) => i === 0 || b.t !== bars[i - 1].t);
  };
  const contractId = (row) => {
    for (const k of ['contract_id', 'conid', 'contractId', 'underlying_contract_id', 'id']) {
      const v = fin(row[k]);
      if (v !== null && v > 0) return v;
    }
    return NaN;
  };
  const hasStk = (row) => {
    const s = row.sections || row.secTypes || row.security_types;
    if (!s) return true;
    return /"STK"|\bSTK\b/.test(JSON.stringify(s).toUpperCase());
  };
  const US_MKT = /^(NASDAQ|NYSE|AMEX|ARCA|BATS|IEX|US)$/;
  /** search_contracts natijasidan aniq ticker va aksiya (STK) qatorini tanlash: avval tanlangan birja, keyin AQSh, keyin birinchisi. */
  PV.pickContract = (raw, symbol, market) => {
    const payload = PV.asObj(raw);
    const list = payload && Array.isArray(payload.results) ? payload.results : findArray(payload, (x) => x.symbol !== undefined || x.ticker !== undefined) || [];
    const sym = String(symbol || '').toUpperCase();
    const exact = list.filter((r) => r && typeof r === 'object' && String(r.symbol || r.ticker || '').toUpperCase() === sym && hasStk(r) && U.isNum(contractId(r)));
    if (!exact.length) return null;
    const mk = String(market || '').toUpperCase();
    const exch = (r) => String(r.exchange || r.listing_exchange || '').toUpperCase();
    const pref = exact.find((r) => mk && exch(r) === mk) || (US_MKT.test(mk) ? exact.find((r) => /^US$/i.test(String(r.country_code || r.country || ''))) : null) || exact[0];
    return { conid: contractId(pref), symbol: pref.symbol || pref.ticker, description: pref.description || pref.companyName || pref.name || '', exchange: pref.exchange || pref.listing_exchange || '', country: pref.country_code || pref.country || '', alternatives: exact.length - 1, raw: pref };
  };
  /** get_price_snapshot: { last: {price, is_close}, "top-status": {status}, "misc-statistics": {...}, "historical-vol": {...}, "dividend-yield": {...} }. */
  PV.parseSnapshot = (raw, conid) => {
    const p = PV.asObj(raw);
    if (!p || typeof p !== 'object') return null;
    const inner = p[String(conid)];
    const flat = inner && typeof inner === 'object' ? inner : p;
    const g = (k) => (flat[k] !== undefined ? flat[k] : flat[k.replace(/-/g, '_')]);
    const lastRaw = g('last');
    const last = fin(lastRaw && typeof lastRaw === 'object' ? lastRaw.price : lastRaw);
    const stRaw = g('top-status');
    const status = typeof stRaw === 'string' ? stRaw : stRaw && typeof stRaw === 'object' && stRaw.status ? String(stRaw.status) : null;
    const pcRaw = g('prior-close');
    const prior = fin(pcRaw && typeof pcRaw === 'object' ? pcRaw.priorClose ?? pcRaw.prior_close ?? pcRaw.price ?? pcRaw.value : pcRaw); // real javob: {"priorClose": 345.87}
    const ms = g('misc-statistics') || {};
    const hv = g('historical-vol') || {};
    const dy = g('dividend-yield') || {};
    const yieldPct = fin(dy.yield_pct ?? dy.value);
    return {
      last: last !== null && last > 0 ? last : null,
      isClose: !!(lastRaw && typeof lastRaw === 'object' && lastRaw.is_close === true),
      status,
      priorClose: prior !== null && prior > 0 ? prior : null,
      high52: fin(ms.high_52w),
      low52: fin(ms.low_52w),
      histVol: fin(hv.annual_pct), // ulush (0.29 = 29%), oxirgi 30 kun
      divYield: yieldPct === null ? null : yieldPct / 100, // IBKR foizda beradi (0.31 = 0.31%)
    };
  };
  /** search_earnings_insights: { insights: [{ id, type: preview|recap, title, reporting_date, created_at }] }. */
  PV.parseInsights = (raw) => {
    const p = PV.asObj(raw);
    const list = p && Array.isArray(p.insights) ? p.insights : findArray(p, (x) => x.id !== undefined) || [];
    return list
      .filter((it) => it && typeof it === 'object')
      .map((it) => ({
        id: String(it.id || ''),
        type: String(it.type || it.report_type || '').toLowerCase(),
        title: String(it.title || it.headline || it.summary || 'Hisobot sharhi').slice(0, 200),
        date: PV.parseTime(it.reporting_date || it.report_date || it.earnings_date || it.date || ''),
        created: PV.parseTime(it.created_at || it.published_at || ''),
      }));
  };

  /** get_earnings_insight: bitta chorak hisobotining tafsiloti. Yo‘q maydonlar null qoladi (0 deb olinmaydi). */
  const RATING = { positive: 1, negative: -1, neutral: 0 };
  PV.parseInsightDetail = (raw) => {
    const d = PV.asObj(raw);
    if (!d || typeof d !== 'object') return null;
    const e = d.earnings && typeof d.earnings === 'object' ? d.earnings : {};
    const n = (x) => (x === null || x === undefined || x === '' ? null : U.isNum(+x) ? +x : null);
    const txt = (x, max = 400) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
    const lines = (x, max = 6) => (Array.isArray(x) ? x : typeof x === 'string' ? x.split('\n') : []).map((y) => txt(String(y || ''), 400)).filter(Boolean).slice(0, max);
    const rated = (list) =>
      (Array.isArray(list) ? list : [])
        .filter((t) => t && (t.name || t.title))
        .map((t) => ({ name: txt(t.name || t.title, 80), text: txt(t.relationship || t.description || '', 300), value: txt(t.value || '', 60), rating: RATING[String(t.rating || '').toLowerCase()] ?? null, kind: txt(t.type || '', 20) }));
    const fy = txt(String(e.fiscal_year || ''), 6);
    const fp = txt(String(e.fiscal_period || ''), 6);
    return {
      id: String(d.id || ''),
      type: String(d.type || '').toLowerCase(),
      title: txt(d.title || '', 200),
      created: PV.parseTime(d.created_at || ''),
      date: PV.parseTime(e.reporting_date || d.reporting_date || ''),
      fiscal: fp || fy ? `${fp} FY${fy}`.trim() : '',
      fkey: fy && fp ? `${fy}-${fp}` : null,
      eps: { est: n(e.estimated_eps), act: n(e.actual_eps), yoy: n(e.actual_eps_yoy), surprise: n(e.surprise_eps) },
      rev: { est: n(e.estimated_revenue), act: n(e.actual_revenue), yoy: n(e.actual_revenue_yoy), surprise: n(e.surprise_revenue) },
      kpis: rated(d.kpis).slice(0, 6),
      themes: rated(d.themes).concat(rated(d.other_themes)).slice(0, 10),
      keyMetrics: lines(d.key_metrics, 4),
      guidance: lines(d.guidance_update, 3),
      risks: lines(d.risk_assessment_update, 5),
      citations: (Array.isArray(d.citations) ? d.citations : []).filter((c) => c && /^https:\/\//.test(String(c.url || ''))).map((c) => ({ url: String(c.url).slice(0, 300), title: txt(c.title || c.url, 160) })).slice(0, 6),
    };
  };

  /** Chorak hisobotlaridan TTM: faqat 4 ta ketma-ket, takrorlanmaydigan chorak va ~13 oy ichida bo‘lsa. */
  PV.earningsTTM = (quarters) => {
    const q = quarters.filter((x) => x.fkey && U.isNum(x.date) && U.isNum(x.rev.act) && U.isNum(x.eps.act));
    const uniq = [];
    for (const x of q) if (!uniq.some((y) => y.fkey === x.fkey)) uniq.push(x);
    if (uniq.length < 4) return null;
    const four = uniq.slice(0, 4);
    if (four[0].date - four[3].date > 400 * U.DAY) return null;
    return { revenueTTM: U.sum(four.map((x) => x.rev.act)), epsTTM: U.sum(four.map((x) => x.eps.act)), periods: four.map((x) => x.fiscal) };
  };

  PV.ibkr = {
    id: 'ibkr',
    name: 'IBKR connector (faqat o‘qish)',
    SERVER: IB,
    TOOLS: IB_TOOLS,
    status: async () => {
      const mcp = await PV.cap('mcp');
      if (!mcp) return { available: false, note: 'Faqat Claude ichida, IBKR connector ulangan va sahifaga ruxsat berilganda ishlaydi.' };
      try {
        const lt = await mcp.listTools(IB);
        const srv = (lt.servers || []).find((s) => s.server === IB);
        if (!srv) return { available: false, note: 'IBKR connector topilmadi. claude.ai → Sozlamalar → Connectors orqali qo‘shing.' };
        if (srv.authStatus === 'needs_reauth') return { available: false, note: MCP_COPY.needs_reauth };
        return { available: true, note: srv.authStatus === 'unknown' ? 'Birinchi chaqiruvda ruxsat so‘raladi' : 'Ulangan' };
      } catch (e) {
        return { available: false, note: PV.mcpMessage(e) };
      }
    },
    call: async (tool, input, log, opts) => {
      const mcp = await PV.cap('mcp');
      if (!mcp) throw { code: 'capability_disabled' };
      const t0 = Date.now();
      const cache = opts && opts.cache ? opts.cache : { staleTime: 60000, gcTime: 300000 };
      const attempt = () => mcp.callTool(IB, tool, input, { cache });
      let res;
      try {
        res = await attempt();
      } catch (e) {
        if (e && e.retryable) {
          await U.sleep(Math.min(e.retryAfterMs || 1500, 8000) + Math.random() * 500);
          res = await attempt();
        } else throw e;
      }
      if (log) log(`IBKR ${tool}`, `${Date.now() - t0} ms${res.cache ? ' (kesh)' : ''}`);
      return PV.asObj(res && res.payload !== undefined ? res.payload : res);
    },
    resolve: async (symbol, market, log) => {
      const p = await PV.ibkr.call('search_contracts', { query: symbol }, log);
      const c = PV.pickContract(p, symbol, market);
      if (!c) throw { code: 'not_found', message: `IBKR’da “${symbol}” uchun aniq mos aksiya (STK) topilmadi.` };
      return c;
    },
    history: async (conid, period, log) => {
      const p = await PV.ibkr.call('get_price_history', { contract_id: conid, security_type: 'STK', step: 'ONE_DAY', outside_rth: false, period }, log);
      return PV.normalizeBars(p);
    },
    load: async (req, inp, log) => {
      const retrievedAt = Date.now();
      // Indikatorlar (SMA200, 52 hafta) uchun tahlil davridan qat’i nazar 2 yillik kunlik tarix olinadi.
      const period = 'TWO_YEARS';
      const ct = await PV.ibkr.resolve(req.ticker, req.market, log);
      const bars = await PV.ibkr.history(ct.conid, period, log);
      if (bars.length < 30) throw { code: 'no_data', message: `IBKR narx tarixi juda qisqa (${bars.length} bar). Tahlil uchun kamida 30 ta kunlik bar kerak: boshqa ticker yoki CSV kiriting.` };
      const ds = {
        id: U.uid('ds'),
        createdAt: retrievedAt,
        mode: 'ibkr',
        simulated: false,
        request: req,
        instrument: { ticker: req.ticker, name: ct.description || req.ticker, sector: 'Ko‘rsatilmagan', currency: req.currency || 'USD', exchange: ct.exchange || req.market, conid: ct.conid },
        bars,
        benchmark: null,
        snapshot: null,
        secondary: null,
        fundamentals: null,
        macro: null,
        news: [],
        catalysts: [],
        sources: [{ id: 'px', label: 'Narx (OHLCV, kunlik)', provider: `${IB} · get_price_history (conid ${ct.conid}${ct.exchange ? ', ' + ct.exchange : ''})`, kind: 'connector', asOf: U.last(bars).t, retrievedAt, note: 'Savdo narxlari (“Last”), oddiy savdo soatlari; real vaqt yoki kechiktirilgan bo‘lishi obunangizga bog‘liq' }],
        notes: ['Narxlar IBKR kunlik barlaridan; dividend/split tuzatishlari IBKR qoidalariga bog‘liq — uzoq muddatli daromadni boshqa manba bilan solishtiring.'],
      };
      // Simulyatsiyadagi sintetik “BENCH” IBKR’da yo‘q: AQSh bozorlari uchun SPY (S&P 500 ETF) olinadi va bu ochiq yoziladi.
      if (req.benchmark === 'BENCH') {
        const usMk = US_MKT.test(String(req.market || '').toUpperCase());
        ds.notes.push(usMk ? '“BENCH” sintetik benchmark; IBKR uchun SPY (S&P 500 ETF) ishlatildi.' : '“BENCH” sintetik benchmark; bu bozor uchun IBKR benchmarki tanlanmadi — benchmark tickerini kiriting.');
        req.benchmark = usMk ? 'SPY' : '';
      }
      if (ct.alternatives > 0) ds.notes.push(`“${req.ticker}” uchun IBKR’da ${ct.alternatives + 1} ta mos aksiya topildi; ${ct.exchange || 'birinchi'} birjadagisi tanlandi (conid ${ct.conid}).`);
      if (req.benchmark) {
        try {
          const bc = await PV.ibkr.resolve(req.benchmark, req.market, log);
          const bb = await PV.ibkr.history(bc.conid, period, log);
          if (bb.length > 30) {
            ds.benchmark = { ticker: req.benchmark, bars: bb };
            ds.sources.push({ id: 'bench', label: `Benchmark (${req.benchmark})`, provider: `${IB} · get_price_history (conid ${bc.conid})`, kind: 'connector', asOf: U.last(bb).t, retrievedAt });
          } else ds.notes.push(`Benchmark (${req.benchmark}) tarixi juda qisqa (${bb.length} bar).`);
        } catch (e) {
          ds.notes.push(`Benchmark (${req.benchmark}) olinmadi: ${e.message || PV.mcpMessage(e)}`);
        }
      }
      try {
        const raw = await PV.ibkr.call('get_price_snapshot', { contract_id: ct.conid, market_data_names: ['last', 'prior_close', 'top_status', 'misc_statistics', 'historical_vol', 'dividend_yield'] }, log);
        const s = PV.parseSnapshot(raw, ct.conid);
        if (s && s.last) {
          ds.snapshot = Object.assign({ asOf: retrievedAt, source: `${IB} · get_price_snapshot` }, s, { status: s.status || 'noma’lum' });
          ds.sources.push({ id: 'snap', label: 'Joriy kotirovka', provider: `${IB} · get_price_snapshot`, kind: 'connector', asOf: retrievedAt, retrievedAt, note: `Holat: ${ds.snapshot.status}${s.isClose ? ' · yopilish narxi' : ''}` });
          if (U.last(bars).t === U.todayUTC() && !s.isClose) ds.notes.push('Oxirgi kunlik bar savdo sessiyasi tugamasdan olingan bo‘lishi mumkin: bugungi qiymatlar o‘zgaradi.');
        } else ds.notes.push('Joriy kotirovka javobida narx yo‘q (bozor yopiq yoki obuna yo‘q bo‘lishi mumkin).');
      } catch (e) {
        ds.notes.push('Joriy kotirovka olinmadi: ' + PV.mcpMessage(e));
      }
      try {
        const now = new Date();
        const iso = (y, m) => new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10) + 'T00:00:00Z';
        const start = iso(now.getUTCFullYear(), now.getUTCMonth() - 15);
        const end = iso(now.getUTCFullYear(), now.getUTCMonth() + 4);
        const raw = await PV.ibkr.call('search_earnings_insights', { contract_ids: [ct.conid], start, end, size: 12 }, log);
        const items = PV.parseInsights(raw).sort((a, b) => (b.date || 0) - (a.date || 0));
        for (const it of items.slice(0, 12)) {
          const kind = it.type === 'preview' ? 'oldindan sharh' : it.type === 'recap' ? 'hisobotdan keyin' : it.type || 'sharh';
          if (U.isNum(it.date) && it.date > U.todayUTC()) ds.catalysts.push({ date: it.date, event: 'Hisobot e’loni: ' + it.title, importance: 'yuqori', source: `${IB} · earnings insights` });
          else ds.news.push({ date: U.isNum(it.date) ? it.date : U.isNum(it.created) ? it.created : null, source: `${IB} · earnings insights (${kind})`, headline: it.title, type: 'earnings', sentiment: null });
        }
        if (items.length) ds.sources.push({ id: 'news', label: 'Hisobot sharhlari (earnings insights)', provider: `${IB} · search_earnings_insights`, kind: 'connector', asOf: retrievedAt, retrievedAt, note: `${items.length} ta yozuv, oxirgi 15 oy` });
        else ds.notes.push('IBKR oxirgi 15 oyda bu aksiya uchun hisobot sharhi qaytarmadi (kichik kompaniyalarda bu tez-tez uchraydi). Fundamental va yangiliklar uchun ma’lumotni “Qo‘shimcha ma’lumotlar” bo‘limida manbasi bilan kiritishingiz mumkin.');
        // Oxirgi 4 ta chorak hisobotining tafsiloti: EPS va tushum (haqiqiy va kutilgan), KPI, prognoz, risklar, manba havolalari.
        const recaps = items.filter((it) => it.type === 'recap' && it.id).slice(0, 4);
        if (recaps.length) {
          const got = await Promise.all(recaps.map((it) => PV.ibkr.call('get_earnings_insight', { id: it.id }, log).then(PV.parseInsightDetail, (e) => (ds.notes.push(`Hisobot tafsiloti olinmadi (${U.fmtDate(it.date)}): ${PV.mcpMessage(e)}`), null))));
          const quarters = got.filter((x) => x && (U.isNum(x.rev.act) || U.isNum(x.eps.act) || x.kpis.length)).sort((a, b) => (b.date || 0) - (a.date || 0));
          if (quarters.length) {
            const asOf = quarters[0].date || quarters[0].created;
            ds.earnings = { quarters, asOf, source: `${IB} · get_earnings_insight`, ttm: PV.earningsTTM(quarters) };
            ds.sources.push({ id: 'earn', label: 'Choraklik hisobot natijalari', provider: `${IB} · get_earnings_insight`, kind: 'connector', asOf, retrievedAt, note: `${quarters.length} ta chorak (${quarters.map((q) => q.fiscal || U.fmtDate(q.date)).join(', ')}); IBKR tayyorlagan sharh, ichida ${U.sum(quarters.map((q) => q.citations.length))} ta manba havolasi` });
            // IBKR reytingi bor mavzular yangiliklar agentiga sanasi va manbasi bilan beriladi.
            for (const q of quarters)
              for (const t of q.themes)
                if (t.text)
                  ds.news.push({ date: q.created || q.date, source: `${IB} · earnings insight (${q.fiscal || 'chorak'})`, headline: `${t.name}: ${t.text}`.slice(0, 260), type: 'earnings', sentiment: t.rating === null ? null : t.rating * 0.6, sentimentSource: t.rating === null ? null : 'IBKR reytingi' });
          }
        }
      } catch (e) {
        ds.notes.push('Hisobot sharhlari olinmadi: ' + PV.mcpMessage(e));
      }
      // Foydalanuvchi qo‘shgan fundamental, makro va yangiliklar (manba + sana bilan) IBKR ma’lumotini to‘ldiradi.
      if (inp && inp.extraTicker && String(inp.extraTicker).toUpperCase() !== String(req.ticker).toUpperCase()) {
        const has = (inp.news || []).length || (inp.catalysts || []).length || (inp.fundamentals && Object.keys(inp.fundamentals).some((k) => U.isNum(inp.fundamentals[k])));
        if (has) ds.notes.push(`“Qo‘shimcha ma’lumotlar” ${inp.extraTicker} uchun kiritilgan — ${req.ticker} tahliliga qo‘llanmadi.`);
      } else PV.applyUserData(ds, inp, retrievedAt);
      if (!ds.fundamentals && ds.earnings && ds.earnings.ttm) {
        const t = ds.earnings.ttm;
        const q0 = ds.earnings.quarters[0];
        ds.fundamentals = { period: `TTM — ${t.periods.join(', ')} (IBKR hisobotlari)`, asOf: ds.earnings.asOf, source: `${IB} · get_earnings_insight`, revenueTTM: t.revenueTTM, epsTTM: t.epsTTM, revenueGrowth: U.isNum(q0.rev.yoy) ? q0.rev.yoy / 100 : undefined, derived: 'ibkr-earnings' };
      }
      return ds;
    },
    portfolioSeries: async (holdings, ds, inp, log) => {
      const out = {};
      for (const h of holdings.slice(0, 8)) {
        try {
          const c = await PV.ibkr.resolve(h.ticker, ds.request.market, log);
          const b = await PV.ibkr.history(c.conid, 'ONE_YEAR', log);
          if (b.length > 20) out[h.ticker.toUpperCase()] = b;
        } catch (e) {
          if (log) log('IBKR portfel', `${h.ticker}: ${e.message || PV.mcpMessage(e)}`);
        }
      }
      return out;
    },
  };

  /* ---------- 4. O‘z serveringiz (server/server.js) — kalitlar faqat serverda ---------- */
  const fetchJSON = async (url, ms = 8000) => {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => ctl && ctl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctl ? ctl.signal : undefined, headers: { Accept: 'application/json' } });
      if (!r.ok) {
        let msg = r.status + '';
        try {
          msg = (await r.json()).error || msg;
        } catch (e) {
          /* ignore */
        }
        throw { code: 'http', message: msg };
      }
      return await r.json();
    } finally {
      clearTimeout(timer);
    }
  };
  const toMsBars = (bars) => (bars || []).map((b) => ({ t: U.parseDateKey(b.t), o: +b.o, h: +b.h, l: +b.l, c: +b.c, v: +b.v || 0 })).filter((b) => U.isNum(b.t) && b.c > 0);
  let serverStatus = null;
  PV.server = {
    id: 'server',
    name: 'Server API (o‘z serveringiz)',
    status: async (force) => {
      if (serverStatus && !force) return serverStatus;
      if (typeof fetch === 'undefined' || (root.location && root.location.protocol === 'file:')) return (serverStatus = { available: false, note: 'Sahifa server orqali ochilmagan' });
      // Claude artefakti ichida tashqi so‘rovlar bloklanadi — server API faqat o‘z serveringizda ishlaydi.
      if (root.claude && typeof root.claude.use === 'function') return (serverStatus = { available: false, note: 'Claude ichida ishlatilmaydi: server/server.js ni o‘z kompyuteringizda ishga tushiring' });
      try {
        const j = await fetchJSON('api/health', 2500);
        const p = j.providers || {};
        const any = Object.values(p).some(Boolean);
        serverStatus = { available: !!(j.ok && p.prices), providers: p, ai: !!j.ai, note: any ? 'Ulangan: ' + Object.keys(p).filter((k) => p[k]).map((k) => `${k} (${p[k]})`).join(', ') : 'Server ishlayapti, lekin API kalitlari sozlanmagan (.env)' };
      } catch (e) {
        serverStatus = { available: false, note: 'Server topilmadi (artefakt yoki statik rejim)' };
      }
      return serverStatus;
    },
    load: async (req, inp, log) => {
      const st = await PV.server.status();
      if (!st.available) throw { code: 'unavailable', message: st.note };
      const q = (p) => `api/${p}${p.includes('?') ? '&' : '?'}symbol=${encodeURIComponent(req.ticker)}`;
      const retrievedAt = Date.now();
      const px = await fetchJSON(q('prices?range=2y'));
      if (log) log('Server API', `prices: ${px.source}, ${px.bars ? px.bars.length : 0} bar`);
      const bars = toMsBars(px.bars);
      if (bars.length < 30) throw { code: 'no_data', message: 'Server narx tarixini qaytarmadi.' };
      const ds = {
        id: U.uid('ds'),
        createdAt: retrievedAt,
        mode: 'server',
        simulated: false,
        request: req,
        instrument: { ticker: req.ticker, name: px.name || req.ticker, sector: 'Ko‘rsatilmagan', currency: px.currency || req.currency || 'USD', exchange: px.exchange || req.market },
        bars,
        benchmark: null,
        snapshot: null,
        secondary: null,
        fundamentals: null,
        macro: null,
        news: [],
        catalysts: [],
        sources: [{ id: 'px', label: 'Narx (OHLCV, kunlik)', provider: px.source, kind: 'api', asOf: U.last(bars).t, retrievedAt: px.retrievedAt || retrievedAt }],
        notes: [],
      };
      const tasks = [];
      if (req.benchmark)
        tasks.push(
          fetchJSON(`api/prices?range=2y&symbol=${encodeURIComponent(req.benchmark)}`).then((b) => {
            const bb = toMsBars(b.bars);
            if (bb.length > 30) {
              ds.benchmark = { ticker: req.benchmark, bars: bb };
              ds.sources.push({ id: 'bench', label: `Benchmark (${req.benchmark})`, provider: b.source, kind: 'api', asOf: U.last(bb).t, retrievedAt: b.retrievedAt || retrievedAt });
            }
          })
        );
      if (st.providers.fundamentals)
        tasks.push(
          fetchJSON(q('fundamentals')).then((f) => {
            if (f && f.data) {
              ds.fundamentals = Object.assign({ period: 'TTM', asOf: U.parseDateKey(f.asOf), source: f.source }, f.data);
              if (f.data.sector) ds.instrument.sector = f.data.sector;
              ds.sources.push({ id: 'fund', label: 'Fundamental ko‘rsatkichlar', provider: f.source, kind: 'api', asOf: U.parseDateKey(f.asOf), retrievedAt: f.retrievedAt || retrievedAt });
            }
          })
        );
      if (st.providers.news)
        tasks.push(
          fetchJSON(q('news?days=30')).then((n) => {
            ds.news = (n.items || []).map((x) => ({ date: U.parseDateKey(x.date), source: x.source, headline: x.headline, url: x.url, summary: x.summary, type: 'other', sentiment: null }));
            ds.catalysts = (n.catalysts || []).map((c) => ({ date: U.parseDateKey(c.date), event: c.event, importance: c.importance || 'yuqori', source: c.source }));
            ds.sources.push({ id: 'news', label: 'Yangiliklar va katalizatorlar', provider: n.source, kind: 'api', asOf: ds.news.length ? ds.news[0].date : null, retrievedAt: n.retrievedAt || retrievedAt });
          })
        );
      if (st.providers.macro)
        tasks.push(
          fetchJSON('api/macro').then((m) => {
            if (m && m.data) {
              ds.macro = Object.assign({ asOf: U.parseDateKey(m.asOf), source: m.source }, m.data);
              ds.sources.push({ id: 'macro', label: 'Makro ko‘rsatkichlar', provider: m.source, kind: 'api', asOf: ds.macro.asOf, retrievedAt: m.retrievedAt || retrievedAt });
            }
          })
        );
      const settled = await Promise.allSettled(tasks);
      for (const s of settled) if (s.status === 'rejected') ds.notes.push('Server so‘rovi bajarilmadi: ' + ((s.reason && s.reason.message) || 'xato'));
      return ds;
    },
    portfolioSeries: async (holdings) => {
      const out = {};
      for (const h of holdings.slice(0, 10)) {
        try {
          const b = await fetchJSON(`api/prices?range=1y&symbol=${encodeURIComponent(h.ticker)}`);
          const bb = toMsBars(b.bars);
          if (bb.length > 20) out[h.ticker.toUpperCase()] = bb;
        } catch (e) {
          /* portfel agenti yetishmayotgan qatorlarni o‘zi qayd qiladi */
        }
      }
      return out;
    },
  };

  PV.byId = (id) => PV[id] || PV.simulation;
})(typeof window !== 'undefined' ? window : globalThis);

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
        ds.news = news.map((n) => ({ date: n.date, source: n.source, headline: n.headline, url: n.url, sentiment: n.sentiment, sentimentSource: U.isNum(n.sentiment) ? 'user' : null, type: n.type || 'other' }));
        ds.sources.push({ id: 'news', label: 'Yangiliklar', provider: 'Foydalanuvchi kiritgan (har bir xabar o‘z manbasi bilan)', kind: 'user', asOf: Math.max(...news.map((n) => (U.isNum(n.date) ? n.date : 0))) || null, retrievedAt, note: `${news.length} ta xabar` });
      }
      ds.catalysts = (inp.catalysts || []).filter((c) => c && c.event && U.isNum(c.date));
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
  const IB_TOOLS = ['search_contracts', 'get_price_history', 'get_price_snapshot', 'search_earnings_insights'];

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
  /** Javob ichidan OHLC ga o‘xshash obyektlar massivini topish (shakl oldindan noma’lum). */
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
  PV.normalizeBars = (payload) => {
    const arr = findArray(payload, (x) => pickKey(x, KEYS.c) !== undefined && pickKey(x, KEYS.t) !== undefined);
    if (!arr) return [];
    const vf = payload && typeof payload === 'object' && U.isNum(+payload.volumeFactor) && +payload.volumeFactor > 0 ? +payload.volumeFactor : 1;
    const bars = [];
    for (const x of arr) {
      const t = PV.parseTime(pickKey(x, KEYS.t));
      const c = num(pickKey(x, KEYS.c));
      if (!U.isNum(t) || !U.isNum(c) || c <= 0) continue;
      const o = num(pickKey(x, KEYS.o));
      const h = num(pickKey(x, KEYS.h));
      const l = num(pickKey(x, KEYS.l));
      const v = num(pickKey(x, KEYS.v));
      bars.push({ t, o: U.isNum(o) ? o : c, h: U.isNum(h) ? h : c, l: U.isNum(l) ? l : c, c, v: U.isNum(v) ? v * vf : 0 });
    }
    bars.sort((a, b) => a.t - b.t);
    return bars.filter((b, i) => i === 0 || b.t !== bars[i - 1].t);
  };
  const contractId = (row) => {
    for (const k of ['contract_id', 'conid', 'contractId', 'underlying_contract_id', 'id']) {
      const v = row[k];
      if (U.isNum(+v) && +v > 0) return +v;
    }
    return NaN;
  };
  const hasStk = (row) => {
    const s = row.sections || row.secTypes || row.security_types;
    if (!s) return true;
    const txt = JSON.stringify(s).toUpperCase();
    return txt.includes('STK');
  };
  PV.pickContract = (payload, symbol, market) => {
    const rows = findArray(payload, (x) => x.symbol !== undefined || x.ticker !== undefined) || [];
    const sym = symbol.toUpperCase();
    const exact = rows.filter((r) => String(r.symbol || r.ticker || '').toUpperCase() === sym && hasStk(r) && U.isNum(contractId(r)));
    if (!exact.length) return null;
    const usMarket = /NASDAQ|NYSE|AMEX|US/i.test(market || '');
    const pref = exact.find((r) => (usMarket ? /US/i.test(String(r.country_code || r.country || '')) : false)) || exact[0];
    return { conid: contractId(pref), symbol: pref.symbol || pref.ticker, description: pref.description || pref.companyName || pref.name || '', exchange: pref.exchange || pref.listing_exchange || '', raw: pref };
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
    call: async (tool, input, log) => {
      const mcp = await PV.cap('mcp');
      if (!mcp) throw { code: 'capability_disabled' };
      const t0 = Date.now();
      const attempt = () => mcp.callTool(IB, tool, input, { cache: { staleTime: 60000, gcTime: 300000 } });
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
      return res.payload !== undefined ? res.payload : res;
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
      const period = 'TWO_YEARS';
      const ct = await PV.ibkr.resolve(req.ticker, req.market, log);
      const bars = await PV.ibkr.history(ct.conid, period, log);
      if (bars.length < 30) throw { code: 'no_data', message: `IBKR narx tarixi juda qisqa yoki o‘qilmadi (${bars.length} bar). Javob formati kutilganidan farq qilishi mumkin.` };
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
        sources: [{ id: 'px', label: 'Narx (OHLCV, kunlik)', provider: `${IB} · get_price_history (conid ${ct.conid})`, kind: 'connector', asOf: U.last(bars).t, retrievedAt, note: 'Obunangizga qarab real vaqt yoki kechiktirilgan bo‘lishi mumkin' }],
        notes: ['IBKR javoblari bu prototipda umumiy shaklda o‘qiladi; maydonlar noto‘g‘ri talqin qilingan bo‘lsa, Data Validator ogohlantiradi.'],
      };
      if (req.benchmark) {
        try {
          const bc = await PV.ibkr.resolve(req.benchmark, req.market, log);
          const bb = await PV.ibkr.history(bc.conid, period, log);
          if (bb.length > 30) {
            ds.benchmark = { ticker: req.benchmark, bars: bb };
            ds.sources.push({ id: 'bench', label: `Benchmark (${req.benchmark})`, provider: `${IB} · conid ${bc.conid}`, kind: 'connector', asOf: U.last(bb).t, retrievedAt });
          }
        } catch (e) {
          ds.notes.push(`Benchmark (${req.benchmark}) olinmadi: ${e.message || PV.mcpMessage(e)}`);
        }
      }
      try {
        const snap = await PV.ibkr.call('get_price_snapshot', { contract_id: ct.conid, market_data_names: ['last', 'prior_close', 'top_status'] }, log);
        const flat = snap && typeof snap === 'object' ? snap[String(ct.conid)] || snap : {};
        const last = num(flat.last);
        if (U.isNum(last) && last > 0) {
          ds.snapshot = { last, asOf: retrievedAt, source: `${IB} · get_price_snapshot`, status: String(flat['top-status'] || flat.top_status || 'noma’lum') };
          ds.sources.push({ id: 'snap', label: 'Joriy kotirovka', provider: `${IB} · get_price_snapshot`, kind: 'connector', asOf: retrievedAt, retrievedAt, note: `Holat: ${ds.snapshot.status}` });
        }
      } catch (e) {
        ds.notes.push('Joriy kotirovka olinmadi: ' + PV.mcpMessage(e));
      }
      try {
        const now = new Date();
        const start = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 4, 1)).toISOString().slice(0, 10) + 'T00:00:00Z';
        const end = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 4, 1)).toISOString().slice(0, 10) + 'T00:00:00Z';
        const p = await PV.ibkr.call('search_earnings_insights', { contract_ids: [ct.conid], start, end, size: 6 }, log);
        const items = findArray(p, (x) => x.id !== undefined) || [];
        for (const it of items.slice(0, 6)) {
          const dRaw = it.report_date || it.reporting_date || it.earnings_date || it.date || it.published_at || it.publish_date;
          const d = PV.parseTime(dRaw);
          const title = String(it.title || it.headline || it.summary || 'Hisobot sharhi').slice(0, 160);
          const kind = String(it.type || it.report_type || '').toLowerCase();
          if (U.isNum(d) && d > U.todayUTC()) ds.catalysts.push({ date: d, event: 'Hisobot e’loni: ' + title, importance: 'yuqori', source: `${IB} · earnings insights` });
          else ds.news.push({ date: U.isNum(d) ? d : null, source: `${IB} · earnings insights (${kind || 'sharh'})`, headline: title, type: 'earnings', sentiment: null });
        }
        if (items.length) ds.sources.push({ id: 'news', label: 'Hisobot sharhlari (earnings insights)', provider: `${IB} · search_earnings_insights`, kind: 'connector', asOf: retrievedAt, retrievedAt, note: `${items.length} ta yozuv` });
      } catch (e) {
        ds.notes.push('Hisobot sharhlari olinmadi: ' + PV.mcpMessage(e));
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

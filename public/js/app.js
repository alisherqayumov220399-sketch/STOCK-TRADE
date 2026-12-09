/* Ilova: holat, marshrutlar, mahalliy saqlash, tahlil oqimi va foydalanuvchi hodisalari.
 * Tizim hech qachon buyurtma yubormaydi. Claude va connector chaqiruvlari faqat foydalanuvchi bosganda boshlanadi. */
(function (root) {
  'use strict';
  const AIO = root.AIO;
  const U = AIO.util;
  const A = AIO.agents;
  const D = AIO.dom;
  const V = AIO.views;
  const PV = AIO.providers;
  const O = AIO.orch;
  const C = AIO.charts;
  const I = D.ICON;
  const E = U.esc;
  const $ = D.$;
  const $$ = D.$$;

  /* ======================= Standart qiymatlar va holat ======================= */
  const DEF_SETTINGS = { accountCurrency: 'USD', language: 'uz-Latn', staleDays: 3, pivotK: 5, varLevel: 0.95, costBps: 10, slipBps: 5, rf: 0, newsHalfLife: 7, animate: true, aiNotes: true };
  const DEF_INPUTS = { ticker: 'DEMO', market: 'NASDAQ', period: '1y', horizon: 'medium', benchmark: 'BENCH', provider: 'simulation', scenario: 'full', currency: 'USD', manual: {} };
  const KEY = { settings: 'aio.settings', inputs: 'aio.inputs', limits: 'aio.limits', portfolio: 'aio.portfolio', portfolioMeta: 'aio.portfolioMeta', history: 'aio.history', audit: 'aio.audit' };
  const HIST_MAX = 20;
  const AUDIT_MAX = 1000;
  const TEXT_MAX = 1500000; // shundan katta CSV matni brauzerda saqlanmaydi (faqat joriy sessiyada)
  const RISK_KEYS = ['capital', 'riskPct', 'maxPosPct', 'maxDDPct', 'sectorLimitPct'];
  const FUND = ['revenueTTM', 'revenueGrowth', 'grossMargin', 'operatingMargin', 'netIncomeTTM', 'fcfTTM', 'totalDebt', 'cash', 'ebitdaTTM', 'sharesOut', 'epsTTM', 'dividendYield'];
  const MACRO = ['policyRate', 'policyRatePrev', 'cpiYoY', 'cpiYoYPrev', 'unemployment', 'unemploymentPrev', 'y10', 'y2', 'pmi'];
  const TICKER_RE = /^[A-Z0-9.:\-^]{1,15}$/;

  const sampleLimits = () => Object.assign({}, AIO.sim.SAMPLE_RISK, { sample: true, fx: 1 });
  const samplePortfolio = () => U.clone(AIO.sim.SAMPLE_PORTFOLIO);
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const arr = (x) => (Array.isArray(x) ? x : []);

  const storedInputs = U.store.get(KEY.inputs, {});
  const storedPortfolio = U.store.get(KEY.portfolio, null);
  const st = (AIO.state = {
    settings: Object.assign({}, DEF_SETTINGS, isObj(U.store.get(KEY.settings, {})) ? U.store.get(KEY.settings, {}) : {}),
    inputs: Object.assign({}, DEF_INPUTS, isObj(storedInputs) ? storedInputs : {}),
    limits: isObj(U.store.get(KEY.limits, null)) ? U.store.get(KEY.limits, null) : sampleLimits(),
    portfolio: Array.isArray(storedPortfolio) ? storedPortfolio.filter(isObj) : samplePortfolio(),
    portfolioMeta: isObj(U.store.get(KEY.portfolioMeta, null)) ? U.store.get(KEY.portfolioMeta, null) : { sample: !Array.isArray(storedPortfolio), source: '', asOf: null },
    run: null,
    statuses: {},
    running: false,
    live: {},
    liveDs: null,
    history: arr(U.store.get(KEY.history, [])).filter((h) => isObj(h) && isObj(h.req)),
    audit: arr(U.store.get(KEY.audit, [])).filter(isObj),
    ind: null,
    ui: {
      chart: { range: '6m', type: 'candle', sma50: true, sma200: true, bb: false, levels: true, pattern: null },
      audit: { scope: 'run', agent: '', q: '', limit: 300 },
      chats: {},
      explain: {},
      drawer: { id: null, tab: 'tahlil' },
      lastReport: null,
      formErrors: [],
      focusErrors: false,
      imgOut: '',
    },
    caps: { ibkr: null, server: null, downloads: false, sample: false, tts: false, el: null },
    // IBKR hisobi faqat xotirada turadi (localStorage’ga yozilmaydi); faqat foydalanuvchi bosganda o‘qiladi.
    account: { data: null, loading: false, error: null },
  });
  if (!isObj(st.inputs.manual)) st.inputs.manual = {};
  if (!A.PERIOD[st.inputs.period]) st.inputs.period = DEF_INPUTS.period;
  if (!A.HORIZON[st.inputs.horizon]) st.inputs.horizon = DEF_INPUTS.horizon;
  if (!['simulation', 'manual', 'ibkr', 'server'].includes(st.inputs.provider)) st.inputs.provider = 'simulation';

  /* ======================= Saqlash ======================= */
  let quotaWarned = false;
  function persist(keys) {
    let ok = true;
    for (const k of keys) {
      if (k === 'inputs') {
        const inp = U.clone(st.inputs);
        const mi = inp.manual || {};
        const size = String(mi.csvText || '').length + String(mi.benchCsvText || '').length + String(mi.wideCsvText || '').length;
        if (size > TEXT_MAX) {
          mi.csvText = '';
          mi.benchCsvText = '';
          mi.wideCsvText = '';
        }
        ok = U.store.set(KEY.inputs, inp) && ok;
      } else ok = U.store.set(KEY[k], st[k]) && ok;
    }
    if (!ok && !quotaWarned) {
      quotaWarned = true;
      D.toast('Brauzer xotirasi to‘ldi yoki yopiq: ba’zi ma’lumotlar faqat shu sessiyada saqlanadi.', 'warn');
    }
  }

  /* ======================= Yordamchilar ======================= */
  const reduceMotion = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const smooth = () => (reduceMotion() ? 'auto' : 'smooth');
  const main = $('#main');
  const drawer = $('#drawer');
  const scrim = $('#scrim');
  const radio = (form, name) => {
    const el = form && form.querySelector(`input[name="${name}"]:checked`);
    return el ? el.value : undefined;
  };
  const byId = (id) => document.getElementById(id);
  const val = (id) => {
    const el = byId(id);
    return el ? String(el.value).trim() : '';
  };
  /** Son maydoni: bo‘sh → undefined, noto‘g‘ri → NaN. */
  const numOf = (el) => {
    if (!el) return undefined;
    if (el.validity && el.validity.badInput) return NaN;
    const s = String(el.value).trim().replace(',', '.');
    if (s === '') return undefined;
    const x = Number(s);
    return Number.isFinite(x) ? x : NaN;
  };
  const numv = (id) => numOf(byId(id));
  const labelOf = (id) => {
    const l = document.querySelector(`label[for="${id}"]`);
    return l ? l.textContent.replace(/\s*\*$/, '') : id;
  };
  const reqOf = (inp) => ({
    ticker: String(inp.ticker || '').trim().toUpperCase(),
    market: inp.market || 'NASDAQ',
    period: inp.period || '1y',
    horizon: inp.horizon || 'medium',
    benchmark: String(inp.benchmark || '').trim().toUpperCase(),
    scenario: inp.scenario || 'full',
    currency: inp.currency || 'USD',
    provider: inp.provider || 'simulation',
  });

  /* ======================= Marshrutlash va chizish ======================= */
  const routeOf = () => {
    const h = (root.location.hash || '').slice(1);
    return V.ROUTES.some((r) => r[0] === h) ? h : 'markaz';
  };
  let curRoute = null;

  function focusKey(scope) {
    const a = document.activeElement;
    if (!a || a === document.body || !scope.contains(a)) return null;
    let sel = null;
    if (a.id) sel = '#' + CSS.escape(a.id);
    else if (a.name) sel = `[name="${CSS.escape(a.name)}"]${a.type === 'radio' || a.type === 'checkbox' ? `[value="${CSS.escape(a.value)}"]` : ''}`;
    else if (a.dataset.act) sel = `[data-act="${CSS.escape(a.dataset.act)}"]${a.dataset.i !== undefined ? `[data-i="${CSS.escape(a.dataset.i)}"]` : ''}`;
    else if (a.dataset.chart) sel = `[data-chart="${CSS.escape(a.dataset.chart)}"]`;
    else if (a.dataset.agent) sel = `[data-agent="${CSS.escape(a.dataset.agent)}"]`;
    let start = null;
    let end = null;
    try {
      start = a.selectionStart;
      end = a.selectionEnd;
    } catch (e) {
      /* tanlash bu maydonda mavjud emas */
    }
    return sel ? { sel, start, end } : null;
  }
  function restoreFocus(k, scope) {
    if (!k) return;
    const el = scope.querySelector(k.sel);
    if (!el) return;
    el.focus({ preventScroll: true });
    try {
      if (k.start !== null && k.start !== undefined && el.setSelectionRange) el.setSelectionRange(k.start, k.end);
    } catch (e) {
      /* e’tiborsiz */
    }
  }

  /** Sahifani qayta chizish. opts.silent — fokus va scrollni saqlash (marshrut o‘zgarmagan bo‘lsa). */
  function render(opts = {}) {
    const r = routeOf();
    const changed = r !== curRoute;
    curRoute = r;
    const keep = !changed && opts.keepFocus ? focusKey(main) : null;
    const y = root.scrollY;
    C.reset();
    try {
      main.innerHTML = V[r].html();
    } catch (e) {
      console.error('Sahifa chizilmadi', e);
      main.innerHTML = `<div class="wrap">${D.empty('Sahifani ko‘rsatib bo‘lmadi', 'Kutilmagan xato: ' + String((e && e.message) || e).slice(0, 200))}</div>`;
    }
    try {
      if (V[r].mount) V[r].mount();
    } catch (e) {
      console.error('Grafik chizilmadi', e);
    }
    for (const a of $$('#nav a')) {
      if (a.getAttribute('href') === '#' + r) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    railFoot();
    if (changed && !opts.silent) {
      root.scrollTo(0, 0);
      main.focus({ preventScroll: true });
    } else {
      root.scrollTo(0, y);
      restoreFocus(keep, main);
    }
    afterRender(r);
  }
  function afterRender(r) {
    if (r === 'tahlil') {
      if (st.ui.formErrors.length) showFormErrors(st.ui.formErrors, st.ui.focusErrors);
      st.ui.focusErrors = false;
      if (st.ui.imgOut) {
        const o = byId('img-out');
        if (o) {
          o.hidden = false;
          o.textContent = st.ui.imgOut;
        }
      }
    }
  }

  /** Imkoniyatlar aniqlangach: forma qiymatlarini saqlab qayta chizish. */
  function softRender() {
    if (st.running) return;
    const vals = $$('input,select,textarea', main)
      .filter((el) => el.type !== 'file' && (el.id || el.name))
      .map((el) => [el.id ? '#' + CSS.escape(el.id) : `[name="${CSS.escape(el.name)}"]${el.type === 'radio' ? `[value="${CSS.escape(el.value)}"]` : ''}`, el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value]);
    render({ silent: true, keepFocus: true });
    for (const [k, v] of vals) {
      const el = main.querySelector(k);
      if (!el || el.disabled) continue;
      if (typeof v === 'boolean') el.checked = v;
      else el.value = v;
    }
    syncProviderSections();
    if (st.ui.drawer.id) renderDrawer();
  }

  function buildNav() {
    byId('nav').innerHTML = V.ROUTES.map(([k, uz, en]) => `<a href="#${k}"><span>${E(uz)}</span><small>${E(en)}</small></a>`).join('');
  }
  function railFoot() {
    const run = st.run;
    const el = byId('railFoot');
    if (!el) return;
    el.innerHTML =
      (run ? (run.ds.simulated ? `<span>${D.tape('SIMULYATSIYA rejimi')}</span>` : `<span>Manba: <strong>${E(run.providerName)}</strong></span>`) + `<span>Narx holati (as of): <strong>${E(U.fmtDate(U.last(run.ds.bars).t))}</strong></span>` : '') +
      `<span>${I.lock} Buyurtma yuborilmaydi — faqat tahlil</span>`;
  }

  /* ======================= Forma xatolari ======================= */
  function showFormErrors(list, focus = true) {
    const box = byId('form-errors');
    if (!box) return;
    if (!list || !list.length) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = `<div class="errbox" role="alert" tabindex="-1"><strong>Tahlilni boshlab bo‘lmadi</strong><ul>${list.map((m) => `<li>${E(m)}</li>`).join('')}</ul></div>`;
    if (focus) {
      box.firstChild.scrollIntoView({ block: 'center', behavior: smooth() });
      box.firstChild.focus({ preventScroll: true });
    }
  }
  /** Kichik formalarda (risk, portfel, sozlamalar) xatolar formaning boshida ko‘rsatiladi. */
  function inlineErrors(form, list) {
    let box = form.querySelector('[data-errs]');
    if (!list.length) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = document.createElement('div');
      box.className = 'errbox';
      box.setAttribute('data-errs', '');
      box.setAttribute('role', 'alert');
      box.tabIndex = -1;
      form.prepend(box);
    }
    box.innerHTML = `<strong>Saqlanmadi</strong><ul>${list.map((m) => `<li>${E(m)}</li>`).join('')}</ul>`;
    box.focus();
  }

  /* ======================= Qo‘lda kiritilgan ma’lumotlarni o‘qish ======================= */
  const IMP = { yuqori: 'yuqori', high: 'yuqori', 'o‘rta': 'o‘rta', "o'rta": 'o‘rta', orta: 'o‘rta', medium: 'o‘rta', past: 'past', low: 'past' };
  function parseNews(text) {
    const items = [];
    const errors = [];
    String(text || '')
      .split(/\r?\n/)
      .forEach((line, i) => {
        if (!line.trim()) return;
        const p = line.split('|').map((s) => s.trim());
        const date = AIO.csv.parseDate(p[0]);
        const n = i + 1;
        if (!U.isNum(date) || !p[1] || !p[2]) return errors.push(`Yangiliklar, ${n}-qator: “sana | manba | sarlavha | baho” shakli kerak — manba majburiy.`);
        if (date > U.todayUTC() + U.DAY) return errors.push(`Yangiliklar, ${n}-qator: sana kelajakda.`);
        let sentiment;
        if (p[3] !== undefined && p[3] !== '') {
          sentiment = Number(p[3].replace(',', '.').replace('−', '-'));
          if (!Number.isFinite(sentiment) || sentiment < -1 || sentiment > 1) return errors.push(`Yangiliklar, ${n}-qator: baho −1 va 1 oralig‘idagi son bo‘lishi kerak (yoki bo‘sh qoldiring).`);
        }
        items.push({ date, source: p[1].slice(0, 120), headline: p[2].slice(0, 300), sentiment });
      });
    return { items, errors };
  }
  function parseCats(text) {
    const items = [];
    const errors = [];
    String(text || '')
      .split(/\r?\n/)
      .forEach((line, i) => {
        if (!line.trim()) return;
        const p = line.split('|').map((s) => s.trim());
        const date = AIO.csv.parseDate(p[0]);
        if (!U.isNum(date) || !p[1] || !p[3]) return errors.push(`Katalizatorlar, ${i + 1}-qator: “sana | hodisa | ahamiyat | manba” shakli kerak — manba majburiy.`);
        items.push({ date, event: p[1].slice(0, 200), importance: IMP[String(p[2] || '').toLowerCase()] || 'o‘rta', source: p[3].slice(0, 120) });
      });
    return { items, errors };
  }
  /** Saqlangan forma qiymatlaridan provayder kutadigan shaklga. */
  function manualForProvider(mi) {
    mi = mi || {};
    const f = mi.fundamentals || {};
    const m = mi.macro || {};
    const cpd = U.parseDateKey(mi.currentPriceAsOf);
    return Object.assign({}, mi, {
      currentPrice: U.isNum(mi.currentPrice) ? mi.currentPrice : undefined,
      currentPriceAsOf: U.isNum(cpd) ? cpd : undefined,
      fundamentals: Object.assign({}, f, { asOf: U.parseDateKey(f.asOfKey) }),
      macro: Object.assign({}, m, { asOf: U.parseDateKey(m.asOfKey) }),
      news: parseNews(mi.newsText).items,
      catalysts: parseCats(mi.catText).items,
    });
  }

  function readAnalysisForm(form) {
    const errs = [];
    const prev = st.inputs;
    const inputs = {
      ticker: val('ticker').toUpperCase(),
      market: val('market') || 'NASDAQ',
      period: radio(form, 'period') || '1y',
      horizon: radio(form, 'horizon') || 'medium',
      benchmark: val('benchmark').toUpperCase(),
      currency: val('currency') || 'USD',
      provider: radio(form, 'provider') || 'simulation',
      scenario: val('scenario') || prev.scenario || 'full',
      manual: Object.assign({}, prev.manual),
    };
    if (!inputs.ticker) errs.push(inputs.provider === 'simulation' ? 'Tickerni kiriting (masalan, DEMO).' : 'Tickerni kiriting (masalan, AAPL).');
    else if (inputs.ticker === 'DEMO' && inputs.provider !== 'simulation' && inputs.provider !== 'manual') errs.push('DEMO — sintetik ticker, faqat simulyatsiyada ishlaydi. Real tickerni kiriting (masalan, AAPL).');
    else if (!TICKER_RE.test(inputs.ticker)) errs.push('Ticker faqat lotin harflari, raqamlar va . : - ^ belgilaridan iborat bo‘lishi kerak (15 belgigacha).');
    if (inputs.benchmark && !TICKER_RE.test(inputs.benchmark)) errs.push('Benchmark tickeri noto‘g‘ri yozilgan.');
    const mi = inputs.manual;
    const txt = (id) => (byId(id) ? byId(id).value : '');
    mi.sourceName = val('sourceName');
    mi.csvText = txt('csvText');
    mi.companyName = val('companyName');
    mi.sector = val('sector');
    mi.benchCsvText = txt('benchText');
    mi.benchSource = val('benchSource');
    mi.currentPrice = numv('currentPrice');
    mi.currentPriceAsOf = val('currentPriceAsOf');
    mi.currentPriceSource = val('currentPriceSource');
    const fu = { source: val('f_source'), asOfKey: val('f_asOf') };
    for (const k of FUND) fu[k] = numv('f_' + k);
    const mc = { source: val('m_source'), asOfKey: val('m_asOf') };
    for (const k of MACRO) mc[k] = numv('m_' + k);
    mi.fundamentals = fu;
    mi.macro = mc;
    mi.newsText = txt('newsText');
    mi.catText = txt('catText');
    mi.wideCsvText = txt('wideText');
    // Qo‘shimcha ma’lumotlar qaysi ticker uchun kiritilganini eslab qolamiz: IBKR tahlilida boshqa tickerga qo‘llanmaydi.
    const extraKey = (m) => JSON.stringify([m.fundamentals, m.macro, String(m.newsText || '').trim(), String(m.catText || '').trim()]);
    const prevM = prev.manual || {};
    if (extraKey(mi) !== extraKey(prevM) || !prevM.extraTicker) mi.extraTicker = inputs.ticker;
    if (inputs.provider === 'manual') {
      if (!mi.csvText.trim()) errs.push('OHLCV CSV faylini yuklang yoki matnini joylashtiring.');
      if (!mi.sourceName) errs.push('Narx ma’lumoti manbasining nomini kiriting — manbasiz ma’lumot tahlilga kiritilmaydi.');
      if (U.isNum(mi.currentPrice) && mi.currentPrice <= 0) errs.push('Joriy narx musbat son bo‘lishi kerak.');
      if (U.isNum(mi.currentPrice) && (!mi.currentPriceSource || !mi.currentPriceAsOf)) errs.push('Joriy narx uchun manba va sanani kiriting.');
      if (mi.benchCsvText.trim() && !mi.benchSource) errs.push('Benchmark CSV uchun manba nomini kiriting.');
    }
    if (inputs.provider === 'manual' || inputs.provider === 'ibkr') {
      const bad = FUND.map((k) => 'f_' + k)
        .concat(MACRO.map((k) => 'm_' + k), ['currentPrice'])
        .filter((id) => Number.isNaN(numv(id)));
      if (bad.length) errs.push('Son noto‘g‘ri kiritilgan: ' + bad.map(labelOf).join(', ') + '.');
      if (FUND.some((k) => U.isNum(fu[k])) && (!fu.source || !U.isNum(U.parseDateKey(fu.asOfKey)))) errs.push('Fundamental ko‘rsatkichlar uchun manba va hisobot sanasini kiriting (yoki maydonlarni bo‘shating).');
      if (MACRO.some((k) => U.isNum(mc[k])) && (!mc.source || !U.isNum(U.parseDateKey(mc.asOfKey)))) errs.push('Makro ko‘rsatkichlar uchun manba va sanani kiriting (yoki maydonlarni bo‘shating).');
      errs.push(...parseNews(mi.newsText).errors, ...parseCats(mi.catText).errors);
    }
    return { inputs, errors: errs };
  }

  function syncProviderSections() {
    const form = byId('f-analysis');
    if (!form) return;
    const p = radio(form, 'provider') || 'simulation';
    form.dataset.provider = p;
    for (const el of $$('.p-simulation, .p-manual, .p-ibkr, .p-server', form)) el.hidden = !el.classList.contains('p-' + p);
  }

  /* ======================= Tahlil oqimi ======================= */
  const effectiveLimits = (ds) => (st.limits.sample && !ds.simulated ? { sample: false, fx: st.limits.fx > 0 ? st.limits.fx : 1 } : Object.assign({}, st.limits));
  const effectivePortfolio = (ds) =>
    st.portfolioMeta.sample && !ds.simulated
      ? []
      : st.portfolio.filter((h) => h && h.ticker && +h.value > 0).map((h) => ({ ticker: String(h.ticker).toUpperCase(), sector: h.sector || 'Ko‘rsatilmagan', value: +h.value }));
  const portfolioSource = () => (st.portfolioMeta.sample ? 'Namuna portfel (sintetik)' : st.portfolioMeta.source || 'Foydalanuvchi kiritgan');
  const errMessages = (e) => {
    if (e && e.code === 'input' && Array.isArray(e.messages)) return e.messages;
    if (e && ['not_found', 'no_data', 'unavailable', 'http'].includes(e.code) && e.message) return [e.message];
    if (e && e.code) return [PV.mcpMessage(e)];
    return ['Kutilmagan xato: ' + String((e && e.message) || e).slice(0, 200)];
  };
  /** Ma’lumot yuklash jurnalini audit yozuvlariga aylantirish. */
  const sysEntries = (run, list, kind = 'check') =>
    list.map((l) => ({ id: U.uid('a'), t: l.t || Date.now(), runId: run.id, ticker: run.req.ticker, agent: 'system', kind, action: l.action, detail: l.detail, inputs: [] }));

  function onStatus(id, s, r) {
    st.statuses[id] = s;
    if (r) st.live[id] = r;
    patchAgent(id);
  }
  function swap(el, html) {
    const had = document.activeElement === el;
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    const n = t.content.firstElementChild;
    el.replaceWith(n);
    if (had) n.focus({ preventScroll: true });
  }
  function patchAgent(id) {
    for (const el of $$(`[data-mini="${id}"]`)) swap(el, V.miniHTML(id));
    for (const el of $$(`[data-px="${id}"]`)) swap(el, V.pxAgentById(id));
    for (const el of $$(`[data-roster="${id}"]`)) swap(el, V.rosterBtn(id));
    for (const el of $$('#of-progress, #cc-progress')) el.textContent = V.progress();
    if (st.ui.drawer.id === id) renderDrawer();
  }

  let busy = false;
  async function startRun(inputs, opts = {}) {
    if (st.running || busy) return null;
    const prov = PV.byId(inputs.provider);
    const req = reqOf(inputs);
    const animate = opts.animate !== undefined ? opts.animate : st.settings.animate && !reduceMotion();
    st.running = true;
    st.live = {};
    st.liveDs = null;
    st.statuses = {};
    for (const id of A.list) st.statuses[id] = 'waiting';
    if (!opts.boot) render({ silent: true, keepFocus: true });
    const loadLog = [];
    const log = (action, detail) => loadLog.push({ t: Date.now(), action, detail });
    try {
      const manual = manualForProvider(inputs.manual);
      const ds = await prov.load(req, manual, log);
      st.liveDs = ds;
      if (routeOf() === 'ofis') render({ silent: true, keepFocus: true });
      const port = effectivePortfolio(ds);
      let portSeries = {};
      if (port.length) {
        try {
          portSeries = (await prov.portfolioSeries(port, ds, manual, log)) || {};
        } catch (e) {
          log('Portfel narxlari', 'Olinmadi: ' + errMessages(e)[0]);
        }
      }
      const run = await O.run(
        { ds, req, settings: st.settings, limits: effectiveLimits(ds), portfolio: port, portSeries, portfolioSource: portfolioSource(), portfolioAsOf: st.portfolioMeta.asOf, providerName: prov.name },
        { onStatus, delay: () => (animate ? 250 + Math.random() * 500 : 0) }
      );
      run.audit = sysEntries(run, loadLog).concat(run.audit);
      finishRun(run, opts);
      return run;
    } catch (e) {
      st.running = false;
      st.statuses = {};
      st.live = {};
      st.liveDs = null;
      if (opts.silent) {
        render({ silent: true, keepFocus: true });
        return null;
      }
      st.ui.formErrors = errMessages(e);
      st.ui.focusErrors = true;
      if (routeOf() !== 'tahlil') root.location.hash = '#tahlil'; // hashchange qayta chizadi
      else render({ silent: true });
      return null;
    }
  }

  function finishRun(run, opts = {}) {
    st.run = run;
    st.ind = AIO.ind.computeAll(run.ds.bars);
    st.running = false;
    st.statuses = {};
    st.live = {};
    st.liveDs = null;
    st.ui.lastReport = null;
    st.ui.formErrors = [];
    if (!opts.recompute) {
      st.ui.chart.pattern = null;
      st.ui.chats = {};
      st.ui.explain = {};
      st.ui.audit.limit = 300;
    }
    const sum = O.summary(run);
    if (opts.recompute && st.history[0] && st.history[0].id === opts.prevId) st.history[0] = sum;
    else st.history = [sum].concat(st.history.filter((h) => h.id !== run.id)).slice(0, HIST_MAX);
    st.audit = st.audit.concat(run.audit).slice(-AUDIT_MAX);
    persist(['history', 'audit']);
    render({ silent: true, keepFocus: true });
    if (st.ui.drawer.id) renderDrawer();
    if (!opts.silent) {
      const le = run.res.lead;
      D.toast(`${run.req.ticker}: tahlil tayyor — ${le ? le.data.label.toLowerCase() : 'natija'}.${run.ds.simulated ? ' SIMULYATSIYA ma’lumoti.' : ''} Hisobot: “Yakuniy hisobot”.`, run.ds.simulated ? 'warn' : 'pos');
    }
  }

  /** Mavjud ma’lumot bilan qayta hisoblash (chegaralar, portfel yoki sozlamalar o‘zgarganda). */
  async function recompute(reason) {
    if (st.running || busy) {
      D.toast('Agentlar hali ishlamoqda — tugagach qayta urinib ko‘ring.', 'warn');
      return;
    }
    if (!st.run) {
      render({ silent: true, keepFocus: true });
      D.toast('Saqlandi. Keyingi tahlilda qo‘llanadi.', 'pos');
      return;
    }
    busy = true;
    const prev = st.run;
    const ds = prev.ds;
    const prov = PV.byId(ds.mode);
    const loadLog = [{ t: Date.now(), action: 'Qayta hisoblash', detail: `Sabab: ${reason}. Narx ma’lumoti qayta yuklanmadi (as of ${U.fmtDate(U.last(ds.bars).t)}).` }];
    const log = (action, detail) => loadLog.push({ t: Date.now(), action, detail });
    try {
      const port = effectivePortfolio(ds);
      const portSeries = Object.assign({}, prev.portSeries || {});
      const missing = port.filter((h) => !portSeries[h.ticker]);
      if (missing.length) {
        try {
          Object.assign(portSeries, (await prov.portfolioSeries(missing, ds, manualForProvider(st.inputs.manual), log)) || {});
        } catch (e) {
          log('Portfel narxlari', 'Olinmadi: ' + errMessages(e)[0]);
        }
      }
      const run = await O.run({ ds, req: prev.req, settings: st.settings, limits: effectiveLimits(ds), portfolio: port, portSeries, portfolioSource: portfolioSource(), portfolioAsOf: st.portfolioMeta.asOf, providerName: prev.providerName }, {});
      run.audit = sysEntries(run, loadLog, 'note').concat(run.audit);
      busy = false;
      finishRun(run, { recompute: true, prevId: prev.id, silent: true });
      D.toast(`Qayta hisoblandi: ${reason}.`, 'pos');
    } catch (e) {
      busy = false;
      D.toast('Qayta hisoblab bo‘lmadi: ' + errMessages(e)[0], 'neg');
    }
  }

  function rerun() {
    const base = st.run ? Object.assign({}, st.inputs, st.run.req, { provider: st.run.req.provider || st.run.ds.mode }) : st.inputs;
    startRun(base);
  }
  function histLoad(i) {
    const h = st.history[i];
    if (!h || st.running) return;
    const inp = Object.assign({}, st.inputs, h.req);
    inp.provider = h.req.provider || (h.simulated ? 'simulation' : 'manual');
    st.inputs = inp;
    persist(['inputs']);
    root.location.hash = '#ofis';
    startRun(inp);
  }

  /* ======================= Agent paneli (drawer) ======================= */
  let lastFocus = null;
  function openDrawer(id, opener) {
    if (!A.byId[id]) return;
    if (drawer.hidden) lastFocus = opener || document.activeElement;
    st.ui.drawer = { id, tab: 'tahlil' };
    renderDrawer();
    drawer.hidden = false;
    scrim.hidden = false;
    document.body.classList.add('locked');
    const b = drawer.querySelector('[data-act="drawer-close"]');
    if (b) b.focus();
  }
  function renderDrawer() {
    const { id, tab } = st.ui.drawer;
    if (!id) return;
    const body = byId('dr-body');
    const sameTab = body && body.getAttribute('aria-labelledby') === 'tab-' + tab && drawer.dataset.for === id;
    const top = sameTab ? body.scrollTop : 0;
    const keep = focusKey(drawer);
    drawer.innerHTML = V.drawerHTML(id, tab);
    drawer.dataset.for = id;
    const nb = byId('dr-body');
    if (nb) nb.scrollTop = top;
    renderChat(id);
    const ex = st.ui.explain[id];
    const out = byId('ai-out');
    if (out && ex) {
      out.hidden = false;
      out.textContent = ex;
    }
    restoreFocus(keep, drawer);
  }
  function closeDrawer() {
    if (drawer.hidden) return;
    drawer.hidden = true;
    scrim.hidden = true;
    document.body.classList.remove('locked');
    const id = st.ui.drawer.id;
    st.ui.drawer.id = null;
    if (aiCtl) aiCtl.abort();
    const back = lastFocus && document.contains(lastFocus) ? lastFocus : $(`[data-agent="${id}"]`);
    lastFocus = null;
    if (back) back.focus({ preventScroll: true });
  }
  function selectTab(tab, focus) {
    st.ui.drawer.tab = tab;
    renderDrawer();
    if (focus) {
      const b = byId('tab-' + tab);
      if (b) b.focus();
    }
  }
  drawer.addEventListener('keydown', (e) => {
    const tabBtn = e.target.closest('[role="tab"]');
    if (tabBtn && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      const tabs = $$('[role="tab"]', drawer);
      let i = tabs.indexOf(tabBtn);
      i = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      e.preventDefault();
      selectTab(tabs[i].dataset.tab, true);
      return;
    }
    if (e.key === 'Tab') {
      const f = $$('button, [href], input, select, textarea, [tabindex]', drawer).filter((el) => el.tabIndex >= 0 && !el.disabled && !el.hidden && el.getClientRects().length);
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  /* ======================= Claude yordami ======================= */
  let aiCtl = null;
  const newCtl = () => (typeof AbortController !== 'undefined' ? new AbortController() : null);
  async function aiExplain(id, btn) {
    if (!st.run || st.running || !AIO.ai.available()) return;
    if (aiCtl) aiCtl.abort();
    const ctl = (aiCtl = newCtl());
    const runId = st.run.id;
    const show = (text, busyNow) => {
      if (st.ui.drawer.id !== id) return;
      const o = byId('ai-out');
      if (!o) return;
      o.hidden = false;
      o.textContent = text;
      if (busyNow) o.setAttribute('aria-busy', 'true');
      else o.removeAttribute('aria-busy');
    };
    btn.disabled = true;
    show('Claude yozmoqda…', true);
    try {
      const r = await AIO.ai.explain(st.run, id, { onText: ({ text }) => show(text, true), signal: ctl ? ctl.signal : undefined });
      if (!st.run || st.run.id !== runId) return;
      const text = r.text + (r.truncated ? '\n\n[Javob uzunlik chegarasida qisqartirildi.]' : '');
      st.ui.explain[id] = text;
      show(text, false);
    } catch (e) {
      if (e && (e.code === 'aborted' || e.name === 'AbortError')) return;
      show(AIO.ai.errorText(e), false);
      if (AIO.ai.disabled) D.toast(AIO.ai.note, 'warn');
    } finally {
      if (aiCtl === ctl) aiCtl = null;
      if (btn.isConnected) btn.disabled = false;
    }
  }
  function renderChat(id, pending) {
    const box = byId('ai-chat');
    if (!box) return;
    box.innerHTML = '';
    const hist = (st.ui.chats[id] || []).concat(pending !== undefined ? [{ role: 'assistant', text: pending }] : []);
    for (const h of hist) {
      const d = document.createElement('div');
      d.className = 'msg ' + (h.role === 'user' ? 'u' : 'a');
      d.textContent = h.text;
      box.appendChild(d);
    }
  }
  async function aiAsk(form) {
    const id = form.dataset.id;
    const input = form.elements.q;
    const q = String(input.value || '').trim();
    if (!q || !st.run || st.running || !AIO.ai.available()) return;
    const runId = st.run.id;
    const hist = (st.ui.chats[id] = st.ui.chats[id] || []);
    const before = hist.slice(-10);
    hist.push({ role: 'user', text: q });
    input.value = '';
    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    renderChat(id, '…');
    try {
      const r = await AIO.ai.ask(st.run, id, before, q, { onText: ({ text }) => st.ui.drawer.id === id && renderChat(id, text) });
      if (!st.run || st.run.id !== runId) return;
      hist.push({ role: 'assistant', text: r.text + (r.truncated ? ' [qisqartirildi]' : '') });
    } catch (e) {
      hist.pop();
      if (byId('ask-q')) byId('ask-q').value = q;
      D.toast(AIO.ai.errorText(e), 'warn');
    } finally {
      if (st.ui.drawer.id === id) renderChat(id);
      const b2 = byId('f-ask') && byId('f-ask').querySelector('button[type="submit"]');
      if (b2) b2.disabled = false;
    }
  }
  async function imgAnalyze(btn) {
    const fileEl = byId('imgFile');
    const f = fileEl && fileEl.files && fileEl.files[0];
    const out = byId('img-out');
    if (!f) {
      D.toast('Avval grafik rasmini tanlang (PNG, JPG yoki WebP).', 'warn');
      if (fileEl) fileEl.focus();
      return;
    }
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return D.toast('Faqat PNG, JPG yoki WebP rasm qabul qilinadi.', 'warn');
    if (f.size > 5 * 1024 * 1024) return D.toast('Rasm hajmi 5 MB dan oshmasin.', 'warn');
    if (!AIO.ai.available()) return D.toast('Claude rasm tahlili bu ko‘rinishda mavjud emas.', 'warn');
    const show = (t) => {
      const o = byId('img-out') || out;
      if (!o) return;
      o.hidden = false;
      o.textContent = t;
    };
    btn.disabled = true;
    show('Claude rasmni ko‘rib chiqmoqda…');
    try {
      const r = await AIO.ai.chartImage(f, val('imgNote'), { onText: ({ text }) => show(text) });
      st.ui.imgOut = 'Rasm bo‘yicha taxminiy tavsif (OHLCV ma’lumotisiz, tekshirilmagan):\n\n' + r.text + (r.truncated ? '\n\n[Javob qisqartirildi.]' : '');
      show(st.ui.imgOut);
    } catch (e) {
      show(AIO.ai.errorText(e));
    } finally {
      if (btn.isConnected) btn.disabled = false;
    }
  }

  /* ======================= Eksport (nusxa va yuklab olish) ======================= */
  const csvCell = (x) => {
    const s = x === undefined || x === null ? '' : String(x);
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  function auditCSV(list) {
    const head = ['vaqt_utc', 'tahlil_id', 'ticker', 'agent', 'tur', 'harakat', 'tafsilot', 'ishlatilgan_malumot', 'holat', 'yonalish', 'ishonch'];
    const rows = list.map((e) => [new Date(e.t).toISOString(), e.runId, e.ticker, e.agent, e.kind, e.action, e.detail, (e.inputs || []).join('; '), e.status || '', e.stance === null || e.stance === undefined ? '' : e.stance, U.isNum(e.confidence) ? e.confidence.toFixed(2) : '']);
    return [head].concat(rows).map((r) => r.map(csvCell).join(',')).join('\n');
  }
  const saveMsg = (r) => (r.ok ? ['Fayl saqlandi.', 'pos'] : r.reason === 'unavailable' ? ['Yuklab olish bu ko‘rinishda mavjud emas — “nusxa” tugmasidan foydalaning.', 'warn'] : ['Fayl saqlanmadi (bekor qilindi yoki ruxsat berilmadi).', 'warn']);
  async function copyText(text, okMsg) {
    const ok = await D.copy(text);
    D.toast(ok ? okMsg : 'Nusxa olinmadi — brauzer ruxsat bermadi.', ok ? 'pos' : 'warn');
  }
  const report = () => st.ui.lastReport || (st.run ? AIO.report.build(st.run) : null);
  const fileStamp = (t) => U.dateKey(t || Date.now());

  /* ======================= Formalar ======================= */
  function submitAnalysis(form) {
    if (st.running) return;
    const { inputs, errors } = readAnalysisForm(form);
    st.ui.keepSim = inputs.provider === 'simulation';
    st.inputs = inputs;
    persist(['inputs']);
    st.ui.formErrors = errors;
    if (errors.length) {
      showFormErrors(errors);
      return;
    }
    showFormErrors([]);
    root.location.hash = '#ofis';
    startRun(inputs);
  }

  function submitLimits(form) {
    const n = (name) => numOf(form.elements[name]);
    const lim = { capital: n('capital'), riskPct: n('riskPct'), maxPosPct: n('maxPosPct'), maxDDPct: n('maxDDPct'), sectorLimitPct: n('sectorLimitPct'), entry: n('entry'), fx: n('fx'), stopChoice: form.elements.stopChoice ? form.elements.stopChoice.value : '' };
    const errs = [];
    const rule = (k, ok, msg) => {
      const el = form.elements[k];
      const bad = Number.isNaN(lim[k]) || (U.isNum(lim[k]) && !ok(lim[k]));
      if (el) el.setAttribute('aria-invalid', bad ? 'true' : 'false');
      if (bad) errs.push(`${labelOf(k)}: ${msg}`);
    };
    rule('capital', (x) => x >= 0, 'manfiy bo‘lmasin');
    rule('riskPct', (x) => x > 0 && x <= 100, '0 dan katta, 100 dan oshmasin');
    rule('maxPosPct', (x) => x > 0 && x <= 100, '0 dan katta, 100 dan oshmasin');
    rule('maxDDPct', (x) => x > 0 && x <= 100, '0 dan katta, 100 dan oshmasin');
    rule('sectorLimitPct', (x) => x > 0 && x <= 100, '0 dan katta, 100 dan oshmasin');
    rule('entry', (x) => x > 0, 'musbat son bo‘lsin yoki bo‘sh qoldiring');
    rule('fx', (x) => x > 0, 'musbat son bo‘lsin');
    inlineErrors(form, errs);
    if (errs.length) return;
    const S0 = AIO.sim.SAMPLE_RISK;
    lim.sample = !!st.limits.sample && RISK_KEYS.every((k) => lim[k] === S0[k]);
    if (!(lim.fx > 0)) lim.fx = 1;
    st.limits = lim;
    persist(['limits']);
    recompute('risk chegaralari yangilandi');
  }

  function readPortForm(form) {
    const rows = [];
    for (let i = 0; form.elements['t' + i]; i++) {
      const v = form.elements['v' + i];
      rows.push({ ticker: String(form.elements['t' + i].value || '').trim().toUpperCase(), sector: form.elements['s' + i].value, value: numOf(v), _el: v });
    }
    return { rows, source: form.elements.portSource ? String(form.elements.portSource.value).trim().slice(0, 120) : '' };
  }
  function syncPortFromForm() {
    const form = byId('f-port');
    if (!form) return;
    const r = readPortForm(form);
    st.portfolio = r.rows.map((x) => ({ ticker: x.ticker, sector: x.sector, value: U.isNum(x.value) ? x.value : '' }));
    st.portfolioMeta.source = r.source;
  }
  function submitPort(form) {
    const r = readPortForm(form);
    const errs = [];
    const seen = new Set();
    const rows = [];
    r.rows.forEach((x, i) => {
      if (!x.ticker && x.value === undefined) return;
      const n = i + 1;
      if (!TICKER_RE.test(x.ticker)) errs.push(`${n}-qator: ticker noto‘g‘ri yoki bo‘sh.`);
      else if (seen.has(x.ticker)) errs.push(`${n}-qator: ${x.ticker} ikki marta kiritilgan.`);
      if (!(U.isNum(x.value) && x.value > 0)) errs.push(`${n}-qator: qiymat musbat son bo‘lishi kerak.`);
      x._el.setAttribute('aria-invalid', U.isNum(x.value) && x.value > 0 ? 'false' : 'true');
      seen.add(x.ticker);
      rows.push({ ticker: x.ticker, sector: x.sector, value: x.value });
    });
    inlineErrors(form, errs);
    if (errs.length) return;
    const same = JSON.stringify(rows) === JSON.stringify(AIO.sim.SAMPLE_PORTFOLIO);
    st.portfolio = rows;
    st.portfolioMeta = { sample: same && st.portfolioMeta.sample, source: r.source || (same ? '' : 'Foydalanuvchi kiritgan'), asOf: same ? null : Date.now() };
    persist(['portfolio', 'portfolioMeta']);
    recompute('portfel yangilandi');
  }

  function submitSettings(form) {
    const n = (name) => numOf(form.elements[name]);
    const s = Object.assign({}, st.settings);
    const errs = [];
    const take = (k, lo, hi, int) => {
      const x = n(k);
      const el = form.elements[k];
      const bad = !U.isNum(x) || x < lo || x > hi || (int && Math.round(x) !== x);
      if (el) el.setAttribute('aria-invalid', bad ? 'true' : 'false');
      if (bad) errs.push(`${labelOf(k)}: ${lo} dan ${hi} gacha${int ? ' butun' : ''} son kiriting.`);
      else s[k] = x;
    };
    take('staleDays', 1, 30, true);
    take('pivotK', 2, 10, true);
    take('rf', -5, 25);
    take('costBps', 0, 500);
    take('slipBps', 0, 500);
    take('newsHalfLife', 1, 90, true);
    s.accountCurrency = V.CURRENCIES.includes(form.elements.accountCurrency.value) ? form.elements.accountCurrency.value : 'USD';
    s.varLevel = form.elements.varLevel.value === '0.99' ? 0.99 : 0.95;
    s.language = 'uz-Latn';
    s.animate = !!form.elements.animate.checked;
    s.aiNotes = !!form.elements.aiNotes.checked;
    inlineErrors(form, errs);
    if (errs.length) return;
    st.settings = s;
    persist(['settings']);
    recompute('sozlamalar yangilandi');
  }

  async function readCsvFile(f) {
    if (!f) return;
    const info = byId('csv-info');
    if (f.size > 8 * 1024 * 1024) {
      D.toast('Fayl juda katta (8 MB dan oshmasin).', 'warn');
      return;
    }
    let text;
    try {
      text = await f.text();
    } catch (e) {
      D.toast('Fayl o‘qilmadi.', 'neg');
      return;
    }
    const ta = byId('csvText');
    if (ta) ta.value = text;
    st.inputs.manual.csvName = f.name.slice(0, 120);
    const p = AIO.csv.parseOHLCV(text);
    if (info) info.textContent = p.errors.length ? `Fayl: ${f.name} — xato: ${p.errors[0]}` : `Fayl: ${f.name} · ${p.bars.length} kunlik qator · ${U.fmtDate(p.bars[0].t)} – ${U.fmtDate(U.last(p.bars).t)}${p.warnings.length ? ` · ${p.warnings.length} ta ogohlantirish` : ''}. Manba nomini kiritishni unutmang.`;
  }

  /* ======================= Tugmalar (data-act) ======================= */
  const auditFilter = (form) => {
    const fl = st.ui.audit;
    fl.scope = radio(form, 'scope') || 'run';
    fl.agent = form.elements.agent.value;
    fl.q = String(form.elements.q.value || '').slice(0, 100);
    fl.limit = 300;
    render({ silent: true, keepFocus: true });
  };
  const auditFilterSoon = U.debounce(() => {
    const f = byId('f-audit');
    if (f) auditFilter(f);
  }, 220);

  const ACTS = {
    skip: () => main.focus(),
    'drawer-close': closeDrawer,
    rerun,
    'hist-load': (el) => histLoad(+el.dataset.i),
    'tts-play': () => ttsPlay(),
    'el-confirm': () => elGenerate(),
    'el-cancel': () => {
      const t = st.ui.tts;
      if (t.el.phase === 'gen') {
        elCancel = true;
        ttsSetStatus('Joriy qism tugagach to‘xtatiladi…');
        return;
      }
      t.el = { phase: 'idle' };
      t.status = 'Bekor qilindi — kredit sarflanmadi.';
      ttsBarRefresh();
    },
    'tts-pause': () => {
      if (!tts) return;
      (st.ui.tts.state === 'paused' ? tts.resume() : tts.pause()).catch(() => {});
    },
    'tts-stop': () => {
      if (tts) tts.stop().catch(() => {});
    },
    'use-ibkr': () => {
      // IBKR taklifini qayta yoqish (oldin simulyatsiya tanlangan bo‘lsa ham) va forma sahifasiga o‘tish.
      st.ui.keepSim = false;
      if (st.inputs.provider === 'simulation') Object.assign(st.inputs, { ticker: 'DEMO' });
      root.location.hash = '#tahlil';
    },
    'acct-load': () => acctLoad(),
    'acct-apply': () => {
      const a = st.account.data;
      if (!a) return;
      const rows = AIO.account.toPortfolio(a, st.portfolio);
      if (!rows.length) return D.toast('Qiymati musbat pozitsiya yo‘q.', 'warn');
      st.portfolio = rows;
      st.portfolioMeta = { sample: false, source: `IBKR hisob (faqat o‘qish), ${rows.length} ta pozitsiya`, asOf: a.asOf };
      persist(['portfolio', 'portfolioMeta']);
      D.toast(`${rows.length} ta pozitsiya Portfel agentiga berildi. Sektorlarni Portfel sahifasida belgilashingiz mumkin.`, 'pos');
      recompute('IBKR hisobidagi pozitsiyalar');
    },
    'show-pattern': (el) => {
      st.ui.chart.pattern = +el.dataset.i;
      render({ silent: true });
      const f = byId('fig-price');
      if (f) {
        f.scrollIntoView({ block: 'center', behavior: smooth() });
        f.focus({ preventScroll: true });
      }
    },
    'want-ohlcv': () => {
      const r = $('#f-analysis input[name="provider"][value="manual"]');
      if (r) {
        r.checked = true;
        syncProviderSections();
      }
      const f = byId('csvFile');
      if (f) {
        f.scrollIntoView({ block: 'center', behavior: smooth() });
        f.focus({ preventScroll: true });
      }
    },
    'limits-sample': () => {
      st.limits = sampleLimits();
      persist(['limits']);
      recompute('namuna risk chegaralari');
    },
    'port-add': () => {
      syncPortFromForm();
      st.portfolio.push({ ticker: '', sector: 'Ko‘rsatilmagan', value: '' });
      persist(['portfolio']);
      render({ silent: true });
      const t = byId('f-port') && byId('f-port').elements['t' + (st.portfolio.length - 1)];
      if (t) t.focus();
    },
    'port-del': (el) => {
      syncPortFromForm();
      st.portfolio.splice(+el.dataset.i, 1);
      persist(['portfolio']);
      render({ silent: true });
      const b = byId('f-port') && (byId('f-port').querySelector('[data-act="port-add"]'));
      if (b) b.focus();
    },
    'port-sample': () => {
      st.portfolio = samplePortfolio();
      st.portfolioMeta = { sample: true, source: '', asOf: null };
      persist(['portfolio', 'portfolioMeta']);
      recompute('namuna portfel');
    },
    'port-clear': () => {
      st.portfolio = [];
      st.portfolioMeta = { sample: false, source: '', asOf: null };
      persist(['portfolio', 'portfolioMeta']);
      recompute('portfel tozalandi');
    },
    'audit-copy': () => {
      const list = V.auditFiltered();
      copyText(auditCSV(list), `${list.length} ta yozuv CSV ko‘rinishida nusxalandi.`);
    },
    'audit-save': async () => {
      const list = V.auditFiltered();
      const r = await D.save(`audit-jurnali-${fileStamp()}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), filter: st.ui.audit, count: list.length, entries: list }, null, 2));
      D.toast(...saveMsg(r));
    },
    'audit-clear': async () => {
      if (!(await D.confirm('Shu brauzerda saqlangan butun audit jurnali o‘chiriladi. Davom etasizmi?', 'Ha, tozalash'))) return;
      st.audit = [];
      persist(['audit']);
      render({ silent: true });
      D.toast('Audit jurnali tozalandi.', 'pos');
    },
    'audit-more': () => {
      st.ui.audit.limit += 300;
      render({ silent: true, keepFocus: true });
    },
    'rep-copy': () => {
      const rep = report();
      if (rep) copyText(AIO.report.toMarkdown(rep), 'Hisobot Markdown ko‘rinishida nusxalandi.');
    },
    'rep-save-md': async () => {
      const rep = report();
      if (!rep) return;
      D.toast(...saveMsg(await D.save(`${rep.ticker}-hisobot-${fileStamp(rep.generatedAt)}.md`, AIO.report.toMarkdown(rep))));
    },
    'rep-save-json': async () => {
      const rep = report();
      if (!rep) return;
      D.toast(...saveMsg(await D.save(`${rep.ticker}-hisobot-${fileStamp(rep.generatedAt)}.json`, JSON.stringify(rep, null, 2))));
    },
    'ai-explain': (el) => aiExplain(el.dataset.id, el),
    'img-analyze': (el) => imgAnalyze(el),
    'check-ibkr': async (el) => {
      el.disabled = true;
      st.caps.ibkr = await PV.ibkr.status();
      softRender();
      D.toast(st.caps.ibkr.note, st.caps.ibkr.available ? 'pos' : 'warn');
    },
    'check-server': async (el) => {
      el.disabled = true;
      st.caps.server = await PV.server.status(true);
      await AIO.ai.detect();
      softRender();
      D.toast(st.caps.server.note, st.caps.server.available ? 'pos' : 'warn');
    },
    'settings-reset': () => {
      st.settings = Object.assign({}, DEF_SETTINGS);
      persist(['settings']);
      recompute('standart sozlamalar');
    },
    'clear-local': async () => {
      if (!(await D.confirm('Shu brauzerda saqlangan sozlamalar, kiritilgan ma’lumotlar, portfel, tahlillar tarixi va audit jurnali o‘chiriladi. Davom etasizmi?', 'Ha, tozalash'))) return;
      for (const k of Object.values(KEY)) U.store.remove(k);
      st.settings = Object.assign({}, DEF_SETTINGS);
      st.inputs = U.clone(DEF_INPUTS);
      st.limits = sampleLimits();
      st.portfolio = samplePortfolio();
      st.portfolioMeta = { sample: true, source: '', asOf: null };
      st.history = [];
      st.audit = [];
      render({ silent: true });
      D.toast('Mahalliy ma’lumotlar tozalandi. Joriy tahlil faqat shu oynada qoldi.', 'pos');
    },
  };

  /* ======================= Hodisalar ======================= */
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const sec = t.closest('[data-sec]');
    if (sec) {
      e.preventDefault();
      const el = byId(sec.dataset.sec);
      if (el) {
        el.tabIndex = -1;
        el.scrollIntoView({ behavior: smooth(), block: 'start' });
        el.focus({ preventScroll: true });
      }
      return;
    }
    const act = t.closest('[data-act]');
    if (act) {
      if (act.tagName === 'A') e.preventDefault();
      if (act.disabled) return;
      const fn = ACTS[act.dataset.act];
      if (fn) fn(act, e);
      return;
    }
    const tab = t.closest('[data-tab]');
    if (tab && drawer.contains(tab)) {
      selectTab(tab.dataset.tab);
      return;
    }
    const ag = t.closest('[data-agent]');
    if (ag) {
      openDrawer(ag.dataset.agent, ag);
      return;
    }
    if (t === scrim) closeDrawer();
  });

  document.addEventListener('submit', (e) => {
    const f = e.target;
    e.preventDefault();
    if (f.id === 'f-analysis') submitAnalysis(f);
    else if (f.id === 'f-limits') submitLimits(f);
    else if (f.id === 'f-port') submitPort(f);
    else if (f.id === 'f-settings') submitSettings(f);
    else if (f.id === 'f-ask') aiAsk(f);
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.id === 'csvFile') return void readCsvFile(t.files && t.files[0]);
    if (t.name === 'provider' && t.form && t.form.id === 'f-analysis') return syncProviderSections();
    if (t.id === 'tts-mode' || t.id === 'tts-voice') {
      if (t.id === 'tts-mode') st.ui.tts.mode = t.value === 'full' ? 'full' : 'short';
      else {
        st.ui.tts.voice = t.value;
        try {
          root.localStorage && root.localStorage.setItem('aio.voice.v2', t.value);
        } catch (e) {
          /* ixtiyoriy */
        }
        if (t.value !== 'claude' && tts && st.ui.tts.state !== 'idle') tts.stop().catch(() => {});
      }
      if (st.ui.tts.el.phase !== 'gen') st.ui.tts.el = { phase: 'idle' };
      st.ui.tts.status = '';
      return ttsBarRefresh();
    }
    if (t.id === 'tts-rate') {
      st.ui.tts.rate = +t.value || 1;
      if (tts) tts.setRate?.(st.ui.tts.rate).catch(() => {});
      return;
    }
    if (t.form && t.form.id === 'f-audit') {
      if (t.name !== 'q') auditFilter(t.form);
      return;
    }
    const ui = st.ui.chart;
    if (t.name === 'crange') ui.range = t.value;
    else if (t.name === 'ctype') ui.type = t.value;
    else if (t.dataset && t.dataset.chart) ui[t.dataset.chart] = !!t.checked;
    else if (t.id === 'cpat') ui.pattern = t.value === '' ? null : +t.value;
    else return;
    render({ silent: true, keepFocus: true });
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.form && t.form.id === 'f-audit' && t.name === 'q') auditFilterSoon();
    if (t.id === 'csvText' && st.inputs.manual.csvName) {
      st.inputs.manual.csvName = '';
      const info = byId('csv-info');
      if (info) info.textContent = '';
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !drawer.hidden && !$('.modal')) {
      e.preventDefault();
      closeDrawer();
    }
  });

  root.addEventListener('hashchange', () => {
    closeDrawer();
    render();
  });

  /* ======================= Ishga tushirish ======================= */
  async function detectCaps() {
    const [ib, sv, dl] = await Promise.all([PV.ibkr.status().catch(() => ({ available: false, note: 'Tekshirib bo‘lmadi' })), PV.server.status().catch(() => ({ available: false, note: 'Tekshirib bo‘lmadi' })), PV.cap('downloads')]);
    st.caps.ibkr = ib;
    st.caps.server = sv;
    st.caps.downloads = !!dl;
    try {
      await AIO.ai.detect();
    } catch (e) {
      /* Claude mavjud emas */
    }
    st.caps.sample = AIO.ai.mode === 'sample';
    await initTts();
    st.caps.el = await AIO.voice.status().catch(() => ({ available: false }));
    {
      // Saqlangan ovoz tanlovini mavjud imkoniyatlarga moslash
      const t = st.ui.tts;
      const elOk = !!st.caps.el.available;
      const known = AIO.voice.VOICES.some((v) => v.id === t.voice);
      if (t.voice === 'claude' && !st.caps.tts && elOk) t.voice = AIO.voice.VOICES[0].id;
      else if (t.voice !== 'claude' && (!known || !elOk)) t.voice = elOk ? AIO.voice.VOICES[0].id : 'claude';
    }
    softRender();
    // Oxirgi marta IBKR bilan tahlil qilingan bo‘lsa, simulyatsiyadan keyin o‘sha so‘rov IBKR’dan qayta olinadi.
    if (ib.available && ibkrResume && !st.running) {
      const want = ibkrResume;
      ibkrResume = null;
      const run = await startRun(want, { silent: true, animate: false, boot: true });
      if (!run) D.toast(`IBKR’dan ${want.ticker} ma’lumotini olib bo‘lmadi — SIMULYATSIYA ko‘rsatilmoqda. Aksiya tahlili sahifasidan qayta urinib ko‘ring.`, 'warn');
    } else if (ibkrResume && !ib.available) {
      D.toast('Oxirgi tahlil IBKR bilan edi, lekin connector hozir mavjud emas — SIMULYATSIYA ko‘rsatilmoqda.', 'warn');
      ibkrResume = null;
    }
  }
  let ibkrResume = null;

  /* ======================= IBKR hisobi (faqat o‘qish) ======================= */
  async function acctLoad() {
    const ac = st.account;
    if (ac.loading) return;
    ac.loading = true;
    ac.error = null;
    softRender();
    const log = [];
    try {
      ac.data = await AIO.account.load((action, detail) => log.push({ t: Date.now(), action, detail }));
      D.toast(`IBKR hisobi yuklandi: ${ac.data.totals.count} ta pozitsiya.`, 'pos');
    } catch (e) {
      ac.error = 'IBKR hisobini o‘qib bo‘lmadi: ' + PV.mcpMessage(e) + (ac.data ? ' Oldingi holat ko‘rsatilmoqda.' : '');
    } finally {
      ac.loading = false;
      softRender();
    }
  }

  /* ======================= Ovozli o‘qish (Claude tts) ======================= */
  // Faqat foydalanuvchi bosganda o‘qiladi; brauzerning o‘z ovoziga o‘tilmaydi (foydalanuvchi o‘chirgan bo‘lsa, uni chetlab o‘tmaslik uchun).
  let tts = null;
  let ttsLines = [];
  let ttsLang = null;
  let voicePref = null;
  try {
    voicePref = root.localStorage && root.localStorage.getItem('aio.voice.v2');
  } catch (e) {
    voicePref = null;
  }
  // voice: ElevenLabs ovoz id si (o‘zbekcha, aksentsiz) yoki 'claude' (bepul, chet el aksenti bilan)
  st.ui.tts = { state: 'idle', mode: 'short', rate: 1, status: '', voice: voicePref || AIO.voice.VOICES[0].id, el: { phase: 'idle' } };
  const ttsSetStatus = (msg) => {
    st.ui.tts.status = msg;
    const el = byId('tts-status');
    if (el) el.textContent = msg;
  };
  const ttsSync = () => {
    const t = st.ui.tts;
    const on = t.state !== 'idle';
    const ctl = $('.ttsbar .ttsctl');
    if (ctl) ctl.hidden = !on;
    const pb = $('[data-act="tts-pause"]');
    if (pb) pb.innerHTML = t.state === 'paused' ? D.ICON.play + 'Davom ettirish' : D.ICON.pause + 'Pauza';
    const play = $('[data-act="tts-play"]');
    if (play) play.disabled = t.state === 'starting';
  };
  const ttsHide = (msg) => {
    st.caps.tts = false;
    tts = null;
    softRender();
    D.toast(msg, 'warn');
  };
  const TTS_END = {
    completed: 'O‘qish tugadi.',
    stopped: 'To‘xtatildi.',
    viewer_stopped: 'To‘xtatildi.',
    replaced: '',
    interrupted: 'Boshqa ovozli amal tufayli to‘xtadi. Qayta bosing.',
    hidden: 'Sahifa yashirilgani uchun to‘xtadi.',
    time_limit: 'Pauza juda uzoq davom etgani uchun o‘qish tugadi.',
    rate_limited: 'Hozircha o‘qish limiti tugadi — birozdan keyin urinib ko‘ring.',
    upstream_error: 'Ovoz xizmatida xato — o‘qish yarim yo‘lda to‘xtagan bo‘lishi mumkin.',
  };
  async function initTts() {
    tts = await PV.cap('tts');
    st.caps.tts = !!tts;
    if (!tts) return;
    try {
      const langs = tts.languages ? await tts.languages().catch(() => undefined) : undefined;
      ttsLang = langs && langs.includes('uz') ? 'uz' : null;
    } catch (e) {
      ttsLang = null;
    }
    tts.onState(({ state, reason }) => {
      st.ui.tts.state = state;
      if (state === 'starting') ttsSetStatus('Tayyorlanmoqda…');
      if (state === 'paused') ttsSetStatus('Pauza.');
      if (state === 'idle' && reason) {
        if (reason === 'not_granted' || reason === 'unavailable') return ttsHide('Ovozli o‘qish bu ko‘rinishda o‘chirilgan yoki mavjud emas. Matn “Yakuniy hisobot” sahifasida.');
        if (TTS_END[reason] !== '') ttsSetStatus(TTS_END[reason] || TTS_END.upstream_error);
      }
      ttsSync();
    });
    tts.onLine(({ line }) => {
      const l = ttsLines[line];
      if (l) ttsSetStatus(`O‘qilmoqda: ${l.label}${ttsLang ? '' : ' · O‘zbek tili ovozi bo‘lmasa, talaffuz noaniq bo‘lishi mumkin'}`);
    });
    tts.setRate?.(st.ui.tts.rate).catch(() => {});
  }
  const ttsBarRefresh = () => {
    const el = $('.ttsbar');
    if (el) swap(el, V.ttsBar());
  };
  const useClaudeVoice = () => st.ui.tts.voice === 'claude';
  const elKey = () => (st.run ? `${st.run.id}|${st.ui.tts.voice}|${st.ui.tts.mode}` : '');
  const EL_CACHE = 'aio.voice.parts';
  const elLoadCache = () => {
    try {
      const c = JSON.parse((root.localStorage && root.localStorage.getItem(EL_CACHE)) || 'null');
      if (c && c.key === elKey() && c.parts.every((x) => !x.expiresAt || x.expiresAt > Date.now() + 60000)) return c.parts;
    } catch (e) {
      /* kesh yo‘q */
    }
    return null;
  };
  const elSaveCache = (parts) => {
    try {
      root.localStorage && root.localStorage.setItem(EL_CACHE, JSON.stringify({ key: elKey(), parts }));
    } catch (e) {
      /* saqlanmasa ham ishlayveradi */
    }
  };
  let elCancel = false;
  const elError = (e) => (e && e.message) || (e && e.code === 'capability_disabled' ? 'Connector bu ko‘rinishda mavjud emas.' : PV.mcpMessage ? PV.mcpMessage(e) : 'ElevenLabs bilan bog‘lanib bo‘lmadi.');
  /** 1-qadam: narxni hisoblash va tasdiq so‘rash (kredit sarflanmaydi). */
  async function elPrepare() {
    const t = st.ui.tts;
    const cached = elLoadCache();
    if (cached) {
      t.el = { phase: 'ready', parts: cached, key: elKey() };
      t.status = 'Avval tayyorlangan ovoz — qayta kredit sarflanmaydi.';
      return ttsBarRefresh();
    }
    const rep = AIO.report.build(st.run);
    const chunks = AIO.voice.chunkLines(AIO.report.toSpeech(rep, t.mode));
    t.el = { phase: 'estimating', chunks, key: elKey() };
    t.status = 'Narx hisoblanmoqda (kredit sarflanmaydi)…';
    ttsBarRefresh();
    try {
      const est = await AIO.voice.estimate(chunks, t.voice);
      if (t.el.key !== elKey()) return;
      t.el = { phase: 'confirm', chunks, est, key: elKey() };
      t.status = '';
    } catch (e) {
      t.el = { phase: 'idle' };
      t.status = 'Narxni olib bo‘lmadi: ' + elError(e);
    }
    ttsBarRefresh();
  }
  /** 2-qadam: foydalanuvchi tasdiqlagandan keyin ovoz yaratish. */
  async function elGenerate() {
    const t = st.ui.tts;
    if (t.el.phase !== 'confirm') return;
    const { chunks, est, key } = t.el;
    elCancel = false;
    t.el = { phase: 'gen', chunks, est, key, part: 1, of: chunks.length };
    t.status = `Ovoz tayyorlanmoqda: 1/${chunks.length} qism… (har qism ~10–60 soniya)`;
    ttsBarRefresh();
    try {
      const r = await AIO.voice.generate(chunks, t.voice, {
        flowId: est.flowId,
        isCancelled: () => elCancel,
        onProgress: ({ part, of, phase }) => {
          if (phase === 'start') ttsSetStatus(`Ovoz tayyorlanmoqda: ${part}/${of} qism… (har qism ~10–60 soniya)`);
        },
      });
      if (t.el.key !== key) return;
      t.el = { phase: 'ready', parts: r.parts, key };
      t.status = 'Tayyor. Havola yangi oynada ochiladi.';
      elSaveCache(r.parts);
    } catch (e) {
      t.el = { phase: 'idle' };
      t.status = e && e.code === 'cancelled' ? 'Bekor qilindi. Tayyorlanib bo‘lgan qism uchun kredit yechilgan bo‘lishi mumkin.' : 'Ovoz tayyorlanmadi: ' + elError(e);
    }
    ttsBarRefresh();
  }

  async function ttsPlay() {
    if (!st.run) return;
    if (!useClaudeVoice()) return elPrepare();
    if (!tts) return;
    const rep = AIO.report.build(st.run);
    ttsLines = AIO.report.toSpeech(rep, st.ui.tts.mode);
    const lines = ttsLines.map((l, i) => (ttsLang ? { text: l.text, id: String(i), language: ttsLang } : { text: l.text, id: String(i) }));
    try {
      await tts.speak(lines, { rate: st.ui.tts.rate });
    } catch (e) {
      const code = e && e.code;
      if (code === 'stopped') return;
      if (code === 'not_granted' || code === 'unavailable') return ttsHide('Ovozli o‘qish bu ko‘rinishda o‘chirilgan yoki mavjud emas. Matn “Yakuniy hisobot” sahifasida.');
      ttsSetStatus(
        code === 'no_gesture' ? 'Tugmani yana bir marta bosing.' : code === 'busy' ? 'Claude hozir mikrofon yoki savol bilan band — biroz kuting.' : code === 'rate_limited' ? TTS_END.rate_limited : code === 'invalid_argument' ? 'Hisobot matnini o‘qishga tayyorlab bo‘lmadi.' : TTS_END.upstream_error
      );
    }
  }

  function boot() {
    buildNav();
    render({ silent: true }); // yuklanishda fokus ko‘chirilmaydi: Claude ko‘rinishi foydalanuvchi harakatisiz fokusni taqiqlaydi
    // Oxirgi so‘rovni (simulyatsiya yoki CSV) jim tarzda qayta hisoblaymiz; connector va server faqat bosilganda.
    const inp = st.inputs;
    if (inp.provider === 'ibkr' && inp.ticker && inp.ticker !== 'DEMO') ibkrResume = U.clone(inp);
    const canAuto = inp.provider === 'simulation' || (inp.provider === 'manual' && inp.manual.csvText && inp.manual.sourceName);
    const first = canAuto ? inp : Object.assign(U.clone(DEF_INPUTS), { manual: inp.manual });
    const bootRun = startRun(first, { silent: true, animate: false, boot: true }).then((run) => {
      if (!run && first.provider !== 'simulation') return startRun(U.clone(DEF_INPUTS), { silent: true, animate: false, boot: true });
      return run;
    });
    // Imkoniyatlar aniqlanishi va (kerak bo‘lsa) IBKR qayta yuklash simulyatsiya tugagach boshlanadi: bir vaqtda ikki tahlil bo‘lmaydi.
    bootRun.catch(() => null).then(detectCaps);
  }
  boot();
})(typeof window !== 'undefined' ? window : globalThis);

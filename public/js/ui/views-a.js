/* Sahifalar: Boshqaruv markazi, AI ofis, Aksiya tahlili (forma), Sozlamalar va manbalar. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const A = AIO.agents;
  const D = AIO.dom;
  const E = U.esc;
  const I = D.ICON;
  const V = (AIO.views = AIO.views || {});
  const S = () => AIO.state;

  V.MARKETS = [
    ['NASDAQ', 'NASDAQ (AQSh)', 'USD'],
    ['NYSE', 'NYSE (AQSh)', 'USD'],
    ['AMEX', 'NYSE American (AQSh)', 'USD'],
    ['LSE', 'London (LSE)', 'GBP'],
    ['XETRA', 'Frankfurt (XETRA)', 'EUR'],
    ['TSE', 'Tokio (TSE)', 'JPY'],
    ['HKEX', 'Gonkong (HKEX)', 'HKD'],
    ['UZSE', 'Toshkent RFB (UZSE)', 'UZS'],
    ['OTHER', 'Boshqa bozor', 'USD'],
  ];
  V.CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'HKD', 'UZS', 'RUB', 'KZT'];
  V.SECTORS = ['Texnologiya', 'Moliya', 'Sog‘liqni saqlash', 'Energetika', 'Iste’mol tovarlari', 'Sanoat', 'Kommunikatsiya', 'Kommunal xizmatlar', 'Ko‘chmas mulk', 'Xomashyo', 'Keng bozor (ETF)', 'Ko‘rsatilmagan'];
  V.SCENARIOS = [
    ['full', 'To‘liq ma’lumot', 'Barcha manbalar mavjud (sintetik)'],
    ['stale', 'Eskirgan ma’lumot', 'Oxirgi bar 9 ish kuni oldin, fundamental ~140 kun eski'],
    ['missing', 'Yetishmayotgan ma’lumot', 'Qisqa tarix; benchmark, fundamental, makro, yangilik yo‘q'],
    ['conflict', 'Ziddiyatli manbalar', 'Ikkinchi narx manbasi va kotirovka ~3% farq qiladi'],
  ];
  V.ROUTES = [
    ['markaz', 'Boshqaruv markazi', 'Command Center'],
    ['ofis', 'AI ofis', 'AI Office Floor'],
    ['tahlil', 'Aksiya tahlili', 'Stock Analysis'],
    ['grafik', 'Grafik va patternlar', 'Charts & Patterns'],
    ['risk', 'Risk stoli', 'Risk Desk'],
    ['portfel', 'Portfel', 'Portfolio View'],
    ['audit', 'Audit jurnali', 'Audit Trail'],
    ['sozlamalar', 'Sozlamalar va manbalar', 'Settings & Data Sources'],
    ['hisobot', 'Yakuniy hisobot', 'Report'],
  ];

  const name = (id) => A.byId[id].name;
  V.metaLine = (run) => {
    const ds = run.ds;
    return `<p class="meta">${ds.simulated ? D.tape() : ''}<span>Narx holati (as of): <b>${E(U.fmtDate(U.last(ds.bars).t))}</b></span><span>Tahlil vaqti: <b>${E(U.fmtDateTime(run.finishedAt))}</b></span><span>Manba: <b>${E(run.providerName)}</b></span><span>Ufq: <b>${E((A.HORIZON[run.req.horizon] || {}).label || '')}</b></span></p>`;
  };
  V.noRun = (title) =>
    `<div class="wrap"><div class="vh"><div><h1>${E(title)}</h1></div></div>${D.empty('Hali tahlil yo‘q', S().running ? 'Agentlar ishlamoqda — natija bir necha soniyada chiqadi.' : 'Aksiya tahlili sahifasida ticker va parametrlarni kiriting.', '<a class="btn primary" href="#tahlil">Tahlilni boshlash</a>')}</div>`;
  V.agentStatus = (id) => {
    const st = S().statuses[id];
    const r = S().run && S().run.res[id];
    return st || (r ? r.status : 'waiting');
  };
  const liveResult = (id) => (S().running ? S().live[id] : S().run && S().run.res[id]);

  /* ---------- Ish stoli (desk) va mini ro‘yxat ---------- */
  V.deskHTML = (id) => {
    const m = A.byId[id];
    const st = V.agentStatus(id);
    const r = liveResult(id);
    const show = r && st !== 'running' && st !== 'waiting';
    return `<button class="desk s-${E(st)}" data-agent="${id}" data-desk="${id}" aria-label="${E(m.name)}: ${E((A.STATUS[st] || {}).label || st)}. Batafsil ochish">
<span class="lamp">${D.statusBadge(st)}</span><span class="nm">${E(m.name)}</span><span class="uz">${E(m.uz)}</span>
<span class="out">${E(show ? r.headline : m.role)}</span>
<span class="ft">${show && id !== 'validator' && id !== 'redteam' && id !== 'lead' ? D.stanceChip(r.stance) : ''}${show ? D.confMeter(r.confidence, true) : ''}</span></button>`;
  };
  V.miniHTML = (id) => {
    const st = V.agentStatus(id);
    const r = liveResult(id);
    const show = r && st !== 'running' && st !== 'waiting';
    return `<button data-agent="${id}" data-mini="${id}"><span class="n">${E(A.byId[id].uz)}</span><span class="r">${D.statusBadge(st)}</span><span class="small muted">${E(show ? r.headline : A.byId[id].name)}</span><span class="r">${show && A.VOTERS.includes(id) ? D.stanceChip(r.stance) : ''}</span></button>`;
  };
  V.progress = () => {
    const c = { done: 0, needs_data: 0, error: 0, running: 0 };
    for (const id of A.list) c[V.agentStatus(id)] = (c[V.agentStatus(id)] || 0) + 1;
    return `${c.done}/10 tugadi${c.needs_data ? ` · ${c.needs_data} ta ma’lumot so‘radi` : ''}${c.error ? ` · ${c.error} ta xato` : ''}${c.running ? ` · ${c.running} ta ishlamoqda` : ''}`;
  };

  /* ======================= Boshqaruv markazi ======================= */
  /** Ovozli o‘qish paneli: o‘zbekcha ElevenLabs ovozi (connector orqali) yoki Claude ovozi. Holat app.js dagi st.ui.tts da. */
  V.ttsBar = () => {
    const st = S();
    const t = st.ui.tts || {};
    const elOk = !!(st.caps.el && st.caps.el.available);
    const claudeOk = !!st.caps.tts;
    const voice = t.voice || 'claude';
    const isClaude = voice === 'claude';
    const on = isClaude && t.state && t.state !== 'idle';
    const opt = (v, l, cur) => `<option value="${E(v)}"${String(cur) === String(v) ? ' selected' : ''}>${E(l)}</option>`;
    const VO = AIO.voice;
    const voices =
      (elOk ? `<optgroup label="O‘zbekcha, aksentsiz (ElevenLabs, kredit sarflanadi)">${VO.VOICES.map((v) => opt(v.id, `${v.name} — ${v.note}`, voice)).join('')}</optgroup>` : '') +
      (claudeOk ? `<optgroup label="Claude ovozi (bepul, chet el aksenti bilan)">${opt('claude', 'Claude ovozi', voice)}</optgroup>` : '');
    const el = t.el || { phase: 'idle' };
    const fmtDur = (s) => (U.isNum(s) && s > 0 ? ` · ${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');
    let elHTML = '';
    if (!isClaude) {
      if (el.phase === 'confirm')
        elHTML = `<div class="ttsconfirm"><p><strong>Narx: ${E(U.fmtNum(el.est.credits, 0))} kredit</strong>${el.est.usd ? ` (~$${E(el.est.usd.toFixed(2))})` : ''} · ${E(U.fmtNum(el.est.chars, 0))} belgi · ${el.chunks.length} qism. Kredit ElevenLabs hisobingizdan yechiladi.</p><div class="row"><button class="btn primary sm" data-act="el-confirm">${I.play}Tasdiqlash va tayyorlash</button><button class="btn sm" data-act="el-cancel">Bekor qilish</button></div></div>`;
      else if (el.phase === 'gen') elHTML = `<div class="row"><button class="btn sm" data-act="el-cancel">${I.stop}To‘xtatish</button></div>`;
      else if (el.phase === 'ready')
        elHTML = `<ul class="ttsparts">${el.parts
          .filter((p) => /^https:\/\//.test(p.url))
          .map((p) => `<li><a class="btn sm" href="${E(p.url)}" target="_blank" rel="noopener noreferrer">${I.play}${el.parts.length > 1 ? `${p.part}-qism` : 'Tinglash'}</a> <span class="small">${E((p.labels || []).join(', '))}${fmtDur(p.duration)}</span></li>`)
          .join('')}</ul><p class="small muted">Audio yangi oynada ochiladi: Claude artefakti xavfsizlik sababli tashqi audioni sahifa ichida o‘ynatmaydi. Havola bir necha soat amal qiladi.</p>`;
    }
    const busy = el.phase === 'estimating' || el.phase === 'gen';
    return `<div class="ttsbar" role="group" aria-label="Hisobotni ovozli o‘qish">
<div class="field"><label for="tts-voice">Ovoz</label><select id="tts-voice"${busy ? ' disabled' : ''}>${voices}</select></div>
<div class="field"><label for="tts-mode">Nima o‘qilsin</label><select id="tts-mode"${busy ? ' disabled' : ''}>${opt('short', 'Qisqa xulosa (~3 daqiqa)', t.mode || 'short')}${opt('full', 'To‘liq hisobot, 10 bo‘lim (~20 daqiqa)', t.mode || 'short')}</select></div>
${isClaude ? `<div class="field"><label for="tts-rate">Tezlik</label><select id="tts-rate">${[0.8, 1, 1.2, 1.4].map((r) => opt(r, r === 1 ? 'Oddiy' : r + '×', t.rate || 1)).join('')}</select></div>` : ''}
<div class="row ttsctl"${on ? '' : ' hidden'}><button class="btn sm" data-act="tts-pause">${t.state === 'paused' ? I.play + 'Davom ettirish' : I.pause + 'Pauza'}</button><button class="btn sm" data-act="tts-stop">${I.stop}To‘xtatish</button></div>
${elHTML}
<p class="small muted" id="tts-status" aria-live="polite">${E(t.status || (isClaude ? 'Claude ovozi o‘zbekchani chet el aksenti bilan o‘qiydi. To‘xtatish: Esc.' + (elOk ? '' : ' Aksentsiz o‘zbekcha ovoz uchun claude.ai’da “Elevenlabs MCP” connectorini ulang.') : '“Hisobotni tinglash” bosilganda avval narx ko‘rsatiladi; tasdiqlamaguningizcha kredit sarflanmaydi.'))}</p>
</div>`;
  };

  V.markaz = {
    html() {
      const run = S().run;
      if (!run) return V.noRun('Boshqaruv markazi');
      const ds = run.ds;
      const res = run.res;
      const inst = ds.instrument;
      const bars = ds.bars;
      const n = bars.length;
      const last = bars[n - 1];
      const ch1 = n > 22 ? last.c / bars[n - 22].c - 1 : NaN;
      const le = res.lead;
      const ri = res.risk;
      const va = res.validator;
      const ma = res.macro;
      const rt = res.redteam;
      const kp = (label, v, d) => `<div class="kpi"><dt>${E(label)}</dt><dd><span class="v">${v}</span><span class="d">${d}</span></dd></div>`;
      const risks = [];
      const seen = new Set();
      const addRisk = (text, chip) => {
        if (seen.has(text)) return;
        seen.add(text);
        risks.push(`<li>${chip}<span>${E(text)}</span></li>`);
      };
      if (ri && ri.status === 'done') for (const b of ri.data.breaches) addRisk(b, D.tone('neg', 'Chegara buzilishi'));
      if (rt && rt.status === 'done') for (const p of rt.data.points.slice(0, 5)) addRisk(p.counter, D.sevChip(p.severity));
      const hist = S().history.slice(0, 6);
      return `<div class="wrap">
<div class="vh"><div><h1>${E(inst.ticker)}: ${E(le ? le.data.label : 'tahlil')}</h1>${V.metaLine(run)}</div>
<div class="actions">${S().caps.tts || (S().caps.el && S().caps.el.available) ? `<button class="btn" data-act="tts-play" aria-describedby="tts-status">${I.speaker}Hisobotni tinglash</button>` : ''}<a class="btn primary" href="#hisobot">${I.arrow}Yakuniy hisobot</a><a class="btn" href="#tahlil">Yangi tahlil</a></div></div>
${S().caps.tts || (S().caps.el && S().caps.el.available) ? V.ttsBar() : ''}
${ds.simulated && S().caps.ibkr && S().caps.ibkr.available ? `<div class="note" style="margin-bottom:14px">${I.info || ''}<p><strong>IBKR ulangan.</strong> Bu sahifadagi natijalar SIMULYATSIYA. Real narxlar (IBKR, faqat o‘qish) bilan tahlil qilish uchun tickerni kiriting. <a class="btn sm" href="#tahlil" data-act="use-ibkr">IBKR bilan tahlil</a></p></div>` : ''}
<dl class="kpis">
${kp('Oxirgi yopilish', `${E(U.fmtNum(last.c))} <small>${E(inst.currency)}</small>`, `${E(U.fmtDate(last.t))} · 1 oy ${E(U.fmtPct(ch1, 1, true))}`)}
${kp('Konsensus (−1…+1)', E(le ? U.fmtSigned(le.data.score, 2) : '—'), le ? `Kelishuv ${E(U.fmtPct(le.data.agreement, 0))} · ${le.data.voters.length} agent` : '')}
${kp('Ishonch darajasi', le ? D.confMeter(le.confidence, true) : '—', va ? `Ma’lumot chegarasi: ${E(U.confLabel(va.data.cap).toLowerCase())}` : '')}
${kp('Risk darajasi', E(ri && ri.status === 'done' ? ri.data.level : '—'), ri && ri.status === 'done' ? `Volatillik ${E(U.fmtPct(ri.data.M.vol20, 1))} · VaR95 ${E(U.fmtPct(ri.data.M.var95, 1))}` : 'Hisoblanmadi')}
${kp('Ma’lumot sifati', va ? `${va.data.score}<small>/100</small>` : '—', va ? E(va.data.reliabilityLabel) : '')}
</dl>
<div class="g-main">
<section class="panel"><div class="ph"><h2>Narx, trend va asosiy darajalar</h2><p class="sub">${E(res.technical ? res.technical.headline : '')}</p></div>
${V.legend(true)}
<div class="fig h-lg" id="fig-cc" tabindex="0" aria-label="Narx grafigi: so‘nggi 6 oy. Chap/o‘ng strelkalar bilan kunlarni ko‘ring."></div>
<p class="small muted" style="margin-top:8px">Kunlik shamlar: bo‘sh sham — o‘sish kuni, to‘ldirilgan — pasayish kuni (tor ekranda — yopilish chizig‘i). Uzuq chiziqlar — eng yaqin support/resistance. <a href="#grafik">Batafsil grafik va patternlar</a></p>
${le && le.status === 'done' ? `<hr class="sep"><h3>Bosh tahlilchi xulosasi</h3><p>${E(le.summary)}</p>${le.data.changers.length ? `<h4>Xulosani o‘zgartirishi mumkin bo‘lgan shartlar</h4>${D.list(le.data.changers.slice(0, 4))}` : ''}<p><a class="btn ghost sm" href="#hisobot">10 bo‘limli to‘liq hisobot</a> <button class="btn ghost sm" data-agent="lead">Kelishuv va kelishmovchiliklar</button></p>` : ''}</section>
<section class="panel"><div class="ph"><h2>Ofis holati</h2><p class="sub" id="cc-progress">${E(V.progress())}</p></div>
<div class="mini">${A.list.map(V.miniHTML).join('')}</div>
<p style="margin-top:12px"><a class="btn ghost sm" href="#ofis">AI ofisni ochish</a></p></section>
</div>
<div class="g3">
<section class="panel"><h2>Bozor holati</h2><p class="sub">${E(ma ? ma.headline : '')}</p>${ma && ma.status === 'done' ? D.findings(ma.findings.slice(0, 4)) : D.empty('Ma’lumot kerak', ma ? ma.summary : 'Makro agent ishlamadi')}</section>
<section class="panel"><h2>Asosiy risklar</h2><p class="sub">Red Team va Risk menejeri</p>${risks.length ? `<ul class="risklist">${risks.join('')}</ul>` : '<p class="muted">Jiddiy e’tiroz qayd etilmadi.</p>'}<a class="btn ghost sm" href="#risk">Risk stoli</a></section>
<section class="panel"><h2>Oxirgi tahlillar</h2><p class="sub">Shu brauzerda saqlanadi (eng ko‘pi 20 ta)</p><div class="hist">${hist.length ? hist.map((h, i) => `<button data-act="hist-load" data-i="${i}"><b>${E(h.ticker)}</b> · ${E(h.market)} ${h.simulated ? D.tape() : ''}<br><span class="small">${E(h.label)} · ishonch ${E(U.confLabel(h.conf).toLowerCase())}</span><br><span class="small muted">${E(U.fmtDateTime(h.t))} · ${E(h.provider)}</span></button>`).join('') : '<p class="muted">Hozircha bo‘sh.</p>'}</div></section>
</div></div>`;
    },
    mount() {
      const run = S().run;
      if (!run) return;
      const T = run.res.technical;
      const bars = run.ds.bars;
      const n = bars.length;
      const pat = T && T.status === 'done' ? T.data.patterns.find((p) => p.status !== 'invalidated' && p.endI >= n - 126) : null;
      AIO.charts.price(D.$('#fig-cc'), { bars, ind: S().ind, from: Math.max(0, n - 126), to: n - 1, type: 'candle', maxLevels: 1, show: { sma50: true, sma200: true, levels: true, volume: true }, levels: T && T.status === 'done' ? T.data.levels : null, pattern: pat, simulated: run.ds.simulated, label: `${run.ds.instrument.ticker} narx grafigi, so‘nggi 6 oy` });
    },
  };

  V.legend = (withPattern) =>
    `<ul class="legend" aria-label="Grafik belgilari"><li class="lg-c"><span class="sw sw-up"></span>O‘sish kuni</li><li class="lg-c"><span class="sw sw-dn"></span>Pasayish kuni</li><li class="lg-l"><span class="sw sw-l" style="border-color:var(--ink)"></span>Kunlik yopilish (shamlar sig‘magani uchun chiziq)</li><li><span class="sw sw-l" style="border-color:var(--c-sma50)"></span>SMA50</li><li><span class="sw sw-l" style="border-color:var(--c-sma200)"></span>SMA200</li><li><span class="sw sw-d" style="border-color:var(--c-up)"></span>Support</li><li><span class="sw sw-d" style="border-color:var(--c-dn)"></span>Resistance</li>${withPattern ? '<li><span class="sw sw-l" style="border-color:var(--accent)"></span>Pattern</li>' : ''}</ul>`;

  /* ======================= AI ofis ======================= */
  V.ofis = {
    html() {
      const run = S().run;
      const ds = S().running ? S().liveDs : run && run.ds;
      const feed = ds
        ? ds.sources.map((s) => `<div><span><b>${E(s.label)}</b> · ${E(s.provider)}</span><span>${E(AIO.report.KIND[s.kind] || s.kind)} · as of ${E(U.fmtDate(s.asOf))}</span></div>`).join('') + (ds.notes && ds.notes.length ? `<p class="small muted" style="margin:6px 0 0">${E(ds.notes.length)} ta izoh audit jurnalida.</p>` : '')
        : `<p class="muted">${S().running ? 'Ma’lumot yuklanmoqda…' : 'Tahlil boshlanmagan.'}</p>`;
      const desk = (ids) => ids.map(V.deskHTML).join('');
      return `<div class="wrap">
<div class="vh"><div><h1>AI ofis: 10 agentning ish joyi</h1><p class="meta">${ds && ds.simulated ? D.tape() : ''}<span id="of-progress">${E(V.progress())}</span>${ds ? `<span>${E(ds.instrument.ticker)} · ${E(ds.request.market)}</span>` : ''}</p></div>
<div class="actions"><button class="btn primary" data-act="rerun" ${S().running ? 'disabled' : ''}>${I.refresh}Qayta ishga tushirish</button><a class="btn" href="#hisobot">Hisobot</a></div></div>
<ul class="legend" aria-label="Holat belgilari">${['waiting', 'running', 'needs_data', 'done', 'error'].map((s) => `<li>${D.statusBadge(s)}</li>`).join('')}</ul>
<div class="floor" aria-label="Ofis rejasi">
<section class="room room-entry" aria-label="Qabul"><h3><b>Qabul</b> · ma’lumot nazorati</h3>${desk(['validator'])}</section>
<section class="room room-feed" aria-label="Kiruvchi ma’lumotlar"><h3><b>Kiruvchi ma’lumotlar</b> · manba va sana</h3><div class="feed">${feed}</div></section>
<section class="room room-hall" aria-label="Tahlil zali"><h3><b>Tahlil zali</b> · parallel ishlaydi</h3>${desk(['macro', 'fundamental', 'technical', 'quant', 'news'])}</section>
<section class="room room-risk" aria-label="Risk bo‘limi"><h3><b>Risk bo‘limi</b></h3>${desk(['risk', 'portfolio'])}</section>
<section class="room room-red" aria-label="Red Team"><h3><b>Red Team</b> xonasi</h3>${desk(['redteam'])}</section>
<section class="room room-lead" aria-label="Bosh tahlilchi"><h3><b>Bosh tahlilchi</b> kabineti</h3>${desk(['lead'])}</section>
</div>
<p class="flow">Ish tartibi: Data Validator → Makro, Fundamental, Texnik, Yangiliklar (parallel) → Kvant va Risk → Portfel → Red Team → Bosh tahlilchi. Har bir stolni bosing: tahlil, dalillar, manbalar, noaniqliklar va boshqa agentlardan farqli xulosalar ochiladi.</p>
</div>`;
    },
  };

  /* ======================= Aksiya tahlili (forma) ======================= */
  const opt = (v, label, sel) => `<option value="${E(v)}"${sel ? ' selected' : ''}>${E(label)}</option>`;
  const seg = (nm, list, cur) => `<div class="seg" role="radiogroup">${list.map(([v, l]) => `<label><input type="radio" name="${nm}" value="${E(v)}"${v === cur ? ' checked' : ''}>${E(l)}</label>`).join('')}</div>`;
  const inp = (id, label, val, attrs = '', hint = '') => `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" value="${E(val === undefined || val === null ? '' : val)}" ${attrs}>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
  const numIn = (id, label, val, hint, step = 'any') => inp(id, label, val, `type="number" inputmode="decimal" step="${step}"`, hint);
  V.tahlil = {
    html() {
      const st = S();
      const f0 = st.inputs;
      const ibOk = !!(st.caps.ibkr && st.caps.ibkr.available);
      // IBKR ulangan va foydalanuvchi hali real manba tanlamagan bo‘lsa, formada IBKR taklif qilinadi (ticker bo‘sh — o‘zingiz kiritasiz).
      const suggest = ibOk && f0.provider === 'simulation' && f0.ticker === 'DEMO' && !st.ui.keepSim;
      const f = suggest ? Object.assign({}, f0, { provider: 'ibkr', ticker: '', benchmark: f0.benchmark === 'BENCH' ? 'SPY' : f0.benchmark }) : f0;
      const mi = f.manual || {};
      const fu = mi.fundamentals || {};
      const mc = mi.macro || {};
      const caps = st.caps;
      const srcCard = (id, title, note, enabled) => `<label class="src"><input type="radio" name="provider" value="${id}"${f.provider === id ? ' checked' : ''}${enabled ? '' : ' disabled'}><b>${title}</b><small>${note}</small></label>`;
      const ib = caps.ibkr || { available: false, note: 'Tekshirilmoqda…' };
      const sv = caps.server || { available: false, note: 'Tekshirilmoqda…' };
      return `<div class="wrap">
<div class="vh"><div><h1>Aksiya tahlili</h1><p class="meta"><span>Ticker, bozor, davr, ufq va benchmarkni kiriting — 10 agent tahlilni boshlaydi.</span></p></div></div>
<form id="f-analysis" novalidate data-provider="${E(f.provider)}">
<div class="g2" style="margin-top:0">
<section class="panel"><h2>So‘rov</h2><p class="sub">Majburiy maydonlar: ticker va bozor.</p>
<div class="fgrid">${inp('ticker', 'Ticker', f.ticker, 'required autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="15" pattern="[A-Za-z0-9.:\\-^]{1,15}"', f.provider === 'ibkr' ? 'Real ticker, masalan: AAPL, MSFT. DEMO faqat simulyatsiyada ishlaydi' : 'Masalan: DEMO (sintetik), AAPL, UZMK')}
<div class="field"><label for="market">Bozor</label><select id="market" name="market">${V.MARKETS.map(([v, l]) => opt(v, l, v === f.market)).join('')}</select></div></div>
<div class="field"><span class="lbl-t" id="lb-period">Tahlil davri</span>${seg('period', Object.keys(A.PERIOD).map((k) => [k, A.PERIOD[k].label]), f.period)}</div>
<div class="field"><span class="lbl-t">Investitsiya ufqi</span>${seg('horizon', Object.keys(A.HORIZON).map((k) => [k, A.HORIZON[k].label]), f.horizon)}</div>
<div class="fgrid">${inp('benchmark', 'Benchmark', f.benchmark, 'autocomplete="off" spellcheck="false" maxlength="15" list="bench-list"', 'Indeks yoki ETF tickeri; simulyatsiyada sintetik')}
<div class="field"><label for="currency">Aksiya valyutasi</label><select id="currency" name="currency">${V.CURRENCIES.map((c) => opt(c, c, c === f.currency)).join('')}</select></div></div>
<datalist id="bench-list"><option value="BENCH"><option value="SPY"><option value="QQQ"><option value="DIA"><option value="IWM"><option value="EFA"></datalist>
</section>
<section class="panel"><h2>Ma’lumot manbasi</h2><p class="sub">Real ulanish bo‘lmasa, natija “SIMULYATSIYA” deb belgilanadi.</p>
<div class="src-cards">
${srcCard('simulation', 'Simulyatsiya (demo)', 'Sintetik ma’lumot — har doim mavjud, real bozor emas', true)}
${srcCard('manual', 'CSV / qo‘lda kiritish', 'O‘z OHLCV faylingiz; manba nomi majburiy', true)}
${srcCard('ibkr', 'IBKR connector (faqat o‘qish)', E(ib.note), !!ib.available)}
${srcCard('server', 'Server API', E(sv.note), !!sv.available)}
</div>
<div class="p-simulation"${f.provider === 'simulation' ? '' : ' hidden'}><div class="field" style="margin-top:14px"><label for="scenario">Simulyatsiya ssenariysi</label><select id="scenario" name="scenario">${V.SCENARIOS.map(([v, l, d]) => opt(v, `${l} — ${d}`, v === f.scenario)).join('')}</select><span class="hint">Ssenariylar Data Validator qanday ogohlantirishini ko‘rsatish uchun.</span></div></div>
<div class="p-ibkr"${f.provider === 'ibkr' ? '' : ' hidden'}><div class="note">${I.lock}<p>Faqat o‘qish vositalari ishlatiladi: kontrakt qidirish, narx tarixi, joriy kotirovka, hisobot sharhlari. Buyurtma, alert yoki hisob vositalari chaqirilmaydi. Birinchi chaqiruvda Claude ruxsat so‘raydi.</p></div>${suggest ? '<p class="small muted" style="margin-top:8px">IBKR ulangani uchun manba sifatida taklif qilindi. Benchmark: SPY (S&amp;P 500 ETF) — o‘zgartirishingiz mumkin.</p>' : ''}</div>
<div class="p-server"${f.provider === 'server' ? '' : ' hidden'}><div class="note">${I.lock}<p>API kalitlari faqat serverda (.env). Brauzer faqat server/server.js endpointlariga murojaat qiladi.</p></div></div>
</section></div>

<section class="panel p-manual" style="margin-top:14px"${f.provider === 'manual' ? '' : ' hidden'}><h2>CSV / qo‘lda kiritilgan ma’lumot</h2><p class="sub">Har bir ma’lumot uchun manba va sana ko‘rsating — manbasiz qiymatlar tahlilga kiritilmaydi.</p>
<div class="fgrid"><div class="field"><label for="csvFile">OHLCV fayli (CSV)</label><input type="file" id="csvFile" accept=".csv,.txt,text/csv"><span class="hint">Ustunlar: date, open, high, low, close, volume (o‘zbek/rus/ingliz nomlari ham o‘qiladi)</span></div>
${inp('sourceName', 'Narx manbasi nomi *', mi.sourceName, 'maxlength="120"', 'Masalan: birja sayti eksporti, broker hisobot fayli')}</div>
<div class="field"><label for="csvText">Yoki CSV matnini joylashtiring</label><textarea id="csvText" name="csvText" spellcheck="false" placeholder="${E(AIO.csv.TEMPLATE)}">${E(mi.csvText || '')}</textarea><span class="hint" id="csv-info">${mi.csvName ? 'Fayl: ' + E(mi.csvName) : ''}</span></div>
<div class="fgrid">${inp('companyName', 'Kompaniya nomi', mi.companyName, 'maxlength="120"')}<div class="field"><label for="sector">Sektor</label><select id="sector" name="sector">${V.SECTORS.map((s) => opt(s, s, s === (mi.sector || 'Ko‘rsatilmagan'))).join('')}</select></div></div>
<details><summary>Benchmark CSV (ixtiyoriy)</summary><div class="field"><label for="benchText">Benchmark OHLCV CSV</label><textarea id="benchText" spellcheck="false">${E(mi.benchCsvText || '')}</textarea></div>${inp('benchSource', 'Benchmark manbasi', mi.benchSource, 'maxlength="120"')}</details>
<details><summary>Joriy narx (ixtiyoriy)</summary><div class="fgrid">${numIn('currentPrice', 'Joriy narx', mi.currentPrice)}${inp('currentPriceAsOf', 'Sana', mi.currentPriceAsOf, 'type="date"')}${inp('currentPriceSource', 'Manba', mi.currentPriceSource, 'maxlength="120"')}</div></details>
<details><summary>Fundamental ko‘rsatkichlar (ixtiyoriy)</summary><p class="small muted">Pul qiymatlari aksiya valyutasida; foizlar foizda (12,5 = 12,5%). Manba va hisobot sanasi majburiy.</p>
<div class="fgrid">${[['f_revenueTTM', 'Daromad (TTM)', fu.revenueTTM], ['f_revenueGrowth', 'Daromad o‘sishi, %', fu.revenueGrowth], ['f_grossMargin', 'Yalpi marja, %', fu.grossMargin], ['f_operatingMargin', 'Operatsion marja, %', fu.operatingMargin], ['f_netIncomeTTM', 'Sof foyda (TTM)', fu.netIncomeTTM], ['f_fcfTTM', 'Erkin pul oqimi (TTM)', fu.fcfTTM], ['f_totalDebt', 'Jami qarz', fu.totalDebt], ['f_cash', 'Pul mablag‘lari', fu.cash], ['f_ebitdaTTM', 'EBITDA (TTM)', fu.ebitdaTTM], ['f_sharesOut', 'Aksiyalar soni', fu.sharesOut], ['f_epsTTM', 'EPS (TTM)', fu.epsTTM], ['f_dividendYield', 'Dividend daromadliligi, %', fu.dividendYield]].map(([id, l, v]) => numIn(id, l, v)).join('')}
${inp('f_source', 'Manba *', fu.source, 'maxlength="120"')}${inp('f_asOf', 'Hisobot sanasi *', fu.asOfKey, 'type="date"')}</div></details>
<details><summary>Makro ko‘rsatkichlar (ixtiyoriy)</summary><div class="fgrid">${[['m_policyRate', 'Siyosat stavkasi, %', mc.policyRate], ['m_policyRatePrev', 'Oldingi stavka, %', mc.policyRatePrev], ['m_cpiYoY', 'Inflyatsiya (CPI, yillik), %', mc.cpiYoY], ['m_cpiYoYPrev', 'Oldingi CPI, %', mc.cpiYoYPrev], ['m_unemployment', 'Ishsizlik, %', mc.unemployment], ['m_unemploymentPrev', 'Oldingi ishsizlik, %', mc.unemploymentPrev], ['m_y10', '10 yillik daromadlilik, %', mc.y10], ['m_y2', '2 yillik daromadlilik, %', mc.y2], ['m_pmi', 'PMI', mc.pmi]].map(([id, l, v]) => numIn(id, l, v)).join('')}
${inp('m_source', 'Manba *', mc.source, 'maxlength="120"')}${inp('m_asOf', 'Sana *', mc.asOfKey, 'type="date"')}</div></details>
<details><summary>Yangiliklar va katalizatorlar (ixtiyoriy)</summary>
<div class="field"><label for="newsText">Yangiliklar — har qatorda: sana | manba | sarlavha | baho (−1…1, ixtiyoriy)</label><textarea id="newsText" spellcheck="false" placeholder="2026-11-28 | Kompaniya press-relizi | Choraklik daromad prognozi oshirildi | 0.5">${E(mi.newsText || '')}</textarea></div>
<div class="field"><label for="catText">Katalizatorlar — har qatorda: sana | hodisa | ahamiyat | manba</label><textarea id="catText" spellcheck="false" placeholder="2027-01-28 | Choraklik hisobot e’loni | yuqori | Kompaniya investor sahifasi">${E(mi.catText || '')}</textarea></div></details>
<details><summary>Portfel aktivlari narxlari — korrelyatsiya uchun (ixtiyoriy)</summary><div class="field"><label for="wideText">Keng format CSV: date, TICKER1, TICKER2, … (yopilish narxlari)</label><textarea id="wideText" spellcheck="false">${E(mi.wideCsvText || '')}</textarea></div></details>
</section>

<section class="panel" style="margin-top:14px"><h2>Grafik rasmi (ixtiyoriy)</h2><p class="sub">Rasm faqat taxminiy, vizual tavsif beradi. Aniq texnik tahlil uchun OHLCV ma’lumoti kerak.</p>
<div class="g2" style="margin-top:0"><div><div class="field"><label for="imgFile">Grafik skrinshoti (PNG, JPG yoki WebP, 5 MB gacha)</label><input type="file" id="imgFile" accept="image/png,image/jpeg,image/webp"></div>
<div class="field"><label for="imgNote">Izoh (ixtiyoriy)</label><input id="imgNote" maxlength="200" placeholder="Masalan: kunlik grafik, oxirgi 6 oy"></div>
<button type="button" class="btn" data-act="img-analyze" ${AIO.ai.available() && AIO.ai.images ? '' : 'disabled'}>${I.image}Rasmni Claude bilan ko‘rib chiqish</button>
${AIO.ai.available() && AIO.ai.images ? '' : '<p class="small muted" style="margin-top:8px">Claude rasm tahlili bu ko‘rinishda mavjud emas (Claude ichida yoki AI kaliti sozlangan serverda ishlaydi).</p>'}</div>
<div><div class="note note-warn">${I.warn}<p><b>Rasm tahlili cheklovlari:</b> masshtab va vaqt oralig‘i noaniq bo‘lishi mumkin; aniq narx, hajm va sanalar o‘qilmasligi mumkin; manba va dolzarblik tekshirilmaydi; indikatorlar qayta hisoblanmaydi. Aniq tahlil uchun shu aksiyaning kunlik OHLCV CSV faylini yuklang.</p></div>
<button type="button" class="btn sm" data-act="want-ohlcv">${I.arrow}OHLCV CSV yuklashga o‘tish</button><div class="ai-out" id="img-out" hidden></div></div></div></section>

<div id="form-errors"></div>
<div class="row" style="margin-top:16px"><button type="submit" class="btn primary" ${S().running ? 'disabled' : ''}>${I.play}Tahlilni boshlash</button><span class="small muted">Natija ehtimoliy baho — kafolat emas. Tizim brokerga buyurtma yubormaydi.</span></div>
</form></div>`;
    },
  };

  /* ======================= Sozlamalar va manbalar ======================= */
  V.sozlamalar = {
    html() {
      const st = S();
      const s = st.settings;
      const caps = st.caps;
      const card = (title, ok, note, extra) => `<div class="panel"><div class="ph"><h2>${title}</h2>${ok === null ? D.tone('neu', 'Tekshirilmoqda') : ok ? D.tone('pos', 'Mavjud') : D.tone('warn', 'Ulanmagan')}</div><p class="small">${note}</p>${extra || ''}</div>`;
      const ib = caps.ibkr;
      const sv = caps.server;
      const srvProv = sv && sv.providers ? Object.keys(sv.providers).map((k) => `<li>${E(k)}: ${sv.providers[k] ? E(sv.providers[k]) : 'sozlanmagan'}</li>`).join('') : '';
      const aiMode = AIO.ai.mode === 'sample' ? 'Claude artefakti ichida (foydalanuvchi roziligi bilan)' : AIO.ai.mode === 'server' ? 'Server orqali (ANTHROPIC_API_KEY serverda)' : 'Mavjud emas';
      const sel = (id, label, list, cur, hint) => `<div class="field"><label for="${id}">${label}</label><select id="${id}" name="${id}">${list.map(([v, l, dis]) => `<option value="${E(v)}"${String(v) === String(cur) ? ' selected' : ''}${dis ? ' disabled' : ''}>${E(l)}</option>`).join('')}</select>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
      return `<div class="wrap">
<div class="vh"><div><h1>Sozlamalar va ma’lumot manbalari</h1><p class="meta"><span>Ulanishlar holati, valyuta, til va tahlil parametrlari. Sozlamalar shu brauzerda saqlanadi.</span></p></div></div>
<div class="g2" style="margin-top:0">
${card('Simulyatsiya', true, 'Sintetik, deterministik ma’lumot generatori. Har doim mavjud; barcha natijalar “SIMULYATSIYA” deb belgilanadi va real bozor tahlili sifatida ko‘rsatilmaydi.')}
${card('CSV / qo‘lda kiritish', true, 'O‘zingiz yuklagan OHLCV, fundamental, makro va yangiliklar. Manba nomi va sana majburiy; ma’lumot avtomatik tasdiqlanmaydi (ishonch chegarasi “O‘rta”).')}
${card('IBKR connector (faqat o‘qish)', ib ? !!ib.available : null, E(ib ? ib.note : 'Tekshirilmoqda…'), `<ul class="small"><li>Ishlatiladigan vositalar: ${AIO.providers.ibkr.TOOLS.map(E).join(', ')}</li><li>Buyurtma, alert va hisob vositalari e’lon qilinmagan va chaqirilmaydi.</li><li>Javob formati prototipda real chaqiruvlar bilan to‘liq sinalmagan — Data Validator nomuvofiqlikni ko‘rsatadi.</li></ul><button class="btn sm" data-act="check-ibkr">${I.plug}Ulanishni tekshirish</button>`)}
${card('Server API', sv ? !!sv.available : null, E(sv ? sv.note : 'Tekshirilmoqda…'), `${srvProv ? `<ul class="small">${srvProv}</ul>` : ''}<p class="small muted">Kalitlar faqat serverdagi .env faylida: TWELVEDATA_API_KEY, ALPHAVANTAGE_API_KEY, FINNHUB_API_KEY, FRED_API_KEY, ANTHROPIC_API_KEY. Front-end kodida kalit yo‘q.</p><button class="btn sm" data-act="check-server">${I.refresh}Qayta tekshirish</button>`)}
</div>
<div class="g2">
<section class="panel"><h2>Tahlil sozlamalari</h2><p class="sub">O‘zgarishlar keyingi tahlilda (yoki “Saqlash va qayta hisoblash”da) qo‘llanadi.</p>
<form id="f-settings" novalidate><div class="fgrid">
${sel('accountCurrency', 'Hisob valyutasi', V.CURRENCIES.map((c) => [c, c]), s.accountCurrency, 'Pozitsiya hajmi va portfel shu valyutada')}
${sel('language', 'Interfeys tili', [['uz-Latn', 'O‘zbekcha (lotin)'], ['uz-Cyrl', 'Ўзбекча (кирилл) — rejada', true], ['ru', 'Русский — rejada', true], ['en', 'English — rejada', true]], s.language)}
${numIn('staleDays', 'Eskirish chegarasi, ish kuni', s.staleDays, 'Oxirgi bar shundan eski bo‘lsa — ogohlantirish', '1')}
${numIn('pivotK', 'Pivot oynasi (k)', s.pivotK, 'Support/resistance va patternlar uchun (2–10)', '1')}
${sel('varLevel', 'VaR darajasi', [['0.95', '95%'], ['0.99', '99%']], String(s.varLevel))}
${numIn('rf', 'Risksiz stavka, % (Sharpe uchun)', s.rf, 'Siz kiritadigan taxmin')}
${numIn('costBps', 'Komissiya, bazis punkt', s.costBps, 'Backtest uchun', '1')}
${numIn('slipBps', 'Slippage, bazis punkt', s.slipBps, 'Backtest uchun', '1')}
${numIn('newsHalfLife', 'Yangiliklar vazni yarim yemirilishi, kun', s.newsHalfLife, '', '1')}
</div>
<label class="check"><input type="checkbox" name="animate"${s.animate ? ' checked' : ''}>Agentlar ishini animatsiya bilan ko‘rsatish</label>
<label class="check"><input type="checkbox" name="aiNotes"${s.aiNotes ? ' checked' : ''}>Agent panelida “Claude izohi” bo‘limini ko‘rsatish</label>
<div class="row" style="margin-top:10px"><button class="btn primary" type="submit">Saqlash va qayta hisoblash</button><button class="btn" type="button" data-act="settings-reset">Standart qiymatlar</button></div></form></section>
<section class="panel"><h2>Xavfsizlik va cheklovlar</h2>
<ul><li>Tizim brokerga buyurtma yubormaydi va avtomatik savdo qilmaydi; buyurtma endpointi yoki vositasi yo‘q.</li>
<li>API kalitlari front-end kodida saqlanmaydi: connector foydalanuvchining Claude hisobi orqali, server API esa .env orqali ishlaydi.</li>
<li>Natijalar ehtimoliy: har bir agent ishonch darajasini beradi va u Data Validator chegarasidan oshmaydi.</li>
<li>Ma’lumot yetishmasa, agentlar uni o‘ylab topmaydi — “Ma’lumot kerak” holatiga o‘tib, nimani so‘rashini yozadi.</li>
<li>Claude yordami: ${E(aiMode)}.</li></ul>
<hr class="sep"><h2>Mahalliy ma’lumotlar</h2><p class="small muted">Sozlamalar, kiritilgan ma’lumotlar, portfel, tarix (20 ta) va audit (1000 yozuv) faqat shu brauzerda saqlanadi.</p>
<button class="btn" data-act="clear-local">${I.trash}Mahalliy ma’lumotlarni tozalash</button></section>
</div></div>`;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

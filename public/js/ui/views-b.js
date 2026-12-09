/* Sahifalar: Grafik va patternlar, Risk stoli, Portfel, Audit jurnali, Yakuniy hisobot va agent paneli. */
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
  const RANGES = [
    ['3m', '3 oy', 63],
    ['6m', '6 oy', 126],
    ['1y', '1 yil', 252],
    ['2y', '2 yil', 504],
    ['all', 'Hammasi', 1e9],
  ];
  const ok = (r) => r && r.status === 'done';
  const needBox = (r, title) => D.empty(title || 'Ma’lumot kerak', r ? `${r.headline}. ${r.summary}` : 'Agent ishlamadi.', r && r.requests && r.requests.length ? D.list(r.requests.map((q) => `${q.what} — ${q.why}`)) : '');

  /* ======================= Grafik va patternlar ======================= */
  V.grafik = {
    html() {
      const run = S().run;
      if (!run) return V.noRun('Grafik va patternlar');
      const T = run.res.technical;
      const Q = run.res.quant;
      const ui = S().ui.chart;
      const pats = ok(T) ? T.data.patterns : [];
      const c = (k, label) => `<label class="check"><input type="checkbox" data-chart="${k}"${ui[k] ? ' checked' : ''}>${label}</label>`;
      const segR = `<div class="seg" role="radiogroup" aria-label="Oraliq">${RANGES.map(([k, l]) => `<label><input type="radio" name="crange" value="${k}"${ui.range === k ? ' checked' : ''}>${l}</label>`).join('')}</div>`;
      const segT = `<div class="seg" role="radiogroup" aria-label="Grafik turi"><label><input type="radio" name="ctype" value="candle"${ui.type === 'candle' ? ' checked' : ''}>Sham</label><label><input type="radio" name="ctype" value="line"${ui.type === 'line' ? ' checked' : ''}>Chiziq</label></div>`;
      const patSel = `<div class="field" style="margin:0;min-width:14em"><label class="sr" for="cpat">Grafikda ko‘rsatiladigan pattern</label><select id="cpat">${['<option value="">Pattern: ko‘rsatilmaydi</option>'].concat(pats.map((p, i) => `<option value="${i}"${ui.pattern === i ? ' selected' : ''}>${E(p.name)} — ${E(p.statusLabel)}</option>`)).join('')}</select></div>`;
      const bars = run.ds.bars;
      const tbl = bars.slice(-30).reverse().map((b, i, arr) => [U.fmtDate(b.t), U.fmtNum(b.o), U.fmtNum(b.h), U.fmtNum(b.l), U.fmtNum(b.c), U.fmtPct(arr[i + 1] ? b.c / arr[i + 1].c - 1 : NaN, 2, true), b.v > 0 ? U.fmtCompact(b.v) : '—']);
      const patCard = (p, i) => `<article class="panel" style="padding:14px"><div class="ph"><h3 style="font-size:18px">${E(p.name)}</h3>${D.tone(p.status === 'confirmed' ? 'pos' : p.status === 'invalidated' ? 'neg' : 'warn', p.statusLabel)}</div>
<p class="small">${D.stanceChip(p.bias)} · ${E(U.fmtDate(p.startT))} – ${E(U.fmtDate(p.endT))} · sifat bahosi ${E(U.fmtPct(p.quality, 0))}</p>
${D.kv([['Tasdiqlanish sharti', p.confirm.rule], ['Bekor bo‘lish darajasi', `${U.fmtNum(p.invalid.level)} — ${p.invalid.rule}`], ['Nazariy mo‘ljal', p.target ? `${U.fmtNum(p.target.level)} — ${p.target.note}` : 'Berilmaydi']])}
<h4>Shartlar</h4>${D.list(p.conditions)}<h4>Ma’lumot cheklovlari</h4>${D.list(p.limitations)}
<button class="btn sm" data-act="show-pattern" data-i="${i}">Grafikda ko‘rsatish</button></article>`;
      let quant = '';
      if (ok(Q)) {
        const q = Q.data;
        quant = `<section class="panel" style="margin-top:14px"><div class="ph"><h2>Statistik tekshiruv (Quant)</h2>${D.confMeter(Q.confidence)}</div>
<div class="note note-warn">${I.warn}<p>${E(q.verdict)} Tarixiy natija kelajak kafolati emas.</p></div>
${D.kv([['Sinov davri', `${U.fmtDate(q.statsFull.from)} – ${U.fmtDate(q.statsFull.to)}`, `${q.statsFull.n} kunlik daromad`], ['Bajarilish taxmini', q.assumptions.exec], ['Xarajatlar', `Komissiya ${q.assumptions.costBps} bp + slippage ${q.assumptions.slipBps} bp`, 'Har bir kirish/chiqishda'], ['Tanlangan davr statistikasi', `Daromad ${U.fmtPct(q.stats.total, 1, true)}, volatillik ${U.fmtPct(q.stats.vol, 1)}, Sharpe ${U.fmtNum(q.stats.sharpe, 2)}`, `${U.fmtDate(q.stats.from)} – ${U.fmtDate(q.stats.to)}`]])}
<h4>Backtest natijalari (to‘liq davr)</h4>${D.table(['Qoida', 'Natija', 'Ushlab turish', 'Savdolar', 'Yutuq ulushi', 't-stat', 'Maks. pasayish', 'Baho'], q.bts.map((b) => (b.full ? [b.name, U.fmtPct(b.full.total, 1, true), U.fmtPct(b.full.buyHold, 1, true), String(b.full.trades), U.fmtPct(b.full.winRate, 0), U.fmtNum(b.full.tStat, 2), U.fmtPct(b.full.mdd, 1), { html: D.tone(b.significant ? 'pos' : 'warn', b.significant ? 'Tarixda ahamiyatli' : 'Ahamiyatsiz') }] : [b.name, '—', '—', '—', '—', '—', '—', b.skipped])), { num: [1, 2, 3, 4, 5, 6], stack: true })}
<h4>Davrlar bo‘yicha barqarorlik (IS / OOS)</h4>${D.table(['Qoida', 'Birinchi yarim', 'Ushlab turish', 'Ikkinchi yarim', 'Ushlab turish', 'Barqaror'], q.bts.filter((b) => b.full).map((b) => [b.name, b.is ? U.fmtPct(b.is.total, 1, true) : '—', b.is ? U.fmtPct(b.is.buyHold, 1, true) : '—', b.oos ? U.fmtPct(b.oos.total, 1, true) : '—', b.oos ? U.fmtPct(b.oos.buyHold, 1, true) : '—', b.is ? (b.stable ? 'Ha' : 'Yo‘q') : 'Tekshirilmadi']), { num: [1, 2, 3, 4] })}
${D.list([].concat(...q.bts.filter((b) => b.flags).map((b) => b.flags.map((f) => `${b.name}: ${f}`))))}
<h4>Hodisa tadqiqoti (${q.fwd} savdo kunidan keyingi o‘zgarish)</h4>${D.table(['Hodisa', 'Soni (n)', 'O‘rtacha', 'Median', 'Ijobiy ulush', 'Barcha kunlar o‘rtachasi', 'Hozirgi holatga mos'], q.events.map((e) => [e.name, String(e.n), U.fmtPct(e.mean, 1, true), U.fmtPct(e.median, 1, true), U.fmtPct(e.hit, 0), U.fmtPct(e.baseMean, 1, true), e.relevant ? 'Ha' : '—']), { num: [1, 2, 3, 4, 5] })}
<p class="small muted">Oynalar bir-biriga tushadi, shuning uchun kuzatuvlar mustaqil emas. n &lt; 10 bo‘lsa natija deyarli ma’lumot bermaydi.</p></section>`;
      } else if (Q) quant = `<section class="panel" style="margin-top:14px"><h2>Statistik tekshiruv (Quant)</h2>${needBox(Q)}</section>`;
      return `<div class="wrap">
<div class="vh"><div><h1>${E(T ? T.headline : 'Grafik va patternlar')}</h1>${V.metaLine(run)}</div>
<div class="actions"><button class="btn" data-agent="technical">Texnik agent tafsiloti</button></div></div>
<section class="panel"><div class="ctrls">${segR}${segT}${c('sma50', 'SMA50')}${c('sma200', 'SMA200')}${c('bb', 'Bollinger')}${c('levels', 'Darajalar')}${patSel}</div>
${V.legend(true)}${ui.bb ? '<p class="small muted" style="margin:-4px 0 6px">Bollinger (20, 2) — yashil soha.</p>' : ''}
<div class="fig h-lg" id="fig-price" tabindex="0" aria-label="Narx grafigi. Strelkalar bilan kunlarni ko‘ring, Shift bilan 10 kunlik qadam."></div>
<div class="fig h-sm" id="fig-rsi" tabindex="0" aria-label="RSI paneli"></div>
<div class="fig h-sm" id="fig-macd" tabindex="0" aria-label="MACD paneli"></div>
<details><summary>Jadval ko‘rinishi: oxirgi 30 kun</summary>${D.table(['Sana', 'Ochilish', 'Yuqori', 'Past', 'Yopilish', 'O‘zgarish', 'Hajm'], tbl, { num: [1, 2, 3, 4, 5, 6] })}</details></section>
<div class="g2">
<section class="panel"><div class="ph"><h2>Aniqlangan patternlar</h2><p class="sub">${pats.length} ta</p></div>${pats.length ? `<div class="stackv">${pats.map(patCard).join('')}</div>` : D.empty('Pattern topilmadi', ok(T) ? 'Joriy qoidalar bo‘yicha aniq shakl topilmadi — bu “pattern yo‘q” degani emas.' : T ? T.summary : 'Texnik agent ishlamadi.')}</section>
<section class="panel"><h2>Trend, darajalar va indikatorlar</h2>${ok(T) ? `<p class="sub">${E(T.data.trend.label)} · ball ${T.data.trend.score}/${T.data.trend.maxScore}</p>${D.list(T.data.trend.evidence)}
${D.table(['Turi', 'Daraja', 'Masofa', 'Kuchi (sinovlar)', 'Oxirgi sinov'], T.data.levels.supports.map((x) => ['Support', U.fmtNum(x.price), U.fmtPct(x.distPct, 1, true), `${x.label} (${x.touches})`, U.fmtDate(x.lastT)]).concat(T.data.levels.resistances.map((x) => ['Resistance', U.fmtNum(x.price), U.fmtPct(x.distPct, 1, true), `${x.label} (${x.touches})`, U.fmtDate(x.lastT)])), { num: [1, 2], empty: 'Darajalar topilmadi' })}
<h4>Indikatorlar</h4>${D.findings(T.findings.slice(3))}` : needBox(T)}</section></div>
${quant}</div>`;
    },
    mount() {
      const run = S().run;
      if (!run) return;
      const T = run.res.technical;
      const ui = S().ui.chart;
      const bars = run.ds.bars;
      const n = bars.length;
      const span = (RANGES.find((r) => r[0] === ui.range) || RANGES[1])[2];
      const from = Math.max(0, n - span);
      const pats = ok(T) ? T.data.patterns : [];
      const pat = ui.pattern === null || ui.pattern === undefined ? null : pats[ui.pattern] || null;
      const common = { bars, ind: S().ind, from, to: n - 1, group: 'g-tech' };
      AIO.charts.price(D.$('#fig-price'), Object.assign({}, common, { type: ui.type, show: { sma50: ui.sma50, sma200: ui.sma200, bb: ui.bb, levels: ui.levels, volume: true }, levels: ok(T) ? T.data.levels : null, pattern: pat, simulated: run.ds.simulated, label: `${run.ds.instrument.ticker} narx grafigi` }));
      AIO.charts.osc(D.$('#fig-rsi'), Object.assign({ kind: 'rsi' }, common));
      AIO.charts.osc(D.$('#fig-macd'), Object.assign({ kind: 'macd' }, common));
    },
  };

  /* ======================= Risk stoli ======================= */
  V.risk = {
    html() {
      const run = S().run;
      if (!run) return V.noRun('Risk stoli');
      const R = run.res.risk;
      const lim = S().limits;
      const cur = S().settings.accountCurrency;
      const sample = lim.sample;
      const simOnly = sample && !run.ds.simulated;
      const f = (id, label, val, hint, step = 'any') => `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" type="number" inputmode="decimal" step="${step}" value="${E(U.isNum(val) ? val : '')}">${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
      const stops = ok(R) ? R.data.stops.list : [];
      const form = `<form id="f-limits" novalidate>${sample ? `<div class="note note-warn">${I.warn}<p>${simOnly ? 'Namuna qiymatlar faqat simulyatsiyada ishlatiladi. Real ma’lumot uchun o‘z kapitalingiz va risk chegaralaringizni kiriting.' : 'Bular NAMUNA qiymatlar. O‘zingiznikini kiriting — pozitsiya hajmi faqat siz kiritgan chegaralar asosida hisoblanadi.'}</p></div>` : ''}
<div class="fgrid">${f('capital', `Kapital, ${E(cur)}`, lim.capital, 'Siz kiritasiz; o‘ylab topilmaydi')}${f('riskPct', 'Bitta pozitsiya riski, %', lim.riskPct, 'Stopgacha yo‘qotish chegarasi')}${f('maxPosPct', 'Maks. pozitsiya, % kapital', lim.maxPosPct)}${f('maxDDPct', 'Maks. pasayish chegarasi, %', lim.maxDDPct, 'Stress ssenariy bilan solishtiriladi')}${f('sectorLimitPct', 'Sektor chegarasi, %', lim.sectorLimitPct)}${f('entry', 'Kirish narxi (ixtiyoriy)', lim.entry, 'Bo‘sh — oxirgi yopilish')}${f('fx', `Kurs: 1 ${E(run.ds.instrument.currency)} = ? ${E(cur)}`, lim.fx || 1, 'Valyutalar bir xil bo‘lsa 1')}
<div class="field"><label for="stopChoice">Stop nomzodi</label><select id="stopChoice" name="stopChoice">${stops.length ? stops.map((s) => `<option value="${s.id}"${lim.stopChoice === s.id ? ' selected' : ''}>${E(s.name)} — ${E(U.fmtNum(s.level))}</option>`).join('') : '<option value="">Nomzod yo‘q</option>'}</select></div></div>
<div class="row"><button class="btn primary" type="submit">Qayta hisoblash</button>${sample ? '' : '<button class="btn" type="button" data-act="limits-sample">Namuna qiymatlar</button>'}</div>
<p class="small muted" style="margin-top:8px">Natija — taxminiy hisob, buyurtma emas. Tizim brokerga buyurtma yubormaydi.</p></form>`;
      if (!ok(R)) return `<div class="wrap"><div class="vh"><div><h1>Risk stoli</h1>${V.metaLine(run)}</div></div><div class="g2" style="margin-top:0"><section class="panel">${needBox(R)}</section><section class="panel"><h2>Risk chegaralari</h2>${form}</section></div></div>`;
      const d = R.data;
      const M = d.M;
      const kp = (label, v, sub) => `<div class="kpi"><dt>${E(label)}</dt><dd><span class="v">${v}</span><span class="d">${E(sub)}</span></dd></div>`;
      const sz = d.sizing;
      return `<div class="wrap">
<div class="vh"><div><h1>${E(R.headline)}</h1>${V.metaLine(run)}</div><div class="actions"><button class="btn" data-agent="risk">Risk menejeri tafsiloti</button></div></div>
<dl class="kpis">${kp('Risk darajasi', `${D.tone(d.level === 'Yuqori' ? 'neg' : d.level === 'Past' ? 'pos' : 'warn', d.level)}`, `20 kunlik volatillik ${U.fmtPct(M.vol20, 1)}`)}${kp('ATR(14)', E(U.fmtNum(M.atr)), `Narxning ${U.fmtPct(M.atrPct, 1)} qismi`)}${kp('1 kunlik VaR 95%', E(U.fmtPct(M.var95, 1)), `99%: ${U.fmtPct(M.var99, 1)} · CVaR95 ${U.fmtPct(M.cvar95, 1)}`)}${kp('Maks. pasayish (1 yil)', E(U.fmtPct(M.mdd, 1)), `Hozir cho‘qqidan ${U.fmtPct(M.curDD, 1)}`)}${kp('Beta', E(U.fmtNum(M.beta, 2)), U.isNum(M.beta) ? `Bozor −10% → ≈ ${U.fmtPct(-0.1 * M.beta, 1)}` : 'Benchmark yo‘q')}</dl>
<div class="g-main">
<div class="stackv"><section class="panel"><div class="ph"><h2>Ssenariylar diapazoni: ${d.scen.h} savdo kuni</h2><p class="sub">${d.scen.method === 'empirical' ? `${d.scen.windows} ta tarixiy oyna` : 'Lognormal taxmin (tarix qisqa)'} · prognoz emas</p></div>
<ul class="legend"><li><span class="sw sw-l" style="border-color:var(--ink)"></span>Narx</li><li><span class="sw" style="background:var(--c-fan2)"></span>p20–p80</li><li><span class="sw" style="background:var(--c-fan1)"></span>p05–p95</li><li><span class="sw sw-d" style="border-color:var(--ink)"></span>Median (base)</li></ul>
<div class="fig h-md" id="fig-fan" aria-label="Ssenariylar diapazoni"></div>
${D.table(['Ssenariy', 'O‘zgarish', 'Taxminiy narx', 'Tarixiy chastota', 'Qachon'], d.scen.list.map((x) => [x.name, U.fmtPct(x.ret, 1, true), U.fmtNum(x.price), x.freq, x.note]), { num: [1, 2], stack: true })}</section>
<section class="panel"><h2>Stop nomzodlari va risk/reward</h2><p class="sub">Mo‘ljal: ${E(d.stops.targetSrc)}</p>
${D.table(['Nomzod', 'Daraja', 'Masofa', 'R/R', 'Asos'], d.stops.list.map((s) => ({ cells: [s.name, U.fmtNum(s.level), U.fmtPct(s.dist, 1, true), U.fmtNum(s.rr, 2), s.why], attrs: d.chosen && s.id === d.chosen.id ? 'aria-current="true"' : '' })), { num: [1, 2, 3], stack: true, empty: 'Stop nomzodi topilmadi' })}
${sz ? `<div class="note">${I.info}<p><b>Taxminiy pozitsiya hajmi:</b> ${E(U.fmtInt(sz.shares))} dona ≈ ${E(U.fmtMoney(sz.value, cur, 0))} (kapitalning ${E(U.fmtPct(sz.pctOfCapital, 1))}). Stopgacha yo‘qotish ≈ ${E(U.fmtMoney(sz.lossAtStop, cur, 0))}${sz.capped ? '; maksimal pozitsiya chegarasi bilan cheklandi' : ''}. ${lim.sample ? 'NAMUNA kapital asosida. ' : ''}Bu taxminiy hisob, buyurtma emas.</p></div>` : `<div class="note note-warn">${I.warn}<p>Pozitsiya hajmi hisoblanmadi: ${E(simOnly ? 'real ma’lumot uchun o‘z kapitalingizni kiriting' : 'kapital va risk foizini kiriting yoki mos stop tanlang')}.</p></div>`}
${d.breaches.length ? `<h4>Chegaralar buzilishi</h4>${D.list(d.breaches)}` : ''}
${R.uncertainties.length ? `<h4>Noaniqliklar va taxminlar</h4>${D.list(R.uncertainties)}` : ''}</section></div>
<div class="stackv"><section class="panel"><h2>Risk chegaralari</h2><p class="sub">Siz kiritgan cheklovlar</p>${form}</section><section class="panel"><div class="ph"><h2>Kunlik daromadlar taqsimoti</h2><p class="sub">So‘nggi ${M.sample} kun</p></div><ul class="legend"><li><span class="sw" style="background:var(--c-up);opacity:.75"></span>Kunlar</li><li><span class="sw" style="background:var(--c-dn)"></span>VaR 95% dan yomon kunlar</li></ul><div class="fig h-xs" id="fig-hist" aria-label="Kunlik daromadlar gistogrammasi"></div><p class="small muted">VaR — o‘tmishdagi taqsimotning 5% (yoki 1%) chegarasi. Bu “eng yomon holat” emas: undan katta yo‘qotish ham bo‘lishi mumkin.</p></section>
</div></div></div>`;
    },
    mount() {
      const run = S().run;
      const R = run && run.res.risk;
      if (!ok(R)) return;
      AIO.charts.fan(D.$('#fig-fan'), { bars: run.ds.bars, scen: R.data.scen, simulated: run.ds.simulated });
      const c = run.ds.bars.map((b) => b.c);
      AIO.charts.hist(D.$('#fig-hist'), { rets: AIO.ind.returns(c).slice(-250), var95: R.data.M.var95, var99: R.data.M.var99, simulated: run.ds.simulated });
    },
  };

  /* ======================= Portfel ======================= */
  const heatColor = (v) => {
    if (!U.isNum(v)) return 'transparent';
    const a = Math.min(1, Math.abs(v));
    return v >= 0 ? `color-mix(in srgb, var(--c-dn) ${Math.round(a * 70)}%, var(--panel2))` : `color-mix(in srgb, var(--c-up) ${Math.round(a * 70)}%, var(--panel2))`;
  };
  V.portfel = {
    html() {
      const run = S().run;
      const st = S();
      const rows = st.portfolio;
      const editor = `<form id="f-port" novalidate>${st.portfolioMeta.sample ? `<div class="note note-warn">${I.warn}<p>Namuna portfel (sintetik). U faqat simulyatsiya rejimida ishlatiladi. O‘z aktivlaringizni kiriting.</p></div>` : ''}
${D.table(['Ticker', 'Sektor', `Qiymat, ${st.settings.accountCurrency}`, ''], rows.map((h, i) => [{ html: `<input aria-label="Ticker ${i + 1}" name="t${i}" value="${E(h.ticker)}" maxlength="15" autocomplete="off">` }, { html: `<select aria-label="Sektor ${i + 1}" name="s${i}">${V.SECTORS.map((s) => `<option${s === h.sector ? ' selected' : ''}>${E(s)}</option>`).join('')}</select>` }, { html: `<input aria-label="Qiymat ${i + 1}" name="v${i}" type="number" inputmode="decimal" step="any" min="0" value="${E(h.value)}">` }, { html: `<button type="button" class="iconbtn" data-act="port-del" data-i="${i}" aria-label="${E(h.ticker || 'Qator')} ni o‘chirish">${I.trash}</button>` }]), { empty: 'Aktiv yo‘q — qator qo‘shing', cls: 'port', stack: true })}
${inpSrc(st)}
<div class="row" style="margin-top:10px"><button type="button" class="btn" data-act="port-add">${I.plus}Qator qo‘shish</button><button type="submit" class="btn primary">Saqlash va qayta hisoblash</button><button type="button" class="btn ghost" data-act="port-sample">Namuna portfel</button><button type="button" class="btn ghost" data-act="port-clear">Tozalash</button></div></form>`;
      const acct = `<section class="panel" style="margin-top:14px" aria-label="IBKR hisobim"><div class="ph"><h2>IBKR hisobim</h2><p class="sub">Faqat o‘qish · balans va ochiq pozitsiyalar</p></div>${V.acctPanel({ full: true })}</section>`;
      if (!run) return `<div class="wrap"><div class="vh"><div><h1>Portfel</h1></div></div>${acct}<section class="panel" style="margin-top:14px">${editor}</section></div>`;
      const P = run.res.portfolio;
      if (!ok(P)) return `<div class="wrap"><div class="vh"><div><h1>Portfel ta’siri</h1>${V.metaLine(run)}</div></div><section class="panel">${needBox(P)}</section>${acct}<section class="panel" style="margin-top:14px"><h2>Portfel tarkibi</h2>${editor}</section></div>`;
      const d = P.data;
      const secs = [...new Set(Object.keys(d.sB).concat(Object.keys(d.sA)))].sort((a, b) => (d.sA[b] || 0) - (d.sA[a] || 0));
      const mx = Math.max(d.limS, ...secs.map((k) => Math.max(d.sA[k] || 0, d.sB[k] || 0))) * 1.08;
      const bar = (k) => `<div class="bar-row"><span>${E(k)}${k === d.sector ? ' <small class="muted">(nomzod sektori)</small>' : ''}</span><span class="bar-track" aria-hidden="true"><i class="b" style="width:${((d.sB[k] || 0) / mx) * 100}%"></i><i class="a${d.breach.includes(k) ? ' over' : ''}" style="width:${((d.sA[k] || 0) / mx) * 100}%"></i><span class="lim" style="left:${(d.limS / mx) * 100}%"></span></span><span class="v">${E(U.fmtPct(d.sB[k] || 0, 1))} → <b>${E(U.fmtPct(d.sA[k] || 0, 1))}</b>${d.breach.includes(k) ? ' ' + D.tone('neg', 'chegaradan yuqori') : ''}</span></div>`;
      const cm = d.corr;
      const heat = `<div class="scroll"><table class="tbl heat"><thead><tr><th scope="col"><span class="sr">Aktiv</span></th>${cm.names.map((nm) => `<th scope="col" class="num">${E(nm)}</th>`).join('')}</tr></thead><tbody>${cm.names.map((nm, i) => `<tr><th scope="row">${E(nm)}${nm === d.candidate ? ' *' : ''}</th>${cm.m[i].map((v, j) => `<td class="num c" style="background:${j === i ? 'transparent' : heatColor(v)}">${j === i ? '<span class="muted">1</span>' : E(U.fmtNum(v, 2))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      const kp = (label, v, sub) => `<div class="kpi"><dt>${E(label)}</dt><dd><span class="v">${E(v)}</span><span class="d">${E(sub)}</span></dd></div>`;
      return `<div class="wrap">
<div class="vh"><div><h1>${E(P.headline)}</h1>${V.metaLine(run)}</div><div class="actions"><button class="btn" data-agent="portfolio">Portfel agenti tafsiloti</button></div></div>
<dl class="kpis">${kp('Qo‘shiladigan qiymat', U.fmtMoney(d.proposed, st.settings.accountCurrency, 0), d.proposedSrc)}${kp('Konsentratsiya (HHI)', `${U.fmtNum(d.hhiB, 3)} → ${U.fmtNum(d.hhiA, 3)}`, `Samarali aktivlar ${U.fmtNum(1 / d.hhiB, 1)} → ${U.fmtNum(1 / d.hhiA, 1)}`)}${kp('O‘rtacha korrelyatsiya', U.fmtNum(d.avgCorr, 2), 'Nomzod va mavjud aktivlar')}${kp('Portfel volatilligi', `${U.fmtPct(d.volB, 1)} → ${U.fmtPct(d.volA, 1)}`, `Qamrov ${U.fmtPct(d.coverage, 0)}`)}${kp('Nomzodning risk ulushi', U.fmtPct(d.riskShare, 1), `Vazni ${U.fmtPct(d.wCand, 1)}`)}</dl>
<div class="g2">
<section class="panel"><div class="ph"><h2>Sektor taqsimoti: hozir va qo‘shilgandan keyin</h2><p class="sub">Chegara ${E(U.fmtPct(d.limS, 0))} (uzuq qizil chiziq)</p></div>
<ul class="legend"><li><span class="sw" style="background:var(--muted);opacity:.55"></span>Hozir</li><li><span class="sw" style="background:var(--c-up)"></span>Qo‘shilgandan keyin</li><li><span class="sw" style="background:var(--crit)"></span>Chegaradan yuqori</li></ul>
<div class="bars">${secs.map(bar).join('')}</div>
</section>
<section class="panel"><div class="ph"><h2>Korrelyatsiya matritsasi</h2><p class="sub">Kunlik daromadlar, umumiy davr</p></div><p class="small muted">Ko‘k — manfiy, kulrang — nolga yaqin, qizil — ijobiy korrelyatsiya; har katakda qiymat yozilgan. * — tahlil qilinayotgan aksiya.</p>${heat}
${d.missing.length ? `<p class="small muted">Narx qatori yo‘q: ${E(d.missing.join(', '))}.</p>` : ''}</section></div>
${acct}<section class="panel" style="margin-top:14px"><h2>Portfel tarkibi</h2><p class="sub">${E(st.portfolioMeta.sample ? 'Namuna' : st.portfolioMeta.source || 'Siz kiritgan')}</p>${editor}</section></div>`;
    },
  };
  function inpSrc(st) {
    return `<div class="fgrid" style="margin-top:10px"><div class="field"><label for="portSource">Portfel ma’lumoti manbasi</label><input id="portSource" name="portSource" maxlength="120" value="${E(st.portfolioMeta.source || '')}" placeholder="Masalan: broker hisoboti"><span class="hint">Qiymatlar sanasi: ${E(st.portfolioMeta.asOf ? U.fmtDate(st.portfolioMeta.asOf) : '—')}</span></div></div>`;
  }

  /* ======================= Audit jurnali ======================= */
  /** Joriy filtr bo‘yicha audit yozuvlari (eng yangisi birinchi). Eksport ham shu ro‘yxatdan foydalanadi. */
  V.auditFiltered = () => {
    const st = S();
    const fl = st.ui.audit;
    let list = st.audit.slice().reverse();
    if (fl.scope === 'run' && st.run) list = list.filter((e) => e.runId === st.run.id);
    if (fl.agent) list = list.filter((e) => e.agent === fl.agent);
    const q = String(fl.q || '').trim().toLowerCase();
    if (q) {
      list = list.filter((e) => `${e.action} ${e.detail} ${e.ticker}`.toLowerCase().includes(q));
    }
    return list;
  };
  V.audit = {
    html() {
      const st = S();
      const fl = st.ui.audit;
      const run = st.run;
      const srcLabel = (id) => {
        const s = run && run.ds.sources.find((x) => x.id === id);
        return s ? s.label : id;
      };
      let list = V.auditFiltered();
      const total = list.length;
      list = list.slice(0, fl.limit);
      const agentName = (id) => (id === 'system' ? 'Tizim' : A.byId[id] ? A.byId[id].uz : id);
      const rows = list.map((e) => [
        { html: `<span style="white-space:nowrap">${E(U.fmtDateTime(e.t))}</span><br><small class="muted">${E(U.fmtTime(e.t))}</small>` },
        { html: `${E(agentName(e.agent))}<br><small class="muted">${E(e.ticker || '')}</small>` },
        e.action,
        e.detail || '',
        (e.inputs || []).map((x) => (run && e.runId === run.id ? srcLabel(x) : x)).join(', '),
        { html: e.status ? `${D.statusBadge(e.status)}${A.VOTERS.includes(e.agent) && e.kind === 'result' && e.status === 'done' ? '<br>' + D.stanceChip(e.stance) : ''}${U.isNum(e.confidence) ? '<br>' + D.confMeter(e.confidence, true) : ''}` : '' },
      ]);
      return `<div class="wrap">
<div class="vh"><div><h1>Audit jurnali</h1><p class="meta"><span>Agentlar nimani tekshirgani, qaysi ma’lumotdan foydalangani va qachon xulosa bergani. Vaqt: ${E(U.tzLabel())}.</span><span><b>${E(st.audit.length)}</b> yozuv saqlangan</span></p></div>
<div class="actions"><button class="btn" data-act="audit-copy">${I.copy}CSV nusxa</button><button class="btn" data-act="audit-save" ${st.caps.downloads ? '' : 'hidden'}>${I.save}JSON yuklab olish</button><button class="btn ghost" data-act="audit-clear">${I.trash}Tozalash</button></div></div>
<section class="panel"><form id="f-audit" class="ctrls" novalidate>
<div class="seg" role="radiogroup" aria-label="Qamrov"><label><input type="radio" name="scope" value="run"${fl.scope === 'run' ? ' checked' : ''}>Joriy tahlil</label><label><input type="radio" name="scope" value="all"${fl.scope === 'all' ? ' checked' : ''}>Barcha tahlillar</label></div>
<div class="field" style="margin:0"><label class="sr" for="aud-agent">Agent</label><select id="aud-agent" name="agent"><option value="">Barcha agentlar</option><option value="system"${fl.agent === 'system' ? ' selected' : ''}>Tizim</option>${A.list.map((id) => `<option value="${id}"${fl.agent === id ? ' selected' : ''}>${E(A.byId[id].uz)}</option>`).join('')}</select></div>
<div class="field" style="margin:0;flex:1 1 220px"><label class="sr" for="aud-q">Qidiruv</label><input id="aud-q" name="q" type="search" placeholder="Qidiruv: harakat, tafsilot, ticker" value="${E(fl.q)}"></div></form>
${D.table(['Vaqt', 'Agent', 'Harakat', 'Tafsilot', 'Ishlatilgan ma’lumot', 'Natija'], rows, { stack: true, empty: 'Yozuv topilmadi' })}
${total > list.length ? `<p class="row" style="margin-top:10px"><span class="small muted">${E(list.length)} / ${E(total)} ko‘rsatildi</span><button class="btn sm" data-act="audit-more">Ko‘proq ko‘rsatish</button></p>` : ''}</section></div>`;
    },
  };

  /* ======================= Yakuniy hisobot ======================= */
  V.hisobot = {
    html() {
      const run = S().run;
      if (!run) return V.noRun('Yakuniy hisobot');
      const rep = AIO.report.build(run);
      S().ui.lastReport = rep;
      const le = run.res.lead;
      return `<div class="wrap">
<div class="vh"><div><h1>${E(rep.ticker)}: ${E(le ? le.data.label : 'hisobot')}</h1>${V.metaLine(run)}</div>
<div class="actions"><button class="btn primary" data-act="rep-copy">${I.copy}Markdown nusxa</button><button class="btn" data-act="rep-save-md" ${S().caps.downloads ? '' : 'hidden'}>${I.save}.md yuklab olish</button><button class="btn" data-act="rep-save-json" ${S().caps.downloads ? '' : 'hidden'}>${I.save}JSON</button></div></div>
<article class="report">${rep.simulated ? `<p>${D.tape('SIMULYATSIYA — real bozor tahlili emas')}</p>` : ''}${AIO.report.toHTML(rep)}</article></div>`;
    },
  };

  /* ======================= Agent paneli ======================= */
  V.TABS = [
    ['tahlil', 'Tahlil'],
    ['dalil', 'Dalillar'],
    ['manba', 'Manbalar'],
    ['noaniq', 'Noaniqliklar'],
    ['farq', 'Farqli xulosalar'],
    ['claude', 'Claude izohi'],
  ];
  V.drawerHTML = (id, tab) => {
    const st = S();
    const run = st.run;
    const m = A.byId[id];
    const r = st.running ? st.live[id] : run && run.res[id];
    const status = V.agentStatus(id);
    const showAI = st.settings.aiNotes && AIO.ai.available() && run && !st.running;
    const tabs = V.TABS.filter(([k]) => k !== 'claude' || showAI);
    if (!tabs.some(([k]) => k === tab)) tab = 'tahlil';
    let body = '';
    if (!r) body = `<p class="muted">${status === 'running' ? 'Agent hozir ishlamoqda…' : 'Agent hali ishga tushmagan.'}</p><h4>Vazifasi</h4><p>${E(m.role)}</p>`;
    else if (tab === 'tahlil') {
      body = `<p><b>${E(r.headline)}</b></p><p>${E(r.summary)}</p>${D.findings(r.findings)}${r.requests.length ? `<h4>So‘ralgan ma’lumotlar</h4>${D.list(r.requests.map((q) => `${q.what} — ${q.why} (muhimlik: ${q.priority})`))}` : ''}<h4>Vazifasi</h4><p class="small muted">${E(m.role)}</p>`;
    } else if (tab === 'dalil') {
      const checks = run ? run.audit.filter((e) => e.agent === id && e.kind === 'check') : [];
      body = `${r.evidence.length ? D.list(r.evidence) : '<p class="muted">Alohida dalillar ro‘yxati yo‘q — asosiy topilmalar “Tahlil” bo‘limida.</p>'}<h4>Tekshirilgan narsalar (audit)</h4>${checks.length ? D.table(['Vaqt', 'Harakat', 'Tafsilot'], checks.map((e) => [U.fmtTime(e.t), e.action, e.detail]), { stack: true }) : '<p class="muted">Yozuv yo‘q.</p>'}`;
    } else if (tab === 'manba') {
      body = r.sources.length ? D.table(['Manba', 'Provayder', 'Turi', 'As of'], r.sources.map((s) => [s.label, s.provider, AIO.report.KIND[s.kind] || s.kind || '—', U.fmtDate(s.asOf)]), { stack: true }) : '<p class="muted">Bu agent tashqi manbadan foydalanmadi.</p>';
      if (run) body += `<p class="small muted" style="margin-top:10px">Tahlil vaqti: ${E(U.fmtDateTime(r.finishedAt))} (${E(U.tzLabel())}).${run.ds.simulated ? ' Barcha manbalar — SIMULYATSIYA.' : ''}</p>`;
    } else if (tab === 'noaniq') {
      body = `${D.list(r.uncertainties) || '<p class="muted">Qayd etilmagan.</p>'}${r.requests.length ? `<h4>Ishonchni oshirish uchun kerakli ma’lumotlar</h4>${D.list(r.requests.map((q) => `${q.what} — ${q.why}`))}` : ''}`;
    } else if (tab === 'farq') {
      const res = run ? run.res : st.live;
      const others = A.VOTERS.filter((x) => x !== id && res[x]);
      const rows = others.map((x) => {
        const o = res[x];
        const opp = A.VOTERS.includes(id) && o.stance !== null && r.stance !== null && o.stance !== r.stance && Math.abs(o.stance - r.stance) === 2;
        return { cells: [{ html: `<button type="button" class="linkbtn" data-agent="${x}">${E(A.byId[x].uz)}</button>` }, { html: D.stanceChip(o.stance) }, { html: D.confMeter(o.confidence, true) }, { html: (opp ? D.tone('neg', 'Qarama-qarshi') + '<br>' : '') + E(o.headline) }] };
      });
      const rt = res.redteam;
      const against = rt && rt.data && rt.data.points ? rt.data.points.filter((p) => p.against === id || (id === 'lead' && p.severity === 'yuqori')) : [];
      const le = res.lead;
      const dis = le && le.data && le.data.disagreements ? le.data.disagreements.filter((x) => x.a === id || x.b === id || id === 'lead') : [];
      body = `${A.VOTERS.includes(id) ? `<p>Bu agent: ${D.stanceChip(r.stance)} ${D.confMeter(r.confidence, true)}</p>` : '<p class="small muted">Bu agent yo‘nalish bo‘yicha ovoz bermaydi; quyida boshqa agentlar xulosalari.</p>'}
${D.table(['Agent', 'Yo‘nalish', 'Ishonch', 'Xulosa'], rows, { stack: true })}
<h4>Red Team e’tirozlari</h4>${against.length ? `<ul class="risklist">${against.map((p) => `<li>${D.sevChip(p.severity)}<span><b>“${E(p.claim)}”</b> — ${E(p.counter)}</span></li>`).join('')}</ul>` : '<p class="muted">Bu agentga qarshi alohida e’tiroz yo‘q.</p>'}
<h4>Bosh tahlilchi qayd etgan kelishmovchiliklar</h4>${dis.length ? D.list(dis.map((x) => x.text)) : '<p class="muted">Yo‘q.</p>'}`;
    } else if (tab === 'claude') {
      const chat = (st.ui.chats[id] || []).map((h) => `<div class="msg ${h.role === 'user' ? 'u' : 'a'}"></div>`).join('');
      body = `<p class="small muted">Claude faqat shu agent natijasi va boshqa agentlar sarlavhalarini ko‘radi. U yangi ma’lumot qo‘shmaydi va savdo tavsiyasi bermaydi. Birinchi so‘rovda ruxsat so‘ralishi mumkin.</p>
<button class="btn" data-act="ai-explain" data-id="${id}">${I.spark}Oddiy tilda tushuntirish</button>
<div class="ai-out" id="ai-out" hidden></div>
<h4>Agentga savol</h4><div class="chat" id="ai-chat">${chat}</div>
<form id="f-ask" class="row" data-id="${id}"><label class="sr" for="ask-q">Savol</label><input id="ask-q" name="q" maxlength="500" placeholder="Masalan: bu xulosaga eng ko‘p nima ta’sir qildi?" style="flex:1 1 240px"><button class="btn primary" type="submit">Yuborish</button></form>`;
    }
    return `<div class="dh"><div class="top"><div><h2 id="dr-title">${E(m.name)}</h2><p class="uz">${E(m.uz)}</p></div><button class="iconbtn" data-act="drawer-close" aria-label="Panelni yopish">${I.close}</button></div>
<div class="row">${D.statusBadge(status)}${r && A.VOTERS.includes(id) ? D.stanceChip(r.stance) : ''}${r ? D.confMeter(r.confidence) : ''}${r && r.finishedAt ? `<span class="small muted">${E(U.fmtDateTime(r.finishedAt))}</span>` : ''}</div></div>
<div class="tabs" role="tablist" aria-label="Agent bo‘limlari">${tabs.map(([k, l]) => `<button role="tab" id="tab-${k}" aria-selected="${k === tab}" aria-controls="dr-body" tabindex="${k === tab ? 0 : -1}" data-tab="${k}">${l}</button>`).join('')}</div>
<div class="db" id="dr-body" role="tabpanel" aria-labelledby="tab-${tab}">${body}</div>`;
  };
})(typeof window !== 'undefined' ? window : globalThis);

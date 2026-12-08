/* Yakuniy hisobot: 10 bo‘lim. Avval tuzilma (bloklar), so‘ng HTML va Markdown ko‘rinishlari.
 * Barcha tashqi matnlar HTML’ga faqat U.esc orqali kiradi. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const A = AIO.agents;
  const RP = (AIO.report = {});

  RP.DISCLAIMER =
    'Bu hisobot tahliliy prototip natijasi: investitsiya maslahati, savdo tavsiyasi yoki kafolatlangan prognoz emas. Tizim brokerga buyurtma yubormaydi va avtomatik savdo qilmaydi. Qaror qabul qilishdan oldin ma’lumotlarni mustaqil tekshiring.';
  const KIND = { simulated: 'Simulyatsiya', user: 'Foydalanuvchi', connector: 'Connector', api: 'Server API' };
  RP.KIND = KIND;
  const TONE_TXT = { pos: 'ijobiy', neg: 'salbiy', warn: 'diqqat', neu: '' };
  const name = (id) => (A.byId[id] || {}).uz || id;
  const t = (x, tone) => ({ x: String(x === undefined || x === null ? '—' : x), tone });

  /* Kelishmovchiliklar: juftliklar ijobiy agent bo‘yicha guruhlanadi (asosiy xulosalar 9-bo‘lim jadvalida),
   * Red Team e’tirozlari alohida ro‘yxat. Hech biri yashirilmaydi. */
  const disagreeBlocks = (dis) => {
    const pairs = dis.filter((d) => d.a !== 'redteam');
    const rt = dis.filter((d) => d.a === 'redteam');
    const byA = {};
    for (const d of pairs) (byA[d.a] = byA[d.a] || []).push(d.b);
    const out = [];
    if (pairs.length) {
      out.push({ t: 'ul', title: `Kelishmovchiliklar (yashirilmaydi): ${pairs.length} juft agent qarama-qarshi yo‘nalishda`, items: Object.keys(byA).map((a) => `${name(a)} (ijobiy) ↔ ${byA[a].map(name).join(', ')} (salbiy)`) });
      out.push({ t: 'p', x: 'Har bir agentning asosiy xulosasi yuqoridagi jadvalda; dalillar va farqlar — agent kartasining “Farqlar” bo‘limida.' });
    } else out.push({ t: 'p', x: 'Agentlar orasida to‘g‘ridan-to‘g‘ri qarama-qarshi (ijobiy ↔ salbiy) xulosa yo‘q.' });
    if (rt.length) out.push({ t: 'ul', title: 'Red Team’ning jiddiy e’tirozlari', items: rt.map((d) => `${d.b === 'all' ? 'Umumiy' : name(d.b)}: ${d.text.replace(/^Red Team e’tirozi \([^)]*\): /, '')}` ) });
    return out;
  };

  RP.build = (run) => {
    const ds = run.ds;
    const res = run.res;
    const inst = ds.instrument;
    const req = run.req;
    const S = [];
    const sec = (id, title, blocks) => S.push({ num: S.length + 1, id, title, blocks: blocks.filter(Boolean) });
    const P = (x) => ({ t: 'p', x });
    const UL = (items, title) => (items && items.length ? { t: 'ul', items, title } : null);
    const KV = (rows) => ({ t: 'kv', rows });
    const TB = (head, rows, num) => ({ t: 'table', head, rows, num: num || [] });
    const NOTE = (x, tone) => ({ t: 'note', x, tone: tone || 'warn' });
    const fromFindings = (r) => KV((r.findings || []).map((f) => [f.label, t(f.value, f.tone), f.note]));
    const needs = (r) => [NOTE(`${A.STATUS.needs_data.label}: ${r.headline}. ${r.summary}`), UL((r.requests || []).map((q) => `${q.what} — ${q.why} (muhimlik: ${q.priority})`), 'Kerakli ma’lumotlar')];
    const lastT = U.last(ds.bars).t;
    const V = res.validator;

    // 1
    sec('umumiy', 'Ticker, bozor, tahlil sanasi va ma’lumot manbalari', [
      ds.simulated ? NOTE('SIMULYATSIYA: barcha raqamlar sintetik generatordan olingan. Bu real aksiya yoki real bozor tahlili emas.', 'neg') : null,
      KV([
        ['Ticker', t(inst.ticker)],
        ['Kompaniya', t(inst.name)],
        ['Bozor / birja', t(`${req.market}${inst.exchange && inst.exchange !== req.market ? ' · ' + inst.exchange : ''}`)],
        ['Sektor', t(inst.sector)],
        ['Valyuta', t(inst.currency)],
        ['Tahlil davri', t((A.PERIOD[req.period] || {}).label || req.period)],
        ['Investitsiya ufqi', t((A.HORIZON[req.horizon] || {}).label || req.horizon)],
        ['Benchmark', t(ds.benchmark ? ds.benchmark.ticker : req.benchmark ? `${req.benchmark} (ma’lumot yo‘q)` : 'Ko‘rsatilmagan')],
        ['Ma’lumot rejimi', t(run.providerName + (ds.simulated ? ' — SIMULYATSIYA' : ''), ds.simulated ? 'neg' : 'neu')],
        ['Tahlil vaqti', t(`${U.fmtDateTime(run.finishedAt)} (${U.tzLabel()})`)],
        ['Narx ma’lumoti holati (as of)', t(`${U.fmtDate(lastT)} yopilishi`)],
      ]),
      TB(
        ['Manba', 'Provayder', 'Turi', 'As of', 'Olingan vaqt', 'Izoh'],
        ds.sources.map((s) => [s.label, s.provider, KIND[s.kind] || s.kind, U.fmtDate(s.asOf), U.fmtDateTime(s.retrievedAt), s.note || ''])
      ),
    ]);

    // 2
    const needAgents = A.list.filter((id) => res[id] && res[id].status === 'needs_data');
    sec('sifat', 'Ma’lumot sifati va yetishmayotgan qismlar', [
      V ? P(`${V.headline}. ${V.summary}`) : null,
      V && V.data.checks ? TB(['Tekshiruv', 'Natija', 'Izoh'], V.data.checks.map((c) => [c.label, t(c.status === 'pass' ? 'O‘tdi' : c.status === 'warn' ? 'Ogohlantirish' : c.status === 'fail' ? 'Muammo' : 'Ma’lumot', c.status === 'pass' ? 'pos' : c.status === 'fail' ? 'neg' : 'warn'), c.detail])) : null,
      V && V.data.conflicts && V.data.conflicts.length ? UL(V.data.conflicts.map((c) => `${c.what}: ${c.detail}`), 'Manbalar orasidagi ziddiyatlar') : null,
      UL(needAgents.map((id) => `${name(id)}: ${res[id].headline}`), 'Ma’lumot yetishmagani uchun to‘liq ishlamagan agentlar'),
      V ? UL(V.requests.map((q) => `${q.what} — ${q.why}`), 'Validator so‘ragan ma’lumotlar') : null,
      V ? P(`Ishonch chegarasi: ${U.confLabel(V.data.cap).toLowerCase()} (${U.fmtPct(V.data.cap, 0)}). Boshqa agentlarning ishonch darajasi bu chegaradan oshmaydi.`) : null,
    ]);

    // 3
    const Fu = res.fundamental;
    sec('fundamental', 'Kompaniya va fundamental holat', Fu && Fu.status === 'done' ? [P(Fu.headline + '.'), fromFindings(Fu), P(Fu.summary), UL(Fu.uncertainties, 'Cheklovlar')] : Fu ? needs(Fu) : [NOTE('Fundamental tahlil bajarilmadi.')]);

    // 4
    const Te = res.technical;
    const Qu = res.quant;
    const b4 = [];
    if (Te && Te.status === 'done') {
      const d = Te.data;
      b4.push(P(Te.summary));
      b4.push(UL(d.trend.evidence, 'Trend asoslari'));
      const lv = d.levels.supports.map((x) => ['Support', U.fmtNum(x.price), U.fmtPct(x.distPct, 1, true), String(x.touches), x.label]).concat(d.levels.resistances.map((x) => ['Resistance', U.fmtNum(x.price), U.fmtPct(x.distPct, 1, true), String(x.touches), x.label]));
      if (lv.length) b4.push(TB(['Turi', 'Daraja', 'Masofa', 'Sinovlar', 'Kuchi'], lv, [1, 2, 3]));
      if (d.patterns.length) {
        b4.push(TB(['Pattern', 'Holat', 'Yo‘nalish', 'Tasdiqlanish sharti', 'Bekor bo‘lish darajasi', 'Nazariy mo‘ljal'], d.patterns.map((p) => [p.name, t(p.statusLabel, p.status === 'confirmed' ? 'pos' : p.status === 'invalidated' ? 'neg' : 'warn'), p.bias > 0 ? 'Ijobiy' : p.bias < 0 ? 'Salbiy' : 'Neytral', p.confirm.rule, `${U.fmtNum(p.invalid.level)} — ${p.invalid.rule}`, p.target ? `${U.fmtNum(p.target.level)} (${p.target.note})` : '—'])));
        for (const p of d.patterns.filter((x) => x.status !== 'invalidated').slice(0, 3)) b4.push(UL(p.conditions.concat(p.limitations.map((l) => 'Cheklov: ' + l)), `${p.name}: shartlar va cheklovlar`));
      } else b4.push(P('Joriy qoidalar bo‘yicha aniq grafik pattern topilmadi. Bu “pattern yo‘q” degani emas — faqat tizim qoidalariga mos shakl aniqlanmadi.'));
      b4.push(UL(Te.uncertainties, 'Texnik tahlil cheklovlari'));
    } else if (Te) b4.push(...needs(Te));
    if (Qu && Qu.status === 'done') {
      const q = Qu.data;
      b4.push(P(`Statistik tekshiruv (Quant): ${q.verdict} Davr: ${U.fmtDate(q.statsFull.from)} – ${U.fmtDate(q.statsFull.to)} (${q.statsFull.n} kunlik daromad). Taxminlar: ${q.assumptions.exec}; komissiya ${q.assumptions.costBps} bp, slippage ${q.assumptions.slipBps} bp.`));
      b4.push(TB(['Qoida', 'Natija', 'Ushlab turish', 'Savdolar', 't-stat', 'Maks. pasayish', 'Baho'], q.bts.filter((b) => b.full).map((b) => [b.name, U.fmtPct(b.full.total, 1, true), U.fmtPct(b.full.buyHold, 1, true), String(b.full.trades), U.fmtNum(b.full.tStat, 2), U.fmtPct(b.full.mdd, 1), t(b.significant ? 'Tarixda ahamiyatli' : 'Ahamiyatsiz', b.significant ? 'pos' : 'warn')]), [1, 2, 3, 4, 5]));
      b4.push(NOTE('Tarixiy natija kelajak kafolati emas: backtest o‘tmishdagi ma’lumotga moslashgan bo‘lishi mumkin.', 'warn'));
    }
    sec('texnik', 'Trend, grafik patternlar, tasdiqlanish shartlari va bekor bo‘lish darajalari', b4);

    // 5
    const Ne = res.news;
    const b5 = [];
    if (Ne && Ne.status === 'done') {
      b5.push(P(Ne.summary));
      if (Ne.data.items.length) b5.push(TB(['Sana', 'Manba', 'Sarlavha', 'Baho', 'Usul'], Ne.data.items.slice(0, 12).map((x) => [U.fmtDate(x.date), x.source, x.headline, t(x.s > 0 ? 'Ijobiy' : x.s < 0 ? 'Salbiy' : 'Neytral', x.s > 0 ? 'pos' : x.s < 0 ? 'neg' : 'neu'), x.how])));
      if (Ne.data.cats.length) b5.push(TB(['Sana', 'Hodisa', 'Ahamiyat', 'Manba'], Ne.data.cats.map((c) => [U.fmtDate(c.date), c.event, c.importance || '—', c.source || '—'])));
      b5.push(UL(Ne.uncertainties, 'Cheklovlar'));
    } else if (Ne) b5.push(...needs(Ne));
    sec('yangiliklar', 'Yangiliklar va yaqin katalizatorlar', b5);

    // 6
    const Ri = res.risk;
    const Ma = res.macro;
    const b6 = [];
    if (Ri && Ri.status === 'done') {
      const sc = Ri.data.scen;
      b6.push(P(`${sc.h} savdo kunlik ufq uchun ssenariylar ${sc.method === 'empirical' ? `${sc.windows} ta tarixiy oynaning taqsimotidan` : 'lognormal taxmindan (tarix qisqa bo‘lgani uchun)'} olingan. Bu prognoz emas, balki o‘tmishda kuzatilgan o‘zgarishlar diapazoni.`));
      b6.push(TB(['Ssenariy', `${sc.h} kunlik o‘zgarish`, 'Taxminiy narx', 'Tarixiy chastota', 'Qachon ro‘y berishi mumkin'], sc.list.map((x) => [x.name, U.fmtPct(x.ret, 1, true), `${U.fmtNum(x.price)} ${inst.currency}`, x.freq, x.note]), [1, 2]));
    } else if (Ri) b6.push(...needs(Ri));
    if (Ma && Ma.status === 'done') b6.push(P(`Makro fon: ${Ma.headline}.`));
    if (Fu && Fu.status === 'done') b6.push(P(`Fundamental fon: ${Fu.headline}.`));
    sec('ssenariylar', 'Bull, base va bear ssenariylari', b6);

    // 7
    const Rt = res.redteam;
    const b7 = [];
    if (Ri && Ri.status === 'done') {
      const d = Ri.data;
      b7.push(fromFindings(Ri));
      if (d.stops.list.length) b7.push(TB(['Stop nomzodi', 'Daraja', 'Masofa', 'Risk/reward', 'Asos'], d.stops.list.map((s) => [s.name, U.fmtNum(s.level), U.fmtPct(s.dist, 1, true), U.fmtNum(s.rr, 2), s.why]), [1, 2, 3]));
      b7.push(P(`Risk/reward mo‘ljali: ${d.stops.targetSrc}. Stop darajalari ehtimoliy nuqtalar; gap paytida bajarilish narxi kafolatlanmaydi.`));
      if (d.sizing) b7.push(NOTE(`Taxminiy pozitsiya hajmi: ${U.fmtInt(d.sizing.shares)} dona (≈ ${U.fmtMoney(d.sizing.value, run.settings.accountCurrency, 0)}), ${d.limits.sample ? 'NAMUNA' : 'siz kiritgan'} kapital ${U.fmtMoney(d.limits.capital, run.settings.accountCurrency, 0)} va ${d.limits.riskPct}% risk asosida. Bu taxminiy hisob, buyurtma emas.`, 'neu'));
      b7.push(UL(d.breaches, 'Risk chegaralari buzilishi'));
    } else if (Ri) b7.push(...needs(Ri));
    if (Rt && Rt.status === 'done') b7.push(UL(Rt.data.points.map((p) => `[${p.severity}] ${p.against === 'all' ? 'Umumiy' : name(p.against)} — “${p.claim}”: ${p.counter}`), 'Red Team: asosiy qarshi dalillar va pasayish omillari'));
    if (Rt && Rt.status === 'done') b7.push(UL(Rt.data.unconsidered, 'Ko‘rib chiqilmagan xavflar'));
    sec('risklar', 'Asosiy risklar, ehtimoliy pasayish omillari va risk/reward', b7);

    // 8
    const Po = res.portfolio;
    const b8 = [];
    if (Po && Po.status === 'done') {
      const d = Po.data;
      b8.push(P(Po.summary));
      b8.push(fromFindings(Po));
      const secs = [...new Set(Object.keys(d.sB).concat(Object.keys(d.sA)))];
      b8.push(TB(['Sektor', 'Hozir', 'Qo‘shilgandan keyin'], secs.map((k) => [k, U.fmtPct(d.sB[k] || 0, 1), t(U.fmtPct(d.sA[k] || 0, 1), d.breach.includes(k) ? 'neg' : 'neu')]), [1, 2]));
      if (d.corr && d.corr.names.length > 1) b8.push(TB([''].concat(d.corr.names), d.corr.names.map((n, i) => [n].concat(d.corr.m[i].map((v) => U.fmtNum(v, 2)))), d.corr.names.map((_, i) => i + 1)));
      b8.push(UL(Po.uncertainties, 'Cheklovlar'));
    } else if (Po) b8.push(...needs(Po));
    sec('portfel', 'Portfelga ta’siri', b8);

    // 9
    const Le = res.lead;
    const rows9 = A.list.map((id) => {
      const r = res[id];
      if (!r) return [name(id), 'Ishlamadi', '—', '—', '—'];
      return [name(id), t((A.STATUS[r.status] || {}).label || r.status, r.status === 'done' ? 'pos' : r.status === 'error' ? 'neg' : 'warn'), id === 'redteam' || id === 'validator' || id === 'lead' ? 'Ovoz bermaydi' : t(U.stanceLabel(r.stance), r.stance === 1 ? 'pos' : r.stance === -1 ? 'neg' : 'neu'), U.isNum(r.confidence) ? `${U.confLabel(r.confidence)} (${U.fmtPct(r.confidence, 0)})` : '—', r.headline];
    });
    sec('kelishuv', 'Agentlar kelishgan va kelishmagan fikrlar', [
      TB(['Agent', 'Holat', 'Yo‘nalish', 'Ishonch', 'Asosiy xulosa'], rows9),
      Le ? UL(Le.data.agreements.map((a) => a.text), 'Kelishgan guruhlar') : null,
      ...(Le ? disagreeBlocks(Le.data.disagreements) : []),
    ]);

    // 10
    const b10 = [];
    if (Le) {
      const d = Le.data;
      b10.push(NOTE(`${d.label}. Ishonch darajasi: ${U.confLabel(Le.confidence).toLowerCase()} (${U.fmtPct(Le.confidence, 0)}).`, 'neu'));
      b10.push(KV([
        ['Konsensus balli (−1…+1)', t(U.fmtSigned(d.score, 2), d.score > 0.12 ? 'pos' : d.score < -0.12 ? 'neg' : 'neu'), 'Ufq va ishonch bo‘yicha vaznlangan'],
        ['Agentlar kelishuvi', t(U.fmtPct(d.agreement, 0)), '100% — hammasi bir xil yo‘nalishda'],
        ['Ovoz bergan agentlar', t(String(d.voters.length)), d.missing.length ? `Kirmadi: ${d.missing.map(name).join(', ')}` : 'Hammasi'],
        ['Ma’lumot ishonchliligi chegarasi', t(V ? `${U.confLabel(V.data.cap)} (${U.fmtPct(V.data.cap, 0)})` : '—'), V ? V.data.reliabilityLabel : ''],
      ]));
      b10.push(P(Le.summary));
      b10.push(UL(d.changers, 'Xulosani o‘zgartirishi mumkin bo‘lgan shartlar'));
      b10.push(UL(d.nextSteps.map((q) => `${q.what} — ${q.why} (muhimlik: ${q.priority})`), 'Tekshirish uchun keyingi qadamlar'));
    }
    b10.push(NOTE(RP.DISCLAIMER, 'warn'));
    sec('xulosa', 'Yakuniy xulosa, ishonch darajasi va xulosani o‘zgartirishi mumkin bo‘lgan shartlar', b10);

    return {
      title: `${inst.ticker} — tahlil hisoboti`,
      ticker: inst.ticker,
      simulated: !!ds.simulated,
      generatedAt: run.finishedAt,
      asOf: lastT,
      provider: run.providerName,
      sections: S,
      disclaimer: RP.DISCLAIMER,
    };
  };

  /* ---------- HTML ---------- */
  const E = U.esc;
  const ICON = {
    pos: '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    neg: '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    warn: '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2l6.5 12h-13z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 6.5v3.5M8 11.6v1" stroke="currentColor" stroke-width="1.6"/></svg>',
    neu: '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.6" fill="currentColor"/></svg>',
  };
  RP.ICON = ICON;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/;
  const cellHTML = (c) => (c && typeof c === 'object' ? (c.tone && c.tone !== 'neu' ? `<span class="tone tone-${c.tone}">${ICON[c.tone]}${E(c.x)}</span>` : E(c.x)) : E(c));
  const blockHTML = (b) => {
    if (b.t === 'p') return `<p>${E(b.x)}</p>`;
    if (b.t === 'note') return `<div class="note note-${b.tone}" role="note">${ICON[b.tone] || ''}<p>${E(b.x)}</p></div>`;
    if (b.t === 'ul') return `${b.title ? `<h4>${E(b.title)}</h4>` : ''}<ul>${b.items.map((i) => `<li>${E(i)}</li>`).join('')}</ul>`;
    if (b.t === 'kv') return `<dl class="kv">${b.rows.map((r) => `<div><dt>${E(r[0])}</dt><dd>${cellHTML(r[1])}${r[2] ? `<small>${E(r[2])}</small>` : ''}</dd></div>`).join('')}</dl>`;
    if (b.t === 'table') {
      const stack = b.head.length > 4 && b.num.length < 3 ? ' stack' : '';
      const cls = (c, i) => (b.num.includes(i) ? ' class="num"' : DATE_RE.test(typeof c === 'object' && c ? c.x : String(c)) ? ' class="nw"' : '');
      return `<div class="scroll"><table class="tbl${stack}"><thead><tr>${b.head.map((h, i) => `<th${b.num.includes(i) ? ' class="num"' : ''}>${E(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c, i) => `<td data-l="${E(b.head[i])}"${cls(c, i)}>${cellHTML(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    return '';
  };
  RP.toHTML = (rep) =>
    `<nav class="scroll seclinks" aria-label="Hisobot bo‘limlari">${rep.sections.map((s) => `<a href="#hisobot" data-sec="rep-${s.id}">${s.num}. ${E(s.title.split(',')[0])}</a>`).join('')}</nav>` +
    rep.sections.map((s) => `<section class="rep-sec" id="rep-${s.id}"><h3><span class="secno">${s.num}</span>${E(s.title)}</h3>${s.blocks.map(blockHTML).join('')}</section>`).join('');

  /* ---------- Markdown ---------- */
  const md = (s) => String(s === undefined || s === null ? '' : s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const cellMD = (c) => (c && typeof c === 'object' ? c.x + (TONE_TXT[c.tone] && !/ijobiy|salbiy/i.test(c.x) ? ` (${TONE_TXT[c.tone]})` : '') : c);
  const blockMD = (b) => {
    if (b.t === 'p') return b.x;
    if (b.t === 'note') return `> ${b.x}`;
    if (b.t === 'ul') return (b.title ? `**${b.title}**\n\n` : '') + b.items.map((i) => `- ${i}`).join('\n');
    if (b.t === 'kv') return b.rows.map((r) => `- **${r[0]}:** ${cellMD(r[1])}${r[2] ? ` — ${r[2]}` : ''}`).join('\n');
    if (b.t === 'table') return `| ${b.head.map(md).join(' | ')} |\n| ${b.head.map((_, i) => (b.num.includes(i) ? '---:' : '---')).join(' | ')} |\n` + b.rows.map((r) => `| ${r.map((c) => md(cellMD(c))).join(' | ')} |`).join('\n');
    return '';
  };
  RP.toMarkdown = (rep) =>
    `# ${rep.title}\n\n${rep.simulated ? '> **SIMULYATSIYA** — sintetik ma’lumot, real bozor tahlili emas.\n\n' : ''}Yaratilgan: ${U.fmtDateTime(rep.generatedAt)} (${U.tzLabel()}) · Narx holati: ${U.fmtDate(rep.asOf)} · Manba: ${rep.provider}\n\n` +
    rep.sections.map((s) => `## ${s.num}. ${s.title}\n\n${s.blocks.map(blockMD).join('\n\n')}`).join('\n\n') +
    `\n\n---\n\n${rep.disclaimer}\n`;

  /* ---------- Ovozli o‘qish uchun matn (Claude tts) ---------- */
  // Belgilar va jadvallar o‘qishga moslanadi; har bir qator ≤ 1800 belgi, jami ≤ 100 qator (platforma chegarasi).
  const SAY_MAX = 1800;
  const OYLAR = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  const sayClean = (s) =>
    String(s === undefined || s === null ? '' : s)
      .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y, mo, d) => `${y}-yil ${+d}-${OYLAR[+mo - 1] || mo}`)
      .replace(/(\d)\s?–\s?(\d)/g, '$1 dan $2 gacha ')
      .replace(/(^|[\s(])[−–-](?=\d)/g, '$1minus ')
      .replace(/(^|[\s(])\+(?=\d)/g, '$1plyus ')
      .replace(/…/g, ' dan ')
      .replace(/[|*_#>`]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const cellSay = (c) => sayClean(c && typeof c === 'object' ? c.x + (TONE_TXT[c.tone] && !/ijobiy|salbiy/i.test(c.x) ? ` (${TONE_TXT[c.tone]})` : '') : c);
  const blockSay = (b) => {
    if (b.t === 'p') return sayClean(b.x);
    if (b.t === 'note') return sayClean(b.x);
    if (b.t === 'ul') return (b.title ? sayClean(b.title) + ': ' : '') + b.items.map((i) => sayClean(i).replace(/[.;]?$/, '.')).join(' ');
    if (b.t === 'kv') return b.rows.map((r) => `${sayClean(r[0])}: ${cellSay(r[1])}${r[2] ? ', ' + sayClean(r[2]) : ''}.`).join(' ');
    if (b.t === 'table') {
      const rows = b.rows.slice(0, 8).map((r) => r.map((c, i) => (i === 0 ? cellSay(c) : `${sayClean(b.head[i])} ${cellSay(c)}`)).join(', ') + '.');
      return rows.join(' ') + (b.rows.length > 8 ? ` Jadvalda yana ${b.rows.length - 8} ta qator bor, ularni ekranda ko‘ring.` : '');
    }
    return '';
  };
  const chunks = (text) => {
    const out = [];
    let rest = text;
    while (rest.length > SAY_MAX) {
      let cut = rest.lastIndexOf('. ', SAY_MAX);
      if (cut < SAY_MAX / 2) cut = rest.lastIndexOf(' ', SAY_MAX);
      if (cut <= 0) cut = SAY_MAX;
      out.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) out.push(rest);
    return out;
  };
  /** Hisobotni o‘qish qatorlariga aylantirish. mode: 'full' (10 bo‘lim) yoki 'short' (kirish + yakuniy xulosa). */
  RP.toSpeech = (rep, mode = 'short') => {
    const lines = [];
    const push = (id, label, text) => {
      for (const t of chunks(text)) if (t) lines.push({ id, label, text: t });
    };
    push('intro', 'Kirish', `${sayClean(rep.title)}. ${rep.simulated ? 'Diqqat: bu SIMULYATSIYA, sintetik ma’lumot, real bozor tahlili emas. ' : ''}Narx holati ${sayClean(U.fmtDate(rep.asOf))} sanasiga. Manba: ${sayClean(rep.provider)}.`);
    const secs = mode === 'short' ? rep.sections.filter((s, i) => i === 0 || s.id === 'xulosa') : rep.sections;
    for (const s of secs) {
      const label = `${s.num}. ${s.title.split(',')[0]}`;
      push(s.id, label, `Bo‘lim ${s.num}. ${sayClean(s.title)}. ` + s.blocks.filter((b) => !(b.t === 'note' && b.x === rep.disclaimer)).map((b) => (mode === 'short' && b.t === 'table' ? 'Jadvalni ekranda ko‘ring.' : blockSay(b))).filter(Boolean).join(' '));
    }
    push('disc', 'Ogohlantirish', sayClean(rep.disclaimer));
    return lines.slice(0, 100);
  };
})(typeof window !== 'undefined' ? window : globalThis);

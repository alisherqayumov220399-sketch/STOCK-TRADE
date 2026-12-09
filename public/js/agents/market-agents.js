/* Agentlar 4, 5, 7, 8: Technical & Pattern, Quant, Risk Manager, Portfolio & Correlation. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const I = AIO.ind;
  const P = AIO.patterns;
  const Q = AIO.quant;
  const R = AIO.risk;
  const A = AIO.agents;

  /** Texnik asoslar (pivot, daraja, trend, pattern) — bir marta hisoblanadi va ctx ichida saqlanadi. */
  A.techBasics = (ctx) => {
    if (ctx._tech) return ctx._tech;
    const bars = ctx.ds.bars;
    const n = bars.length;
    const ind = ctx.ind;
    if (n < 30) return (ctx._tech = null);
    const k = U.clamp(Math.round(ctx.settings.pivotK || 5), 2, 10);
    const piv = P.pivots(bars, k);
    const atrL = ind.atr14[n - 1];
    const lookback = U.clamp(ctx.periodBars || 252, 63, 504);
    const levels = P.levels(bars, piv, atrL, lookback);
    const trend = P.trend(bars, ind, piv);
    const patterns = P.detect(bars, piv, { c: ind.c, atrL, rsi: ind.rsi14, sma50: ind.sma50, sma200: ind.sma200, volAvg20: ind.volAvg20 });
    return (ctx._tech = { piv, atrL, lookback, levels, trend, patterns, k });
  };

  const mom = (c, k) => (c.length > k ? c[c.length - 1] / c[c.length - 1 - k] - 1 : NaN);

  /* ======================= 4. TECHNICAL & PATTERN ======================= */
  A.register('technical', {
    needs: ['validator'],
    run(ctx) {
      const r = A.result('technical');
      const ds = ctx.ds;
      const bars = ds.bars;
      const n = bars.length;
      if (n < 60) {
        r.status = 'needs_data';
        r.headline = `Narx tarixi texnik tahlil uchun juda qisqa (${n} bar)`;
        r.summary = 'Trend, support/resistance va patternlarni baholash uchun kamida 60, ishonchli natija uchun 250+ kunlik OHLCV kerak.';
        r.requests.push({ what: 'Kamida 60 (tavsiya 250+) kunlik OHLCV', why: 'Texnik indikatorlar va patternlar uchun', priority: 'yuqori' });
        return r;
      }
      const ind = ctx.ind;
      const T = A.techBasics(ctx);
      const { levels, trend, patterns } = T;
      const c = ind.c;
      const last = c[n - 1];
      const rsi = ind.rsi14[n - 1];
      const hist = ind.macd.hist[n - 1];
      const histPrev = ind.macd.hist[n - 2];
      const bbU = ind.bb.up[n - 1];
      const bbL = ind.bb.lo[n - 1];
      const pctB = U.isNum(bbU) && bbU > bbL ? (last - bbL) / (bbU - bbL) : NaN;
      const vAvg = ind.volAvg20[n - 2];
      const volRatio = vAvg > 0 ? bars[n - 1].v / vAvg : NaN;
      const m1 = mom(c, 21);
      const m3 = mom(c, 63);
      const m6 = mom(c, 126);
      const rangePos = levels.hi52 > levels.lo52 ? (last - levels.lo52) / (levels.hi52 - levels.lo52) : NaN;
      const s50 = ind.sma50[n - 1];
      const ext50 = U.isNum(s50) ? last / s50 - 1 : NaN;

      const trendPart = trend.maxScore ? trend.score / trend.maxScore : 0;
      let patPart = 0;
      for (const p of patterns) {
        if (p.status === 'confirmed') patPart += 0.3 * p.bias;
        else if (p.status === 'forming') patPart += 0.1 * p.bias;
      }
      patPart = U.clamp(patPart, -0.4, 0.4);
      let osc = 0;
      if (rsi > 70) osc -= 0.1;
      else if (rsi < 30) osc += 0.1;
      if (U.isNum(hist)) osc += hist > 0 ? 0.05 : -0.05;
      const total = U.clamp(0.6 * trendPart + patPart + osc, -1, 1);
      r.stance = total > 0.2 ? 1 : total < -0.2 ? -1 : 0;
      const nConf = patterns.filter((p) => p.status === 'confirmed').length;
      r.confidence = A.capConf(ctx, 0.3 + 0.25 * trend.strength + (n >= 250 ? 0.1 : 0) + (nConf ? 0.05 : 0));

      const sup = levels.supports[0];
      const res = levels.resistances[0];
      const F = r.findings;
      F.push({ label: 'Trend', value: trend.label, note: `Ball ${trend.score > 0 ? '+' : ''}${trend.score} / ±${trend.maxScore}; 60 kunlik qiyalik yillik ${U.fmtPct(trend.slopeAnn, 0, true)}`, tone: trend.dir === 'up' ? 'pos' : trend.dir === 'down' ? 'neg' : 'neu' });
      F.push({ label: 'Eng yaqin support', value: sup ? U.fmtNum(sup.price) : 'Topilmadi', note: sup ? `${U.fmtPct(sup.distPct, 1, true)} masofada; ${sup.touches} marta sinalgan; ${sup.label}` : `So‘nggi ${T.lookback} kunda aniq support klasteri yo‘q`, tone: 'neu' });
      F.push({ label: 'Eng yaqin resistance', value: res ? U.fmtNum(res.price) : 'Topilmadi', note: res ? `${U.fmtPct(res.distPct, 1, true)} masofada; ${res.touches} marta sinalgan; ${res.label}` : 'Narx tarixiy cho‘qqi yaqinida yoki aniq klaster yo‘q', tone: 'neu' });
      F.push({ label: 'RSI(14)', value: U.fmtNum(rsi, 1), note: rsi > 70 ? 'Haddan tashqari sotib olingan zona (>70)' : rsi < 30 ? 'Haddan tashqari sotilgan zona (<30)' : 'Neytral zona (30–70)', tone: rsi > 70 || rsi < 30 ? 'warn' : 'neu' });
      F.push({ label: 'MACD gistogrammasi', value: U.fmtSigned(hist, 3), note: U.isNum(histPrev) && Math.sign(hist) !== Math.sign(histPrev) ? 'Oxirgi kunda ishorasi o‘zgardi' : hist > 0 ? 'Impuls ijobiy' : 'Impuls salbiy', tone: hist > 0 ? 'pos' : 'neg' });
      F.push({ label: 'Bollinger %B', value: U.fmtNum(pctB, 2), note: pctB > 1 ? 'Yuqori chiziqdan tashqarida' : pctB < 0 ? 'Pastki chiziqdan tashqarida' : 'Kanal ichida', tone: 'neu' });
      F.push({ label: 'Hajm (oxirgi kun / 20 kunlik o‘rtacha)', value: U.isNum(volRatio) ? U.fmtNum(volRatio, 2) + '×' : '—', note: U.isNum(volRatio) ? (volRatio >= 1.5 ? 'Odatdagidan sezilarli yuqori' : volRatio < 0.6 ? 'Odatdagidan past' : 'Odatiy') : 'Hajm ma’lumoti yo‘q', tone: 'neu' });
      F.push({ label: 'Impuls (1 / 3 / 6 oy)', value: `${U.fmtPct(m1, 1, true)} / ${U.fmtPct(m3, 1, true)} / ${U.fmtPct(m6, 1, true)}`, note: '21, 63 va 126 savdo kuni', tone: A.tone(m3, 0.03, -0.03) });
      F.push({ label: '52 haftalik diapazondagi o‘rni', value: U.fmtPct(rangePos, 0), note: `Past ${U.fmtNum(levels.lo52)} — yuqori ${U.fmtNum(levels.hi52)}`, tone: 'neu' });

      r.evidence = trend.evidence.slice();
      for (const p of patterns.slice(0, 5)) {
        r.evidence.push(`${p.name} — ${p.statusLabel}. Tasdiq: ${p.confirm.rule}. Bekor bo‘lish: ${p.invalid.rule}.`);
      }
      const active = patterns.filter((p) => p.status !== 'invalidated');
      const patTxt = active.length ? active.map((p) => `${p.name.split(' (')[0]} (${p.statusLabel.toLowerCase()})`).slice(0, 2).join(', ') : 'faol pattern yo‘q';
      r.headline = `Trend: ${trend.label.toLowerCase()}; ${patTxt}`;
      r.summary = `Kunlik grafik bo‘yicha trend ${trend.label.toLowerCase()} (${trend.score}/${trend.maxScore}). ${sup ? `Eng yaqin support ≈ ${U.fmtNum(sup.price)}` : 'Aniq support yo‘q'}${res ? `, resistance ≈ ${U.fmtNum(res.price)}` : ''}. RSI ${U.fmtNum(rsi, 0)}. ${patterns.length ? `${patterns.length} ta pattern aniqlandi (${patterns.filter((p) => p.status === 'confirmed').length} tasdiqlangan, ${patterns.filter((p) => p.status === 'forming').length} shakllanmoqda, ${patterns.filter((p) => p.status === 'invalidated').length} bekor bo‘lgan).` : 'Qoidalarga mos pattern topilmadi.'} Patternlar ehtimoliy belgilar — har biri bekor bo‘lish darajasi bilan berilgan.`;
      r.sources = A.srcFrom(ds, ['px']);
      r.uncertainties = [
        'Patternlar oddiy, tushuntiriladigan qoidalar bilan aniqlanadi; inson tahlilchisi boshqacha chizishi mumkin.',
        'Tasdiqlangan pattern ham ko‘p hollarda kutilgan natijani bermaydi; nazariy mo‘ljal prognoz emas.',
        'Faqat kunlik barlar: sessiya ichidagi harakatlar va gaplar ko‘rinmaydi.',
        `Support/resistance so‘nggi ${T.lookback} kunlik pivotlarni klasterlash orqali taxminan topildi (pivot oynasi k=${T.k}).`,
      ];
      if (!bars.some((b) => b.v > 0)) {
        r.uncertainties.push('Hajm ma’lumoti yo‘q — breakout tasdig‘i baholanmadi.');
        r.requests.push({ what: 'Hajm (volume) ustuni', why: 'Breakout va pattern tasdig‘i uchun', priority: 'o‘rta' });
      }
      if (n < 200) r.requests.push({ what: '200+ kunlik tarix', why: 'SMA200 va uzoq muddatli trend uchun', priority: 'o‘rta' });
      r.data = { trend, levels, patterns, rsi, hist, pctB, volRatio, m1, m3, m6, rangePos, ext50, lookback: T.lookback, atr: T.atrL, total };
      r.log.push({ action: 'Trend va darajalar hisoblandi', detail: `${trend.label}; support ${sup ? U.fmtNum(sup.price) : '—'}, resistance ${res ? U.fmtNum(res.price) : '—'}`, inputs: ['px'] });
      r.log.push({ action: 'Patternlar skaner qilindi', detail: patterns.length ? patterns.map((p) => `${p.name} [${p.statusLabel}]`).join('; ') : 'topilmadi', inputs: ['px'] });
      return r;
    },
  });

  /* ======================= 5. QUANT & MODEL VALIDATION ======================= */
  A.register('quant', {
    needs: ['validator'],
    run(ctx) {
      const r = A.result('quant');
      const ds = ctx.ds;
      const bars = ds.bars;
      const n = bars.length;
      if (n < 120) {
        r.status = 'needs_data';
        r.headline = `Statistik sinov uchun tarix yetarli emas (${n} bar)`;
        r.summary = 'Kamida 120, tavsiya etilgan 500+ kunlik narx tarixi kerak. Kichik tanlanmada statistik xulosa chiqarilmaydi.';
        r.requests.push({ what: '500+ kunlik OHLCV tarixi', why: 'Backtest va hodisa tadqiqoti uchun yetarli tanlanma', priority: 'yuqori' });
        return r;
      }
      const ind = ctx.ind;
      const bench = ds.benchmark && ds.benchmark.bars;
      const rf = (ctx.settings.rf || 0) / 100;
      const pb = Math.min(n - 1, ctx.periodBars || 252);
      const stats = Q.stats(bars.slice(n - 1 - pb), bench, rf);
      const statsFull = Q.stats(bars, bench, rf);
      const opts = { costBps: ctx.settings.costBps ?? 10, slipBps: ctx.settings.slipBps ?? 5 };
      const bts = [];
      for (const id of Object.keys(Q.STRATEGIES)) {
        const S = Q.STRATEGIES[id];
        if (n - S.warmup < 60) {
          bts.push({ id, name: S.name, rule: S.rule, skipped: `Isitish davri (${S.warmup} kun) uchun tarix yetarli emas` });
          continue;
        }
        const full = Q.backtest(bars, ind, id, Object.assign({ from: S.warmup }, opts));
        let is = null;
        let oos = null;
        if (n - S.warmup >= 240) {
          const mid = Math.floor((S.warmup + n - 1) / 2);
          is = Q.backtest(bars, ind, id, Object.assign({ from: S.warmup, to: mid }, opts));
          oos = Q.backtest(bars, ind, id, Object.assign({ from: mid, to: n - 1 }, opts));
        }
        const flags = [];
        if (full.trades < 30) flags.push(`Kichik tanlanma: ${full.trades} ta savdo (kamida 30 tavsiya etiladi)`);
        if (!(Math.abs(full.tStat) >= 2)) flags.push(`t-statistika ${U.fmtNum(full.tStat, 2)} — statistik ahamiyatsiz (|t| < 2)`);
        let stable = true;
        if (is && oos) {
          const a = is.total - is.buyHold;
          const b = oos.total - oos.buyHold;
          if (Math.sign(a) !== Math.sign(b)) {
            stable = false;
            flags.push('Birinchi va ikkinchi yarim davr natijalari qarama-qarshi — barqaror emas');
          }
        } else flags.push('Davrlarga bo‘lib tekshirish (IS/OOS) uchun tarix qisqa');
        if (full.exposure < 0.15) flags.push(`Bozorda bo‘lish ulushi past (${U.fmtPct(full.exposure, 0)})`);
        const significant = full.trades >= 30 && Math.abs(full.tStat) >= 2 && stable;
        bts.push({ id, name: S.name, rule: S.rule, full, is, oos, flags, significant, stable });
      }
      const fwd = U.clamp(ctx.horizon.days, 5, 63);
      const rsi = ind.rsi14[n - 1];
      const recent = (idxs) => idxs.length && n - 1 - idxs[idxs.length - 1] <= 60;
      const kinds = [
        { kind: 'rsi_lt30', name: 'RSI 30 dan pastga tushgan kunlar', rel: rsi < 35 },
        { kind: 'rsi_gt70', name: 'RSI 70 dan oshgan kunlar', rel: rsi > 65 },
        { kind: 'golden', name: 'Golden cross (SMA50 > SMA200)', rel: null },
        { kind: 'death', name: 'Death cross (SMA50 < SMA200)', rel: null },
      ];
      const events = kinds.map((k) => {
        const idxs = Q.events(ind, k.kind);
        const es = Q.eventStudy(bars, idxs, fwd);
        const rel = k.rel === null ? recent(idxs) : k.rel;
        return Object.assign({ kind: k.kind, name: k.name, relevant: !!rel, lastT: idxs.length ? bars[idxs[idxs.length - 1]].t : null }, es);
      });
      const anySig = bts.some((b) => b.significant);
      const m126 = mom(ind.c, 126);
      let s = 0;
      if (U.isNum(m126)) s += m126 > 0.05 ? 0.5 : m126 < -0.05 ? -0.5 : 0;
      const smaT = bts.find((b) => b.id === 'sma_trend' && b.full);
      if (smaT) s += smaT.full.currentPos ? 0.3 : -0.3;
      if (U.isNum(stats.sharpe)) s += stats.sharpe > 0.8 ? 0.2 : stats.sharpe < 0 ? -0.2 : 0;
      // Statistik ahamiyatli qoida bo‘lmasa, Kvant agenti yo‘nalish bo‘yicha ovoz bermaydi (neytral):
      // momentum faqat dalil sifatida ko‘rsatiladi, “tasdiqlangan” signal sifatida emas.
      const rawStance = s >= 0.4 ? 1 : s <= -0.4 ? -1 : 0;
      r.stance = anySig ? rawStance : 0;
      r.confidence = A.capConf(ctx, Math.min(0.45, 0.25 + (anySig ? 0.1 : 0) + (n >= 500 ? 0.05 : 0)));
      const verdict = anySig
        ? `Sinalgan ${bts.filter((b) => b.full).length} ta qoidadan ${bts.filter((b) => b.significant).length} tasi tarixda statistik ahamiyatli natija ko‘rsatdi — bu kelajakda takrorlanishini kafolatlamaydi.`
        : 'Sinalgan qoidalarning hech biri statistik jihatdan ishonchli ustunlik ko‘rsatmadi (kichik tanlanma, |t| < 2 yoki davrlar bo‘yicha beqaror).';
      const F = r.findings;
      F.push({ label: `Daromad (${U.fmtDate(stats.from)} – ${U.fmtDate(stats.to)})`, value: U.fmtPct(stats.total, 1, true), note: U.isNum(stats.benchTotal) ? `Benchmark: ${U.fmtPct(stats.benchTotal, 1, true)}` : 'Benchmark yo‘q', tone: A.tone(stats.total, 0.02, -0.02) });
      F.push({ label: 'Yillik volatillik', value: U.fmtPct(stats.vol, 1), note: `Sharpe ${U.fmtNum(stats.sharpe, 2)}, Sortino ${U.fmtNum(stats.sortino, 2)} (rf = ${U.fmtPct(rf, 1)})`, tone: 'neu' });
      F.push({ label: 'Maksimal pasayish', value: U.fmtPct(stats.mdd, 1), note: `${U.fmtDate(stats.mddPeakT)} → ${U.fmtDate(stats.mddTroughT)}`, tone: stats.mdd < -0.25 ? 'neg' : 'neu' });
      F.push({ label: 'Taqsimot shakli', value: `Asimmetriya ${U.fmtNum(stats.skew, 2)}, ortiqcha ekstsess ${U.fmtNum(stats.kurt, 1)}`, note: stats.kurt > 3 ? '“Og‘ir dumlar” — keskin harakatlar normal taqsimotdan ko‘proq' : 'Dumlari o‘rtacha', tone: stats.kurt > 3 ? 'warn' : 'neu' });
      if (U.isNum(stats.beta)) F.push({ label: 'Beta / korrelyatsiya', value: `${U.fmtNum(stats.beta, 2)} / ${U.fmtNum(stats.corr, 2)}`, note: 'Benchmark bilan kunlik daromadlar bo‘yicha', tone: 'neu' });
      for (const b of bts) {
        if (!b.full) {
          F.push({ label: b.name, value: 'Sinalmadi', note: b.skipped, tone: 'neu' });
          continue;
        }
        F.push({ label: b.name, value: `${U.fmtPct(b.full.total, 1, true)} vs ${U.fmtPct(b.full.buyHold, 1, true)} (ushlab turish)`, note: `${b.full.trades} savdo, t = ${U.fmtNum(b.full.tStat, 2)}; ${b.significant ? 'tarixda ahamiyatli' : 'ahamiyatsiz'}`, tone: b.significant ? 'pos' : 'warn' });
      }
      const momNote = U.isNum(m126) ? `126 kunlik momentum ${U.fmtPct(m126, 1, true)}${anySig ? '' : ' — lekin qoidalar statistik tasdiqlanmagani uchun yo‘nalish ovozi neytral'}.` : null;
      r.evidence = [verdict, momNote].filter(Boolean).concat(events.filter((e) => e.relevant).map((e) => `Hozirgi holatga o‘xshash: ${e.name} — ${e.n} ta hodisa; ${fwd} kundan keyingi o‘rtacha ${U.fmtPct(e.mean, 1, true)} (barcha kunlar: ${U.fmtPct(e.baseMean, 1, true)}); ${e.n < 10 ? 'tanlanma juda kichik' : `t = ${U.fmtNum(e.tVsBase, 2)}`}.`));
      r.headline = anySig ? 'Ba’zi qoidalar tarixda ahamiyatli, lekin ehtiyotkorlik kerak' : 'Tarixiy sinovlar ishonchli ustunlik ko‘rsatmadi';
      r.summary = `${n} kunlik tarix bo‘yicha 3 ta oddiy qoida sinaldi (bajarilish keyingi kun ochilishida, komissiya ${opts.costBps} bp + slippage ${opts.slipBps} bp). ${verdict} Hodisa tadqiqotida ${fwd} kunlik oynalar bir-biriga tushadi, shuning uchun kuzatuvlar mustaqil emas.`;
      r.sources = A.srcFrom(ds, ['px', 'bench']);
      r.uncertainties = [
        'Tarixiy natija kelajak kafolati emas.',
        'Bir nechta qoida sinalgani uchun tasodifan “yaxshi” natija chiqish ehtimoli bor (multiple testing).',
        'Komissiya va slippage taxminiy; soliqlar, dividendlar va likvidlik cheklovlari hisobga olinmagan.',
        'Faqat bitta aktiv tarixi — omon qolganlik (survivorship) va rejim o‘zgarishi xavfi bor.',
      ];
      if (ds.simulated) r.uncertainties.push('Simulyatsiya: natijalar sintetik generator xususiyatlarini aks ettiradi, real bozorni emas.');
      r.data = { stats, statsFull, bts, events, fwd, verdict, anySig, m126, assumptions: { costBps: opts.costBps, slipBps: opts.slipBps, exec: 'Signal kun yopilishida, bajarilish keyingi kun ochilishida', rf } };
      r.log.push({ action: 'Backtestlar bajarildi', detail: bts.filter((b) => b.full).map((b) => `${b.id}: ${b.full.trades} savdo, t=${U.fmtNum(b.full.tStat, 2)}`).join('; '), inputs: ['px'] });
      r.log.push({ action: 'Hodisa tadqiqoti', detail: events.map((e) => `${e.kind}: n=${e.n}`).join(', '), inputs: ['px'] });
      return r;
    },
  });

  /* ======================= 7. RISK MANAGER ======================= */
  A.register('risk', {
    needs: ['validator', 'technical'],
    run(ctx) {
      const r = A.result('risk');
      const ds = ctx.ds;
      const bars = ds.bars;
      const n = bars.length;
      if (n < 60) {
        r.status = 'needs_data';
        r.headline = `Risk ko‘rsatkichlari uchun tarix qisqa (${n} bar)`;
        r.summary = 'Volatillik, VaR va ssenariylar uchun kamida 60, tavsiya 250+ kunlik narx tarixi kerak.';
        r.requests.push({ what: '250+ kunlik OHLCV', why: 'VaR, pasayish va ssenariylar uchun', priority: 'yuqori' });
        return r;
      }
      const ind = ctx.ind;
      const lim = ctx.limits || {};
      const bench = ds.benchmark && ds.benchmark.bars;
      const M = R.metrics(bars, ind, bench, ctx.settings.varLevel || 0.95);
      const scen = R.scenarios(bars, ctx.horizon.days);
      const T = A.techBasics(ctx);
      const last = ind.c[n - 1];
      const stops = R.stops(last, M.atr, T && T.levels, T && T.patterns);
      const chosen = stops.list.find((s) => s.id === lim.stopChoice) || stops.list[0] || null;
      const entry = lim.entry > 0 ? lim.entry : last;
      const entrySrc = lim.entry > 0 ? 'siz kiritgan kirish narxi' : `oxirgi yopilish (${U.fmtDate(U.last(bars).t)})`;
      const fx = lim.fx > 0 ? lim.fx : 1;
      let sizing = null;
      if (chosen && lim.capital > 0 && lim.riskPct > 0) {
        const st = chosen.level < entry ? chosen.level : null;
        sizing = st ? R.sizing({ capital: lim.capital, riskPct: lim.riskPct, maxPosPct: lim.maxPosPct, entry, stop: st, fx }) : null;
      }
      if (!(lim.capital > 0 && lim.riskPct > 0)) r.requests.push({ what: 'Kapital va bitta pozitsiya uchun risk foizi (Risk Desk)', why: 'Pozitsiya hajmini taxminiy hisoblash uchun — bu qiymatlar o‘ylab topilmaydi', priority: 'o‘rta' });
      const level = M.vol20 < 0.25 ? 'Past' : M.vol20 <= 0.45 ? 'O‘rta' : 'Yuqori';
      const stress = scen.list.find((x) => x.key === 'p05');
      const breaches = [];
      let stressLoss = NaN;
      if (sizing && stress) {
        stressLoss = sizing.value * Math.min(0, stress.ret);
        const ddLimit = lim.capital * ((lim.maxDDPct || 0) / 100);
        if (lim.maxDDPct > 0 && Math.abs(stressLoss) > ddLimit) breaches.push(`Stress ssenariysidagi taxminiy yo‘qotish (${U.fmtMoney(Math.abs(stressLoss), ctx.settings.accountCurrency, 0)}) siz belgilagan maksimal pasayish chegarasidan (${U.fmtMoney(ddLimit, ctx.settings.accountCurrency, 0)}) katta`);
      }
      const rr = chosen ? chosen.rr : NaN;
      let s = 0;
      if (U.isNum(rr)) s += rr >= 2 ? 0.5 : rr < 1 ? -0.5 : 0;
      if (level === 'Yuqori') s -= 0.4;
      else if (level === 'Past') s += 0.2;
      if (M.curDD < -0.25) s -= 0.2;
      if (breaches.length) s -= 0.3;
      r.stance = s >= 0.4 ? 1 : s <= -0.4 ? -1 : 0;
      r.confidence = A.capConf(ctx, 0.4 + (n >= 250 ? 0.1 : 0) + (M.sample >= 250 ? 0.05 : 0));
      const cur = ds.instrument.currency;
      const F = r.findings;
      F.push({ label: 'Risk darajasi (20 kunlik volatillik)', value: `${level} · ${U.fmtPct(M.vol20, 1)}`, note: `60 kun ${U.fmtPct(M.vol60, 1)}, 1 yil ${U.fmtPct(M.vol250, 1)}; joriy volatillik 1 yillik taqsimotning ${U.fmtPct(M.volPctile, 0)} persentilida`, tone: level === 'Yuqori' ? 'neg' : level === 'Past' ? 'pos' : 'warn' });
      F.push({ label: 'ATR(14)', value: `${U.fmtNum(M.atr)} ${cur}`, note: `Narxning ${U.fmtPct(M.atrPct, 1)} qismi — odatiy kunlik diapazon`, tone: 'neu' });
      F.push({ label: '1 kunlik VaR (tarixiy)', value: `95%: ${U.fmtPct(M.var95, 1)} · 99%: ${U.fmtPct(M.var99, 1)}`, note: `CVaR 95%: ${U.fmtPct(M.cvar95, 1)}; ${M.sample} kunlik tanlanma. Bu “eng yomon holat” emas.`, tone: 'warn' });
      F.push({ label: 'Pasayish (1 yil)', value: `Maks. ${U.fmtPct(M.mdd, 1)}`, note: `Hozir cho‘qqidan ${U.fmtPct(M.curDD, 1)}`, tone: M.curDD < -0.2 ? 'neg' : 'neu' });
      if (stress) F.push({ label: `Stress ssenariysi (${scen.h} kun)`, value: U.fmtPct(stress.ret, 1, true), note: `${stress.freq}. Usul: ${scen.method === 'empirical' ? `${scen.windows} ta tarixiy oyna` : 'lognormal taxmin (tarix qisqa)'}`, tone: 'neg' });
      if (chosen) F.push({ label: 'Tanlangan stop nomzodi', value: `${U.fmtNum(chosen.level)} (${U.fmtPct(chosen.dist, 1, true)})`, note: `${chosen.name}. Risk/reward ≈ ${U.fmtNum(rr, 2)} (mo‘ljal: ${stops.targetSrc})`, tone: rr >= 2 ? 'pos' : rr < 1 ? 'neg' : 'warn' });
      if (sizing) F.push({ label: 'Taxminiy pozitsiya hajmi', value: `${U.fmtInt(sizing.shares)} dona ≈ ${U.fmtMoney(sizing.value, ctx.settings.accountCurrency, 0)}`, note: `Kapitalning ${U.fmtPct(sizing.pctOfCapital, 1)}; stopgacha yo‘qotish ≈ ${U.fmtMoney(sizing.lossAtStop, ctx.settings.accountCurrency, 0)}. ${sizing.capped ? `Maksimal pozitsiya chegarasi (${lim.maxPosPct}%) bilan cheklandi. ` : ''}${lim.sample ? 'NAMUNA kapital asosida. ' : ''}Taxminiy hisob, buyurtma emas.`, tone: sizing.capped ? 'warn' : 'neu' });
      else F.push({ label: 'Pozitsiya hajmi', value: 'Hisoblanmadi', note: lim.capital > 0 ? 'Mos stop darajasi topilmadi yoki kirish narxi stopdan past' : 'Kapital va risk foizi kiritilmagan', tone: 'neu' });
      if (U.isNum(M.beta)) F.push({ label: 'Bozor sezgirligi (beta)', value: U.fmtNum(M.beta, 2), note: `Bozor −10% bo‘lsa, faqat beta bo‘yicha taxminiy ta’sir ${U.fmtPct(-0.1 * M.beta, 1)}`, tone: M.beta > 1.3 ? 'warn' : 'neu' });
      r.evidence = scen.list.map((x) => `${x.name}: ${U.fmtPct(x.ret, 1, true)} → ≈ ${U.fmtNum(x.price)} ${cur} (${x.freq})`).concat(breaches);
      r.headline = `Risk ${level.toLowerCase()}; ${chosen ? `R/R ≈ ${U.fmtNum(rr, 1)} (${chosen.name})` : 'stop nomzodi topilmadi'}${breaches.length ? '; chegaralar buzilishi bor' : ''}`;
      r.summary = `Yillik volatillik ${U.fmtPct(M.vol20, 1)} (20 kun) — risk darajasi ${level.toLowerCase()}. ${scen.h} kunlik ufqda tarixiy taqsimot bo‘yicha salbiy ssenariy ${U.fmtPct(scen.list[2].ret, 1, true)}, stress ${U.fmtPct(stress ? stress.ret : NaN, 1, true)}. ${chosen ? `Stop nomzodi ${U.fmtNum(chosen.level)} bilan risk/reward ≈ ${U.fmtNum(rr, 2)}.` : ''} ${sizing ? `Siz kiritgan kapital va ${lim.riskPct}% risk bo‘yicha taxminiy hajm ${U.fmtInt(sizing.shares)} dona.` : 'Pozitsiya hajmi uchun kapital va risk foizini kiriting.'} Bu taxminiy hisob, buyurtma emas; stop narxi gap paytida kafolatlanmaydi.`;
      r.sources = A.srcFrom(ds, ['px', 'bench']);
      r.uncertainties = [
        'VaR va ssenariylar o‘tmish taqsimotiga asoslanadi; kelajakdagi zarba undan katta bo‘lishi mumkin.',
        `Ssenariylar bir-biriga tushuvchi ${scen.h} kunlik oynalardan olingan — kuzatuvlar mustaqil emas.`,
        'Stop buyrug‘i gap (narx sakrashi) paytida belgilangan narxda bajarilmasligi mumkin.',
        `Kirish narxi: ${entrySrc}.`,
      ];
      if (fx !== 1) r.uncertainties.push(`Valyuta kursi ${U.fmtNum(fx, 4)} — siz kiritgan qiymat; kurs o‘zgarishi alohida risk.`);
      r.data = { M, scen, stops, chosen, entry, entrySrc, sizing, level, stressLoss, breaches, rr, fx, limits: Object.assign({}, lim) };
      r.log.push({ action: 'Risk ko‘rsatkichlari va ssenariylar', detail: `vol20 ${U.fmtPct(M.vol20, 1)}, VaR95 ${U.fmtPct(M.var95, 1)}, ssenariy usuli ${scen.method}`, inputs: ['px', 'bench'].filter((id) => ds.sources.some((x) => x.id === id)) });
      r.log.push({ action: 'Stop nomzodlari va hajm', detail: chosen ? `${chosen.id} ${U.fmtNum(chosen.level)}, R/R ${U.fmtNum(rr, 2)}${sizing ? `, ${sizing.shares} dona` : ', hajm hisoblanmadi'}` : 'stop nomzodi yo‘q', inputs: ['px', 'limits'] });
      return r;
    },
  });

  /* ======================= 8. PORTFOLIO & CORRELATION ======================= */
  A.register('portfolio', {
    needs: ['validator', 'risk'],
    run(ctx) {
      const r = A.result('portfolio');
      const ds = ctx.ds;
      const hold = (ctx.portfolio || []).filter((h) => h && h.ticker && h.value > 0).map((h) => ({ ticker: String(h.ticker).toUpperCase(), sector: h.sector || 'Ko‘rsatilmagan', value: +h.value }));
      if (!hold.length) {
        r.status = 'needs_data';
        r.headline = 'Portfel ma’lumoti kiritilmagan';
        r.summary = 'Aksiyaning portfelga ta’sirini baholash uchun joriy aktivlar (ticker, sektor, qiymat) kerak. Portfel o‘ylab topilmaydi.';
        r.requests.push({ what: 'Portfel tarkibi: ticker, sektor va joriy qiymat', why: 'Sektor konsentratsiyasi va korrelyatsiya uchun', priority: 'o‘rta' });
        return r;
      }
      const lim = ctx.limits || {};
      const tk = ds.instrument.ticker.toUpperCase();
      const sector = ds.instrument.sector || 'Ko‘rsatilmagan';
      const total = U.sum(hold.map((h) => h.value));
      const risk = ctx.res.risk;
      let proposed;
      let proposedSrc;
      if (risk && risk.data && risk.data.sizing && risk.data.sizing.value > 0) {
        proposed = risk.data.sizing.value;
        proposedSrc = 'Risk menejerining taxminiy hajmi';
      } else {
        proposed = total * 0.05;
        proposedSrc = 'Faraziy: portfelning 5% (taxminiy hajm hisoblanmagani uchun)';
      }
      const secW = (list) => {
        const t = U.sum(list.map((h) => h.value));
        const m = {};
        for (const h of list) m[h.sector] = (m[h.sector] || 0) + h.value / t;
        return m;
      };
      const after = hold.map((h) => Object.assign({}, h));
      const ex = after.find((h) => h.ticker === tk);
      if (ex) ex.value += proposed;
      else after.push({ ticker: tk, sector, value: proposed, candidate: true });
      const sB = secW(hold);
      const sA = secW(after);
      const wts = (list) => {
        const t = U.sum(list.map((h) => h.value));
        return list.map((h) => h.value / t);
      };
      const hhi = (w) => U.sum(w.map((x) => x * x));
      const hhiB = hhi(wts(hold));
      const hhiA = hhi(wts(after));
      const limS = lim.sectorLimitPct > 0 ? lim.sectorLimitPct / 100 : 0.3;
      // Sektori noma’lum aktivlar bitta “sektor” emas — chegara buzilishi deb hisoblanmaydi, noaniqlik sifatida yoziladi.
      const breach = Object.keys(sA).filter((k) => sA[k] > limS && !/keng bozor|etf|ko‘rsatilmagan/i.test(k));
      const unknownSec = sA['Ko‘rsatilmagan'] || 0;
      // Korrelyatsiya va volatillik
      const series = {};
      const ps = ctx.portSeries || {};
      for (const h of hold) if (ps[h.ticker] && ps[h.ticker].length > 20) series[h.ticker] = ps[h.ticker];
      series[tk] = ds.bars;
      const covered = hold.filter((h) => series[h.ticker] && h.ticker !== tk);
      const coverage = U.sum(covered.map((h) => h.value)) / total;
      const missing = hold.filter((h) => !series[h.ticker]).map((h) => h.ticker);
      const cm = I.corrMatrix(series);
      const idx = (name) => cm.names.indexOf(name);
      const vol = {};
      for (const k of cm.names) vol[k] = I.annVol(I.returns(series[k].map((b) => b.c)).slice(-250));
      let assumed = 0;
      const pv = (list) => {
        const L = list.filter((h) => series[h.ticker] && U.isNum(vol[h.ticker]));
        const t = U.sum(L.map((h) => h.value));
        if (!t || !L.length) return { vol: NaN, mcr: {} };
        const w = L.map((h) => h.value / t);
        const k = L.map((h) => h.ticker);
        const cov = (a, b) => {
          const c = cm.m[idx(a)][idx(b)];
          let cc = c;
          if (!U.isNum(c)) {
            cc = 0.5;
            assumed++;
          }
          return cc * vol[a] * vol[b];
        };
        const Sw = k.map((a) => U.sum(k.map((b, j) => cov(a, b) * w[j])));
        const v = Math.sqrt(Math.max(0, U.sum(w.map((x, i) => x * Sw[i]))));
        const mcr = {};
        k.forEach((a, i) => (mcr[a] = v > 0 ? (w[i] * Sw[i]) / (v * v) : NaN));
        return { vol: v, mcr, w: Object.fromEntries(k.map((a, i) => [a, w[i]])) };
      };
      const before = pv(hold);
      const afterV = pv(after);
      const ci = idx(tk);
      let wsum = 0;
      let csum = 0;
      for (const h of covered) {
        const c = cm.m[ci][idx(h.ticker)];
        if (U.isNum(c)) {
          wsum += h.value;
          csum += h.value * c;
        }
      }
      const avgCorr = wsum ? csum / wsum : NaN;
      const riskShare = afterV.mcr[tk];
      const wCand = afterV.w ? afterV.w[tk] : NaN;
      let s = 0;
      if (breach.length) s -= 1;
      if (U.isNum(avgCorr)) s += avgCorr < 0.3 ? 0.5 : avgCorr > 0.7 ? -0.5 : 0;
      if (1 / hhiA > 1 / hhiB + 0.05) s += 0.3;
      else if (1 / hhiA < 1 / hhiB - 0.3) s -= 0.3;
      if (U.isNum(afterV.vol) && U.isNum(before.vol)) s += afterV.vol < before.vol ? 0.3 : afterV.vol > before.vol * 1.1 ? -0.3 : 0;
      r.stance = s >= 0.5 ? 1 : s <= -0.5 ? -1 : 0;
      r.confidence = A.capConf(ctx, 0.35 + 0.25 * coverage + (assumed ? 0 : 0.05));
      const cur = ctx.settings.accountCurrency;
      const F = r.findings;
      F.push({ label: 'Qo‘shiladigan qiymat', value: U.fmtMoney(proposed, cur, 0), note: proposedSrc, tone: 'neu' });
      F.push({ label: `Sektor “${sector}” ulushi`, value: `${U.fmtPct(sB[sector] || 0, 1)} → ${U.fmtPct(sA[sector] || 0, 1)}`, note: `Chegara ${U.fmtPct(limS, 0)}${lim.sectorLimitPct > 0 ? '' : ' (standart; Risk Desk’da o‘zgartiring)'}`, tone: breach.includes(sector) ? 'neg' : 'neu' });
      F.push({ label: 'Konsentratsiya (HHI)', value: `${U.fmtNum(hhiB, 3)} → ${U.fmtNum(hhiA, 3)}`, note: `Samarali aktivlar soni ${U.fmtNum(1 / hhiB, 1)} → ${U.fmtNum(1 / hhiA, 1)}`, tone: hhiA < hhiB ? 'pos' : 'warn' });
      F.push({ label: 'Portfel bilan o‘rtacha korrelyatsiya', value: U.fmtNum(avgCorr, 2), note: U.isNum(avgCorr) ? (avgCorr > 0.7 ? 'Yuqori — diversifikatsiya foydasi kam' : avgCorr < 0.3 ? 'Past — diversifikatsiya foydasi bor' : 'O‘rtacha') : 'Hisoblab bo‘lmadi', tone: avgCorr > 0.7 ? 'neg' : avgCorr < 0.3 ? 'pos' : 'neu' });
      F.push({ label: 'Portfel volatilligi (yillik)', value: `${U.fmtPct(before.vol, 1)} → ${U.fmtPct(afterV.vol, 1)}`, note: `Narx qatori bor aktivlar bo‘yicha (qamrov ${U.fmtPct(coverage, 0)})`, tone: afterV.vol > before.vol ? 'warn' : 'pos' });
      F.push({ label: 'Nomzodning riskdagi ulushi', value: U.fmtPct(riskShare, 1), note: `Vazni ${U.fmtPct(wCand, 1)}; risk ulushi vazndan ancha katta bo‘lsa, aktiv portfel riskini nomutanosib oshiradi`, tone: riskShare > 2 * wCand ? 'warn' : 'neu' });
      r.evidence = breach.map((k) => `Sektor chegarasi buziladi: “${k}” ${U.fmtPct(sA[k], 1)} > ${U.fmtPct(limS, 0)}`);
      if (missing.length) r.evidence.push(`Narx qatori yo‘q: ${missing.join(', ')} — korrelyatsiyaga kiritilmadi.`);
      r.headline = `${breach.length ? 'Sektor chegarasi buziladi; o‘rtacha' : 'O‘rtacha'} korrelyatsiya ${U.isNum(avgCorr) ? U.fmtNum(avgCorr, 2) : '—'}; portfel volatilligi ${U.fmtPct(before.vol, 1)} → ${U.fmtPct(afterV.vol, 1)}`;
      r.summary = `Portfel ${hold.length} ta aktiv, jami ${U.fmtMoney(total, cur, 0)}. ${proposedSrc} (${U.fmtMoney(proposed, cur, 0)}) qo‘shilsa, “${sector}” sektori ulushi ${U.fmtPct(sA[sector] || 0, 1)} bo‘ladi${breach.length ? ' — chegaradan yuqori' : ''}. Mavjud aktivlar bilan o‘rtacha korrelyatsiya ${U.fmtNum(avgCorr, 2)}. ${coverage < 1 ? `Korrelyatsiya portfel qiymatining ${U.fmtPct(coverage, 0)} qismi bo‘yicha hisoblandi.` : ''}`;
      r.sources = A.srcFrom(ds, ['px']).concat([{ label: 'Portfel tarkibi', provider: ctx.portfolioSource || 'Foydalanuvchi kiritgan', asOf: ctx.portfolioAsOf || null, kind: ds.simulated ? 'simulated' : 'user' }]);
      r.uncertainties = [
        'Korrelyatsiya o‘tmishdagi kunlik daromadlardan; inqiroz paytida korrelyatsiyalar odatda oshadi.',
        'Sektor nomlari siz kiritgan yoki manba bergan yorliqlarga tayanadi.',
      ];
      if (assumed) r.uncertainties.push(`${assumed} ta juftlik uchun umumiy sanalar yetarli emas — korrelyatsiya 0,5 deb taxmin qilindi.`);
      if (ds.simulated) r.uncertainties.push('Portfel aktivlarining narx qatorlari ham sintetik (SIMULYATSIYA).');
      if (unknownSec > 0.05) r.uncertainties.push(`Portfelning ${U.fmtPct(unknownSec, 0)} qismi uchun sektor ko‘rsatilmagan, shuning uchun sektor konsentratsiyasi to‘liq baholanmadi. Portfel sahifasida sektorlarni belgilang.`);
      r.data = { hold, after, total, proposed, proposedSrc, sB, sA, hhiB, hhiA, breach, limS, corr: cm, avgCorr, volB: before.vol, volA: afterV.vol, mcr: afterV.mcr, riskShare, wCand, coverage, missing, assumed, candidate: tk, sector };
      r.log.push({ action: 'Portfel ta’siri hisoblandi', detail: `HHI ${U.fmtNum(hhiB, 3)}→${U.fmtNum(hhiA, 3)}, o‘rtacha korrelyatsiya ${U.fmtNum(avgCorr, 2)}, qamrov ${U.fmtPct(coverage, 0)}`, inputs: ['px', 'portfolio'] });
      return r;
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);

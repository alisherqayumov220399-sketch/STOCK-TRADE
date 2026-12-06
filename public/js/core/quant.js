/* Statistik ko‘rsatkichlar, oddiy va shaffof backtestlar, hodisa tadqiqoti (event study).
 * Muhim: tarixiy natija kelajak kafolati emas. Har bir natija davr, tanlanma hajmi
 * va taxminlar bilan birga qaytariladi. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const I = AIO.ind;
  const Q = (AIO.quant = {});

  Q.stats = (bars, benchBars, rf = 0) => {
    const c = bars.map((b) => b.c);
    const r = I.returns(c);
    const n = r.length;
    const years = n / 252;
    const total = c[c.length - 1] / c[0] - 1;
    const cagr = years >= 0.25 ? Math.pow(1 + total, 1 / years) - 1 : NaN;
    const vol = I.annVol(r);
    const meanAnn = U.mean(r) * 252;
    const down = Math.sqrt(U.mean(r.map((x) => Math.min(x, 0) ** 2))) * Math.sqrt(252);
    const dd = I.maxDrawdown(c);
    const out = {
      n,
      from: bars[0].t,
      to: bars[bars.length - 1].t,
      total,
      cagr,
      vol,
      sharpe: vol > 0 ? (meanAnn - rf) / vol : NaN,
      sortino: down > 0 ? (meanAnn - rf) / down : NaN,
      mdd: dd.mdd,
      mddPeakT: bars[dd.peakI].t,
      mddTroughT: bars[dd.troughI].t,
      calmar: dd.mdd < 0 && U.isNum(cagr) ? cagr / Math.abs(dd.mdd) : NaN,
      skew: I.skew(r),
      kurt: I.kurtosis(r),
      ac1: I.autocorr(r, 1),
      pctUp: r.filter((x) => x > 0).length / Math.max(1, n),
      best: Math.max(...r),
      worst: Math.min(...r),
      rf,
    };
    if (benchBars && benchBars.length > 30) {
      const al = I.alignReturns(bars, benchBars);
      out.beta = I.beta(al.ra, al.rb);
      out.corr = I.corr(al.ra, al.rb);
      out.benchOverlap = al.overlap;
      const bmap = new Map(benchBars.map((b) => [b.t, b.c]));
      const bs = bars.find((b) => bmap.has(b.t));
      const be = [...bars].reverse().find((b) => bmap.has(b.t));
      if (bs && be) out.benchTotal = bmap.get(be.t) / bmap.get(bs.t) - 1;
    }
    return out;
  };

  /* ---------- Strategiyalar: signal(i) faqat i-kungacha bo‘lgan ma’lumotdan foydalanadi ---------- */
  Q.STRATEGIES = {
    sma_trend: {
      name: 'Trend kuzatish (SMA50/SMA200)',
      rule: 'Yopilish > SMA200 va SMA50 > SMA200 bo‘lsa — pozitsiyada; aks holda naqd.',
      warmup: 200,
      signal: (i, st, ind) => {
        const s200 = ind.sma200[i];
        const s50 = ind.sma50[i];
        if (!U.isNum(s200) || !U.isNum(s50)) return 0;
        return ind.c[i] > s200 && s50 > s200 ? 1 : 0;
      },
    },
    rsi_mr: {
      name: 'RSI qaytish (RSI<30 → RSI>55)',
      rule: 'RSI(14) 30 dan pastga tushsa kirish; RSI 55 dan oshsa yoki 20 kun o‘tsa chiqish.',
      warmup: 15,
      signal: (i, st, ind) => {
        const r = ind.rsi14[i];
        if (!U.isNum(r)) return 0;
        if (st.pos === 0) return r < 30 ? 1 : 0;
        return r > 55 || st.held >= 20 ? 0 : 1;
      },
    },
    donchian: {
      name: 'Donchian breakout (20/10)',
      rule: 'Yopilish oldingi 20 kun maksimumidan yuqori bo‘lsa kirish; oldingi 10 kun minimumidan past bo‘lsa chiqish.',
      warmup: 21,
      signal: (i, st, ind, bars) => {
        if (i < 21) return 0;
        if (st.pos === 0) {
          let hi = -Infinity;
          for (let k = i - 20; k < i; k++) hi = Math.max(hi, bars[k].h);
          return ind.c[i] > hi ? 1 : 0;
        }
        let lo = Infinity;
        for (let k = i - 10; k < i; k++) lo = Math.min(lo, bars[k].l);
        return ind.c[i] < lo ? 0 : 1;
      },
    },
  };

  /** Bajarilish: i-kun yopilishida qaror, (i+1)-kun ochilishida bajarish. */
  Q.backtest = (bars, ind, stratId, opts = {}) => {
    const S = Q.STRATEGIES[stratId];
    const cost = (opts.costBps ?? 10) / 1e4;
    const slip = (opts.slipBps ?? 5) / 1e4;
    const n = bars.length;
    const from = Math.max(opts.from ?? 0, 0);
    const to = Math.min(opts.to ?? n - 1, n - 1);
    const st = { pos: 0, held: 0 };
    let eq = 1;
    let peak = 1;
    let mdd = 0;
    let inDays = 0;
    let entry = null;
    const trades = [];
    for (let i = from; i < to; i++) {
      const want = S.signal(i, st, ind, bars);
      let r = 0;
      if (want !== st.pos) {
        if (want === 1) {
          const px = bars[i + 1].o * (1 + slip);
          entry = { i: i + 1, t: bars[i + 1].t, px };
          r = bars[i + 1].c / px - 1 - cost;
          st.held = 0;
        } else {
          const px = bars[i + 1].o * (1 - slip);
          r = px / bars[i].c - 1 - cost;
          trades.push({ entryT: entry.t, exitT: bars[i + 1].t, entryPx: entry.px, exitPx: px, ret: px / entry.px - 1 - 2 * cost, days: i + 1 - entry.i, open: false });
          entry = null;
        }
        st.pos = want;
      } else if (st.pos === 1) {
        r = bars[i + 1].c / bars[i].c - 1;
      }
      if (st.pos === 1) {
        inDays++;
        st.held++;
      }
      eq *= 1 + r;
      peak = Math.max(peak, eq);
      mdd = Math.min(mdd, eq / peak - 1);
    }
    if (entry) {
      const px = bars[to].c;
      trades.push({ entryT: entry.t, exitT: bars[to].t, entryPx: entry.px, exitPx: px, ret: px / entry.px - 1 - cost, days: to - entry.i, open: true });
    }
    const rets = trades.map((t) => t.ret);
    const nT = rets.length;
    const sd = U.std(rets);
    const days = Math.max(1, to - from);
    const bh = bars[to].c / bars[from].c - 1;
    return {
      id: stratId,
      name: S.name,
      rule: S.rule,
      from: bars[from].t,
      to: bars[to].t,
      days,
      total: eq - 1,
      cagr: days >= 63 ? Math.pow(eq, 252 / days) - 1 : NaN,
      mdd,
      exposure: inDays / days,
      trades: nT,
      openTrade: trades.some((t) => t.open),
      winRate: nT ? rets.filter((x) => x > 0).length / nT : NaN,
      avgTrade: nT ? U.mean(rets) : NaN,
      tStat: nT >= 2 && sd > 0 ? U.mean(rets) / (sd / Math.sqrt(nT)) : NaN,
      buyHold: bh,
      currentPos: st.pos,
      costBps: cost * 1e4,
      slipBps: slip * 1e4,
      list: trades,
    };
  };

  /** Hodisadan keyin fwd kunlik daromad: kichik tanlanma va bir-biriga tushuvchi oynalar ogohlantiriladi. */
  Q.eventStudy = (bars, idxs, fwd = 10) => {
    const c = bars.map((b) => b.c);
    const all = [];
    for (let i = 0; i + fwd < c.length; i++) all.push(c[i + fwd] / c[i] - 1);
    const ev = idxs.filter((i) => i + fwd < c.length).map((i) => c[i + fwd] / c[i] - 1);
    const n = ev.length;
    const mAll = U.mean(all);
    const sd = U.std(ev);
    return {
      fwd,
      n,
      mean: n ? U.mean(ev) : NaN,
      median: n ? U.median(ev) : NaN,
      hit: n ? ev.filter((x) => x > 0).length / n : NaN,
      baseMean: mAll,
      baseHit: all.length ? all.filter((x) => x > 0).length / all.length : NaN,
      tVsBase: n >= 2 && sd > 0 ? (U.mean(ev) - mAll) / (sd / Math.sqrt(n)) : NaN,
    };
  };

  /** Hodisa indekslari: kesishuvlar (birinchi kun). */
  Q.events = (ind, kind) => {
    const out = [];
    const r = ind.rsi14;
    const n = ind.c.length;
    for (let i = 1; i < n; i++) {
      if (kind === 'rsi_lt30' && U.isNum(r[i]) && U.isNum(r[i - 1]) && r[i] < 30 && r[i - 1] >= 30) out.push(i);
      if (kind === 'rsi_gt70' && U.isNum(r[i]) && U.isNum(r[i - 1]) && r[i] > 70 && r[i - 1] <= 70) out.push(i);
      if ((kind === 'golden' || kind === 'death') && U.isNum(ind.sma200[i]) && U.isNum(ind.sma200[i - 1])) {
        const now = ind.sma50[i] - ind.sma200[i];
        const prev = ind.sma50[i - 1] - ind.sma200[i - 1];
        if (kind === 'golden' && now > 0 && prev <= 0) out.push(i);
        if (kind === 'death' && now < 0 && prev >= 0) out.push(i);
      }
    }
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);

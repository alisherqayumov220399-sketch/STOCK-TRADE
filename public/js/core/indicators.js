/* Texnik va statistik indikatorlar. Barcha funksiyalar sof (pure). */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const I = (AIO.ind = {});

  I.closes = (bars) => bars.map((b) => b.c);

  I.sma = (v, n) => {
    const out = new Array(v.length).fill(null);
    let s = 0;
    for (let i = 0; i < v.length; i++) {
      s += v[i];
      if (i >= n) s -= v[i - n];
      if (i >= n - 1) out[i] = s / n;
    }
    return out;
  };

  I.ema = (v, n) => {
    const out = new Array(v.length).fill(null);
    if (v.length < n) return out;
    const k = 2 / (n + 1);
    let prev = U.mean(v.slice(0, n));
    out[n - 1] = prev;
    for (let i = n; i < v.length; i++) {
      prev = v[i] * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  };

  /** Wilder RSI. */
  I.rsi = (c, n = 14) => {
    const out = new Array(c.length).fill(null);
    if (c.length <= n) return out;
    let g = 0;
    let l = 0;
    for (let i = 1; i <= n; i++) {
      const d = c[i] - c[i - 1];
      if (d >= 0) g += d;
      else l -= d;
    }
    g /= n;
    l /= n;
    out[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    for (let i = n + 1; i < c.length; i++) {
      const d = c[i] - c[i - 1];
      g = (g * (n - 1) + Math.max(d, 0)) / n;
      l = (l * (n - 1) + Math.max(-d, 0)) / n;
      out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    }
    return out;
  };

  I.macd = (c, f = 12, s = 26, sig = 9) => {
    const ef = I.ema(c, f);
    const es = I.ema(c, s);
    const line = c.map((_, i) => (ef[i] !== null && es[i] !== null ? ef[i] - es[i] : null));
    const start = line.findIndex((x) => x !== null);
    const signal = new Array(c.length).fill(null);
    if (start >= 0) {
      const sub = I.ema(line.slice(start), sig);
      for (let i = 0; i < sub.length; i++) signal[start + i] = sub[i];
    }
    const hist = line.map((x, i) => (x !== null && signal[i] !== null ? x - signal[i] : null));
    return { line, signal, hist };
  };

  I.trueRange = (bars) =>
    bars.map((b, i) => (i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - bars[i - 1].c), Math.abs(b.l - bars[i - 1].c))));

  /** Wilder ATR. */
  I.atr = (bars, n = 14) => {
    const tr = I.trueRange(bars);
    const out = new Array(bars.length).fill(null);
    if (bars.length <= n) return out;
    let a = U.mean(tr.slice(1, n + 1));
    out[n] = a;
    for (let i = n + 1; i < bars.length; i++) {
      a = (a * (n - 1) + tr[i]) / n;
      out[i] = a;
    }
    return out;
  };

  I.bollinger = (c, n = 20, k = 2) => {
    const mid = I.sma(c, n);
    const up = new Array(c.length).fill(null);
    const lo = new Array(c.length).fill(null);
    for (let i = n - 1; i < c.length; i++) {
      const sd = U.std(c.slice(i - n + 1, i + 1)) * Math.sqrt((n - 1) / n);
      up[i] = mid[i] + k * sd;
      lo[i] = mid[i] - k * sd;
    }
    return { mid, up, lo };
  };

  I.returns = (c) => c.slice(1).map((x, i) => x / c[i] - 1);
  I.logReturns = (c) => c.slice(1).map((x, i) => Math.log(x / c[i]));

  I.annVol = (rets) => U.std(rets) * Math.sqrt(252);

  I.highest = (v, i, n) => {
    let m = -Infinity;
    for (let j = Math.max(0, i - n + 1); j <= i; j++) m = Math.max(m, v[j]);
    return m;
  };
  I.lowest = (v, i, n) => {
    let m = Infinity;
    for (let j = Math.max(0, i - n + 1); j <= i; j++) m = Math.min(m, v[j]);
    return m;
  };

  /** Eng katta pasayish (peak-to-trough). */
  I.maxDrawdown = (c) => {
    let peak = c[0];
    let peakI = 0;
    let mdd = 0;
    let res = { mdd: 0, peakI: 0, troughI: 0 };
    for (let i = 1; i < c.length; i++) {
      if (c[i] > peak) {
        peak = c[i];
        peakI = i;
      }
      const dd = c[i] / peak - 1;
      if (dd < mdd) {
        mdd = dd;
        res = { mdd, peakI, troughI: i };
      }
    }
    return res;
  };
  I.currentDrawdown = (c) => {
    const peak = Math.max(...c);
    return U.last(c) / peak - 1;
  };

  I.linreg = (ys) => {
    const n = ys.length;
    if (n < 2) return { slope: 0, intercept: ys[0] || 0, r2: 0 };
    let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
    for (let i = 0; i < n; i++) {
      sx += i; sy += ys[i]; sxx += i * i; sxy += i * ys[i]; syy += ys[i] * ys[i];
    }
    const den = n * sxx - sx * sx;
    const slope = den ? (n * sxy - sx * sy) / den : 0;
    const intercept = (sy - slope * sx) / n;
    const ssTot = syy - (sy * sy) / n;
    let ssRes = 0;
    for (let i = 0; i < n; i++) {
      const e = ys[i] - (intercept + slope * i);
      ssRes += e * e;
    }
    return { slope, intercept, r2: ssTot > 0 ? 1 - ssRes / ssTot : 0 };
  };

  I.corr = (a, b) => {
    const n = Math.min(a.length, b.length);
    if (n < 3) return NaN;
    const ma = U.mean(a.slice(0, n));
    const mb = U.mean(b.slice(0, n));
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) {
      num += (a[i] - ma) * (b[i] - mb);
      da += (a[i] - ma) ** 2;
      db += (b[i] - mb) ** 2;
    }
    return da > 0 && db > 0 ? num / Math.sqrt(da * db) : NaN;
  };

  I.beta = (ra, rb) => {
    const n = Math.min(ra.length, rb.length);
    if (n < 3) return NaN;
    const ma = U.mean(ra.slice(0, n));
    const mb = U.mean(rb.slice(0, n));
    let cov = 0, vb = 0;
    for (let i = 0; i < n; i++) {
      cov += (ra[i] - ma) * (rb[i] - mb);
      vb += (rb[i] - mb) ** 2;
    }
    return vb > 0 ? cov / vb : NaN;
  };

  /** Ikki bar qatorini sana bo‘yicha moslab, kunlik daromadlarni qaytaradi. */
  I.alignReturns = (barsA, barsB) => {
    const mapB = new Map(barsB.map((b) => [b.t, b.c]));
    const pairs = [];
    for (const b of barsA) if (mapB.has(b.t)) pairs.push([b.t, b.c, mapB.get(b.t)]);
    const ra = [];
    const rb = [];
    const dates = [];
    for (let i = 1; i < pairs.length; i++) {
      ra.push(pairs[i][1] / pairs[i - 1][1] - 1);
      rb.push(pairs[i][2] / pairs[i - 1][2] - 1);
      dates.push(pairs[i][0]);
    }
    return { ra, rb, dates, overlap: pairs.length };
  };

  /** Ko‘p aktivli korrelyatsiya matritsasi: series = {nom: bars[]}. */
  I.corrMatrix = (series) => {
    const names = Object.keys(series);
    const m = names.map(() => names.map(() => NaN));
    for (let i = 0; i < names.length; i++) {
      for (let j = i; j < names.length; j++) {
        if (i === j) {
          m[i][j] = 1;
          continue;
        }
        const al = I.alignReturns(series[names[i]], series[names[j]]);
        const r = al.ra.length >= 20 ? I.corr(al.ra, al.rb) : NaN;
        m[i][j] = r;
        m[j][i] = r;
      }
    }
    return { names, m };
  };

  I.skew = (r) => {
    const n = r.length;
    const m = U.mean(r);
    const s = U.std(r);
    if (!(s > 0) || n < 3) return NaN;
    return (n / ((n - 1) * (n - 2))) * r.reduce((a, x) => a + ((x - m) / s) ** 3, 0);
  };
  I.kurtosis = (r) => {
    const n = r.length;
    const m = U.mean(r);
    const s = U.std(r);
    if (!(s > 0) || n < 4) return NaN;
    const k = r.reduce((a, x) => a + ((x - m) / s) ** 4, 0) / n;
    return k - 3;
  };
  I.autocorr = (r, lag = 1) => I.corr(r.slice(lag), r.slice(0, r.length - lag));

  /** Barcha asosiy indikatorlarni bir marta hisoblaydi. */
  I.computeAll = (bars) => {
    const c = I.closes(bars);
    const v = bars.map((b) => b.v || 0);
    return {
      c,
      sma20: I.sma(c, 20),
      sma50: I.sma(c, 50),
      sma200: I.sma(c, 200),
      ema21: I.ema(c, 21),
      rsi14: I.rsi(c, 14),
      macd: I.macd(c),
      atr14: I.atr(bars, 14),
      bb: I.bollinger(c, 20, 2),
      volAvg20: I.sma(v, 20),
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);

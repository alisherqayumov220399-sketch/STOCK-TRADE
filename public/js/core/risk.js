/* Risk ko‘rsatkichlari, ssenariylar, stop nomzodlari va taxminiy pozitsiya hajmi.
 * Bu modul buyurtma yaratmaydi: natijalar faqat foydalanuvchi kiritgan cheklovlar asosidagi hisob. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const I = AIO.ind;
  const R = (AIO.risk = {});

  R.metrics = (bars, ind, benchBars, varLevel = 0.95) => {
    const c = ind.c;
    const r = I.returns(c);
    const last250 = r.slice(-250);
    const s = U.sorted(last250);
    const q = (p) => U.quantile(s, p);
    const v95 = q(0.05);
    const v99 = q(0.01);
    const tail = s.filter((x) => x <= v95);
    const n = bars.length;
    const atr = ind.atr14[n - 1];
    const out = {
      vol20: I.annVol(r.slice(-20)),
      vol60: I.annVol(r.slice(-60)),
      vol250: I.annVol(last250),
      atr,
      atrPct: atr / c[n - 1],
      var95: v95,
      var99: v99,
      varSel: varLevel >= 0.99 ? v99 : v95,
      cvar95: tail.length ? U.mean(tail) : NaN,
      paramVar95: U.mean(last250) - 1.645 * U.std(last250),
      sample: last250.length,
      mdd: I.maxDrawdown(c.slice(-252)).mdd,
      curDD: I.currentDrawdown(c.slice(-252)),
      downDev: Math.sqrt(U.mean(last250.map((x) => Math.min(x, 0) ** 2))) * Math.sqrt(252),
      worstDay: Math.min(...last250),
    };
    const vols = [];
    for (let i = 20; i <= Math.min(r.length, 252); i++) vols.push(I.annVol(r.slice(r.length - i, r.length - i + 20)));
    out.volPctile = vols.length ? vols.filter((v) => v <= out.vol20).length / vols.length : NaN;
    if (benchBars && benchBars.length > 60) {
      const al = I.alignReturns(bars.slice(-253), benchBars.slice(-300));
      out.beta = I.beta(al.ra, al.rb);
      out.corrBench = I.corr(al.ra, al.rb);
    }
    return out;
  };

  /** Ufq (h kun) bo‘yicha tarixiy h-kunlik o‘zgarishlar taqsimotidan ssenariylar.
   * Bir-biriga tushuvchi oynalar ishlatiladi — bu mustaqil kuzatuvlar emas. */
  R.scenarios = (bars, h) => {
    const c = bars.map((b) => b.c);
    const last = c[c.length - 1];
    const rets = [];
    for (let i = 0; i + h < c.length; i++) rets.push(c[i + h] / c[i] - 1);
    let method = 'empirical';
    let qs;
    if (rets.length >= 120) {
      const s = U.sorted(rets);
      qs = { p05: U.quantile(s, 0.05), p20: U.quantile(s, 0.2), p50: U.quantile(s, 0.5), p80: U.quantile(s, 0.8), p95: U.quantile(s, 0.95), min: s[0], max: s[s.length - 1] };
    } else {
      method = 'lognormal';
      const lr = I.logReturns(c);
      const sd = U.std(lr) * Math.sqrt(h);
      const z = { p05: -1.645, p20: -0.842, p50: 0, p80: 0.842, p95: 1.645 };
      qs = {};
      for (const k of Object.keys(z)) qs[k] = Math.exp(z[k] * sd) - 1;
      qs.min = NaN;
      qs.max = NaN;
    }
    const mk = (key, name, freq, note) => ({ key, name, ret: qs[key], price: last * (1 + qs[key]), freq, note });
    return {
      h,
      method,
      windows: rets.length,
      last,
      list: [
        mk('p80', 'Bull (ijobiy)', 'Tarixiy oynalarning ~20%ida natija bundan yaxshi bo‘lgan', 'Ijobiy omillar tasdiqlansa'),
        mk('p50', 'Base (asosiy)', 'Tarixiy oynalarning mediani', 'Joriy holat davom etsa'),
        mk('p20', 'Bear (salbiy)', 'Tarixiy oynalarning ~20%ida natija bundan yomon bo‘lgan', 'Risk omillari amalga oshsa'),
        mk('p05', 'Stress', 'Tarixiy oynalarning ~5%ida natija bundan yomon bo‘lgan', 'Keskin salbiy hodisa'),
      ],
      worst: qs.min,
      best: qs.max,
      qs,
    };
  };

  /** Stop nomzodlari va har biri uchun risk/reward. */
  R.stops = (last, atr, levels, patterns) => {
    const cands = [];
    if (U.isNum(atr)) cands.push({ id: 'atr2', name: '2×ATR stop', level: last - 2 * atr, why: `Oxirgi yopilishdan 2×ATR(14) (${U.fmtNum(atr)}) pastda — odatiy kunlik shovqindan tashqarida` });
    const sup = levels && levels.supports[0];
    if (sup && U.isNum(atr)) cands.push({ id: 'support', name: 'Support ostida', level: sup.price - 0.5 * atr, why: `Eng yaqin support ${U.fmtNum(sup.price)} (${sup.touches} marta sinalgan) ostida 0,5×ATR` });
    const bull = (patterns || []).find((p) => p.bias === 1 && p.status !== 'invalidated' && p.invalid && U.isNum(p.invalid.level) && p.invalid.level < last);
    if (bull) cands.push({ id: 'pattern', name: 'Pattern bekor bo‘lish darajasi', level: bull.invalid.level, why: `${bull.name}: ${bull.invalid.rule}` });
    const res = levels && levels.resistances[0];
    const tgtPattern = (patterns || []).find((p) => p.bias === 1 && p.status !== 'invalidated' && p.target && p.target.level > last);
    const target = res ? res.price : tgtPattern ? tgtPattern.target.level : last * 1.1;
    const targetSrc = res ? `eng yaqin resistance ${U.fmtNum(res.price)}` : tgtPattern ? `${tgtPattern.name} nazariy mo‘ljali` : 'aniq resistance topilmadi — shartli +10%';
    return {
      target,
      targetSrc,
      list: cands
        .filter((c) => c.level > 0 && c.level < last)
        .map((c) => ({ ...c, dist: c.level / last - 1, rr: (target - last) / (last - c.level) })),
    };
  };

  /** Pozitsiya hajmi: faqat foydalanuvchi kiritgan kapital va risk foizi bo‘lsa. */
  R.sizing = ({ capital, riskPct, maxPosPct, entry, stop, fx = 1 }) => {
    if (!(capital > 0) || !(riskPct > 0) || !(entry > 0) || !(stop > 0) || !(stop < entry)) return null;
    const riskMoney = capital * (riskPct / 100);
    const perShare = (entry - stop) * fx;
    let shares = Math.floor(riskMoney / perShare);
    let capped = false;
    const maxPos = maxPosPct > 0 ? capital * (maxPosPct / 100) : Infinity;
    if (shares * entry * fx > maxPos) {
      shares = Math.floor(maxPos / (entry * fx));
      capped = true;
    }
    const value = shares * entry * fx;
    return {
      shares,
      value,
      pctOfCapital: value / capital,
      lossAtStop: shares * perShare,
      riskMoney,
      capped,
      perShare,
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);

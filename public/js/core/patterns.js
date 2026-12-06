/* Pivotlar, support/resistance, trend va grafik patternlarni aniqlash.
 * Hammasi oddiy, tushuntiriladigan evristikalar: har bir pattern o‘z shartlari,
 * tasdiqlanish va bekor bo‘lish darajalari bilan qaytariladi. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const I = AIO.ind;
  const P = (AIO.patterns = {});

  const STATUS = { forming: 'Shakllanmoqda', confirmed: 'Tasdiqlangan', invalidated: 'Bekor bo‘lgan' };
  P.STATUS = STATUS;

  /* ---------- Pivotlar ---------- */
  P.pivots = (bars, k = 5) => {
    const highs = [];
    const lows = [];
    for (let i = k; i < bars.length - k; i++) {
      let isH = true;
      let isL = true;
      for (let j = i - k; j <= i + k && (isH || isL); j++) {
        if (j === i) continue;
        if (j < i ? bars[j].h >= bars[i].h : bars[j].h > bars[i].h) isH = false;
        if (j < i ? bars[j].l <= bars[i].l : bars[j].l < bars[i].l) isL = false;
      }
      if (isH) highs.push({ i, p: bars[i].h, t: bars[i].t });
      if (isL) lows.push({ i, p: bars[i].l, t: bars[i].t });
    }
    return { highs, lows, k };
  };

  /* ---------- Support / resistance (pivotlarni klasterlash) ---------- */
  P.levels = (bars, piv, atrLast, lookback = 250) => {
    const n = bars.length;
    const last = bars[n - 1].c;
    const tol = Math.max((atrLast || last * 0.02) * 0.6, last * 0.012);
    const from = Math.max(0, n - lookback);
    const pts = []
      .concat(piv.highs.filter((x) => x.i >= from).map((x) => ({ ...x, kind: 'H' })))
      .concat(piv.lows.filter((x) => x.i >= from).map((x) => ({ ...x, kind: 'L' })))
      .sort((a, b) => a.p - b.p);
    const clusters = [];
    for (const p of pts) {
      const cl = clusters[clusters.length - 1];
      if (cl && Math.abs(p.p - cl.sum / cl.members.length) <= tol) {
        cl.members.push(p);
        cl.sum += p.p;
      } else clusters.push({ members: [p], sum: p.p });
    }
    const span = Math.max(1, n - from);
    const out = clusters.map((cl) => {
      const lastI = Math.max(...cl.members.map((m) => m.i));
      const firstI = Math.min(...cl.members.map((m) => m.i));
      const level = cl.sum / cl.members.length;
      const touches = cl.members.length;
      const recency = 1 - (n - 1 - lastI) / span;
      return {
        price: level,
        touches,
        lastI,
        firstI,
        lastT: bars[lastI].t,
        strength: touches + recency,
        distPct: level / last - 1,
        label: touches >= 3 ? 'kuchli' : touches === 2 ? 'o‘rtacha' : 'zaif',
      };
    });
    const supports = out.filter((x) => x.price < last * 0.999).sort((a, b) => b.price - a.price).slice(0, 3);
    const resistances = out.filter((x) => x.price > last * 1.001).sort((a, b) => a.price - b.price).slice(0, 3);
    const yr = bars.slice(Math.max(0, n - 252));
    const hi52 = Math.max(...yr.map((b) => b.h));
    const lo52 = Math.min(...yr.map((b) => b.l));
    return { supports, resistances, tol, hi52, lo52, last };
  };

  /* ---------- Trend ---------- */
  P.trend = (bars, ind, piv) => {
    const n = bars.length;
    const c = ind.c;
    const last = c[n - 1];
    const s50 = ind.sma50[n - 1];
    const s200 = ind.sma200[n - 1];
    const win = c.slice(Math.max(0, n - 60)).map((x) => Math.log(x));
    const lr = I.linreg(win);
    const slopeAnn = Math.exp(lr.slope * 252) - 1;
    let score = 0;
    const ev = [];
    if (U.isNum(s50)) {
      if (last > s50) { score++; ev.push(`Narx SMA50 dan yuqorida (${U.fmtNum(last)} > ${U.fmtNum(s50)})`); }
      else { score--; ev.push(`Narx SMA50 dan pastda (${U.fmtNum(last)} < ${U.fmtNum(s50)})`); }
    }
    if (U.isNum(s200)) {
      if (last > s200) { score++; ev.push(`Narx SMA200 dan yuqorida (${U.fmtNum(s200)})`); }
      else { score--; ev.push(`Narx SMA200 dan pastda (${U.fmtNum(s200)})`); }
      if (U.isNum(s50)) {
        if (s50 > s200) { score++; ev.push('SMA50 SMA200 dan yuqorida (uzoq muddatli trend ijobiy)'); }
        else { score--; ev.push('SMA50 SMA200 dan pastda (uzoq muddatli trend salbiy)'); }
      }
    } else ev.push('SMA200 uchun kamida 200 kunlik tarix kerak — bu belgi baholanmadi');
    if (lr.r2 > 0.3 && Math.abs(slopeAnn) > 0.1) {
      score += slopeAnn > 0 ? 1 : -1;
      ev.push(`60 kunlik regressiya qiyaligi yillik ${U.fmtPct(slopeAnn, 0, true)} (R² ${U.fmtNum(lr.r2, 2)})`);
    } else ev.push(`60 kunlik qiyalik aniq emas (yillik ${U.fmtPct(slopeAnn, 0, true)}, R² ${U.fmtNum(lr.r2, 2)})`);
    if (piv && piv.highs.length >= 2 && piv.lows.length >= 2) {
      const [h1, h2] = piv.highs.slice(-2);
      const [l1, l2] = piv.lows.slice(-2);
      if (h2.p > h1.p && l2.p > l1.p) { score++; ev.push('Oxirgi cho‘qqi va chuqurliklar ko‘tarilmoqda (HH/HL)'); }
      else if (h2.p < h1.p && l2.p < l1.p) { score--; ev.push('Oxirgi cho‘qqi va chuqurliklar pasaymoqda (LH/LL)'); }
      else ev.push('Cho‘qqi/chuqurlik tuzilmasi aralash');
    }
    const maxScore = U.isNum(s200) ? 5 : 3;
    const dir = score >= 2 ? 'up' : score <= -2 ? 'down' : 'side';
    return {
      dir,
      label: dir === 'up' ? 'Ko‘tariluvchi' : dir === 'down' ? 'Pasayuvchi' : 'Yon (aniq trendsiz)',
      score,
      maxScore,
      strength: Math.min(1, Math.abs(score) / maxScore),
      slopeAnn,
      r2: lr.r2,
      evidence: ev,
    };
  };

  /* ---------- Yordamchilar ---------- */
  const firstIdx = (from, to, pred) => {
    for (let k = from; k <= to; k++) if (pred(k)) return k;
    return -1;
  };
  const minLowIdx = (bars, a, b) => {
    let m = a;
    for (let k = a; k <= b; k++) if (bars[k].l < bars[m].l) m = k;
    return m;
  };
  const maxHighIdx = (bars, a, b) => {
    let m = a;
    for (let k = a; k <= b; k++) if (bars[k].h > bars[m].h) m = k;
    return m;
  };
  const fitLine = (pts) => {
    const n = pts.length;
    const mx = U.mean(pts.map((p) => p.i));
    const my = U.mean(pts.map((p) => p.p));
    let num = 0;
    let den = 0;
    for (const p of pts) {
      num += (p.i - mx) * (p.p - my);
      den += (p.i - mx) ** 2;
    }
    const slope = den ? num / den : 0;
    return { slope, at: (i) => my + slope * (i - mx), n };
  };
  /* Bekor bo‘lish (tasdiqdan oldin ham, keyin ham) ustun turadi. */
  const status3 = (confirmIdx, invalidIdx) => (invalidIdx >= 0 ? 'invalidated' : confirmIdx >= 0 ? 'confirmed' : 'forming');

  const BASE_LIMITS = [
    'Kunlik OHLCV asosidagi avtomatik evristik aniqlash; kun ichidagi (intraday) harakatlar ko‘rilmagan.',
    'Oxirgi pivot oynasidagi barlar hali pivot sifatida tasdiqlanmagan.',
    'Patternning ushbu aksiyadagi tarixiy ishonchliligi alohida tekshirilmagan (Quant agenti xulosasiga qarang).',
  ];

  /* ---------- Qo‘sh cho‘qqi / qo‘sh tub ---------- */
  function doubleTB(bars, piv, ctx, top) {
    const n = bars.length;
    const c = ctx.c;
    const pivs = (top ? piv.highs : piv.lows).filter((x) => x.i >= n - 160);
    const tol = U.clamp((1.2 * ctx.atrL) / c[n - 1], 0.015, 0.04);
    for (let j = pivs.length - 1; j >= 1; j--) {
      const P2 = pivs[j];
      for (let a = j - 1; a >= 0; a--) {
        const P1 = pivs[a];
        const gap = P2.i - P1.i;
        if (gap < 10) continue;
        if (gap > 120) break;
        const avg = (P1.p + P2.p) / 2;
        if (Math.abs(P1.p - P2.p) / avg > tol) continue;
        const midI = top ? minLowIdx(bars, P1.i + 1, P2.i - 1) : maxHighIdx(bars, P1.i + 1, P2.i - 1);
        const mid = top ? bars[midI].l : bars[midI].h;
        const depth = top ? (avg - mid) / avg : (mid - avg) / avg;
        if (depth < Math.max(0.03, (2 * ctx.atrL) / avg)) continue;
        const ext = top ? Math.max(P1.p, P2.p) : Math.min(P1.p, P2.p);
        let clean = true;
        for (let k = P1.i + 1; k < P2.i; k++) {
          if (top ? bars[k].h > ext * 1.005 : bars[k].l < ext * 0.995) { clean = false; break; }
        }
        if (!clean) continue;
        const ci = firstIdx(P2.i + 1, n - 1, (k) => (top ? c[k] < mid : c[k] > mid));
        const ii = firstIdx(P2.i + 1, n - 1, (k) => (top ? c[k] > ext * 1.002 : c[k] < ext * 0.998));
        const status = status3(ci, ii);
        const endI = status === 'invalidated' ? ii : status === 'confirmed' ? ci : n - 1;
        if (n - 1 - endI > 60) return null;
        const height = Math.abs(avg - mid);
        const target = top ? mid - height : mid + height;
        const name = top ? 'Qo‘sh cho‘qqi (double top)' : 'Qo‘sh tub (double bottom)';
        return {
          id: top ? 'double_top' : 'double_bottom',
          name,
          bias: top ? -1 : 1,
          status,
          startI: P1.i,
          endI,
          points: [
            { i: P1.i, p: P1.p, label: top ? '1-cho‘qqi' : '1-tub' },
            { i: P2.i, p: P2.p, label: top ? '2-cho‘qqi' : '2-tub' },
            { i: midI, p: mid, label: 'bo‘yin' },
          ],
          lines: [{ i1: P1.i, p1: mid, i2: n - 1, p2: mid, kind: 'neck', label: 'Bo‘yin chizig‘i' }],
          confirm: { level: mid, rule: `Kunlik yopilish ${U.fmtNum(mid)} dan ${top ? 'past' : 'yuqori'} bo‘lishi`, idx: ci },
          invalid: { level: ext, rule: `Kunlik yopilish ${U.fmtNum(ext)} dan ${top ? 'yuqori' : 'past'} bo‘lsa pattern bekor bo‘ladi`, idx: ii },
          target: { level: target, note: 'O‘lchangan harakat (pattern balandligi) — nazariy mo‘ljal, prognoz emas' },
          conditions: [
            `Ikki ${top ? 'cho‘qqi' : 'tub'} orasidagi farq ${U.fmtPct(Math.abs(P1.p - P2.p) / avg, 1)} (chegara ${U.fmtPct(tol, 1)})`,
            `${top ? 'Cho‘qqilar' : 'Tublar'} orasidagi masofa ${gap} savdo kuni`,
            `Pattern chuqurligi ${U.fmtPct(depth, 1)} (kamida 3% yoki 2×ATR talab qilinadi)`,
            `Tasdiq: yopilish bo‘yin chizig‘i (${U.fmtNum(mid)}) dan ${top ? 'pastda' : 'yuqorida'}; ideal holda hajm o‘sishi bilan`,
          ],
          limitations: BASE_LIMITS.slice(),
          quality: U.clamp(1 - Math.abs(P1.p - P2.p) / avg / tol, 0, 1) * 0.5 + U.clamp(depth / 0.1, 0, 1) * 0.5,
        };
      }
    }
    return null;
  }

  /* ---------- Bosh va yelkalar ---------- */
  function headShoulders(bars, piv, ctx, top) {
    const n = bars.length;
    const c = ctx.c;
    const pivs = (top ? piv.highs : piv.lows).filter((x) => x.i >= n - 200);
    for (let j = pivs.length - 1; j >= 2; j--) {
      const L = pivs[j - 2];
      const H = pivs[j - 1];
      const R = pivs[j];
      if (H.i - L.i < 5 || R.i - H.i < 5 || R.i - L.i > 150) continue;
      const higher = (x, y) => (top ? x > y * 1.03 : x < y * 0.97);
      if (!higher(H.p, L.p) || !higher(H.p, R.p)) continue;
      const shAvg = (L.p + R.p) / 2;
      if (Math.abs(L.p - R.p) / shAvg > 0.05) continue;
      const t1 = top ? minLowIdx(bars, L.i + 1, H.i - 1) : maxHighIdx(bars, L.i + 1, H.i - 1);
      const t2 = top ? minLowIdx(bars, H.i + 1, R.i - 1) : maxHighIdx(bars, H.i + 1, R.i - 1);
      const p1 = top ? bars[t1].l : bars[t1].h;
      const p2 = top ? bars[t2].l : bars[t2].h;
      const m = (p2 - p1) / (t2 - t1);
      const neck = (i) => p1 + m * (i - t1);
      if (top ? L.p <= neck(L.i) || R.p <= neck(R.i) : L.p >= neck(L.i) || R.p >= neck(R.i)) continue;
      const ci = firstIdx(R.i + 1, n - 1, (k) => (top ? c[k] < neck(k) : c[k] > neck(k)));
      const ii = firstIdx(R.i + 1, n - 1, (k) => (top ? c[k] > H.p : c[k] < H.p));
      const status = status3(ci, ii);
      const endI = status === 'invalidated' ? ii : status === 'confirmed' ? ci : n - 1;
      if (n - 1 - endI > 60) return null;
      const height = Math.abs(H.p - neck(H.i));
      const refI = ci >= 0 ? ci : n - 1;
      const target = top ? neck(refI) - height : neck(refI) + height;
      return {
        id: top ? 'head_shoulders' : 'inv_head_shoulders',
        name: top ? 'Bosh va yelkalar (head & shoulders)' : 'Teskari bosh va yelkalar',
        bias: top ? -1 : 1,
        status,
        startI: L.i,
        endI,
        points: [
          { i: L.i, p: L.p, label: 'chap yelka' },
          { i: H.i, p: H.p, label: 'bosh' },
          { i: R.i, p: R.p, label: 'o‘ng yelka' },
        ],
        lines: [{ i1: t1, p1: neck(t1), i2: n - 1, p2: neck(n - 1), kind: 'neck', label: 'Bo‘yin chizig‘i' }],
        confirm: { level: neck(n - 1), rule: `Yopilish bo‘yin chizig‘idan ${top ? 'past' : 'yuqori'} (hozir ≈ ${U.fmtNum(neck(n - 1))})`, idx: ci },
        invalid: { level: H.p, rule: `Yopilish ${U.fmtNum(H.p)} (bosh) dan ${top ? 'yuqori' : 'past'} bo‘lsa bekor bo‘ladi`, idx: ii },
        target: { level: target, note: 'Bosh balandligi bo‘yicha o‘lchangan harakat — nazariy mo‘ljal, prognoz emas' },
        conditions: [
          `Bosh yelkalardan kamida 3% ${top ? 'yuqori' : 'past'}`,
          `Yelkalar farqi ${U.fmtPct(Math.abs(L.p - R.p) / shAvg, 1)} (chegara 5%)`,
          `Bo‘yin chizig‘i qiyaligi kuniga ${U.fmtSigned(m, 3)}`,
          'Tasdiq uchun bo‘yin chizig‘ini kunlik yopilish bilan kesib o‘tish kerak',
        ],
        limitations: BASE_LIMITS.concat(['Bu pattern subyektiv; turli tahlilchilar bo‘yin chizig‘ini turlicha chizishi mumkin.']),
        quality: U.clamp(1 - Math.abs(L.p - R.p) / shAvg / 0.05, 0, 1) * 0.6 + 0.4,
      };
    }
    return null;
  }

  /* ---------- Diapazon / breakout ---------- */
  function rangeBreak(bars, ctx) {
    const n = bars.length;
    if (n < 80) return null;
    const c = ctx.c;
    const a = n - 65;
    const b = n - 6;
    let hi = -Infinity;
    let lo = Infinity;
    for (let k = a; k <= b; k++) {
      hi = Math.max(hi, bars[k].h);
      lo = Math.min(lo, bars[k].l);
    }
    const width = (hi - lo) / ((hi + lo) / 2);
    if (width > 0.2 || width < 0.03) return null;
    const upI = firstIdx(b + 1, n - 1, (k) => c[k] > hi * 1.002);
    const dnI = firstIdx(b + 1, n - 1, (k) => c[k] < lo * 0.998);
    const volOk = (k) => U.isNum(ctx.volAvg20[k - 1]) && ctx.volAvg20[k - 1] > 0 && bars[k].v >= 1.5 * ctx.volAvg20[k - 1];
    const common = {
      startI: a,
      lines: [
        { i1: a, p1: hi, i2: n - 1, p2: hi, kind: 'level', label: 'Diapazon yuqorisi' },
        { i1: a, p1: lo, i2: n - 1, p2: lo, kind: 'level', label: 'Diapazon pasti' },
      ],
      limitations: BASE_LIMITS.concat(['Soxta breakout (false breakout) ehtimoli mavjud, ayniqsa hajm tasdig‘i bo‘lmasa.']),
    };
    if (upI >= 0 && (dnI < 0 || upI < dnI)) {
      const back = firstIdx(upI + 1, n - 1, (k) => c[k] < hi);
      const status = back >= 0 ? 'invalidated' : volOk(upI) ? 'confirmed' : 'forming';
      return Object.assign(common, {
        id: 'breakout_up',
        name: 'Diapazondan yuqoriga chiqish (breakout)',
        bias: 1,
        status,
        endI: back >= 0 ? back : n - 1,
        points: [{ i: upI, p: c[upI], label: 'chiqish' }],
        confirm: { level: hi, rule: `Yopilish ${U.fmtNum(hi)} dan yuqori va hajm 20 kunlik o‘rtachadan ≥1,5×`, idx: volOk(upI) ? upI : -1 },
        invalid: { level: hi, rule: `Yopilish yana ${U.fmtNum(hi)} dan pastga qaytsa — soxta chiqish`, idx: back },
        target: { level: hi + (hi - lo), note: 'Diapazon balandligi bo‘yicha nazariy mo‘ljal, prognoz emas' },
        conditions: [
          `${b - a + 1} kunlik diapazon: ${U.fmtNum(lo)} – ${U.fmtNum(hi)} (kengligi ${U.fmtPct(width, 1)})`,
          volOk(upI) ? 'Chiqish kunida hajm o‘rtachadan ≥1,5× — hajm tasdig‘i bor' : 'Hajm tasdig‘i yo‘q (≥1,5× talab qilinadi) — status “shakllanmoqda”',
        ],
        quality: volOk(upI) ? 0.7 : 0.45,
      });
    }
    if (dnI >= 0) {
      const back = firstIdx(dnI + 1, n - 1, (k) => c[k] > lo);
      const status = back >= 0 ? 'invalidated' : volOk(dnI) ? 'confirmed' : 'forming';
      return Object.assign(common, {
        id: 'breakdown',
        name: 'Diapazondan pastga chiqish (breakdown)',
        bias: -1,
        status,
        endI: back >= 0 ? back : n - 1,
        points: [{ i: dnI, p: c[dnI], label: 'chiqish' }],
        confirm: { level: lo, rule: `Yopilish ${U.fmtNum(lo)} dan past va hajm o‘rtachadan ≥1,5×`, idx: volOk(dnI) ? dnI : -1 },
        invalid: { level: lo, rule: `Yopilish yana ${U.fmtNum(lo)} dan yuqoriga qaytsa — soxta chiqish`, idx: back },
        target: { level: lo - (hi - lo), note: 'Diapazon balandligi bo‘yicha nazariy mo‘ljal, prognoz emas' },
        conditions: [
          `${b - a + 1} kunlik diapazon: ${U.fmtNum(lo)} – ${U.fmtNum(hi)} (kengligi ${U.fmtPct(width, 1)})`,
          volOk(dnI) ? 'Chiqish kunida hajm o‘rtachadan ≥1,5×' : 'Hajm tasdig‘i yo‘q — status “shakllanmoqda”',
        ],
        quality: volOk(dnI) ? 0.7 : 0.45,
      });
    }
    const lastC = c[n - 1];
    if (lastC <= hi && lastC >= lo) {
      return Object.assign(common, {
        id: 'range',
        name: 'Konsolidatsiya (diapazon)',
        bias: 0,
        status: 'forming',
        endI: n - 1,
        points: [],
        confirm: { level: hi, rule: `Yuqoriga chiqish: yopilish ${U.fmtNum(hi)} dan yuqori; pastga: ${U.fmtNum(lo)} dan past`, idx: -1 },
        invalid: { level: lo, rule: 'Yo‘nalish aniqlanmagan — diapazon ichida signal yo‘q', idx: -1 },
        target: null,
        conditions: [`So‘nggi ~60 kun narx ${U.fmtNum(lo)} – ${U.fmtNum(hi)} oralig‘ida (kengligi ${U.fmtPct(width, 1)})`],
        quality: 0.4,
      });
    }
    return null;
  }

  /* ---------- SMA50/SMA200 kesishuvi ---------- */
  function maCross(bars, ctx) {
    const n = bars.length;
    const s50 = ctx.sma50;
    const s200 = ctx.sma200;
    if (!U.isNum(s200[n - 1])) return null;
    for (let k = n - 1; k >= Math.max(201, n - 40); k--) {
      if (!U.isNum(s200[k - 1])) break;
      const now = s50[k] - s200[k];
      const prev = s50[k - 1] - s200[k - 1];
      if ((now > 0 && prev <= 0) || (now < 0 && prev >= 0)) {
        const golden = now > 0;
        const back = firstIdx(k + 1, n - 1, (j) => (golden ? s50[j] < s200[j] : s50[j] > s200[j]));
        return {
          id: golden ? 'golden_cross' : 'death_cross',
          name: golden ? 'Oltin kesishuv (golden cross)' : 'O‘lim kesishuvi (death cross)',
          bias: golden ? 1 : -1,
          status: back >= 0 ? 'invalidated' : 'confirmed',
          startI: k - 20,
          endI: n - 1,
          points: [{ i: k, p: s50[k], label: golden ? 'SMA50 ↑ SMA200' : 'SMA50 ↓ SMA200' }],
          lines: [],
          confirm: { level: s200[n - 1], rule: `SMA50 SMA200 dan ${golden ? 'yuqorida' : 'pastda'} qolishi (${U.fmtDate(bars[k].t)} da kesishgan)`, idx: k },
          invalid: { level: s200[n - 1], rule: `SMA50 yana SMA200 dan ${golden ? 'pastga' : 'yuqoriga'} o‘tsa; narx SMA200 (${U.fmtNum(s200[n - 1])}) dan ${golden ? 'past' : 'yuqori'} yopilishi ogohlantirish`, idx: back },
          target: null,
          conditions: ['Kechikuvchi (lagging) signal: harakatning katta qismi kesishuvdan oldin sodir bo‘lgan bo‘lishi mumkin'],
          limitations: BASE_LIMITS.slice(0, 1).concat(['Yon (sideways) bozorda ko‘p soxta kesishuvlar bo‘ladi.']),
          quality: 0.5,
        };
      }
    }
    return null;
  }

  /* ---------- Uchburchaklar ---------- */
  function triangle(bars, piv, ctx) {
    const n = bars.length;
    const from = n - 90;
    const hs = piv.highs.filter((x) => x.i >= from);
    const ls = piv.lows.filter((x) => x.i >= from);
    if (hs.length < 2 || ls.length < 2 || hs.length + ls.length < 5) return null;
    const up = fitLine(hs);
    const lo = fitLine(ls);
    const price = ctx.c[n - 1];
    const su = (up.slope / price) * 100;
    const sl = (lo.slope / price) * 100;
    const flat = 0.03;
    let kind = null;
    if (Math.abs(su) < flat && sl > flat) kind = 'asc';
    else if (su < -flat && Math.abs(sl) < flat) kind = 'desc';
    else if (su < -flat && sl > flat) kind = 'sym';
    if (!kind) return null;
    const s = Math.min(hs[0].i, ls[0].i);
    const w0 = up.at(s) - lo.at(s);
    const w1 = up.at(n - 1) - lo.at(n - 1);
    if (!(w0 > 0) || !(w1 > 0) || w1 >= w0 * 0.85) return null;
    for (const p of hs) if (Math.abs(p.p - up.at(p.i)) / price > 0.03) return null;
    for (const p of ls) if (Math.abs(p.p - lo.at(p.i)) / price > 0.03) return null;
    const c = ctx.c;
    const brkUp = firstIdx(Math.max(s, n - 15), n - 1, (k) => c[k] > up.at(k) * 1.003);
    const brkDn = firstIdx(Math.max(s, n - 15), n - 1, (k) => c[k] < lo.at(k) * 0.997);
    const names = { asc: 'Ko‘tariluvchi uchburchak', desc: 'Pasayuvchi uchburchak', sym: 'Simmetrik uchburchak' };
    let bias = kind === 'asc' ? 1 : kind === 'desc' ? -1 : 0;
    let status = 'forming';
    let ci = -1;
    let ii = -1;
    if (brkUp >= 0 && (brkDn < 0 || brkUp < brkDn)) {
      ci = brkUp;
      bias = 1;
      ii = firstIdx(brkUp + 1, n - 1, (k) => c[k] < up.at(k));
      status = ii >= 0 ? 'invalidated' : 'confirmed';
    } else if (brkDn >= 0) {
      ci = brkDn;
      bias = -1;
      ii = firstIdx(brkDn + 1, n - 1, (k) => c[k] > lo.at(k));
      status = ii >= 0 ? 'invalidated' : 'confirmed';
    }
    const upNow = up.at(n - 1);
    const loNow = lo.at(n - 1);
    const confirmLevel = bias >= 0 ? upNow : loNow;
    const invalidLevel = bias >= 0 ? loNow : upNow;
    return {
      id: 'triangle_' + kind,
      name: names[kind],
      bias,
      status,
      startI: s,
      endI: n - 1,
      points: [],
      lines: [
        { i1: s, p1: up.at(s), i2: n - 1, p2: upNow, kind: 'trend', label: 'Yuqori chiziq' },
        { i1: s, p1: lo.at(s), i2: n - 1, p2: loNow, kind: 'trend', label: 'Quyi chiziq' },
      ],
      confirm: {
        level: confirmLevel,
        rule: bias >= 0 ? `Yopilish yuqori chiziqdan (≈${U.fmtNum(upNow)}) yuqori` : `Yopilish quyi chiziqdan (≈${U.fmtNum(loNow)}) past`,
        idx: ci,
      },
      invalid: {
        level: invalidLevel,
        rule: bias >= 0 ? `Yopilish quyi chiziqdan (≈${U.fmtNum(loNow)}) past bo‘lsa` : `Yopilish yuqori chiziqdan (≈${U.fmtNum(upNow)}) yuqori bo‘lsa`,
        idx: ii,
      },
      target: { level: bias >= 0 ? upNow + w0 : loNow - w0, note: 'Uchburchakning boshlang‘ich kengligi bo‘yicha nazariy mo‘ljal, prognoz emas' },
      conditions: [
        `${hs.length} ta cho‘qqi va ${ls.length} ta chuqurlik bo‘yicha chiziqlar chizildi`,
        `Kenglik ${U.fmtNum(w0)} dan ${U.fmtNum(w1)} gacha torayib bormoqda`,
        kind === 'sym' ? 'Simmetrik uchburchak yo‘nalishi oldindan noma’lum — chiqish tomoni hal qiladi' : `Klassik talqinda ${kind === 'asc' ? 'yuqoriga' : 'pastga'} chiqish ehtimoli ko‘proq deb qaraladi, lekin kafolat yo‘q`,
      ],
      limitations: BASE_LIMITS.concat(['Chiziqlar eng kichik kvadratlar usulida chizilgan; boshqa usul boshqa darajalarni berishi mumkin.']),
      quality: 0.5,
    };
  }

  /* ---------- RSI divergensiyasi ---------- */
  function rsiDivergence(bars, piv, ctx) {
    const n = bars.length;
    const rsi = ctx.rsi;
    const c = ctx.c;
    const out = [];
    const hs = piv.highs.filter((x) => x.i >= n - 70);
    if (hs.length >= 2) {
      const [P1, P2] = hs.slice(-2);
      if (P2.i - P1.i >= 5 && n - 1 - P2.i <= 30 && P2.p > P1.p && U.isNum(rsi[P1.i]) && rsi[P2.i] < rsi[P1.i] - 3) {
        const lowI = minLowIdx(bars, P1.i, P2.i);
        const lv = bars[lowI].l;
        const ci = firstIdx(P2.i + 1, n - 1, (k) => c[k] < lv);
        const ii = firstIdx(P2.i + 1, n - 1, (k) => c[k] > P2.p);
        out.push({
          id: 'bear_div',
          name: 'Salbiy RSI divergensiyasi',
          bias: -1,
          status: status3(ci, ii),
          startI: P1.i,
          endI: n - 1,
          points: [
            { i: P1.i, p: P1.p, label: `RSI ${U.fmtNum(rsi[P1.i], 0)}` },
            { i: P2.i, p: P2.p, label: `RSI ${U.fmtNum(rsi[P2.i], 0)}` },
          ],
          lines: [{ i1: P1.i, p1: P1.p, i2: P2.i, p2: P2.p, kind: 'trend', label: 'Narx yuqoriroq cho‘qqi' }],
          confirm: { level: lv, rule: `Yopilish oraliq chuqurlik ${U.fmtNum(lv)} dan past`, idx: ci },
          invalid: { level: P2.p, rule: `Yopilish ${U.fmtNum(P2.p)} dan yuqori bo‘lsa`, idx: ii },
          target: null,
          conditions: ['Narx yangi cho‘qqi qildi, RSI esa pastroq cho‘qqi — impuls zaiflashishi belgisi'],
          limitations: BASE_LIMITS.concat(['Divergensiya kuchli trendda uzoq vaqt saqlanib qolishi mumkin; yolg‘iz signal sifatida zaif.']),
          quality: 0.4,
        });
      }
    }
    const ls = piv.lows.filter((x) => x.i >= n - 70);
    if (ls.length >= 2) {
      const [P1, P2] = ls.slice(-2);
      if (P2.i - P1.i >= 5 && n - 1 - P2.i <= 30 && P2.p < P1.p && U.isNum(rsi[P1.i]) && rsi[P2.i] > rsi[P1.i] + 3) {
        const hiI = maxHighIdx(bars, P1.i, P2.i);
        const hv = bars[hiI].h;
        const ci = firstIdx(P2.i + 1, n - 1, (k) => c[k] > hv);
        const ii = firstIdx(P2.i + 1, n - 1, (k) => c[k] < P2.p);
        out.push({
          id: 'bull_div',
          name: 'Ijobiy RSI divergensiyasi',
          bias: 1,
          status: status3(ci, ii),
          startI: P1.i,
          endI: n - 1,
          points: [
            { i: P1.i, p: P1.p, label: `RSI ${U.fmtNum(rsi[P1.i], 0)}` },
            { i: P2.i, p: P2.p, label: `RSI ${U.fmtNum(rsi[P2.i], 0)}` },
          ],
          lines: [{ i1: P1.i, p1: P1.p, i2: P2.i, p2: P2.p, kind: 'trend', label: 'Narx pastroq tub' }],
          confirm: { level: hv, rule: `Yopilish oraliq cho‘qqi ${U.fmtNum(hv)} dan yuqori`, idx: ci },
          invalid: { level: P2.p, rule: `Yopilish ${U.fmtNum(P2.p)} dan past bo‘lsa`, idx: ii },
          target: null,
          conditions: ['Narx yangi tub qildi, RSI esa yuqoriroq tub — sotish bosimi zaiflashishi belgisi'],
          limitations: BASE_LIMITS.concat(['Divergensiya yolg‘iz o‘zi burilishni bildirmaydi.']),
          quality: 0.4,
        });
      }
    }
    return out;
  }

  /** Barcha detektorlar. ctx: {c, atrL, rsi, sma50, sma200, volAvg20} */
  P.detect = (bars, piv, ctx) => {
    if (bars.length < 60) return [];
    const list = [
      doubleTB(bars, piv, ctx, true),
      doubleTB(bars, piv, ctx, false),
      headShoulders(bars, piv, ctx, true),
      headShoulders(bars, piv, ctx, false),
      rangeBreak(bars, ctx),
      maCross(bars, ctx),
      triangle(bars, piv, ctx),
    ]
      .concat(rsiDivergence(bars, piv, ctx))
      .filter(Boolean);
    for (const p of list) {
      p.statusLabel = STATUS[p.status];
      p.startT = bars[Math.max(0, p.startI)].t;
      p.endT = bars[Math.min(bars.length - 1, p.endI)].t;
    }
    const rank = { confirmed: 0, forming: 1, invalidated: 2 };
    return list.sort((a, b) => rank[a.status] - rank[b.status] || b.endI - a.endI);
  };
})(typeof window !== 'undefined' ? window : globalThis);

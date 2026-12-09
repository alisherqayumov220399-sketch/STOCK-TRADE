/* Agentlar 1, 2, 3, 6: Data Validator, Macro, Fundamental, News. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const I = AIO.ind;
  const A = AIO.agents;

  /* ======================= 1. MARKET DATA & SOURCE VALIDATOR ======================= */
  const FUND_KEYS = [
    ['revenueTTM', 'Daromad (TTM)'],
    ['revenueGrowth', 'Daromad o‘sishi (yillik)'],
    ['netIncomeTTM', 'Sof foyda (TTM)'],
    ['fcfTTM', 'Erkin pul oqimi (TTM)'],
    ['totalDebt', 'Jami qarz'],
    ['cash', 'Pul mablag‘lari'],
    ['ebitdaTTM', 'EBITDA (TTM)'],
    ['sharesOut', 'Aksiyalar soni'],
    ['epsTTM', 'EPS (TTM)'],
    ['operatingMargin', 'Operatsion marja'],
  ];
  A.FUND_KEYS = FUND_KEYS;

  A.register('validator', {
    needs: [],
    run(ctx) {
      const r = A.result('validator');
      const ds = ctx.ds;
      const bars = ds.bars || [];
      const checks = [];
      const add = (id, label, status, detail) => checks.push({ id, label, status, detail });
      const req = (what, why, priority = 'o‘rta') => r.requests.push({ what, why, priority });
      r.log.push({ action: 'Manbalar ro‘yxati tekshirildi', detail: ds.sources.map((s) => `${s.label}: ${s.provider}`).join('; '), inputs: ds.sources.map((s) => s.id) });

      // Manba turi
      let cap = 0.85;
      let relLabel = 'Ulangan manba';
      if (ds.simulated) {
        cap = 0.35;
        relLabel = 'SIMULYATSIYA — real qaror uchun yaroqsiz';
        add('prov', 'Manba turi', 'warn', 'Barcha qiymatlar sintetik (simulyatsiya). Natijalar faqat ish jarayonini namoyish qiladi.');
        req('Real narx ma’lumoti (connector, server API yoki CSV)', 'Simulyatsiya natijalari haqiqiy bozor tahlili emas', 'yuqori');
      } else if (ds.mode === 'manual') {
        cap = 0.6;
        relLabel = 'Foydalanuvchi ma’lumoti — avtomatik tasdiqlanmagan';
        add('prov', 'Manba turi', 'warn', 'Ma’lumot siz yuklagan fayldan; manba va to‘g‘rilik avtomatik tekshirilmadi.');
      } else add('prov', 'Manba turi', 'pass', `Ulangan manba: ${ds.sources[0] ? ds.sources[0].provider : '—'}`);

      const n = bars.length;
      if (!n) {
        add('count', 'Narx tarixi', 'fail', 'Narx ma’lumoti yo‘q.');
        r.status = 'needs_data';
        req('Kunlik OHLCV narx tarixi (kamida 60, tavsiya 250+ kun)', 'Texnik, kvant va risk tahlili uchun majburiy', 'yuqori');
        r.headline = 'Narx ma’lumoti yo‘q — tahlil boshlanmaydi';
        r.summary = 'Davom etish uchun OHLCV ma’lumotini yuklang yoki ma’lumot manbasini ulang.';
        r.data = { checks, score: 0, cap: 0.1, reliabilityLabel: 'Ma’lumot yo‘q', conflicts: [], n: 0 };
        r.confidence = 0;
        return r;
      }
      const firstT = bars[0].t;
      const lastT = bars[n - 1].t;
      add('count', 'Narx tarixi hajmi', n >= 250 ? 'pass' : n >= 60 ? 'warn' : 'fail', `${n} ta kunlik bar (${U.fmtDate(firstT)} – ${U.fmtDate(lastT)})${n < 200 ? '; SMA200 va yillik statistikalar uchun yetarli emas' : ''}`);
      if (n < 200) req('Uzunroq narx tarixi (250+ savdo kuni)', 'SMA200, yillik VaR va backtestlar uchun', n < 60 ? 'yuqori' : 'o‘rta');

      const expected = U.lastCompletedSession(ctx.now);
      const lag = U.businessDaysBetween(lastT, expected);
      const thr = ctx.settings.staleDays;
      add('fresh', 'Yangiligi (freshness)', lag <= 1 ? 'pass' : lag <= thr ? 'warn' : 'fail', `Oxirgi bar: ${U.fmtDate(lastT)}; kutilgan oxirgi sessiya: ${U.fmtDate(expected)}; kechikish: ${lag} ish kuni (chegara ${thr}). Bayram kunlari hisobga olinmagan.`);
      if (lag > thr) {
        cap *= 0.6;
        req('Yangilangan narx ma’lumoti', `Oxirgi bar ${lag} ish kuni eski — so‘nggi harakatlar ko‘rinmaydi`, 'yuqori');
      }
      r.log.push({ action: 'Yangilik tekshirildi', detail: `oxirgi bar ${U.fmtDate(lastT)}, kechikish ${lag} ish kuni`, inputs: ['px'] });

      const eps = 1e-9;
      const badOHLC = bars.filter((b) => !(b.h + eps >= Math.max(b.o, b.c) && b.l - eps <= Math.min(b.o, b.c))).length;
      const nonPos = bars.filter((b) => !(b.c > 0 && b.l > 0)).length;
      add('ohlc', 'OHLC izchilligi', badOHLC + nonPos === 0 ? 'pass' : badOHLC + nonPos < n * 0.01 ? 'warn' : 'fail', badOHLC + nonPos === 0 ? 'High ≥ max(Open, Close), Low ≤ min(Open, Close) va narxlar musbat' : `${badOHLC} ta barda OHLC mantiqsiz, ${nonPos} ta barda nol/manfiy narx`);
      let gaps = 0;
      for (let i = 1; i < n; i++) if ((bars[i].t - bars[i - 1].t) / U.DAY > 5) gaps++;
      add('gaps', 'Sanalardagi bo‘shliqlar', gaps === 0 ? 'pass' : gaps <= 3 ? 'warn' : 'fail', gaps === 0 ? '5 kalendar kunidan uzun bo‘shliq yo‘q' : `${gaps} ta joyda 5 kundan uzun bo‘shliq (ma’lumot yetishmasligi yoki savdo to‘xtatilishi)`);
      const zeroV = bars.filter((b) => !(b.v > 0)).length;
      add('vol', 'Hajm ma’lumoti', zeroV === 0 ? 'pass' : zeroV < n * 0.05 ? 'warn' : 'fail', zeroV === 0 ? 'Barcha barlarda hajm bor' : `${zeroV} ta barda hajm 0 yoki yo‘q`);
      if (zeroV >= n * 0.05) req('Hajm (volume) ma’lumoti', 'Breakout va hajm tasdig‘i uchun', 'past');
      const c = bars.map((b) => b.c);
      const jumps = [];
      for (let i = 1; i < n; i++) {
        const rr = c[i] / c[i - 1] - 1;
        if (Math.abs(rr) > 0.2) jumps.push(`${U.fmtDate(bars[i].t)} (${U.fmtPct(rr, 1, true)})`);
      }
      add('jumps', 'Keskin sakrashlar (>20%)', jumps.length ? 'warn' : 'pass', jumps.length ? `${jumps.slice(0, 4).join(', ')} — split, xato yoki real voqea bo‘lishi mumkin; tekshiring` : 'Bir kunlik >20% o‘zgarish yo‘q');

      // Benchmark
      if (ds.benchmark && ds.benchmark.bars && ds.benchmark.bars.length > 30) {
        const al = I.alignReturns(bars, ds.benchmark.bars);
        const ov = al.overlap / n;
        add('bench', 'Benchmark mosligi', ov >= 0.9 ? 'pass' : 'warn', `${ds.benchmark.ticker}: sanalarning ${U.fmtPct(ov, 0)} qismi mos keladi`);
      } else {
        add('bench', 'Benchmark', 'warn', 'Benchmark ma’lumoti yo‘q — beta, nisbiy kuch va bozor rejimi baholanmaydi');
        req('Benchmark (indeks yoki ETF) narx tarixi', 'Beta, korrelyatsiya va bozor rejimi uchun', 'o‘rta');
      }

      // Fundamental
      const f = ds.fundamentals;
      const missingF = [];
      if (f) {
        for (const [k, label] of FUND_KEYS) if (!U.isNum(f[k])) missingF.push(label);
        const age = U.isNum(f.asOf) ? Math.round((U.todayUTC(ctx.now) - f.asOf) / U.DAY) : NaN;
        add('fund', 'Fundamental ma’lumotlar', missingF.length > 4 || age > 200 ? 'warn' : age > 120 ? 'warn' : 'pass', `Manba: ${f.source}; sana: ${U.fmtDate(f.asOf)} (${U.isNum(age) ? age + ' kun oldin' : 'sana noma’lum'})${missingF.length ? '; yetishmaydi: ' + missingF.join(', ') : ''}`);
        if (age > 120) req('Yangilangan moliyaviy hisobot (oxirgi chorak)', `Fundamental ma’lumotlar ${age} kun eski`, 'o‘rta');
      } else {
        add('fund', 'Fundamental ma’lumotlar', 'warn', 'Yo‘q — Fundamental agent xulosa bera olmaydi');
        req('Fundamental ko‘rsatkichlar (daromad, foyda, FCF, qarz, aksiyalar soni)', 'Kompaniya holati va baholanishi uchun', 'yuqori');
      }
      // Makro
      if (ds.macro) {
        const age = Math.round((U.todayUTC(ctx.now) - ds.macro.asOf) / U.DAY);
        add('macro', 'Makro ma’lumotlar', age > 45 ? 'warn' : 'pass', `Manba: ${ds.macro.source}; sana: ${U.fmtDate(ds.macro.asOf)} (${age} kun oldin)`);
      } else {
        add('macro', 'Makro ma’lumotlar', 'warn', 'Yo‘q — makro fon faqat benchmark orqali baholanadi');
        req('Makro ko‘rsatkichlar (stavka, CPI, 10Y/2Y, ishsizlik)', 'Makro va bozor rejimi tahlili uchun', 'o‘rta');
      }
      // Yangiliklar
      const news = ds.news || [];
      const badNews = news.filter((x) => !U.isNum(x.date) || !x.source).length;
      if (news.length) add('news', 'Yangiliklar', badNews ? 'warn' : 'pass', `${news.length} ta xabar${badNews ? `; ${badNews} tasida sana yoki manba yo‘q — ular hisobga olinmaydi` : ''}`);
      else {
        add('news', 'Yangiliklar', 'warn', 'Yangiliklar manbasi ulanmagan yoki xabar yo‘q');
        req('Yangiliklar va katalizatorlar (sana + manba bilan)', 'News & Catalyst agenti uchun', 'o‘rta');
      }

      // Kotirovka holati va 52 haftalik oraliq (IBKR get_price_snapshot)
      const sn = ds.snapshot;
      if (sn && U.isNum(sn.last)) {
        const st = String(sn.status || '').toUpperCase();
        const delayed = /DELAY/.test(st);
        const parts = [`${sn.source || 'Kotirovka'}: ${U.fmtNum(sn.last)}`, `holat: ${sn.status || 'noma’lum'}${delayed ? ' (kechiktirilgan, odatda ~15 daqiqa)' : ''}`];
        if (U.isNum(sn.histVol)) parts.push(`tarixiy volatillik (yillik): ${U.fmtPct(sn.histVol, 1)}`);
        if (U.isNum(sn.divYield)) parts.push(`dividend daromadi: ${U.fmtPct(sn.divYield, 2)}`);
        let status = delayed || !st ? 'info' : 'pass';
        if (U.isNum(sn.high52) && U.isNum(sn.low52) && n >= 240) {
          const tail = bars.slice(-252);
          const hi = Math.max(...tail.map((b) => b.h));
          const lo = Math.min(...tail.map((b) => b.l));
          const dh = hi / sn.high52 - 1;
          const dl = lo / sn.low52 - 1;
          if (Math.abs(dh) > 0.03 || Math.abs(dl) > 0.03) {
            status = 'warn';
            parts.push(`52 haftalik oraliq barlardan ${U.fmtNum(lo)}–${U.fmtNum(hi)}, kotirovkada ${U.fmtNum(sn.low52)}–${U.fmtNum(sn.high52)}: farq tuzatishlar (split/dividend) yoki boshqa narx turi sababli bo‘lishi mumkin`);
          } else parts.push('52 haftalik oraliq barlar bilan mos (±3%)');
        }
        add('quote', 'Kotirovka holati', status, parts.join(' · '));
      }

      // Ziddiyatlar
      const conflicts = [];
      const lastC = c[n - 1];
      if (ds.snapshot && U.isNum(ds.snapshot.last)) {
        const d = ds.snapshot.last / lastC - 1;
        if (Math.abs(d) > 0.02) conflicts.push({ what: 'Joriy kotirovka va oxirgi yopilish', detail: `${ds.snapshot.source}: ${U.fmtNum(ds.snapshot.last)} vs oxirgi yopilish ${U.fmtNum(lastC)} (${U.fmtPct(d, 1, true)}). Sessiya ichidagi harakat yoki manba xatosi bo‘lishi mumkin.` });
      }
      if (ds.secondary && ds.secondary.bars) {
        const m2 = new Map(ds.secondary.bars.map((b) => [b.t, b.c]));
        let diffDays = 0;
        let maxD = 0;
        for (const b of bars) {
          if (!m2.has(b.t)) continue;
          const d = Math.abs(m2.get(b.t) / b.c - 1);
          if (d > 0.01) diffDays++;
          maxD = Math.max(maxD, d);
        }
        if (diffDays) conflicts.push({ what: 'Ikki narx manbasi', detail: `${ds.secondary.source}: ${diffDays} kunda yopilish narxi >1% farq qiladi (maks. ${U.fmtPct(maxD, 1)}).` });
      }
      if (f && U.isNum(f.priceRef) && f.priceRef > 0) {
        const d = f.priceRef / lastC - 1;
        if (Math.abs(d) > 0.05) conflicts.push({ what: 'Fundamental manba narxi', detail: `Fundamental hisob-kitoblar ${U.fmtNum(f.priceRef)} narxiga asoslangan, oxirgi yopilish ${U.fmtNum(lastC)} (${U.fmtPct(d, 1, true)}). Multiplikatorlar joriy narx bo‘yicha qayta hisoblandi.` });
      }
      add('conflict', 'Manbalar ziddiyati', conflicts.length ? 'fail' : 'pass', conflicts.length ? `${conflicts.length} ta ziddiyat topildi` : 'Taqqoslash mumkin bo‘lgan manbalar orasida ziddiyat yo‘q');
      if (conflicts.length) {
        cap *= 0.8;
        req('Ziddiyatli narxlarni birlamchi manba (birja yoki broker) bilan solishtirish', 'Qaysi qiymat to‘g‘riligini aniqlash uchun', 'yuqori');
      }
      r.log.push({ action: 'Ziddiyatlar tekshirildi', detail: conflicts.length ? conflicts.map((x) => x.what).join('; ') : 'ziddiyat yo‘q', inputs: ['px', 'snap', 'px2', 'fund'].filter((id) => ds.sources.some((s) => s.id === id)) });

      const pen = { fail: 22, warn: 7, pass: 0, info: 0 };
      let score = 100;
      for (const ch of checks) if (ch.id !== 'prov') score -= pen[ch.status];
      score = U.clamp(Math.round(score), 0, 100);
      cap = Math.min(cap, 0.25 + (score / 100) * 0.7);

      r.status = n < 30 ? 'needs_data' : 'done';
      r.confidence = cap;
      r.stance = null;
      const fails = checks.filter((x) => x.status === 'fail');
      r.headline = ds.simulated
        ? `Butunlik ${score}/100 · SIMULYATSIYA: real qaror uchun yaroqsiz`
        : fails.length
          ? `Ma’lumot sifati ${score}/100 · ${fails.map((x) => x.label.toLowerCase()).join(', ')} bo‘yicha muammo`
          : `Ma’lumot sifati ${score}/100 · ${relLabel}`;
      r.summary = `${n} ta kunlik bar tekshirildi (${U.fmtDate(firstT)} – ${U.fmtDate(lastT)}). ${checks.filter((x) => x.status === 'pass').length} ta tekshiruv o‘tdi, ${checks.filter((x) => x.status === 'warn').length} ta ogohlantirish, ${fails.length} ta muammo. ${conflicts.length ? 'Manbalar orasida ziddiyat bor — bog‘liq xulosalar ehtiyotkorlik bilan o‘qilsin.' : ''} Boshqa agentlarning ishonch darajasi ${U.confLabel(cap).toLowerCase()} bilan cheklandi.`;
      r.findings = checks.map((ch) => ({ label: ch.label, value: ch.status === 'pass' ? 'O‘tdi' : ch.status === 'warn' ? 'Ogohlantirish' : ch.status === 'fail' ? 'Muammo' : 'Ma’lumot', note: ch.detail, tone: ch.status === 'pass' ? 'pos' : ch.status === 'fail' ? 'neg' : 'warn' }));
      r.evidence = conflicts.map((x) => `${x.what}: ${x.detail}`);
      r.sources = ds.sources.map((s) => ({ label: s.label, provider: s.provider, asOf: s.asOf, kind: s.kind }));
      r.uncertainties = [
        'Validator ma’lumotning ichki izchilligini tekshiradi; manbaning o‘zi to‘g‘ri ekanini kafolatlay olmaydi.',
        'Bayram kunlari kalendari hisobga olinmagan — 1 kunlik kechikish odatiy bo‘lishi mumkin.',
      ].concat(ds.notes || []);
      r.data = { checks, score, cap, reliabilityLabel: relLabel, conflicts, missingFund: missingF, lag, n, firstT, lastT, simulated: !!ds.simulated, mode: ds.mode };
      return r;
    },
  });

  /* ======================= 2. MACRO & MARKET REGIME ======================= */
  A.register('macro', {
    needs: ['validator'],
    run(ctx) {
      const r = A.result('macro');
      const ds = ctx.ds;
      const m = ds.macro;
      const bench = ds.benchmark && ds.benchmark.bars && ds.benchmark.bars.length > 60 ? ds.benchmark : null;
      if (!m && !bench) {
        r.status = 'needs_data';
        r.headline = 'Makro ma’lumot ham, benchmark ham yo‘q';
        r.summary = 'Bozor rejimini baholash uchun kamida benchmark narx tarixi yoki asosiy makro ko‘rsatkichlar kerak.';
        r.requests.push({ what: 'Benchmark narx tarixi (masalan, keng bozor indeksi yoki ETF)', why: 'Bozor trendi va volatillik rejimi uchun', priority: 'yuqori' });
        r.requests.push({ what: 'Makro: siyosat stavkasi, CPI (yillik), 10Y va 2Y daromadlilik, ishsizlik', why: 'Makro fon uchun', priority: 'o‘rta' });
        return r;
      }
      let score = 0;
      let cnt = 0;
      const F = r.findings;
      if (m) {
        const dRate = m.policyRate - m.policyRatePrev;
        if (U.isNum(dRate)) {
          const s = dRate > 0.1 ? -1 : dRate < -0.1 ? 1 : 0;
          score += s;
          cnt++;
          F.push({ label: 'Siyosat stavkasi', value: `${U.fmtNum(m.policyRate)}%`, note: s < 0 ? `Oshgan (+${U.fmtNum(dRate)} p.p.) — pul-kredit siyosati qat’iylashmoqda` : s > 0 ? `Pasaygan (${U.fmtNum(dRate)} p.p.) — yumshatish` : 'O‘zgarmagan', tone: s > 0 ? 'pos' : s < 0 ? 'neg' : 'neu' });
        }
        if (U.isNum(m.cpiYoY)) {
          const rising = U.isNum(m.cpiYoYPrev) && m.cpiYoY > m.cpiYoYPrev + 0.1;
          const falling = U.isNum(m.cpiYoYPrev) && m.cpiYoY < m.cpiYoYPrev - 0.1;
          const s = m.cpiYoY > 4 || rising ? -1 : falling && m.cpiYoY < 3.5 ? 1 : 0;
          score += s;
          cnt++;
          F.push({ label: 'Inflyatsiya (CPI, yillik)', value: `${U.fmtNum(m.cpiYoY, 1)}%`, note: rising ? 'Tezlashmoqda' : falling ? 'Sekinlashmoqda' : 'Barqaror', tone: s > 0 ? 'pos' : s < 0 ? 'neg' : 'neu' });
        }
        if (U.isNum(m.y10) && U.isNum(m.y2)) {
          const curve = m.y10 - m.y2;
          const s = curve < 0 ? -1 : curve > 0.5 ? 1 : 0;
          score += s;
          cnt++;
          F.push({ label: 'Daromadlilik egri chizig‘i (10Y−2Y)', value: `${U.fmtSigned(curve)} p.p.`, note: curve < 0 ? 'Teskari (inversiya) — tarixan sekinlashuv bilan bog‘liq, lekin vaqti noaniq' : 'Normal', tone: s > 0 ? 'pos' : s < 0 ? 'neg' : 'neu' });
        }
        if (U.isNum(m.unemployment)) {
          const d = U.isNum(m.unemploymentPrev) ? m.unemployment - m.unemploymentPrev : 0;
          const s = d > 0.2 ? -1 : d < -0.2 ? 1 : 0;
          score += s;
          cnt++;
          F.push({ label: 'Ishsizlik', value: `${U.fmtNum(m.unemployment, 1)}%`, note: d > 0.2 ? 'O‘smoqda' : d < -0.2 ? 'Kamaymoqda' : 'Barqaror', tone: s > 0 ? 'pos' : s < 0 ? 'neg' : 'neu' });
        }
        if (U.isNum(m.pmi)) {
          const s = m.pmi > 51 ? 1 : m.pmi < 49 ? -1 : 0;
          score += s;
          cnt++;
          F.push({ label: 'Biznes faolligi (PMI)', value: U.fmtNum(m.pmi, 1), note: m.pmi >= 50 ? 'Kengayish zonasi (≥50)' : 'Qisqarish zonasi (<50)', tone: s > 0 ? 'pos' : s < 0 ? 'neg' : 'neu' });
        }
      } else r.requests.push({ what: 'Makro ko‘rsatkichlar (stavka, CPI, 10Y/2Y, ishsizlik)', why: 'Hozircha faqat benchmark asosida baholandi', priority: 'o‘rta' });
      const macroScore = cnt ? score / cnt : 0;

      let mkt = 0;
      let regime = 'Noaniq';
      let beta = NaN;
      if (bench) {
        const bc = bench.bars.map((b) => b.c);
        const nb = bc.length;
        const s50 = I.sma(bc, 50)[nb - 1];
        const s200 = nb >= 200 ? I.sma(bc, 200)[nb - 1] : NaN;
        const br = I.returns(bc);
        const v20 = I.annVol(br.slice(-20));
        const vols = [];
        for (let i = 40; i <= Math.min(br.length, 252); i += 5) vols.push(I.annVol(br.slice(br.length - i, br.length - i + 20)));
        const vMed = U.median(vols);
        const dd = bc[nb - 1] / Math.max(...bc.slice(-252)) - 1;
        const up = U.isNum(s200) ? bc[nb - 1] > s200 && s50 > s200 : bc[nb - 1] > s50;
        const down = U.isNum(s200) ? bc[nb - 1] < s200 && s50 < s200 : bc[nb - 1] < s50;
        mkt = up ? 1 : down ? -1 : 0;
        const hiVol = v20 > 1.3 * vMed;
        if (hiVol) mkt -= 0.5;
        regime = up ? (hiVol ? 'Risk-on, lekin volatillik yuqori' : 'Risk-on (ko‘tariluvchi bozor)') : down ? (hiVol ? 'Risk-off (stress)' : 'Risk-off (pasayuvchi bozor)') : 'Aralash / o‘tish davri';
        F.push({ label: `Benchmark trendi (${bench.ticker})`, value: up ? 'Ko‘tariluvchi' : down ? 'Pasayuvchi' : 'Aralash', note: U.isNum(s200) ? `Yopilish ${U.fmtNum(bc[nb - 1])}, SMA50 ${U.fmtNum(s50)}, SMA200 ${U.fmtNum(s200)}` : 'SMA200 uchun tarix qisqa', tone: up ? 'pos' : down ? 'neg' : 'neu' });
        F.push({ label: 'Bozor volatilligi (20 kun)', value: U.fmtPct(v20, 1), note: `1 yillik median ${U.fmtPct(vMed, 1)}${hiVol ? ' — odatdagidan yuqori' : ''}`, tone: hiVol ? 'neg' : 'neu' });
        F.push({ label: 'Benchmark 52 haftalik cho‘qqidan', value: U.fmtPct(dd, 1), note: dd < -0.1 ? 'Korreksiya hududida' : 'Cho‘qqiga yaqin', tone: dd < -0.1 ? 'neg' : 'neu' });
        const al = I.alignReturns(ds.bars.slice(-253), bench.bars.slice(-300));
        beta = I.beta(al.ra, al.rb);
        if (U.isNum(beta)) F.push({ label: 'Aksiya betasi (1 yil)', value: U.fmtNum(beta, 2), note: beta > 1.2 ? 'Bozorga sezgir — rejim o‘zgarishi kuchliroq ta’sir qiladi' : beta < 0.8 ? 'Bozorga kam sezgir' : 'O‘rtacha sezgirlik', tone: 'neu' });
      } else r.requests.push({ what: 'Benchmark narx tarixi', why: 'Bozor rejimini aniqlash uchun', priority: 'o‘rta' });

      let total = (m ? 0.45 * macroScore : 0) + (bench ? 0.55 * mkt : 0);
      if (!m) total = mkt * 0.8;
      if (!bench) total = macroScore * 0.8;
      if (U.isNum(beta) && beta > 1.2 && mkt < 0) total -= 0.2;
      r.stance = total > 0.25 ? 1 : total < -0.25 ? -1 : 0;
      r.confidence = A.capConf(ctx, 0.3 + (m ? 0.15 : 0) + (bench ? 0.2 : 0) + Math.min(0.15, Math.abs(total) * 0.2));
      const macroTxt = m ? (macroScore > 0.2 ? 'makro fon qulay' : macroScore < -0.2 ? 'makro fon bosim ostida' : 'makro fon aralash') : 'makro ma’lumot yo‘q';
      r.headline = `Bozor rejimi: ${regime}; ${macroTxt}`;
      r.summary = `${bench ? `Benchmark asosida rejim “${regime}”.` : 'Benchmark yo‘q.'} ${m ? `Makro ko‘rsatkichlar (${cnt} ta) bo‘yicha ${macroTxt}.` : ''} ${U.isNum(beta) ? `Aksiya betasi ${U.fmtNum(beta, 2)} — bozor yo‘nalishi aksiyaga ${beta > 1 ? 'kuchaytirilgan' : 'yumshoqroq'} ta’sir qiladi.` : ''} Makro omillar odatda sekin ta’sir qiladi va vaqtini aniq aytib bo‘lmaydi.`;
      r.sources = A.srcFrom(ds, ['macro', 'bench']);
      r.uncertainties = ['Makro ko‘rsatkichlar kechikib e’lon qilinadi va qayta ko‘rib chiqiladi.', 'Rejim qoidalari oddiy (SMA va volatillik); burilish nuqtalarini kechikib aniqlaydi.', 'Mamlakat/valyuta xususiyatlari (masalan, mahalliy bozor) alohida modellashtirilmagan.'];
      r.data = { regime, macroScore, mkt, total, beta };
      r.log.push({ action: 'Bozor rejimi baholandi', detail: `${regime}; makro balli ${U.fmtNum(macroScore, 2)}`, inputs: ['macro', 'bench'].filter((id) => ds.sources.some((s) => s.id === id)) });
      return r;
    },
  });

  /* ======================= 3. FUNDAMENTAL ======================= */

  /** Balans va pul oqimi yo‘q, lekin IBKR choraklik hisobotlari bor: cheklangan, hisobotlarga asoslangan baho.
   * Faqat hisobotda yozilgan raqamlar ishlatiladi; balans, qarz va FCF baholanmaydi va bu ochiq aytiladi. */
  function earningsOnly(ctx, r, f, present) {
    const ds = ctx.ds;
    const E = ds.earnings;
    const qs = E.quarters;
    const q0 = qs[0];
    const price = U.last(ds.bars).c;
    const pct = (x) => (U.isNum(x) ? x / 100 : NaN);
    const revYoY = pct(q0.rev.yoy);
    const epsYoY = pct(q0.eps.yoy);
    const withEst = qs.filter((q) => U.isNum(q.eps.act) && U.isNum(q.eps.est));
    const beats = withEst.filter((q) => q.eps.act > q.eps.est).length;
    const epsSurp = U.isNum(q0.eps.act) && U.isNum(q0.eps.est) && q0.eps.est !== 0 ? (q0.eps.act - q0.eps.est) / Math.abs(q0.eps.est) : NaN;
    const revSurp = U.isNum(q0.rev.act) && U.isNum(q0.rev.est) && q0.rev.est > 0 ? (q0.rev.act - q0.rev.est) / q0.rev.est : NaN;
    const ttm = E.ttm;
    const epsTTM = f && U.isNum(f.epsTTM) ? f.epsTTM : ttm ? ttm.epsTTM : NaN;
    const pe = U.isNum(epsTTM) && epsTTM > 0 ? price / epsTTM : NaN;
    const sc = [];
    const growth = U.isNum(revYoY) ? (revYoY > 0.15 ? 1 : revYoY > 0.05 ? 0.5 : revYoY >= 0 ? 0 : -1) : null;
    if (growth !== null) sc.push(growth);
    if (U.isNum(epsYoY)) sc.push(epsYoY > 0.15 ? 1 : epsYoY > 0 ? 0.3 : -1);
    if (withEst.length >= 2) sc.push(beats / withEst.length >= 0.75 ? 0.5 : beats / withEst.length <= 0.25 ? -0.5 : 0);
    const kpiR = U.sum(qs[0].kpis.map((k) => k.rating || 0));
    if (q0.kpis.length) sc.push(U.clamp(kpiR / q0.kpis.length, -1, 1) * 0.5);
    const valS = !U.isNum(pe) ? (U.isNum(epsTTM) && epsTTM <= 0 ? -0.5 : null) : pe < 15 ? 1 : pe < 25 ? 0.3 : pe < 40 ? -0.3 : -1;
    const quality = sc.length ? U.mean(sc) : 0;
    const total = 0.7 * quality + 0.3 * (valS ?? 0);
    r.stance = total > 0.3 ? 1 : total < -0.3 ? -1 : 0;
    const age = Math.round((U.todayUTC(ctx.now) - (E.asOf || 0)) / U.DAY);
    // Ishonch past: balans, qarz va pul oqimi ko‘rilmagan; ma’lumot IBKR tayyorlagan hisobot sharhidan.
    r.confidence = A.capConf(ctx, Math.min(0.45, 0.2 + 0.04 * qs.length + (age < 120 ? 0.05 : 0) + (U.isNum(pe) ? 0.05 : 0)));
    const F = r.findings;
    const tn = (x, a, b) => (!U.isNum(x) ? 'neu' : x >= a ? 'pos' : x <= b ? 'neg' : 'neu');
    F.push({ label: `Tushum (${q0.fiscal || 'oxirgi chorak'})`, value: U.fmtCompact(q0.rev.act), note: U.isNum(revYoY) ? `Yillik o‘sish ${U.fmtPct(revYoY, 1, true)}${U.isNum(revSurp) ? `; kutilgandan ${U.fmtPct(revSurp, 1, true)}` : ''}` : 'O‘sish ma’lumoti yo‘q', tone: tn(revYoY, 0.05, -0.0001) });
    F.push({ label: `EPS (${q0.fiscal || 'oxirgi chorak'})`, value: U.isNum(q0.eps.act) ? U.fmtNum(q0.eps.act, 2) : '—', note: `${U.isNum(epsYoY) ? `Yillik ${U.fmtPct(epsYoY, 1, true)}` : ''}${U.isNum(epsSurp) ? `; kutilgan ${U.fmtNum(q0.eps.est, 2)} → farq ${U.fmtPct(epsSurp, 1, true)}` : ''}`, tone: tn(epsYoY, 0.05, -0.0001) });
    if (withEst.length) F.push({ label: 'Kutilgandan yuqori choraklar (EPS)', value: `${beats}/${withEst.length}`, note: 'IBKR hisobotlaridagi kutilgan (estimate) qiymatga nisbatan', tone: withEst.length >= 2 ? tn(beats / withEst.length, 0.75, 0.25) : 'neu' });
    F.push({ label: 'P/E (TTM)', value: U.isNum(pe) ? U.fmtNum(pe, 1) + '×' : U.isNum(epsTTM) && epsTTM <= 0 ? 'Zarar (P/E yo‘q)' : 'Hisoblanmadi', note: U.isNum(pe) ? `Joriy narx / 4 chorak EPS yig‘indisi (${ttm ? ttm.periods.join(', ') : f.source})` : 'Ketma-ket 4 chorak EPS topilmadi', tone: valS === null ? 'neu' : valS >= 0.3 ? 'pos' : valS <= -0.3 ? 'neg' : 'neu' });
    if (ttm) F.push({ label: 'Tushum (TTM)', value: U.fmtCompact(ttm.revenueTTM), note: `4 chorak yig‘indisi: ${ttm.periods.join(', ')}`, tone: 'neu' });
    for (const k of q0.kpis.slice(0, 3)) F.push({ label: k.name, value: k.value || '—', note: k.text.slice(0, 160), tone: k.rating === 1 ? 'pos' : k.rating === -1 ? 'neg' : 'neu' });
    r.evidence = []
      .concat(q0.keyMetrics.map((x) => `${q0.fiscal}: ${x}`))
      .concat(q0.guidance.map((x) => `Rahbariyat prognozi: ${x}`))
      .concat(q0.citations.slice(0, 3).map((c) => `Manba: ${c.title} — ${c.url}`))
      .slice(0, 10);
    const growTxt = growth === null ? 'baholanmadi' : growth >= 0.5 ? 'kuchli' : growth >= 0 ? 'sust' : 'manfiy';
    r.headline = `Hisobotlar asosida (cheklangan): o‘sish ${growTxt}${U.isNum(revYoY) ? ` (tushum ${U.fmtPct(revYoY, 0, true)})` : ''}${U.isNum(pe) ? `, P/E ${U.fmtNum(pe, 1)}` : ''}`;
    r.summary = `To‘liq moliyaviy hisobot (balans, qarz, pul oqimi) yo‘q, shuning uchun baho faqat IBKR’dagi ${qs.length} ta chorak hisoboti natijalariga asoslangan: tushum va EPS dinamikasi, kutilgan natijadan farq va asosiy KPI’lar. Biznes sifati va baholanish to‘liq baholanmadi — bu xulosa ishonchi past.`;
    r.sources = A.srcFrom(ds, ['earn', 'fund', 'px']);
    r.uncertainties = [
      'Balans (qarz, naqd pul), erkin pul oqimi va marjalar tahlil qilinmadi — moliyaviy barqarorlik noma’lum.',
      'Raqamlar IBKR tayyorlagan hisobot sharhidan olingan (ichida manba havolalari bor); rasmiy hisobot (10-Q/10-K) bilan solishtirish tavsiya etiladi.',
      'Kutilgan (estimate) qiymatlar konsensus bo‘lib, manbasi va hisoblash usuli sharhda ochiq ko‘rsatilmagan bo‘lishi mumkin.',
      `Oxirgi hisobot ${U.isNum(age) ? age + ' kun' : 'noma’lum muddat'} oldin.`,
    ];
    if (q0.risks.length) r.uncertainties.push(...q0.risks.slice(0, 3).map((x) => `Hisobotdagi risk: ${x}`));
    if (f && present) r.uncertainties.push(`Mavjud fundamental maydonlar: ${present}/10.`);
    r.requests.push({ what: 'Jami qarz, pul mablag‘lari, erkin pul oqimi (FCF), EBITDA va aksiyalar soni (manba + sana bilan)', why: 'Balans va pul oqimi sifatini baholash; to‘liq Fundamental tahlil uchun', priority: 'yuqori' });
    r.data = { mode: 'earnings', pe, epsTTM, revYoY, epsYoY, beats, nEst: withEst.length, quality, total, age };
    r.log.push({ action: 'Cheklangan fundamental baho (IBKR hisobotlari)', detail: `${qs.length} chorak; tushum YoY ${U.fmtPct(revYoY, 1, true)}, EPS YoY ${U.fmtPct(epsYoY, 1, true)}, P/E ${U.fmtNum(pe, 1)}`, inputs: ['earn', 'px'] });
    return r;
  }

  A.register('fundamental', {
    needs: ['validator'],
    run(ctx) {
      const r = A.result('fundamental');
      const ds = ctx.ds;
      const f = ds.fundamentals;
      const present = f ? A.FUND_KEYS.filter(([k]) => U.isNum(f[k])).length : 0;
      if ((!f || present < 4) && ds.earnings && ds.earnings.quarters.length) return earningsOnly(ctx, r, f, present);
      if (!f || present < 4) {
        r.status = 'needs_data';
        r.headline = f ? `Fundamental ma’lumot yetarli emas (${present}/10 maydon)` : 'Fundamental ma’lumot yo‘q';
        r.summary = 'Kompaniya holati va baholanishi haqida xulosa berish uchun asosiy moliyaviy ko‘rsatkichlar kerak. Ma’lumot o‘ylab topilmaydi.';
        r.requests.push({ what: 'Daromad (TTM) va yillik o‘sish, sof foyda, operatsion marja', why: 'O‘sish va rentabellik', priority: 'yuqori' });
        r.requests.push({ what: 'Erkin pul oqimi (FCF), jami qarz, pul mablag‘lari, EBITDA', why: 'Balans va pul oqimi sifati', priority: 'yuqori' });
        r.requests.push({ what: 'Aksiyalar soni va EPS (manba + hisobot sanasi bilan)', why: 'Baholanish multiplikatorlari', priority: 'yuqori' });
        return r;
      }
      const price = U.last(ds.bars).c;
      const mcap = U.isNum(f.sharesOut) ? price * f.sharesOut : NaN;
      const ev = U.isNum(mcap) ? mcap + (f.totalDebt || 0) - (f.cash || 0) : NaN;
      const pe = U.isNum(f.epsTTM) && f.epsTTM > 0 ? price / f.epsTTM : NaN;
      const ps = U.isNum(mcap) && f.revenueTTM > 0 ? mcap / f.revenueTTM : NaN;
      const evEbitda = U.isNum(ev) && f.ebitdaTTM > 0 ? ev / f.ebitdaTTM : NaN;
      const fcfYield = U.isNum(mcap) && U.isNum(f.fcfTTM) ? f.fcfTTM / mcap : NaN;
      const netDebt = (f.totalDebt || 0) - (f.cash || 0);
      const ndE = f.ebitdaTTM > 0 ? netDebt / f.ebitdaTTM : NaN;
      const nm = f.revenueTTM > 0 && U.isNum(f.netIncomeTTM) ? f.netIncomeTTM / f.revenueTTM : NaN;
      const fcfM = f.revenueTTM > 0 && U.isNum(f.fcfTTM) ? f.fcfTTM / f.revenueTTM : NaN;
      const cov = f.interestExpense > 0 && f.ebitdaTTM ? f.ebitdaTTM / f.interestExpense : NaN;
      const g = f.revenueGrowth;
      const pil = {};
      pil.growth = !U.isNum(g) ? null : g > 0.15 ? 1 : g > 0.05 ? 0.5 : g >= 0 ? 0 : -1;
      pil.profit = !U.isNum(nm) ? null : nm > 0.15 ? 1 : nm > 0.05 ? 0.5 : nm > 0 ? 0 : -1;
      pil.balance = netDebt < 0 ? 1 : !U.isNum(ndE) ? null : ndE < 1 ? 0.8 : ndE < 2.5 ? 0.3 : ndE < 4 ? -0.3 : -1;
      pil.cash = !U.isNum(fcfM) ? null : fcfM > 0.1 ? 1 : fcfM > 0.03 ? 0.5 : fcfM > 0 ? 0 : -1;
      const peS = !U.isNum(pe) ? (U.isNum(f.epsTTM) && f.epsTTM <= 0 ? -0.5 : null) : pe < 15 ? 1 : pe < 25 ? 0.3 : pe < 40 ? -0.3 : -1;
      const fyS = !U.isNum(fcfYield) ? null : fcfYield > 0.06 ? 1 : fcfYield > 0.03 ? 0.3 : fcfYield > 0 ? -0.3 : -1;
      const vals = [peS, fyS].filter((x) => x !== null);
      pil.value = vals.length ? U.mean(vals) : null;
      const q = ['growth', 'profit', 'balance', 'cash'].map((k) => pil[k]).filter((x) => x !== null);
      const quality = q.length ? U.mean(q) : 0;
      const total = 0.6 * quality + 0.4 * (pil.value ?? 0);
      r.stance = total > 0.25 ? 1 : total < -0.25 ? -1 : 0;
      const age = Math.round((U.todayUTC(ctx.now) - f.asOf) / U.DAY);
      r.confidence = A.capConf(ctx, 0.3 + 0.35 * (present / 10) + (age < 120 ? 0.1 : 0) + Math.min(0.1, Math.abs(total) * 0.15));
      const t = (x, good, bad) => (x === null || !U.isNum(x) ? 'neu' : x >= good ? 'pos' : x <= bad ? 'neg' : 'neu');
      const F = r.findings;
      F.push({ label: 'Daromad (TTM)', value: U.fmtCompact(f.revenueTTM), note: U.isNum(g) ? `Yillik o‘sish ${U.fmtPct(g, 1, true)}` : 'O‘sish ma’lumoti yo‘q', tone: t(pil.growth, 0.5, -0.5) });
      F.push({ label: 'Sof marja', value: U.fmtPct(nm, 1), note: U.isNum(f.operatingMargin) ? `Operatsion marja ${U.fmtPct(f.operatingMargin, 1)}${U.isNum(f.grossMargin) ? `, yalpi marja ${U.fmtPct(f.grossMargin, 1)}` : ''}` : '', tone: t(pil.profit, 0.5, -0.5) });
      F.push({ label: 'Erkin pul oqimi', value: U.fmtCompact(f.fcfTTM), note: `FCF marja ${U.fmtPct(fcfM, 1)}`, tone: t(pil.cash, 0.5, -0.5) });
      F.push({ label: 'Sof qarz / EBITDA', value: netDebt < 0 ? 'Sof naqd' : U.fmtNum(ndE, 1) + '×', note: `Qarz ${U.fmtCompact(f.totalDebt)}, naqd ${U.fmtCompact(f.cash)}${U.isNum(cov) ? `; foiz qoplanishi ≈ ${U.fmtNum(cov, 1)}× (EBITDA asosida)` : ''}`, tone: t(pil.balance, 0.5, -0.3) });
      F.push({ label: 'P/E (TTM)', value: U.isNum(pe) ? U.fmtNum(pe, 1) + '×' : f.epsTTM <= 0 ? 'Zarar (P/E yo‘q)' : '—', note: 'Joriy narx bo‘yicha qayta hisoblangan', tone: t(peS, 0.3, -0.3) });
      F.push({ label: 'FCF daromadliligi', value: U.fmtPct(fcfYield, 1), note: `P/S ${U.fmtNum(ps, 1)}×, EV/EBITDA ${U.fmtNum(evEbitda, 1)}×`, tone: t(fyS, 0.3, -0.3) });
      F.push({ label: 'Bozor kapitalizatsiyasi', value: U.fmtCompact(mcap), note: `${ds.instrument.currency}; aksiyalar soni ${U.fmtCompact(f.sharesOut)}`, tone: 'neu' });
      const words = { 1: 'kuchli', 0.8: 'kuchli', 0.5: 'yaxshi', 0.3: 'o‘rtacha', 0: 'neytral', '-0.3': 'zaif', '-0.5': 'zaif', '-1': 'zaif' };
      const w = (x) => (x === null ? 'baholanmadi' : words[String(x)] || (x > 0 ? 'ijobiy' : 'salbiy'));
      r.evidence = [
        `O‘sish: ${w(pil.growth)}; rentabellik: ${w(pil.profit)}; balans: ${w(pil.balance)}; pul oqimi: ${w(pil.cash)}.`,
        `Baholanish: ${pil.value === null ? 'baholanmadi' : pil.value > 0.2 ? 'arzonroq tomonda' : pil.value < -0.2 ? 'qimmat tomonda' : 'o‘rtacha'} (umumiy orientirlar bo‘yicha, sektorga moslanmagan).`,
      ];
      const qualTxt = quality > 0.4 ? 'yuqori' : quality > 0 ? 'o‘rtacha' : 'zaif';
      const valTxt = pil.value === null ? 'baholanmagan' : pil.value > 0.2 ? 'jozibador' : pil.value < -0.2 ? 'qimmat' : 'o‘rtacha';
      r.headline = `Biznes sifati ${qualTxt}, baholanish ${valTxt}${U.isNum(pe) ? ` (P/E ${U.fmtNum(pe, 1)})` : ''}`;
      r.summary = `${f.period} ma’lumotlari (${f.source}, ${U.fmtDate(f.asOf)}) bo‘yicha kompaniya sifati ${qualTxt}. ${U.isNum(g) ? `Daromad yiliga ${U.fmtPct(g, 1, true)} o‘zgargan.` : ''} Baholanish ${valTxt} — lekin mezonlar umumiy bo‘lib, sektor o‘rtachalari va kelajak prognozlari hisobga olinmagan.`;
      r.sources = A.srcFrom(ds, ['fund', 'px']);
      r.uncertainties = [
        'Mezonlar umumiy orientir: sektor va o‘sish sur’atiga qarab “qimmat/arzon” chegaralari farq qiladi.',
        'Oldinga qaratilgan ko‘rsatkichlar (forward EPS, konsensus prognozlar) mavjud emas.',
        'Bir martalik (one-off) moddalar va buxgalteriya tuzatishlari ajratilmagan.',
        `Ma’lumot ${age} kun oldingi holatga tegishli.`,
      ];
      if (present < 10) r.uncertainties.push(`Yetishmayotgan maydonlar: ${A.FUND_KEYS.filter(([k]) => !U.isNum(f[k])).map((x) => x[1]).join(', ')}.`);
      r.requests.push({ what: 'Sektor bo‘yicha taqqoslash (peer) ko‘rsatkichlari', why: 'Baholanishni nisbiy talqin qilish uchun', priority: 'o‘rta' });
      r.requests.push({ what: 'Oxirgi 4–8 chorak dinamikasi', why: 'Marja va o‘sish trendini ko‘rish uchun', priority: 'past' });
      r.data = { mcap, ev, pe, ps, evEbitda, fcfYield, ndE, netDebt, nm, fcfM, cov, pil, quality, total, age };
      r.log.push({ action: 'Moliyaviy ko‘rsatkichlar hisoblandi', detail: `P/E ${U.fmtNum(pe, 1)}, FCF yield ${U.fmtPct(fcfYield, 1)}, sof qarz/EBITDA ${U.fmtNum(ndE, 1)}`, inputs: ['fund', 'px'] });
      return r;
    },
  });

  /* ======================= 6. NEWS & CATALYST ======================= */
  const POS = ['beat', 'beats', 'raise', 'raises', 'raised', 'upgrade', 'upgraded', 'record', 'growth', 'surge', 'approval', 'approved', 'partnership', 'buyback', 'strong', 'outperform', 'expands', 'o‘sish', 'oshirdi', 'rekord', 'ijobiy', 'hamkorlik', 'tasdiqlandi', 'yuqori chiqdi', 'qaytarib sotib olish', 'taqdim etildi'];
  const NEG = ['miss', 'misses', 'cut', 'cuts', 'downgrade', 'downgraded', 'lawsuit', 'probe', 'investigation', 'recall', 'decline', 'falls', 'layoffs', 'fraud', 'delay', 'weak', 'warning', 'pasaydi', 'pasaytirdi', 'sud', 'tekshir', 'jarima', 'kechikish', 'zarar', 'salbiy', 'ogohlantirish', 'da’vo'];
  A.lexiconSentiment = (text) => {
    const t = String(text || '').toLowerCase();
    let s = 0;
    for (const w of POS) if (t.includes(w)) s++;
    for (const w of NEG) if (t.includes(w)) s--;
    return U.clamp(s, -1, 1);
  };

  A.register('news', {
    needs: ['validator'],
    run(ctx) {
      const r = A.result('news');
      const ds = ctx.ds;
      const today = U.todayUTC(ctx.now);
      const all = ds.news || [];
      const valid = all.filter((x) => U.isNum(x.date) && x.source && x.headline);
      const cats = (ds.catalysts || []).filter((c) => U.isNum(c.date) && c.date >= today).sort((a, b) => a.date - b.date);
      if (!valid.length && !cats.length) {
        r.status = 'needs_data';
        r.headline = 'Yangiliklar manbasi yo‘q';
        r.summary = 'Hech qanday yangilik yoki katalizator berilmagan. Agent yangilik o‘ylab topmaydi — xabarlarni sana va manba bilan kiriting yoki yangiliklar API’sini ulang.';
        r.requests.push({ what: 'So‘nggi 30 kunlik yangiliklar (sana, manba, sarlavha)', why: 'Sentiment va voqealar fonini baholash uchun', priority: 'yuqori' });
        r.requests.push({ what: 'Yaqin hisobot sanasi va boshqa katalizatorlar', why: 'Hodisa (gap) xavfini baholash uchun', priority: 'yuqori' });
        if (all.length) r.uncertainties.push(`${all.length} ta xabarda sana yoki manba yo‘qligi sababli ular hisobga olinmadi.`);
        return r;
      }
      const half = ctx.settings.newsHalfLife || 7;
      let wsum = 0;
      let ssum = 0;
      let lex = 0;
      const items = valid
        .map((x) => {
          let s = x.sentiment;
          let how = x.sentimentSource || 'berilgan';
          if (!U.isNum(s)) {
            s = A.lexiconSentiment(`${x.headline} ${x.summary || ''}`);
            how = 'lug‘at (avtomatik)';
            lex++;
          }
          const age = Math.max(0, (today - x.date) / U.DAY);
          const w = Math.pow(0.5, age / half);
          wsum += w;
          ssum += w * s;
          return Object.assign({}, x, { s, how, age, w });
        })
        .sort((a, b) => b.date - a.date);
      const ws = wsum ? ssum / wsum : 0;
      const recent = items.filter((x) => x.age <= 7).length;
      const h = ctx.horizon.days;
      const horizonEnd = U.addBusinessDays(today, h);
      const inHorizon = cats.filter((c) => c.date <= horizonEnd);
      const earningsSoon = inHorizon.find((c) => /hisobot|earnings/i.test(c.event));
      r.stance = ws > 0.2 ? 1 : ws < -0.2 ? -1 : 0;
      r.confidence = A.capConf(ctx, Math.min(0.6, 0.2 + 0.06 * Math.min(items.length, 6) + (recent ? 0.05 : 0)) * (lex > items.length / 2 ? 0.8 : 1));
      r.findings.push({ label: 'Vaznli sentiment', value: U.fmtSigned(ws, 2), note: `−1…+1 shkala; yarim yemirilish ${half} kun; ${items.length} ta xabar`, tone: ws > 0.2 ? 'pos' : ws < -0.2 ? 'neg' : 'neu' });
      r.findings.push({ label: 'So‘nggi 7 kun', value: `${recent} ta xabar`, note: items.length ? `Eng so‘nggisi: ${U.fmtDate(items[0].date)}` : '', tone: 'neu' });
      r.findings.push({ label: `Ufq ichidagi katalizatorlar (${h} savdo kuni)`, value: `${inHorizon.length} ta`, note: inHorizon.map((c) => `${U.fmtDate(c.date)} — ${c.event}`).join('; ') || 'Yo‘q', tone: inHorizon.length ? 'warn' : 'neu' });
      r.evidence = items.slice(0, 8).map((x) => `${U.fmtDate(x.date)} · ${x.source}: “${x.headline}” → ${x.s > 0 ? 'ijobiy' : x.s < 0 ? 'salbiy' : 'neytral'} (${x.how})`);
      r.headline = `Yangiliklar foni ${ws > 0.2 ? 'ijobiy' : ws < -0.2 ? 'salbiy' : 'neytral/aralash'} (${items.length} xabar)${earningsSoon ? `; hisobot ${Math.round((earningsSoon.date - today) / U.DAY)} kundan keyin` : ''}`;
      r.summary = `${items.length} ta sanasi va manbasi bor xabar ko‘rildi; yangi xabarlarga ko‘proq vazn berildi. ${lex ? `${lex} ta xabar sentimenti avtomatik lug‘at bilan baholandi — bu taxminiy.` : ''} ${inHorizon.length ? `Investitsiya ufqi ichida ${inHorizon.length} ta katalizator bor; ular narxda keskin harakat (gap) keltirishi mumkin.` : 'Ufq ichida ma’lum katalizator yo‘q.'}`;
      r.sources = A.srcFrom(ds, ['news', 'news-user', 'earn']);
      r.uncertainties = ['Faqat ulangan yoki kiritilgan manbalardagi xabarlar ko‘rildi; muhim xabarlar tushib qolgan bo‘lishi mumkin.', 'Xabarlar narxga allaqachon ta’sir qilgan bo‘lishi mumkin (“priced in”).'];
      if (lex) r.uncertainties.push('Lug‘at asosidagi sentiment kontekstni (masalan, “zarar kamaydi”) noto‘g‘ri baholashi mumkin.');
      if (all.length > valid.length) r.uncertainties.push(`${all.length - valid.length} ta xabar sana/manba yo‘qligi sababli chiqarib tashlandi.`);
      r.data = { ws, items, cats, inHorizon, earningsSoon, recent };
      r.log.push({ action: 'Yangiliklar va katalizatorlar ko‘rildi', detail: `${items.length} xabar, ${cats.length} katalizator, sentiment ${U.fmtSigned(ws, 2)}`, inputs: ['news'] });
      return r;
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);

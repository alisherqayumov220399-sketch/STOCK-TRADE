/* Agentlar 9 va 10: Red Team (qarshi dalillar) va Lead Analyst (sintez). */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const A = AIO.agents;

  const VOTERS = ['macro', 'fundamental', 'technical', 'quant', 'news', 'risk', 'portfolio'];
  A.VOTERS = VOTERS;
  const WEIGHTS = {
    short: { technical: 1.3, news: 1.1, quant: 0.9, macro: 0.7, fundamental: 0.5, risk: 0.9, portfolio: 0.5 },
    medium: { technical: 1, news: 0.8, quant: 0.8, macro: 0.9, fundamental: 1, risk: 0.9, portfolio: 0.6 },
    long: { technical: 0.6, news: 0.5, quant: 0.6, macro: 1, fundamental: 1.4, risk: 0.8, portfolio: 0.7 },
  };
  A.WEIGHTS = WEIGHTS;
  const SEV_RANK = { yuqori: 0, 'o‘rta': 1, past: 2 };
  const PRI_RANK = { yuqori: 0, 'o‘rta': 1, past: 2 };

  /** Ovoz beruvchi agentlarning ufq va ishonch bo‘yicha vaznli konsensusi. */
  A.consensus = (ctx) => {
    const W = WEIGHTS[ctx.req.horizon] || WEIGHTS.medium;
    const v = VOTERS.map((id) => ctx.res[id]).filter((r) => r && r.status === 'done' && (r.stance === 1 || r.stance === 0 || r.stance === -1) && U.isNum(r.confidence));
    let num = 0;
    let den = 0;
    for (const r of v) {
      const w = W[r.id] * Math.max(0.05, r.confidence);
      num += w * r.stance;
      den += w;
    }
    const score = den ? num / den : 0;
    let vs = 0;
    for (const r of v) vs += W[r.id] * Math.max(0.05, r.confidence) * (r.stance - score) ** 2;
    const disp = den ? Math.sqrt(vs / den) : 0;
    return { score, disp, agreement: U.clamp(1 - disp, 0, 1), voters: v, W };
  };

  /* ======================= 9. RED TEAM / BEAR CASE ======================= */
  A.register('redteam', {
    needs: VOTERS,
    run(ctx) {
      const r = A.result('redteam');
      const ds = ctx.ds;
      const res = ctx.res;
      const pre = A.consensus(ctx);
      const prevailing = pre.score > 0.12 ? 1 : pre.score < -0.12 ? -1 : 0;
      const pts = [];
      const add = (against, claim, counter, severity) => pts.push({ against, claim, counter, severity });
      const V = res.validator && res.validator.data;
      const T = res.technical && res.technical.status === 'done' ? res.technical.data : null;
      const Fd = res.fundamental && res.fundamental.status === 'done' ? res.fundamental.data : null;
      const Qd = res.quant && res.quant.status === 'done' ? res.quant.data : null;
      const Md = res.macro && res.macro.status === 'done' ? res.macro.data : null;
      const Nd = res.news && res.news.status === 'done' ? res.news.data : null;
      const Rd = res.risk && res.risk.status === 'done' ? res.risk.data : null;
      const Pd = res.portfolio && res.portfolio.status === 'done' ? res.portfolio.data : null;

      // Ma’lumot bazasiga qarshi
      if (V && V.simulated) add('all', 'Barcha xulosalar', 'Tahlil SIMULYATSIYA ma’lumotiga asoslangan — real aksiya haqida hech narsa aytmaydi.', 'yuqori');
      if (V && V.lag > ctx.settings.staleDays) add('validator', 'Ma’lumotlar joriy', `Oxirgi bar ${V.lag} ish kuni eski — so‘nggi voqealar narxda ko‘rinmaydi.`, 'yuqori');
      if (V && V.conflicts && V.conflicts.length) add('validator', 'Narx manbalari bir xil', `${V.conflicts.length} ta manba ziddiyati bor — darajalar va multiplikatorlar noto‘g‘ri bo‘lishi mumkin.`, 'yuqori');

      if (prevailing >= 0) {
        // Ijobiy/aralash tezisga qarshi (bear case)
        if (T) {
          if (T.rsi > 70) add('technical', 'Kuchli impuls davom etadi', `RSI ${U.fmtNum(T.rsi, 0)} — haddan tashqari sotib olingan zona; qisqa muddatli orqaga qaytish tarixda tez-tez uchraydi.`, 'o‘rta');
          if (T.ext50 > 0.15) add('technical', 'Trend barqaror', `Narx SMA50 dan ${U.fmtPct(T.ext50, 0)} yuqorida — o‘rtachaga qaytish xavfi.`, 'o‘rta');
          const weakBo = (T.patterns || []).find((p) => p.id === 'breakout_up' && p.status === 'forming');
          if (weakBo) add('technical', 'Breakout boshlandi', 'Breakout hajm bilan tasdiqlanmagan — soxta breakout ehtimoli yuqori.', 'o‘rta');
          if (T.trend && T.trend.dir === 'up' && T.trend.r2 < 0.3) add('technical', 'Ko‘tariluvchi trend', `Trend chizig‘i shovqinli (R² ${U.fmtNum(T.trend.r2, 2)}) — yo‘nalish ishonchli emas.`, 'past');
        }
        if (Fd) {
          if (Fd.pe > 35) add('fundamental', 'Kompaniya sifatli', `P/E ${U.fmtNum(Fd.pe, 0)} — yuqori kutilmalar narxda; kichik xato ham keskin pasayishga olib kelishi mumkin.`, 'o‘rta');
          if (Fd.fcfM < 0) add('fundamental', 'Biznes barqaror', 'Erkin pul oqimi manfiy — o‘sish tashqi moliyalashtirishga bog‘liq bo‘lishi mumkin.', 'yuqori');
          if (Fd.pe > 0 && Fd.pe < 12 && Fd.pil && Fd.pil.growth !== null && Fd.pil.growth < 0) add('fundamental', 'Arzon baholanish', 'Arzon multiplikator + daromad pasaymoqda — “qiymat tuzog‘i” (value trap) ehtimoli.', 'o‘rta');
          if (Fd.ndE > 3) add('fundamental', 'Balans yetarli', `Sof qarz/EBITDA ${U.fmtNum(Fd.ndE, 1)}× — stavkalar yuqori bo‘lsa qayta moliyalash xavfi.`, 'yuqori');
        }
        if (Qd && !Qd.anySig) add('quant', 'Texnik signallar ishlaydi', 'Bu aksiya tarixida oddiy texnik qoidalar statistik ahamiyatli ustunlik bermagan.', 'o‘rta');
        if (Md) {
          if (/Risk-off/.test(Md.regime)) add('macro', 'Bozor fon qo‘llab-quvvatlaydi', `Bozor rejimi “${Md.regime}” — umumiy bosim aksiyaning o‘z ijobiy omillarini bosib ketishi mumkin.`, 'yuqori');
          const curve = ds.macro && U.isNum(ds.macro.y10) && U.isNum(ds.macro.y2) ? ds.macro.y10 - ds.macro.y2 : NaN;
          if (curve < 0) add('macro', 'Iqtisodiy o‘sish davom etadi', 'Daromadlilik egri chizig‘i teskari — tarixan sekinlashuv xavfi bilan bog‘liq.', 'o‘rta');
        }
        if (Rd) {
          if (Rd.rr < 1.5) add('risk', 'Risk/reward qulay', `Tanlangan stop bilan R/R ≈ ${U.fmtNum(Rd.rr, 2)} — potensial foyda riskni yetarli qoplamaydi.`, 'o‘rta');
          if (Rd.M && Rd.M.beta > 1.3) add('risk', 'Aksiya o‘z yo‘lidan boradi', `Beta ${U.fmtNum(Rd.M.beta, 2)}: bozor −10% bo‘lsa, faqat beta bo‘yicha ≈ ${U.fmtPct(-0.1 * Rd.M.beta, 0)} kutiladi.`, 'o‘rta');
          if (Rd.breaches && Rd.breaches.length) add('risk', 'Risk chegaralari ichida', Rd.breaches[0], 'yuqori');
        }
        if (Pd) {
          if (Pd.breach && Pd.breach.length) add('portfolio', 'Portfelga mos', `Sektor chegarasi buziladi (${Pd.breach.join(', ')}).`, 'yuqori');
          if (Pd.avgCorr > 0.7) add('portfolio', 'Diversifikatsiya beradi', `Mavjud aktivlar bilan korrelyatsiya ${U.fmtNum(Pd.avgCorr, 2)} — tushishda birga tushishi ehtimoli yuqori.`, 'o‘rta');
        }
      } else {
        // Salbiy tezisga qarshi (bull case) — Red Team har ikki tomonni tekshiradi
        if (T && T.rsi < 30) add('technical', 'Pasayish davom etadi', `RSI ${U.fmtNum(T.rsi, 0)} — haddan tashqari sotilgan; keskin qaytish (short squeeze) ehtimoli bor.`, 'o‘rta');
        if (T && T.levels && T.levels.supports[0] && Math.abs(T.levels.supports[0].distPct) < 0.03) add('technical', 'Support buziladi', `Narx kuchli supportga yaqin (${U.fmtNum(T.levels.supports[0].price)}) — xaridorlar qaytishi mumkin.`, 'past');
        if (Fd && Fd.pil && Fd.pil.balance > 0.5 && Fd.pil.cash > 0) add('fundamental', 'Kompaniya zaif', 'Balans va pul oqimi mustahkam — pasayish fundamental sabab emas, kayfiyat bilan bog‘liq bo‘lishi mumkin.', 'o‘rta');
        if (Fd && Fd.pil && Fd.pil.value > 0.2) add('fundamental', 'Qimmat', 'Multiplikatorlar arzon tomonda — salbiy kutilmalar narxda bo‘lishi mumkin.', 'o‘rta');
        if (Md && /Risk-on/.test(Md.regime)) add('macro', 'Bozor bosimi', `Bozor rejimi “${Md.regime}” — umumiy fon aksiyani qo‘llab-quvvatlashi mumkin.`, 'o‘rta');
      }
      if (Nd && Nd.earningsSoon) add('news', 'Ssenariylar silliq davom etadi', `${U.fmtDate(Nd.earningsSoon.date)} — hisobot e’loni: narx gap bilan ochilishi mumkin, stop darajasi himoya kafolatlamaydi.`, 'o‘rta');
      if (!Fd) add('fundamental', 'Xulosa to‘liq', 'Fundamental ma’lumot yo‘q — kompaniya holati umuman baholanmagan.', 'o‘rta');
      else if (Fd.mode === 'earnings') add('fundamental', 'Xulosa to‘liq', 'Fundamental baho faqat choraklik hisobot natijalariga asoslangan — qarz, naqd pul va erkin pul oqimi ko‘rilmagan.', 'o‘rta');
      if (!Nd) add('news', 'Muhim voqea yo‘q', 'Yangiliklar manbasi yo‘q — muhim xabar o‘tkazib yuborilgan bo‘lishi mumkin.', 'o‘rta');
      pts.sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity]);

      // Tezisni bekor qiladigan shartlar
      const fals = [];
      const sup = T && T.levels && T.levels.supports[0];
      const resi = T && T.levels && T.levels.resistances[0];
      if (prevailing >= 0) {
        if (sup) fals.push(`Kunlik yopilish ${U.fmtNum(sup.price)} (eng yaqin support) dan past bo‘lsa — texnik tezis zaiflashadi.`);
        for (const p of ((T && T.patterns) || []).filter((x) => x.bias === 1 && x.status !== 'invalidated').slice(0, 2)) fals.push(`${p.name}: ${p.invalid.rule}.`);
      } else {
        if (resi) fals.push(`Kunlik yopilish ${U.fmtNum(resi.price)} (eng yaqin resistance) dan yuqori bo‘lsa — salbiy texnik tezis zaiflashadi.`);
        for (const p of ((T && T.patterns) || []).filter((x) => x.bias === -1 && x.status !== 'invalidated').slice(0, 2)) fals.push(`${p.name}: ${p.invalid.rule}.`);
      }
      if (ds.fundamentals && U.isNum(ds.fundamentals.revenueGrowth)) fals.push(`Keyingi hisobotda daromad o‘sishi ${U.fmtPct(ds.fundamentals.revenueGrowth, 1, true)} dan sezilarli farq qilsa — fundamental baho qayta ko‘riladi.`);
      if (ds.benchmark && ds.benchmark.bars && ds.benchmark.bars.length >= 200) {
        const bc = ds.benchmark.bars.map((b) => b.c);
        const s200 = AIO.ind.sma(bc, 200)[bc.length - 1];
        fals.push(`Benchmark SMA200 (≈ ${U.fmtNum(s200)}) ${bc[bc.length - 1] > s200 ? 'dan pastga tushsa' : 'dan yuqoriga chiqsa'} — bozor rejimi o‘zgaradi.`);
      }
      fals.push('Kutilmagan stavka qarori yoki inflyatsiya ma’lumoti — makro fonni o‘zgartiradi.');

      // Ko‘rib chiqilmagan xavflar
      const unc = [];
      const bars = ds.bars;
      const n = bars.length;
      if (n >= 20) {
        const adv = U.mean(bars.slice(-20).map((b) => b.c * (b.v || 0)));
        if (adv > 0 && adv < 1e6) unc.push(`Likvidlik: 20 kunlik o‘rtacha savdo hajmi ≈ ${U.fmtCompact(adv)} ${ds.instrument.currency} — katta pozitsiyada narxga ta’sir va spred xavfi.`);
        else if (!(adv > 0)) unc.push('Likvidlik: hajm ma’lumoti yo‘q — savdo qilish qulayligi baholanmadi.');
      }
      if (ctx.settings.accountCurrency && ds.instrument.currency && ctx.settings.accountCurrency !== ds.instrument.currency) unc.push(`Valyuta riski: hisob ${ctx.settings.accountCurrency}, aksiya ${ds.instrument.currency} — kurs o‘zgarishi natijaga qo‘shimcha ta’sir qiladi.`);
      unc.push('Gap riski: tungi yangiliklar narxni stop darajasidan pastda ochishi mumkin.');
      unc.push('Model riski: barcha agentlar oddiy, shaffof qoidalardan foydalanadi; murakkab o‘zaro ta’sirlar hisobga olinmagan.');
      unc.push('Huquqiy/regulyativ xavflar, sud ishlari va boshqaruv sifati avtomatik tekshirilmaydi.');
      if (!Pd) unc.push('Portfel konteksti yo‘q — umumiy riskka ta’siri baholanmadi.');
      if (ds.mode === 'manual') unc.push('Korporativ hodisalar: CSV split/dividend bo‘yicha tuzatilganmi — tekshirilmagan.');

      const high = pts.filter((p) => p.severity === 'yuqori').length;
      r.stance = null;
      r.confidence = A.capConf(ctx, 0.5);
      r.headline = `${pts.length} ta qarshi dalil (${high} tasi jiddiy) · ${prevailing > 0 ? 'ijobiy' : prevailing < 0 ? 'salbiy' : 'aralash'} tezis sinovdan o‘tkazildi`;
      r.summary = `Red Team ${prevailing > 0 ? 'ijobiy' : prevailing < 0 ? 'salbiy' : 'aralash'} dastlabki konsensusga qarshi dalillarni izladi. ${high ? `${high} ta jiddiy e’tiroz yakuniy ishonch darajasini pasaytiradi.` : 'Jiddiy e’tiroz topilmadi, lekin bu xavf yo‘q degani emas.'} Tezis noto‘g‘ri chiqishi mumkin bo‘lgan ${fals.length} ta shart va ${unc.length} ta ko‘rib chiqilmagan xavf qayd etildi.`;
      r.findings = pts.map((p) => ({ label: `${p.against === 'all' ? 'Umumiy' : (A.byId[p.against] || {}).uz || p.against}: “${p.claim}”`, value: p.severity === 'yuqori' ? 'Jiddiy' : p.severity === 'o‘rta' ? 'O‘rtacha' : 'Kichik', note: p.counter, tone: p.severity === 'yuqori' ? 'neg' : p.severity === 'o‘rta' ? 'warn' : 'neu' }));
      r.evidence = fals.map((f) => 'Bekor qiluvchi shart: ' + f);
      r.uncertainties = unc;
      r.sources = A.srcFrom(ds, ['px', 'bench', 'fund', 'macro', 'news']);
      r.data = { points: pts, falsifiers: fals, unconsidered: unc, prevailing, preScore: pre.score, high };
      r.log.push({ action: 'Qarshi dalillar tekshirildi', detail: `${pts.length} ta e’tiroz (${high} jiddiy); dastlabki konsensus ${U.fmtSigned(pre.score, 2)}`, inputs: VOTERS.filter((id) => res[id] && res[id].status === 'done') });
      return r;
    },
  });

  /* ======================= 10. LEAD ANALYST / ORCHESTRATOR ======================= */
  A.consensusLabel = (score) =>
    score > 0.35
      ? 'Dalillar asosan ijobiy tomonga og‘gan'
      : score > 0.12
        ? 'Ehtiyotkor ijobiy, lekin dalillar aralash'
        : score >= -0.12
          ? 'Aralash / noaniq — aniq ustunlik yo‘q'
          : score >= -0.35
            ? 'Ehtiyotkor salbiy, lekin dalillar aralash'
            : 'Dalillar asosan salbiy tomonga og‘gan';

  A.register('lead', {
    needs: VOTERS.concat(['redteam']),
    run(ctx) {
      const r = A.result('lead');
      const ds = ctx.ds;
      const res = ctx.res;
      const con = A.consensus(ctx);
      const label = A.consensusLabel(con.score);
      const rt = res.redteam && res.redteam.data;
      const high = rt ? rt.high : 0;
      const name = (id) => (A.byId[id] || {}).uz || id;
      const pos = con.voters.filter((x) => x.stance === 1);
      const neu = con.voters.filter((x) => x.stance === 0);
      const neg = con.voters.filter((x) => x.stance === -1);
      const missing = VOTERS.filter((id) => !res[id] || res[id].status !== 'done');
      const agreements = [];
      if (pos.length) agreements.push({ stance: 1, agents: pos.map((x) => x.id), text: `Ijobiy: ${pos.map((x) => name(x.id)).join(', ')}` });
      if (neu.length) agreements.push({ stance: 0, agents: neu.map((x) => x.id), text: `Neytral: ${neu.map((x) => name(x.id)).join(', ')}` });
      if (neg.length) agreements.push({ stance: -1, agents: neg.map((x) => x.id), text: `Salbiy: ${neg.map((x) => name(x.id)).join(', ')}` });
      const disagreements = [];
      for (const a of pos) for (const b of neg) disagreements.push({ a: a.id, b: b.id, text: `${name(a.id)} (ijobiy): “${a.headline}” ↔ ${name(b.id)} (salbiy): “${b.headline}”` });
      if (rt) for (const p of rt.points.filter((x) => x.severity === 'yuqori')) disagreements.push({ a: 'redteam', b: p.against, text: `Red Team e’tirozi (${p.against === 'all' ? 'umumiy' : name(p.against)}): ${p.counter}` });
      const meanConf = con.voters.length ? U.mean(con.voters.map((x) => x.confidence)) : 0;
      let conf = meanConf * (0.6 + 0.4 * con.agreement) * (1 - 0.08 * Math.min(4, high));
      if (con.voters.length < 4) conf *= 0.75;
      conf = A.capConf(ctx, conf);
      const H = A.HORIZON[ctx.req.horizon] || A.HORIZON.medium;

      // Xulosani o‘zgartirishi mumkin bo‘lgan shartlar
      const changers = [];
      if (ds.simulated) changers.push('Real (tekshirilgan) narx va fundamental ma’lumot ulanishi — hozirgi xulosa faqat namoyish uchun.');
      if (rt) for (const f of rt.falsifiers.slice(0, 4)) changers.push(f);
      if (res.news && res.news.data && res.news.data.earningsSoon) changers.push(`${U.fmtDate(res.news.data.earningsSoon.date)} dagi hisobot natijalari.`);
      if (missing.length) changers.push(`Yetishmayotgan tahlillar to‘ldirilsa: ${missing.map(name).join(', ')}.`);

      // Keyingi qadamlar: barcha agentlar so‘ragan ma’lumotlar (takrorlarsiz)
      const reqMap = new Map();
      for (const id of A.list) {
        const x = res[id];
        if (!x) continue;
        for (const q of x.requests || []) {
          const key = q.what.toLowerCase().slice(0, 40);
          const prev = reqMap.get(key);
          if (!prev) reqMap.set(key, Object.assign({ by: [id] }, q));
          else if (!prev.by.includes(id)) {
            prev.by.push(id);
            if (PRI_RANK[q.priority] < PRI_RANK[prev.priority]) prev.priority = q.priority;
          }
        }
      }
      const nextSteps = [...reqMap.values()].sort((a, b) => PRI_RANK[a.priority] - PRI_RANK[b.priority]).slice(0, 10);

      r.stance = null;
      r.confidence = conf;
      r.headline = `${label} · ishonch: ${U.confLabel(conf).toLowerCase()}`;
      r.summary = `${H.label} ufqi uchun ${con.voters.length} ta agent xulosasi vaznlandi (konsensus balli ${U.fmtSigned(con.score, 2)}, −1…+1; kelishuv ${U.fmtPct(con.agreement, 0)}). ${pos.length} ta ijobiy, ${neu.length} ta neytral, ${neg.length} ta salbiy. ${pos.length && neg.length ? `${pos.length * neg.length} juft agent qarama-qarshi yo‘nalishda — kelishmovchiliklar ochiq ko‘rsatildi.` : 'Agentlar orasida to‘g‘ridan-to‘g‘ri qarama-qarshilik yo‘q.'} ${high ? `Red Team ${high} ta jiddiy e’tiroz bildirdi — ishonch pasaytirildi.` : ''} ${ds.simulated ? 'Ma’lumot SIMULYATSIYA — xulosa real aksiya haqida emas.' : ''} Bu savdo tavsiyasi emas: dalillar, ssenariylar va tekshirilishi kerak bo‘lgan omillar taqdim etiladi.`;
      r.findings = con.voters.map((x) => ({ label: name(x.id), value: `${U.stanceLabel(x.stance)} · ${U.confLabel(x.confidence)} ishonch`, note: `Vazn ${U.fmtNum(con.W[x.id], 1)} (${H.label.toLowerCase()}); ${x.headline}`, tone: x.stance === 1 ? 'pos' : x.stance === -1 ? 'neg' : 'neu' }));
      for (const id of missing) r.findings.push({ label: name(id), value: res[id] ? (A.STATUS[res[id].status] || {}).label || res[id].status : 'Ishlamadi', note: 'Konsensusga kiritilmadi', tone: 'warn' });
      r.evidence = agreements.map((a) => a.text).concat(disagreements.map((d) => 'Kelishmovchilik: ' + d.text));
      r.uncertainties = [
        'Konsensus — agentlar xulosalarining vaznli o‘rtachasi; vaznlar ekspert taxmini, statistik optimallashtirilmagan.',
        `Ma’lumot ishonchliligi chegarasi: ${res.validator ? U.confLabel(res.validator.data.cap) : '—'} (Data Validator).`,
      ];
      if (missing.length) r.uncertainties.push(`${missing.length} ta agent ma’lumot yetishmagani yoki xato sababli konsensusga kirmadi.`);
      r.requests = nextSteps.map((q) => ({ what: q.what, why: q.why, priority: q.priority }));
      r.sources = A.srcFrom(ds, ds.sources.map((s) => s.id));
      r.data = { score: con.score, disp: con.disp, agreement: con.agreement, label, voters: con.voters.map((x) => ({ id: x.id, stance: x.stance, confidence: x.confidence, weight: con.W[x.id] })), agreements, disagreements, changers, nextSteps, missing, high, horizon: H };
      r.log.push({ action: 'Yakuniy sintez', detail: `${label}; ball ${U.fmtSigned(con.score, 2)}, kelishuv ${U.fmtPct(con.agreement, 0)}, ishonch ${U.fmtPct(conf, 0)}`, inputs: con.voters.map((x) => x.id).concat(rt ? ['redteam'] : []) });
      return r;
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);

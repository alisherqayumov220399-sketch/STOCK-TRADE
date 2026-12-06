/* Agentlar reestri va umumiy yordamchilar. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const A = (AIO.agents = { list: [], byId: {} });

  A.STATUS = {
    waiting: { label: 'Kutmoqda', icon: 'wait' },
    running: { label: 'Tahlil qilmoqda', icon: 'run' },
    needs_data: { label: 'Ma’lumot kerak', icon: 'need' },
    done: { label: 'Tugadi', icon: 'done' },
    error: { label: 'Xatolik', icon: 'err' },
  };

  A.META = [
    { id: 'validator', num: 1, name: 'Market Data & Source Validator', uz: 'Ma’lumot va manba nazoratchisi', role: 'Narx, moliyaviy ko‘rsatkich va manbalarni tekshiradi; ma’lumotning yangiligi, yetishmayotgan joylari va ziddiyatlarini ko‘rsatadi.', room: 'entry' },
    { id: 'macro', num: 2, name: 'Macro & Market Regime Analyst', uz: 'Makro va bozor rejimi tahlilchisi', role: 'Foiz stavkalari, inflyatsiya, iqtisodiy holat va umumiy bozor rejimini baholaydi.', room: 'hall' },
    { id: 'fundamental', num: 3, name: 'Fundamental Analyst', uz: 'Fundamental tahlilchi', role: 'Daromad, foyda, qarz, pul oqimi, baholanish ko‘rsatkichlari va kompaniya istiqbolini tahlil qiladi.', room: 'hall' },
    { id: 'technical', num: 4, name: 'Technical & Pattern Analyst', uz: 'Texnik va pattern tahlilchisi', role: 'Trend, support/resistance, hajm va grafik patternlarni shartlari va bekor bo‘lish darajalari bilan tahlil qiladi.', room: 'hall' },
    { id: 'quant', num: 5, name: 'Quant & Model Validation Analyst', uz: 'Kvant va model validatsiyasi tahlilchisi', role: 'Statistik ko‘rsatkichlar va tarixiy sinovlarni davr, tanlanma hajmi va taxminlar bilan baholaydi.', room: 'hall' },
    { id: 'news', num: 6, name: 'News & Catalyst Analyst', uz: 'Yangiliklar va katalizatorlar tahlilchisi', role: 'Yangiliklar, hisobotlar va yaqin katalizatorlarni sana va manba bilan tekshiradi.', room: 'hall' },
    { id: 'risk', num: 7, name: 'Risk Manager', uz: 'Risk menejeri', role: 'Volatillik, pasayish ssenariylari, stop nuqtalari va risk/reward nisbatini tahlil qiladi; pozitsiya hajmini faqat siz kiritgan cheklovlar asosida taxminiy hisoblaydi.', room: 'risk' },
    { id: 'portfolio', num: 8, name: 'Portfolio & Correlation Analyst', uz: 'Portfel va korrelyatsiya tahlilchisi', role: 'Aksiya portfelga qanday ta’sir qilishini, sektor konsentratsiyasi va korrelyatsiyani baholaydi.', room: 'risk' },
    { id: 'redteam', num: 9, name: 'Red Team / Bear Case Analyst', uz: 'Red Team — qarshi dalillar tahlilchisi', role: 'Ijobiy xulosalarga qarshi dalillarni izlaydi, tezis qaysi sharoitda noto‘g‘ri chiqishini va ko‘rilmagan xavflarni ko‘rsatadi.', room: 'red' },
    { id: 'lead', num: 10, name: 'Lead Analyst / Orchestrator', uz: 'Bosh tahlilchi / orkestrator', role: 'Agentlar natijalarini birlashtiradi, qarama-qarshi xulosalarni yashirmaydi va yakuniy hisobotni tuzadi.', room: 'lead' },
  ];
  for (const m of A.META) A.byId[m.id] = Object.assign({}, m);

  A.register = (id, impl) => {
    Object.assign(A.byId[id], impl);
    if (!A.list.includes(id)) A.list.push(id);
  };

  /** Bo‘sh natija shabloni. */
  A.result = (id) => ({
    id,
    status: 'done',
    stance: null,
    confidence: null,
    headline: '',
    summary: '',
    findings: [],
    evidence: [],
    sources: [],
    uncertainties: [],
    requests: [],
    data: {},
    log: [],
  });

  /** Ishonchni ma’lumot ishonchliligi chegarasi bilan cheklash. */
  A.capConf = (ctx, c) => {
    const cap = ctx.res.validator && U.isNum(ctx.res.validator.data.cap) ? ctx.res.validator.data.cap : 0.5;
    return U.clamp(Math.min(c, cap), 0, 1);
  };

  A.srcFrom = (ds, ids) => ds.sources.filter((s) => ids.includes(s.id)).map((s) => ({ label: s.label, provider: s.provider, asOf: s.asOf, kind: s.kind }));

  A.tone = (x, good, bad) => (x >= good ? 'pos' : x <= bad ? 'neg' : 'neu');

  A.HORIZON = {
    short: { days: 21, label: 'Qisqa muddat (≤1 oy)' },
    medium: { days: 63, label: 'O‘rta muddat (1–6 oy)' },
    long: { days: 126, label: 'Uzoq muddat (6+ oy)' },
  };
  A.PERIOD = {
    '3m': { bars: 63, label: '3 oy' },
    '6m': { bars: 126, label: '6 oy' },
    '1y': { bars: 252, label: '1 yil' },
    '2y': { bars: 504, label: '2 yil' },
  };
})(typeof window !== 'undefined' ? window : globalThis);

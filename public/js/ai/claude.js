/* Claude bilan ishlash: agent izohi, agentga savol, grafik rasmi tahlili.
 * 1) Claude artefakti ichida: claude.use("sample") (foydalanuvchi roziligi bilan, faqat bosilganda).
 * 2) O‘z serveringizda: POST api/ai/messages (kalit faqat serverda).
 * Ikkalasi ham bo‘lmasa, funksiyalar yashiriladi. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const A = AIO.agents;
  const AI = (AIO.ai = { mode: null, disabled: false, note: '', backoffUntil: 0 });

  AI.SYSTEM = [
    'Sen “AI Stock Market Analysts Office” ilovasidagi yordamchi tahlilchisan.',
    'Qoidalar:',
    '1) Faqat o‘zbek tilida (lotin yozuvi) yoz. Tickerlar va standart moliyaviy atamalar (P/E, RSI, VaR, support/resistance) asl holida qolishi mumkin.',
    '2) Faqat berilgan ma’lumotlarga tayan. Yangi raqam, yangilik, manba yoki sanani o‘ylab topma. Ma’lumot yetishmasa, aynan qaysi ma’lumot kerakligini ayt.',
    '3) “Sotib oling”, “soting” kabi buyruq yoki savdo tavsiyasi berma. Natijani kafolatlangan yoki aniq deb ko‘rsatma; ehtimollik, noaniqlik va cheklovlarni ochiq ayt.',
    '4) Agar ma’lumot SIMULYATSIYA bo‘lsa, buni birinchi gapda aytib o‘t va xulosani real bozor tahlili sifatida taqdim etma.',
    '5) Qisqa va aniq yoz: 4–8 gap yoki 3–6 band. Markdown sarlavhalari ishlatma.',
  ].join('\n');

  /** Mavjud rejimni aniqlash: 'sample' | 'server' | null */
  AI.detect = async () => {
    const sample = await AIO.providers.cap('sample');
    if (sample) {
      AI.mode = 'sample';
      AI._sample = sample;
      try {
        const lim = sample.limits ? await sample.limits() : null;
        AI.images = !!(lim && lim.images);
      } catch (e) {
        AI.images = false;
      }
      return AI.mode;
    }
    const st = await AIO.providers.server.status();
    if (st && st.ai) {
      AI.mode = 'server';
      AI.images = true;
      return AI.mode;
    }
    AI.mode = null;
    return null;
  };
  AI.available = () => !!AI.mode && !AI.disabled;

  const ERR = {
    not_granted: 'Bu ko‘rinishda Claude’dan foydalanishga ruxsat yo‘q.',
    sampling_disabled: 'Claude so‘rovlari bu yerda o‘chirilgan.',
    capability_disabled: 'Claude so‘rovlari bu yerda o‘chirilgan.',
    consent_required: 'Claude’dan foydalanishga rozilik berilmadi.',
    consent_denied: 'Claude’dan foydalanishga rozilik berilmadi.',
    rate_limited: 'So‘rovlar chegarasiga yetildi. Bir daqiqadan keyin qayta urinib ko‘ring.',
    aborted: 'To‘xtatildi.',
  };
  AI.errorText = (e) => {
    const code = e && e.code;
    if (code === 'not_granted' || code === 'sampling_disabled' || code === 'capability_disabled') {
      AI.disabled = true;
      AI.note = ERR[code];
    }
    if (code === 'rate_limited') AI.backoffUntil = Date.now() + 60000;
    return ERR[code] || 'Claude javob bermadi: ' + String((e && (e.message || e.code)) || 'noma’lum xato').slice(0, 160);
  };

  /** Umumiy so‘rov. input: string yoki [{role, content}] (oxirgisi user). */
  AI.send = async (input, opts = {}) => {
    if (!AI.available()) throw { code: 'not_granted', message: AI.note || 'Claude mavjud emas' };
    if (Date.now() < AI.backoffUntil) throw { code: 'rate_limited' };
    if (AI.mode === 'sample') {
      const o = { modelTier: opts.modelTier || 'default' };
      if (opts.onText) o.onText = opts.onText;
      if (opts.signal) o.signal = opts.signal;
      if (opts.images && opts.images.length) o.images = opts.images;
      if (opts.chat) o.cache = false;
      const r = await AI._sample(input, o);
      return { text: r.text, truncated: !!r.truncated };
    }
    // Server rejimi: kalit server tomonda (.env), front-end faqat matn yuboradi.
    const messages = typeof input === 'string' ? [{ role: 'user', content: input }] : input;
    const body = { messages };
    if (opts.images && opts.images.length) {
      body.image = await blobToB64(opts.images[0]);
    }
    const r = await fetch('api/ai/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: opts.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw { code: j.code || 'server_error', message: j.error || String(r.status) };
    if (opts.onText) opts.onText({ text: j.text, delta: j.text });
    return { text: j.text, truncated: !!j.truncated };
  };
  const blobToB64 = (blob) =>
    new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => {
        const s = String(fr.result);
        res({ media_type: blob.type || 'image/png', data: s.slice(s.indexOf(',') + 1) });
      };
      fr.onerror = rej;
      fr.readAsDataURL(blob);
    });

  /** Agent natijasini ixcham matnga aylantirish (Claude faqat shu ma’lumotni ko‘radi). */
  AI.context = (run, id) => {
    const r = run.res[id];
    const m = A.byId[id];
    const ds = run.ds;
    const others = A.list
      .filter((x) => x !== id && run.res[x])
      .map((x) => `- ${A.byId[x].uz}: ${(A.STATUS[run.res[x].status] || {}).label}; yo‘nalish ${U.stanceLabel(run.res[x].stance)}; ishonch ${U.confLabel(run.res[x].confidence)}; “${run.res[x].headline}”`)
      .join('\n');
    return [
      `MA’LUMOT REJIMI: ${ds.simulated ? 'SIMULYATSIYA (sintetik, real bozor emas)' : run.providerName}`,
      `Instrument: ${ds.instrument.ticker} (${ds.instrument.name}), bozor ${run.req.market}, valyuta ${ds.instrument.currency}`,
      `Narx ma’lumoti holati (as of): ${U.fmtDate(U.last(ds.bars).t)}; tahlil vaqti: ${U.fmtDateTime(run.finishedAt)}`,
      `Ufq: ${(A.HORIZON[run.req.horizon] || {}).label}; davr: ${(A.PERIOD[run.req.period] || {}).label}`,
      `Manbalar: ${ds.sources.map((s) => `${s.label} — ${s.provider} (as of ${U.fmtDate(s.asOf)})`).join('; ')}`,
      '',
      `AGENT: ${m.name} / ${m.uz}`,
      `Vazifasi: ${m.role}`,
      `Holat: ${(A.STATUS[r.status] || {}).label}; yo‘nalish: ${U.stanceLabel(r.stance)}; ishonch: ${U.confLabel(r.confidence)}${U.isNum(r.confidence) ? ` (${U.fmtPct(r.confidence, 0)})` : ''}`,
      `Sarlavha: ${r.headline}`,
      `Xulosa: ${r.summary}`,
      `Topilmalar:\n${(r.findings || []).map((f) => `- ${f.label}: ${f.value}${f.note ? ` (${f.note})` : ''}`).join('\n') || '- yo‘q'}`,
      `Dalillar:\n${(r.evidence || []).slice(0, 10).map((x) => '- ' + x).join('\n') || '- yo‘q'}`,
      `Noaniqliklar:\n${(r.uncertainties || []).map((x) => '- ' + x).join('\n') || '- yo‘q'}`,
      `So‘ralgan ma’lumotlar:\n${(r.requests || []).map((q) => `- ${q.what} (${q.why})`).join('\n') || '- yo‘q'}`,
      '',
      `BOSHQA AGENTLAR:\n${others}`,
    ].join('\n');
  };

  AI.explain = (run, id, opts) =>
    AI.send(
      `${AI.SYSTEM}\n\nVAZIFA: Quyidagi agent xulosasini oddiy tilda tushuntir: (1) asosiy dalil, (2) eng katta noaniqlik yoki ma’lumot cheklovi, (3) boshqa agentlardan farqi bo‘lsa — qaysi va nega, (4) xulosani tekshirish uchun keyingi qadam. Raqamlarni faqat quyidagi ma’lumotdan ol.\n\n${AI.context(run, id)}`,
      opts
    );

  AI.ask = (run, id, history, question, opts) => {
    const first = `${AI.SYSTEM}\n\nQuyida agent natijasi berilgan. Foydalanuvchi savollariga faqat shu ma’lumot asosida javob ber; javob ma’lumotda bo‘lmasa, buni ayt.\n\n${AI.context(run, id)}`;
    const msgs = [{ role: 'user', content: first }, { role: 'assistant', content: 'Tushunarli. Savolingizni bering.' }];
    for (const h of history) msgs.push({ role: h.role, content: h.text });
    msgs.push({ role: 'user', content: question });
    return AI.send(msgs, Object.assign({ chat: true }, opts));
  };

  /** Grafik rasmi: ko‘rinadigan narsani tasvirlash + cheklovlarni aytish + OHLCV so‘rash. */
  AI.chartImage = (blob, note, opts) =>
    AI.send(
      `${AI.SYSTEM}\n\nVAZIFA: Foydalanuvchi narx grafigining rasmini yubordi. ${note ? `Foydalanuvchi izohi: “${note}”.` : ''}\n` +
        'Faqat rasmda aniq ko‘rinadigan narsani tasvirla: umumiy trend yo‘nalishi, ko‘zga tashlanadigan support/resistance zonalari, ehtimoliy grafik shakllar (agar bo‘lsa) va ularning bekor bo‘lish sharti.\n' +
        'Rasmda o‘qib bo‘lmaydigan raqam, sana, ticker yoki hajmni taxmin qilma. Javob oxirida “Rasm tahlili cheklovlari” degan qisqa band yoz: vaqt oralig‘i va masshtab noma’lum bo‘lishi, hajm ko‘rinmasligi, manba va sana tekshirilmaganligi. ' +
        'So‘ng aniq texnik tahlil uchun shu aksiyaning kunlik OHLCV ma’lumotini (CSV) yuklashni so‘ra.',
      Object.assign({ images: [blob], modelTier: 'default' }, opts)
    );
})(typeof window !== 'undefined' ? window : globalThis);

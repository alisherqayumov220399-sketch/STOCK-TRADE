/* Orkestrator: agentlarni bosqichma-bosqich ishga tushiradi va audit jurnalini yozadi.
 * Tartib: Validator → (Makro, Fundamental, Texnik, Yangiliklar) → (Kvant, Risk) → Portfel → Red Team → Bosh tahlilchi. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const A = AIO.agents;
  const O = (AIO.orch = {});

  O.STAGES = [['validator'], ['macro', 'fundamental', 'technical', 'news'], ['quant', 'risk'], ['portfolio'], ['redteam'], ['lead']];

  O.buildCtx = (inp) => {
    const req = inp.req;
    return {
      ds: inp.ds,
      req,
      settings: inp.settings,
      limits: inp.limits || {},
      portfolio: inp.portfolio || [],
      portSeries: inp.portSeries || {},
      portfolioSource: inp.portfolioSource,
      portfolioAsOf: inp.portfolioAsOf,
      now: inp.now || new Date(),
      ind: AIO.ind.computeAll(inp.ds.bars),
      res: {},
      horizon: A.HORIZON[req.horizon] || A.HORIZON.medium,
      periodBars: (A.PERIOD[req.period] || A.PERIOD['1y']).bars,
    };
  };

  /** hooks: {onStatus(id, status, result), onLog(entry), delay(id) → ms, signal} */
  O.run = async (inp, hooks = {}) => {
    const ctx = O.buildCtx(inp);
    const ds = ctx.ds;
    const runId = U.uid('run');
    const audit = [];
    const startedAt = Date.now();
    const emit = (e) => {
      const entry = Object.assign({ id: U.uid('a'), t: Date.now(), runId, ticker: ctx.req.ticker }, e);
      audit.push(entry);
      if (hooks.onLog) hooks.onLog(entry);
      return entry;
    };
    const setStatus = (id, st, r) => {
      if (hooks.onStatus) hooks.onStatus(id, st, r);
    };
    const delay = typeof hooks.delay === 'function' ? hooks.delay : () => 0;
    emit({
      agent: 'system',
      kind: 'start',
      action: 'Tahlil boshlandi',
      detail: `${ctx.req.ticker} · ${ctx.req.market} · davr: ${(A.PERIOD[ctx.req.period] || {}).label || ctx.req.period} · ufq: ${ctx.horizon.label} · benchmark: ${ctx.req.benchmark || '—'} · manba: ${inp.providerName || ds.mode}${ds.simulated ? ' (SIMULYATSIYA)' : ''}`,
      inputs: ds.sources.map((s) => s.id),
    });
    for (const note of ds.notes || []) emit({ agent: 'system', kind: 'note', action: 'Ma’lumot izohi', detail: note, inputs: [] });
    for (const id of A.list) setStatus(id, 'waiting');
    for (const stage of O.STAGES) {
      if (hooks.signal && hooks.signal.aborted) {
        emit({ agent: 'system', kind: 'end', action: 'Tahlil to‘xtatildi', detail: 'Foydalanuvchi to‘xtatdi' });
        throw { code: 'aborted', message: 'Tahlil to‘xtatildi' };
      }
      for (const id of stage) {
        setStatus(id, 'running');
        emit({ agent: id, kind: 'begin', action: 'Ishni boshladi', detail: A.byId[id].role, inputs: [] });
      }
      for (const id of stage) {
        const ms = delay(id);
        if (ms > 0) await U.sleep(ms);
        const t0 = Date.now();
        let r;
        try {
          r = A.byId[id].run(ctx);
        } catch (e) {
          r = A.result(id);
          r.status = 'error';
          r.headline = 'Agent ishida xatolik';
          r.summary = 'Hisob-kitob vaqtida kutilmagan xato yuz berdi. Bu agent natijasi konsensusga kiritilmadi.';
          r.uncertainties = ['Texnik xato: ' + String((e && e.message) || e).slice(0, 200)];
        }
        r.startedAt = t0;
        r.finishedAt = Date.now();
        ctx.res[id] = r;
        for (const l of r.log) emit({ agent: id, kind: 'check', action: l.action, detail: l.detail, inputs: l.inputs || [] });
        emit({
          agent: id,
          kind: 'result',
          action: r.status === 'done' ? 'Xulosa berdi' : r.status === 'needs_data' ? 'Ma’lumot so‘radi' : 'Xatolik',
          detail: r.headline,
          status: r.status,
          stance: r.stance,
          confidence: r.confidence,
          inputs: (r.sources || []).map((s) => s.label),
        });
        setStatus(id, r.status, r);
      }
    }
    const finishedAt = Date.now();
    const lead = ctx.res.lead;
    emit({ agent: 'system', kind: 'end', action: 'Tahlil yakunlandi', detail: `${((finishedAt - startedAt) / 1000).toFixed(1)} s · ${lead ? lead.headline : ''}`, inputs: [] });
    return {
      id: runId,
      startedAt,
      finishedAt,
      req: Object.assign({}, ctx.req),
      settings: U.clone(ctx.settings),
      limits: U.clone(ctx.limits),
      portfolio: ctx.portfolio,
      portSeries: ctx.portSeries,
      portfolioSource: ctx.portfolioSource,
      providerName: inp.providerName || ds.mode,
      ds,
      res: ctx.res,
      audit,
    };
  };

  /** Tarix uchun qisqa yozuv. */
  O.summary = (run) => {
    const lead = run.res.lead;
    return {
      id: run.id,
      t: run.finishedAt,
      ticker: run.req.ticker,
      market: run.req.market,
      period: run.req.period,
      horizon: run.req.horizon,
      provider: run.providerName,
      simulated: !!run.ds.simulated,
      scenario: run.ds.scenario || null,
      label: lead ? lead.data.label : '—',
      score: lead ? lead.data.score : null,
      conf: lead ? lead.confidence : null,
      asOf: U.last(run.ds.bars).t,
      req: run.req,
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);

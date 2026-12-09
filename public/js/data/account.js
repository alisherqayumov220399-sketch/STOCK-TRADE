/* IBKR hisobi (faqat o‘qish): balans, pozitsiyalar va taqsimot.
 * Faqat ma’lumot o‘qiydigan to‘rtta vosita chaqiriladi. Buyurtma, alert yoki watchlist yaratuvchi vositalar
 * chaqirilmaydi va sahifa deklaratsiyasida ham yo‘q. Hisob raqami ko‘rsatilmaydi va saqlanmaydi. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const PV = AIO.providers;
  const AC = (AIO.account = {});

  AC.TOOLS = ['get_account_summary', 'get_account_positions', 'get_account_balances', 'get_pa_allocation'];
  const FRESH = { cache: { staleTime: 0, gcTime: 60000 } };
  const num = (x) => (x === null || x === undefined || x === '' ? null : U.isNum(+x) ? +x : null);

  /** IBKR sektor nomlari → ilovadagi o‘zbekcha sektorlar. */
  AC.SECTOR_UZ = {
    Technology: 'Texnologiya',
    Financials: 'Moliya',
    Financial: 'Moliya',
    Healthcare: 'Sog‘liqni saqlash',
    Energy: 'Energetika',
    'Consumer Cyclicals': 'Iste’mol tovarlari',
    'Consumer Non-Cyclicals': 'Iste’mol tovarlari',
    Industrials: 'Sanoat',
    Telecomm: 'Kommunikatsiya',
    'Telecommunication Services': 'Kommunikatsiya',
    Utilities: 'Kommunal xizmatlar',
    'Real Estate': 'Ko‘chmas mulk',
    'Basic Materials': 'Xomashyo',
    Cash: 'Naqd pul',
    Unclassified: 'Tasniflanmagan',
  };

  /** "DVLT @PINK" → "DVLT"; bo‘sh joy va birja belgisini olib tashlaydi. */
  AC.cleanTicker = (desc) => String(desc || '').split('@')[0].trim().split(/\s+/)[0].toUpperCase();

  AC.parseSummary = (raw) => {
    const s = PV.asObj(raw) || {};
    return {
      currency: String(s.currency || 'USD'),
      nav: num(s.net_liquidation),
      cash: num(s.total_cash_value),
      gross: num(s.gross_position_value),
      buyingPower: num(s.buying_power),
      available: num(s.available_funds),
      initMargin: num(s.initial_margin),
      maintMargin: num(s.maintenance_margin),
      excess: num(s.excess_liquidity),
      dividends: num(s.dividends),
      leverage: num(s.leverage),
    };
  };

  AC.parsePositions = (raw) => {
    const p = PV.asObj(raw) || {};
    const list = Array.isArray(p) ? p : Array.isArray(p.positions) ? p.positions : [];
    return list
      .filter((x) => x && typeof x === 'object')
      .map((x) => {
        const qty = num(x.position);
        const avg = num(x.average_price);
        const value = num(x.market_value);
        const pnl = num(x.unrealized_pnl);
        const cost = U.isNum(qty) && U.isNum(avg) ? qty * avg : null;
        return {
          conid: x.contract_id || null,
          ticker: AC.cleanTicker(x.contract_description || x.symbol || x.ticker),
          desc: String(x.contract_description || ''),
          assetClass: String(x.asset_class || ''),
          currency: String(x.currency || ''),
          qty,
          price: num(x.market_price),
          value,
          avg,
          cost,
          pnl,
          pnlPct: U.isNum(pnl) && U.isNum(cost) && cost > 0 ? pnl / cost : null,
          dayPnl: num(x.daily_pnl),
          otc: /@PINK|@OTC/i.test(String(x.contract_description || '')),
        };
      })
      .filter((x) => x.ticker)
      .sort((a, b) => (b.value || 0) - (a.value || 0));
  };

  AC.parseBalances = (raw) => {
    const b = PV.asObj(raw) || {};
    const list = Array.isArray(b.balances) ? b.balances : Array.isArray(b) ? b : [];
    return list
      .filter((x) => x && x.currency)
      .map((x) => ({ currency: String(x.currency), cash: num(x.cash_balance), settled: num(x.settled_cash), nav: num(x.net_liquidation_value), stocks: num(x.stock_market_value), upnl: num(x.unrealized_pnl), rpnl: num(x.realized_pnl), fx: num(x.exchange_rate) }));
  };

  /** get_pa_allocation(type=ALL) → { SECTOR: [{name, uz, nav, weight}], COUNTRY: [...], ... } (faqat long tomoni; short alohida). */
  AC.parseAllocation = (raw) => {
    const a = PV.asObj(raw) || {};
    const al = a.allocations || {};
    const out = { realtime: a.realtime !== false, date: a.date || null };
    for (const k of Object.keys(al)) {
      const side = (al[k] && al[k].long_positions) || {};
      out[k] = (Array.isArray(side.items) ? side.items : [])
        .map((it) => ({ name: String(it.name || it.id || ''), uz: AC.SECTOR_UZ[it.name] || String(it.name || ''), nav: num(it.nav), weight: num(it.weight) }))
        .filter((it) => it.name && U.isNum(it.weight))
        .sort((x, y) => y.weight - x.weight);
      if (al[k] && al[k].short_positions) out[k + '_short'] = true;
    }
    return out;
  };

  /** Hisob holatini yig‘ish. Xom javoblar tashqariga chiqmaydi — faqat kerakli maydonlar. */
  AC.build = ({ summary, positions, balances, allocation }, retrievedAt) => {
    const s = AC.parseSummary(summary);
    const pos = AC.parsePositions(positions);
    const bal = AC.parseBalances(balances);
    const alloc = allocation ? AC.parseAllocation(allocation) : null;
    const base = bal.find((b) => b.currency === 'BASE') || bal[0] || {};
    const upnl = U.isNum(base.upnl) ? base.upnl : pos.reduce((t, p) => t + (p.pnl || 0), 0);
    const cost = pos.reduce((t, p) => t + (U.isNum(p.cost) ? p.cost : 0), 0);
    const posValue = pos.reduce((t, p) => t + (p.value || 0), 0);
    const notes = [];
    if (pos.some((p) => p.otc)) notes.push('Ba’zi pozitsiyalar OTC/Pink bozorida: narx kam likvid va kechikkan bo‘lishi mumkin.');
    if (pos.some((p) => p.currency && p.currency !== s.currency)) notes.push(`Ba’zi pozitsiyalar ${s.currency} dan boshqa valyutada; qiymatlar IBKR kursi bilan solishtirilgan.`);
    if (alloc && !alloc.realtime) notes.push('Taqsimot ma’lumoti real vaqtda emas (oldingi savdo kuni).');
    return {
      asOf: retrievedAt,
      source: 'IBKR connector · hisob (faqat o‘qish)',
      currency: s.currency,
      summary: s,
      positions: pos,
      balances: bal.filter((b) => b.currency !== 'BASE'),
      alloc,
      totals: { posValue, cost, upnl, upnlPct: cost > 0 ? upnl / cost : null, dayPnl: pos.some((p) => U.isNum(p.dayPnl)) ? pos.reduce((t, p) => t + (p.dayPnl || 0), 0) : null, count: pos.length },
      notes,
    };
  };

  /** Pozitsiyalarni portfel agenti formatiga o‘tkazish (naqd pul kirmaydi). Sektor IBKR’da pozitsiya bo‘yicha berilmaydi. */
  AC.toPortfolio = (acct, keep) => {
    const prev = {};
    for (const h of keep || []) if (h && h.ticker) prev[String(h.ticker).toUpperCase()] = h.sector;
    const seen = new Set();
    return (acct.positions || [])
      .filter((p) => U.isNum(p.value) && p.value > 0 && !seen.has(p.ticker) && seen.add(p.ticker))
      .map((p) => ({ ticker: p.ticker, sector: prev[p.ticker] && prev[p.ticker] !== 'Ko‘rsatilmagan' ? prev[p.ticker] : 'Ko‘rsatilmagan', value: Math.round(p.value * 100) / 100 }));
  };

  AC.status = () => PV.ibkr.status();

  /** Hisobni yuklash: summary va pozitsiyalar majburiy, qolganlari ixtiyoriy (xato bo‘lsa izohga yoziladi). */
  AC.load = async (log) => {
    const retrievedAt = Date.now();
    const call = (t, inp) => PV.ibkr.call(t, inp || {}, log, FRESH);
    const [summary, positions] = await Promise.all([call('get_account_summary'), call('get_account_positions')]);
    const extra = [];
    const [balances, allocation] = await Promise.all([
      call('get_account_balances').catch((e) => (extra.push('Valyuta balanslari olinmadi: ' + PV.mcpMessage(e)), null)),
      call('get_pa_allocation', { type: 'ALL' }).catch((e) => (extra.push('Taqsimot (sektor/mamlakat) olinmadi: ' + PV.mcpMessage(e)), null)),
    ]);
    const acct = AC.build({ summary, positions, balances, allocation }, retrievedAt);
    acct.notes.push(...extra);
    return acct;
  };
})(typeof window !== 'undefined' ? window : globalThis);

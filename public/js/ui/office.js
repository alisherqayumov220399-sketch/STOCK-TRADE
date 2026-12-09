/* AI ofis: piksel xonalar va agent personajlari (vizual qatlam) + IBKR hisob xonasi.
 * Piksel personajlar va xona rasmlari: BeeKeeper (MIT litsenziya, © 2026 Ran Aviv) — public/assets/office/LICENSE.txt.
 * Animatsiya agent holatini ko‘rsatadi; holat har doim matn bilan ham yoziladi (rangga yoki harakatga tayanmaydi). */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const A = AIO.agents;
  const D = AIO.dom;
  const E = U.esc;
  const I = D.ICON;
  const V = (AIO.views = AIO.views || {});
  const S = () => AIO.state;

  /** Sprite varaqlari: chars[id].a[anim] = [y, kenglik, balandlik, kadrlar, oyoq chizig‘i]; rooms[id] = [kenglik, balandlik]. */
  const SPR = (V.SPRITES = {"chars":{"validator":{"s":[261,302],"a":{"idle":[0,51,71,2,65],"type":[71,60,73,3,67],"wave":[144,87,89,3,83],"sleep":[233,69,69,1,63]}},"macro":{"s":[267,302],"a":{"idle":[0,53,71,2,65],"type":[71,57,73,3,67],"wave":[144,89,89,3,83],"sleep":[233,72,69,1,63]}},"fundamental":{"s":[258,302],"a":{"idle":[0,50,71,2,65],"type":[71,62,73,3,67],"wave":[144,86,89,3,83],"sleep":[233,74,69,1,63]}},"technical":{"s":[261,302],"a":{"idle":[0,51,71,2,65],"type":[71,56,73,3,67],"wave":[144,87,89,3,83],"sleep":[233,65,69,1,63]}},"quant":{"s":[252,302],"a":{"idle":[0,48,71,2,65],"type":[71,63,73,3,67],"wave":[144,84,89,3,83],"sleep":[233,72,69,1,63]}},"news":{"s":[177,275],"a":{"idle":[0,51,69,2,63],"type":[69,59,69,3,63],"wave":[138,51,69,3,63],"sleep":[207,74,68,1,62]}},"risk":{"s":[252,302],"a":{"idle":[0,48,71,2,65],"type":[71,60,73,3,67],"wave":[144,84,89,3,83],"sleep":[233,70,69,1,63]}},"portfolio":{"s":[258,302],"a":{"idle":[0,50,71,2,65],"type":[71,60,73,3,67],"wave":[144,86,89,3,83],"sleep":[233,70,69,1,63]}},"redteam":{"s":[276,302],"a":{"idle":[0,56,71,2,65],"type":[71,67,73,3,67],"wave":[144,92,89,3,83],"sleep":[233,71,69,1,63]}},"lead":{"s":[294,302],"a":{"idle":[0,62,71,2,65],"type":[71,71,73,3,67],"wave":[144,98,89,3,83],"sleep":[233,76,69,1,63]}}},"rooms":{"entry":[392,344],"hall":[386,343],"risk":[392,344],"red":[384,344],"lead":[380,345],"account":[392,344]}});
  const ASSET = 'assets/office/';

  /** Holat → animatsiya va pufakcha belgisi. */
  const LOOK = {
    waiting: { anim: 'sleep', mark: 'z' },
    running: { anim: 'type', mark: '…' },
    done: { anim: 'idle', mark: '✓' },
    needs_data: { anim: 'wave', mark: '?' },
    error: { anim: 'idle', mark: '!' },
  };

  /** Xonalar: rasm, sarlavha, agentlar va ularning oyoq nuqtasi (xona rasmiga nisbatan %) ; f — chapga qaratish. */
  V.ROOMS = [
    { id: 'hall', title: 'Tahlil zali', sub: 'parallel ishlaydi', agents: [['macro', 40, 60], ['fundamental', 60, 50, 1], ['technical', 24, 76], ['quant', 50, 70], ['news', 76, 72, 1]] },
    { id: 'entry', title: 'Qabul', sub: 'ma’lumot nazorati', agents: [['validator', 48, 66]] },
    { id: 'risk', title: 'Risk bo‘limi', sub: 'risk va portfel', agents: [['risk', 36, 64], ['portfolio', 66, 70, 1]] },
    { id: 'red', title: 'Red Team', sub: 'qarshi dalillar', agents: [['redteam', 50, 68]] },
    { id: 'lead', title: 'Bosh tahlilchi', sub: 'yakuniy hisobot', agents: [['lead', 46, 68]] },
  ];

  const liveResult = (id) => (S().running ? S().live[id] : S().run && S().run.res[id]);
  const short = (t, n) => {
    const s = String(t || '');
    return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
  };

  /** Bitta piksel personaj (tugma). Barcha o‘lchamlar xona pikselida (--u) — xona kengayganda birga kattalashadi. */
  V.pxAgent = (id, x, y, flip) => {
    const st = V.agentStatus(id);
    const look = LOOK[st] || LOOK.waiting;
    const c = SPR.chars[id];
    const [ay, w, h, n, foot] = c.a[look.anim];
    const r = liveResult(id);
    const show = r && st !== 'running' && st !== 'waiting';
    const label = (A.STATUS[st] || {}).label || st;
    const say = show ? r.headline : st === 'running' ? 'Tahlil qilmoqda…' : A.byId[id].role;
    const style = `left:${x}%;top:${y}%;--w:${w};--h:${h};--y:${ay};--n:${n};--sw:${c.s[0]};--sh:${c.s[1]};--foot:${foot}`;
    return `<button class="px s-${E(st)}${flip ? ' flip' : ''}${x < 38 ? ' sl' : x > 62 ? ' sr' : ''}" data-agent="${id}" data-px="${id}" style="${style}" aria-label="${E(A.byId[id].uz)}: ${E(label)}. Batafsil ochish">
<span class="spr${n > 1 ? ' anim' : ''}" style="background-image:url(${ASSET}chars/${id}.png)" aria-hidden="true"></span>
<span class="mark" aria-hidden="true">${E(look.mark)}</span>
<span class="say" aria-hidden="true"><b>${E(A.byId[id].uz)}</b><span>${E(label)}</span>${E(short(say, 110))}</span></button>`;
  };

  V.rosterBtn = (id) => {
    const st = V.agentStatus(id);
    const r = liveResult(id);
    const show = r && st !== 'running' && st !== 'waiting';
    return `<button data-agent="${id}" data-roster="${id}"><span class="n">${E(A.byId[id].num)}. ${E(A.byId[id].uz)}</span>${D.statusBadge(st)}<span class="h">${E(show ? r.headline : A.byId[id].name)}</span>${show && A.VOTERS.includes(id) ? D.stanceChip(r.stance) : ''}</button>`;
  };
  const roster = (ids) => `<ul class="roster">${ids.map((id) => `<li>${V.rosterBtn(id)}</li>`).join('')}</ul>`;
  /** Agentning xonadagi joyi bo‘yicha personajni qayta chizish (jonli holat yangilanishi uchun). */
  V.pxAgentById = (id) => {
    for (const room of V.ROOMS) for (const [aid, x, y, f] of room.agents) if (aid === id) return V.pxAgent(aid, x, y, f);
    return '';
  };

  const stage = (roomId, inner) => {
    const [rw, rh] = SPR.rooms[roomId];
    return `<div class="stage" style="--rw:${rw};aspect-ratio:${rw}/${rh}"><img class="bg" src="${ASSET}rooms/${roomId}.png" alt="" width="${rw}" height="${rh}">${inner}</div>`;
  };

  V.pxRoom = (room) =>
    `<section class="pxroom pr-${room.id}" aria-label="${E(room.title)}"><h3><b>${E(room.title)}</b> · ${E(room.sub)}</h3>
${stage(room.id, room.agents.map(([id, x, y, f]) => V.pxAgent(id, x, y, f)).join(''))}
${roster(room.agents.map((a) => a[0]))}</section>`;

  /* ---------- IBKR hisob xonasi ---------- */
  const money = (x, cur, d = 2) => U.fmtMoney(x, cur, d);
  const signed = (x, cur) => (U.isNum(x) ? (x > 0 ? '+' : x < 0 ? '−' : '') + U.fmtMoney(Math.abs(x), cur) : '—');
  const toneOf = (x) => (U.isNum(x) ? (x > 0 ? 'pos' : x < 0 ? 'neg' : 'neu') : 'neu');
  /** Foyda/zarar: belgi (+/−) va o‘q bilan; rang faqat qo‘shimcha. */
  const pnl = (x, text) => `<span class="pnl pnl-${toneOf(x)}">${U.isNum(x) ? (x > 0 ? '▲ ' : x < 0 ? '▼ ' : '') : ''}${E(text)}</span>`;

  V.acctKpis = (a) => {
    const cur = a.currency;
    const t = a.totals;
    const k = (label, v, sub, x) => `<div class="kpi"><dt>${E(label)}</dt><dd><span class="v">${x !== undefined ? pnl(x, v) : E(v)}</span>${sub ? `<span class="d">${E(sub)}</span>` : ''}</dd></div>`;
    return `<dl class="kpis acct-kpis">${k('Sof likvid qiymat (NAV)', money(a.summary.nav, cur), 'Pozitsiyalar + naqd')}${k('Naqd pul', money(a.summary.cash, cur), U.isNum(a.summary.nav) && a.summary.nav > 0 && U.isNum(a.summary.cash) ? U.fmtPct(a.summary.cash / a.summary.nav, 1) + ' NAV dan' : '')}${k('Pozitsiyalar qiymati', money(t.posValue, cur), `${t.count} ta pozitsiya`)}${k('Realizatsiya qilinmagan P&L', signed(t.upnl, cur), U.isNum(t.upnlPct) ? U.fmtPct(t.upnlPct, 1, true) + ' xarajatga nisbatan' : '', toneOf(t.upnl))}${U.isNum(t.dayPnl) ? k('Kunlik P&L', signed(t.dayPnl, cur), 'IBKR hisoblagan', t.dayPnl) : ''}</dl>`;
  };

  V.acctPositions = (a, limit) => {
    const cur = a.currency;
    const rows = (limit ? a.positions.slice(0, limit) : a.positions).map((p) => [
      { html: `<b>${E(p.ticker)}</b>${p.otc ? ' <small class="muted">OTC</small>' : ''}` },
      U.fmtNum(p.qty, p.qty % 1 ? 4 : 0),
      U.fmtNum(p.price, p.price < 1 ? 4 : 2),
      U.fmtNum(p.value, 2),
      U.isNum(a.summary.nav) && a.summary.nav > 0 && U.isNum(p.value) ? U.fmtPct(p.value / a.summary.nav, 1) : '—',
      U.fmtNum(p.avg, p.avg < 1 ? 4 : 2),
      { html: U.isNum(p.pnl) ? pnl(p.pnl, `${signed(p.pnl, '')}${U.isNum(p.pnlPct) ? ' (' + U.fmtPct(p.pnlPct, 0, true) + ')' : ''}`) : '—' },
    ]);
    return D.table(['Ticker', 'Soni', 'Narx', `Qiymat, ${cur}`, 'NAV ulushi', 'O‘rtacha narx', 'Ochiq P&L'], rows, { empty: 'Ochiq pozitsiya yo‘q', cls: 'acct', stack: true, num: [1, 2, 3, 4, 5, 6] });
  };

  V.acctAlloc = (a) => {
    const list = a.alloc && a.alloc.SECTOR;
    if (!list || !list.length) return '';
    return `<div class="bars alloc" aria-label="Sektor taqsimoti">${list
      .slice(0, 7)
      .map((s) => `<div class="bar-row"><span>${E(s.uz)}</span><span class="bar-track" aria-hidden="true"><i class="a" style="width:${Math.max(0.5, s.weight * 100)}%"></i></span><span class="v">${E(U.fmtPct(s.weight, 1))}</span></div>`)
      .join('')}</div>`;
  };

  V.acctMeta = (a) => `<p class="meta acct-meta"><span>Holat (as of): <b>${E(U.fmtDateTime(a.asOf))}</b></span><span>Manba: <b>${E(a.source)}</b></span><span>${I.lock}Buyurtma yuborilmaydi</span></p>`;

  /** Hisob paneli: holatlar — mavjud emas / yuklanmagan / yuklanmoqda / xato / tayyor. */
  V.acctPanel = (opt = {}) => {
    const st = S();
    const ac = st.account;
    const can = st.caps.ibkr && st.caps.ibkr.available;
    const btn = `<button class="btn${ac.data ? '' : ' primary'}" data-act="acct-load" ${ac.loading || !can ? 'disabled' : ''}>${I.refresh}${ac.loading ? 'Yuklanmoqda…' : ac.data ? 'Yangilash' : 'IBKR hisobimni yuklash'}</button>`;
    const apply = ac.data && ac.data.positions.length ? `<button class="btn" data-act="acct-apply">Pozitsiyalarni Portfel agentiga berish</button>` : '';
    if (!ac.data) {
      const why = st.caps.ibkr === null ? 'IBKR connector tekshirilmoqda…' : can ? 'Hisob ma’lumotlari faqat siz bosganingizda o‘qiladi: balans, ochiq pozitsiyalar va sektor taqsimoti. Buyurtma yuborilmaydi.' : `IBKR connector mavjud emas: ${(st.caps.ibkr && st.caps.ibkr.note) || ''} Hisob ma’lumotlari ko‘rsatilmaydi (o‘ylab topilmaydi).`;
      return `<div class="acct-empty"><p>${E(why)}</p>${ac.error ? `<div class="note note-warn">${I.warn}<p>${E(ac.error)}</p></div>` : ''}<div class="row">${btn}</div></div>`;
    }
    const a = ac.data;
    return `${V.acctMeta(a)}${V.acctKpis(a)}
${opt.full ? V.acctPositions(a) : `<h4 class="small-h">Eng katta pozitsiyalar</h4>${V.acctPositions(a, 5)}${a.positions.length > 5 ? `<p class="small muted">Yana ${a.positions.length - 5} ta — <a href="#portfel">Portfel sahifasida</a>.</p>` : ''}`}
${a.alloc && a.alloc.SECTOR ? `<h4 class="small-h">Sektor taqsimoti (IBKR, NAV ulushi)</h4>${V.acctAlloc(a)}` : ''}
<p class="small muted">Ochiq P&L — hali sotilmagan pozitsiyalardagi hisobiy foyda yoki zarar (IBKR hisobi). Bu kelajakdagi natijani bildirmaydi.</p>
${a.notes.length ? `<ul class="small muted notes">${a.notes.map((n) => `<li>${E(n)}</li>`).join('')}</ul>` : ''}
${ac.error ? `<div class="note note-warn">${I.warn}<p>${E(ac.error)}</p></div>` : ''}
<div class="row">${btn}${apply}</div>`;
  };

  const acctRoom = () => {
    const ac = S().account;
    const a = ac.data;
    const sign = a ? `<span class="board" aria-hidden="true"><b>NAV</b>${E(U.fmtNum(a.summary.nav, 0))} ${E(a.currency)}<i class="${toneOf(a.totals.upnl)}">${E(U.isNum(a.totals.upnlPct) ? U.fmtPct(a.totals.upnlPct, 1, true) : '')}</i></span>` : `<span class="board off" aria-hidden="true"><b>IBKR</b>${ac.loading ? 'yuklanmoqda' : 'ulanmagan'}</span>`;
    return `<section class="pxroom pr-account" aria-label="IBKR hisob xonasi"><h3><b>IBKR hisob xonasi</b> · faqat o‘qish</h3>
<div class="acct-grid">${stage('account', sign)}<div class="acct-body">${V.acctPanel()}</div></div></section>`;
  };

  const feedRoom = (ds) =>
    `<section class="pxroom pr-feed" aria-label="Kiruvchi ma’lumotlar"><h3><b>Kiruvchi ma’lumotlar</b> · manba va sana</h3><div class="feed">${
      ds
        ? ds.sources.map((s) => `<div><span><b>${E(s.label)}</b> · ${E(s.provider)}</span><span>${E(AIO.report.KIND[s.kind] || s.kind)} · as of ${E(U.fmtDate(s.asOf))}</span></div>`).join('') + (ds.notes && ds.notes.length ? `<p class="small muted" style="margin:6px 0 0">${E(ds.notes.length)} ta izoh audit jurnalida.</p>` : '')
        : `<p class="muted">${S().running ? 'Ma’lumot yuklanmoqda…' : 'Tahlil boshlanmagan.'}</p>`
    }</div></section>`;

  V.ofis = {
    html() {
      const run = S().run;
      const ds = S().running ? S().liveDs : run && run.ds;
      const marks = ['waiting', 'running', 'needs_data', 'done', 'error'].map((s) => `<li><span class="mk">${E(LOOK[s].mark)}</span>${D.statusBadge(s)}</li>`).join('');
      return `<div class="wrap">
<div class="vh"><div><h1>AI ofis: 10 agentning ish joyi</h1><p class="meta">${ds && ds.simulated ? D.tape() : ''}<span id="of-progress">${E(V.progress())}</span>${ds ? `<span>${E(ds.instrument.ticker)} · ${E(ds.request.market)}</span>` : ''}</p></div>
<div class="actions"><button class="btn primary" data-act="rerun" ${S().running ? 'disabled' : ''}>${I.refresh}Qayta ishga tushirish</button><a class="btn" href="#hisobot">Hisobot</a></div></div>
<ul class="legend" aria-label="Holat belgilari">${marks}</ul>
<div class="hive">${V.ROOMS.map(V.pxRoom).join('')}${acctRoom()}${feedRoom(ds)}</div>
<p class="flow">Ish tartibi: Data Validator → Makro, Fundamental, Texnik, Yangiliklar (parallel) → Kvant va Risk → Portfel → Red Team → Bosh tahlilchi. Personajni yoki ro‘yxatdagi qatorni bosing: tahlil, dalillar, manbalar va noaniqliklar ochiladi. Uxlayotgan personaj — navbat kutmoqda, yozayotgan — tahlil qilmoqda, qo‘l ko‘targan — ma’lumot so‘ramoqda.</p>
<p class="small muted">Piksel personajlar va xonalar: BeeKeeper loyihasi (MIT litsenziya).</p>
</div>`;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

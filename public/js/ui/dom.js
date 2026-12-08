/* DOM yordamchilari, ikonlar, holat belgilari (rang + ikon + matn), jadval va bildirishnomalar. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const D = (AIO.dom = {});
  const E = U.esc;
  D.E = E;
  D.$ = (sel, el) => (el || document).querySelector(sel);
  D.$$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));

  const svg = (body, vb = '0 0 16 16') => `<svg class="ic" viewBox="${vb}" aria-hidden="true" focusable="false">${body}</svg>`;
  const S = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
  D.ICON = {
    wait: svg(`<circle cx="8" cy="8" r="5.5" ${S}/>`),
    run: svg(`<path d="M8 2.5a5.5 5.5 0 1 1-5.2 3.7" ${S}/><path d="M2.6 2.8v3.4H6" ${S}/>`),
    need: svg(`<path d="M8 2l6.3 11.5H1.7z" ${S}/><path d="M8 6.4v3.2M8 11.6v.2" ${S}/>`),
    done: svg(`<circle cx="8" cy="8" r="6" ${S}/><path d="M5.2 8.2l2 2 3.7-4" ${S}/>`),
    err: svg(`<circle cx="8" cy="8" r="6" ${S}/><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" ${S}/>`),
    up: svg('<path d="M8 3l5 8H3z" fill="currentColor"/>'),
    down: svg('<path d="M8 13L3 5h10z" fill="currentColor"/>'),
    flat: svg('<rect x="3" y="6.8" width="10" height="2.4" rx="1" fill="currentColor"/>'),
    na: svg(`<circle cx="8" cy="8" r="5" ${S} stroke-dasharray="2 2"/>`),
    pos: svg(`<path d="M3.5 8.5l3 3 6-7" ${S}/>`),
    neg: svg(`<path d="M4.5 4.5l7 7M11.5 4.5l-7 7" ${S}/>`),
    warn: svg(`<path d="M8 2l6.3 11.5H1.7z" ${S}/><path d="M8 6.4v3.2M8 11.6v.2" ${S}/>`),
    neu: svg('<circle cx="8" cy="8" r="2.6" fill="currentColor"/>'),
    close: svg(`<path d="M4 4l8 8M12 4l-8 8" ${S}/>`),
    copy: svg(`<rect x="5.5" y="5.5" width="8" height="8.5" rx="1.5" ${S}/><path d="M10.5 3.5V3a1.5 1.5 0 0 0-1.5-1.5H3.5A1.5 1.5 0 0 0 2 3v6a1.5 1.5 0 0 0 1.5 1.5H4" ${S}/>`),
    save: svg(`<path d="M8 2.5v7.5M4.8 7l3.2 3.2L11.2 7M3 13.5h10" ${S}/>`),
    play: svg('<path d="M5 3.2v9.6L13 8z" fill="currentColor"/>'),
    speaker: svg(`<path d="M2.5 6h2.5L8.5 3v10L5 10H2.5z" ${S}/><path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.6a6 6 0 0 1 0 8.8" ${S}/>`),
    pause: svg('<rect x="4" y="3" width="3" height="10" rx="1" fill="currentColor"/><rect x="9" y="3" width="3" height="10" rx="1" fill="currentColor"/>'),
    stop: svg('<rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor"/>'),
    refresh: svg(`<path d="M13.2 7.5A5.2 5.2 0 1 1 11.6 4" ${S}/><path d="M12 1.8v3.1H8.9" ${S}/>`),
    arrow: svg(`<path d="M3 8h9.5M9 4.5L12.5 8 9 11.5" ${S}/>`),
    plus: svg(`<path d="M8 3v10M3 8h10" ${S}/>`),
    trash: svg(`<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9" ${S}/>`),
    info: svg(`<circle cx="8" cy="8" r="6" ${S}/><path d="M8 7.2v4M8 4.8v.2" ${S}/>`),
    spark: svg(`<path d="M8 1.8l1.5 4.7L14.2 8l-4.7 1.5L8 14.2 6.5 9.5 1.8 8l4.7-1.5z" ${S}/>`),
    image: svg(`<rect x="2" y="3" width="12" height="10" rx="1.5" ${S}/><path d="M2.5 11.5l3.5-3.5 3 3 2-2 2.5 2.5" ${S}/><circle cx="10.5" cy="6" r="1" fill="currentColor"/>`),
    lock: svg(`<rect x="3" y="7" width="10" height="7" rx="1.5" ${S}/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" ${S}/>`),
    plug: svg(`<path d="M5.5 2v3.5M10.5 2v3.5M3.5 5.5h9v2.5a4.5 4.5 0 0 1-9 0zM8 12.5V15" ${S}/>`),
  };
  const ICON = D.ICON;

  /* ---------- Holat, yo‘nalish va ishonch belgilari ---------- */
  D.statusBadge = (st) => {
    const m = AIO.agents.STATUS[st] || { label: st || '—', icon: 'na' };
    return `<span class="st st-${E(st)}">${ICON[m.icon] || ICON.na}<span>${E(m.label)}</span></span>`;
  };
  D.stanceChip = (s) => {
    const k = s === 1 ? 'pos' : s === -1 ? 'neg' : s === 0 ? 'neu' : 'na';
    const ic = s === 1 ? ICON.up : s === -1 ? ICON.down : s === 0 ? ICON.flat : ICON.na;
    return `<span class="stance stance-${k}">${ic}<span>${E(U.stanceLabel(s))}</span></span>`;
  };
  D.confMeter = (c, short) => {
    if (!U.isNum(c)) return '<span class="conf conf-0"><span class="bars"><i></i><i></i><i></i></span><span>Baho yo‘q</span></span>';
    const lvl = c >= 0.65 ? 3 : c >= 0.4 ? 2 : 1;
    return `<span class="conf conf-${lvl}" title="Ishonch ${U.fmtPct(c, 0)}"><span class="bars"><i></i><i></i><i></i></span><span>${E(U.confLabel(c))}${short ? '' : ' ishonch'}</span></span>`;
  };
  D.tone = (tone, text) => `<span class="tone tone-${E(tone || 'neu')}">${ICON[tone] || ICON.neu}<span>${E(text)}</span></span>`;
  D.sevChip = (sev) => {
    const k = sev === 'yuqori' ? 'neg' : sev === 'o‘rta' ? 'warn' : 'neu';
    const txt = sev === 'yuqori' ? 'Jiddiy' : sev === 'o‘rta' ? 'O‘rtacha' : 'Kichik';
    return `<span class="tone tone-${k}">${ICON[k]}<span>${txt}</span></span>`;
  };
  D.tape = (txt) => `<span class="tape" role="note">${E(txt || 'SIMULYATSIYA')}</span>`;

  /** Jadval. Hujayra: matn (escape qilinadi) yoki {html} (oldindan xavfsiz qilingan). */
  D.cell = (c) => (c && typeof c === 'object' && 'html' in c ? c.html : E(c));
  D.table = (head, rows, opt = {}) => {
    const num = opt.num || [];
    const cls = ['tbl'].concat(opt.stack ? ['stack'] : []).concat(opt.cls ? [opt.cls] : []).join(' ');
    return `<div class="scroll"><table class="${cls}">${opt.caption ? `<caption>${E(opt.caption)}</caption>` : ''}<thead><tr>${head.map((h, i) => `<th scope="col"${num.includes(i) ? ' class="num"' : ''}>${E(h)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((r) => `<tr${r.attrs ? ' ' + r.attrs : ''}>${(r.cells || r).map((c, i) => `<td data-l="${E(head[i])}"${num.includes(i) ? ' class="num"' : ''}>${D.cell(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${head.length}" class="empty">${E(opt.empty || 'Ma’lumot yo‘q')}</td></tr>`}</tbody></table></div>`;
  };
  D.kv = (rows) => `<dl class="kv">${rows.map((r) => `<div><dt>${E(r[0])}</dt><dd>${D.cell(r[1])}${r[2] ? `<small>${E(r[2])}</small>` : ''}</dd></div>`).join('')}</dl>`;
  D.findings = (list) => D.kv((list || []).map((f) => [f.label, { html: f.tone && f.tone !== 'neu' ? D.tone(f.tone, f.value) : E(f.value) }, f.note]));
  D.list = (items, cls) => (items && items.length ? `<ul${cls ? ` class="${cls}"` : ''}>${items.map((i) => `<li>${E(i)}</li>`).join('')}</ul>` : '');
  D.empty = (title, text, action) => `<div class="emptybox"><strong>${E(title)}</strong><p>${E(text)}</p>${action || ''}</div>`;

  /* ---------- Bildirishnoma va tasdiq oynasi ---------- */
  let toastTimer;
  D.toast = (msg, tone = 'neu') => {
    const el = D.$('#toast');
    if (!el) return;
    el.innerHTML = `${ICON[tone] || ICON.info}<span></span>`;
    el.querySelector('span').textContent = msg;
    el.className = `toast show tone-${tone}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.className = 'toast'), 4200);
  };
  D.confirm = (text, ok = 'Ha, davom etish') =>
    new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'modal';
      wrap.innerHTML = `<div class="modal-box" role="alertdialog" aria-modal="true" aria-labelledby="mdl-t"><p id="mdl-t"></p><div class="row end"><button class="btn" data-v="0">Bekor qilish</button><button class="btn primary" data-v="1"></button></div></div>`;
      wrap.querySelector('#mdl-t').textContent = text;
      wrap.querySelector('[data-v="1"]').textContent = ok;
      const done = (v) => {
        wrap.remove();
        resolve(v);
      };
      wrap.addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (b) done(b.dataset.v === '1');
        else if (e.target === wrap) done(false);
      });
      wrap.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') done(false);
      });
      document.body.appendChild(wrap);
      wrap.querySelector('[data-v="1"]').focus();
    });

  /** Nusxa olish: faqat bosish ichida chaqiriladi. */
  D.copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e2) {
        return false;
      }
    }
  };

  /** Yuklab olish: faqat Claude `downloads` imkoniyati orqali (sandbox oddiy yuklashni bloklaydi). */
  D.save = async (filename, data) => {
    const dl = await AIO.providers.cap('downloads');
    if (!dl) return { ok: false, reason: 'unavailable' };
    try {
      await dl.save({ filename, data });
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: (e && (e.code || e.message)) || 'declined' };
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);

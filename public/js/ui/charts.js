/* SVG grafiklar: real piksel o‘lchamida chiziladi (ResizeObserver), crosshair + tooltip, klaviatura bilan boshqarish.
 * Barcha matnlar textContent yoki U.esc orqali qo‘yiladi. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const E = U.esc;
  const C = (AIO.charts = {});
  const NS = 'http://www.w3.org/2000/svg';

  const ros = new Set();
  const groups = {};
  C.reset = () => {
    for (const ro of ros) ro.disconnect();
    ros.clear();
    for (const k of Object.keys(groups)) groups[k].clear();
  };
  C.mount = (fig, draw) => {
    if (fig._ro) {
      fig._ro.disconnect();
      ros.delete(fig._ro);
    }
    let lastW = 0;
    let lastH = 0;
    const paint = () => {
      const W = Math.floor(fig.clientWidth);
      const H = Math.floor(fig.clientHeight);
      if (W < 40 || H < 40 || (W === lastW && H === lastH)) return;
      lastW = W;
      lastH = H;
      draw(W, H);
    };
    const chartRO = new ResizeObserver(paint);
    chartRO.observe(fig);
    fig._ro = chartRO;
    ros.add(chartRO);
    fig._redraw = () => {
      lastW = 0;
      paint();
    };
    paint();
  };

  /* ---------- Shkala yordamchilari ---------- */
  C.niceTicks = (lo, hi, count) => {
    if (!(hi > lo)) return [lo];
    const raw = (hi - lo) / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
    const out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  };
  const decFor = (step) => (step >= 10 ? 0 : step >= 1 ? (Number.isInteger(step) ? 0 : 1) : step >= 0.1 ? 2 : 3);
  const pathFrom = (pts) => {
    let d = '';
    let pen = false;
    for (const p of pts) {
      if (!p || !U.isNum(p[1])) {
        pen = false;
        continue;
      }
      d += (pen ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1);
      pen = true;
    }
    return d;
  };
  const txt = (x, y, s, cls, anchor) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${cls || 'lbl'}"${anchor ? ` text-anchor="${anchor}"` : ''}>${E(s)}</text>`;
  const dateTicks = (bars, from, to, xAt, minGap) => {
    const out = [];
    let lastX = -1e9;
    for (let i = Math.max(from, 1); i <= to; i++) {
      const a = new Date(bars[i - 1].t);
      const b = new Date(bars[i].t);
      if (a.getUTCMonth() === b.getUTCMonth()) continue;
      const x = xAt(i);
      if (x - lastX < minGap) continue;
      const m = b.getUTCMonth();
      out.push({ x, label: m === 0 || !out.length ? `${U.MONTHS[m]} ${b.getUTCFullYear()}` : U.MONTHS[m] });
      lastX = x;
    }
    return out;
  };
  const watermark = (W, H, on) => (on ? `<text class="wm" x="${W / 2}" y="${H / 2}" text-anchor="middle" dominant-baseline="middle" transform="rotate(-12 ${W / 2} ${H / 2})" style="font-size:${Math.round(U.clamp(W / 11, 22, 64))}px">SIMULYATSIYA</text>` : '');

  /** Guruh: bir nechta grafikda crosshairni sinxron qilish. */
  const groupSet = (name, fig, fn) => {
    if (!name) return;
    if (!groups[name]) groups[name] = new Map();
    groups[name].set(fig, fn);
  };
  const groupEmit = (name, fig, i) => {
    if (!name || !groups[name]) return;
    for (const [f, fn] of groups[name]) if (f !== fig && f.isConnected) fn(i);
  };

  /** Umumiy interaktivlik: ko‘rsatkich, klaviatura, guruh. */
  function interact(fig, svgEl, o, xToI, setIdx) {
    const ov = svgEl.querySelector('.ov');
    if (!ov) return;
    let cur = null;
    const move = (i) => {
      cur = i;
      setIdx(i);
      groupEmit(o.group, fig, i);
    };
    ov.addEventListener('pointermove', (e) => {
      const r = svgEl.getBoundingClientRect();
      move(xToI(e.clientX - r.left));
    });
    ov.addEventListener('pointerleave', () => move(null));
    fig.onkeydown = (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Escape' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      if (e.key === 'Escape') return move(null);
      if (e.key === 'Home') return move(o.from);
      if (e.key === 'End') return move(o.to);
      const step = e.shiftKey ? 10 : 1;
      const base = cur === null ? o.to : cur;
      move(U.clamp(base + (e.key === 'ArrowLeft' ? -step : step), o.from, o.to));
    };
    groupSet(o.group, fig, setIdx);
  }

  /* ======================= Narx grafigi ======================= */
  C.price = (fig, o) => {
    const { bars, ind } = o;
    const show = Object.assign({ sma50: true, sma200: true, bb: false, levels: true, volume: true }, o.show || {});
    C.mount(fig, (W, H) => {
      const from = U.clamp(o.from, 0, bars.length - 1);
      const to = U.clamp(o.to, from, bars.length - 1);
      const narrow = W < 520;
      const m = { l: 8, r: narrow ? 50 : 62, t: 14, b: 24 };
      const hasVol = show.volume && bars.slice(from, to + 1).some((b) => b.v > 0);
      const volH = hasVol ? Math.round((H - m.t - m.b) * 0.16) : 0;
      const gap = volH ? 10 : 0;
      const ph = H - m.t - m.b - volH - gap;
      const pw = W - m.l - m.r;
      const n = to - from + 1;
      const bw = pw / n;
      const xAt = (i) => m.l + (i - from + 0.5) * bw;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = from; i <= to; i++) {
        lo = Math.min(lo, bars[i].l);
        hi = Math.max(hi, bars[i].h);
      }
      const span0 = hi - lo || hi * 0.05 || 1;
      const within = (v) => U.isNum(v) && v > lo - span0 * 0.6 && v < hi + span0 * 0.6;
      const consider = (v) => {
        if (within(v)) {
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
      };
      for (let i = from; i <= to; i++) {
        if (show.sma50) consider(ind.sma50[i]);
        if (show.sma200) consider(ind.sma200[i]);
        if (show.bb) {
          consider(ind.bb.up[i]);
          consider(ind.bb.lo[i]);
        }
      }
      const nearest = (list) => list.slice().sort((a, b) => Math.abs(a.distPct) - Math.abs(b.distPct)).slice(0, o.maxLevels || (narrow ? 1 : 3));
      const lv = show.levels && o.levels ? nearest(o.levels.supports).map((x) => ({ k: 'S', p: x.price, x })).concat(nearest(o.levels.resistances).map((x) => ({ k: 'R', p: x.price, x }))) : [];
      for (const l of lv) consider(l.p);
      const pat = o.pattern;
      if (pat) {
        consider(pat.confirm && pat.confirm.level);
        consider(pat.invalid && pat.invalid.level);
        if (pat.target) consider(pat.target.level);
      }
      const pad = (hi - lo) * 0.05 || 1;
      lo -= pad;
      hi += pad;
      const y = (v) => m.t + ((hi - v) / (hi - lo)) * ph;
      const ticks = C.niceTicks(lo, hi, narrow ? 4 : 6);
      const dec = decFor(ticks[1] - ticks[0] || 1);
      let s = `<svg xmlns="${NS}" width="${W}" height="${H}" role="img" aria-label="${E(o.label || 'Narx grafigi')}">`;
      s += watermark(W, H, o.simulated);
      for (const tv of ticks) {
        const yy = y(tv);
        if (yy < m.t - 1 || yy > m.t + ph + 1) continue;
        s += `<line class="grid" x1="${m.l}" x2="${m.l + pw}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/>` + txt(m.l + pw + 6, yy + 4, U.fmtNum(tv, dec), 'axis');
      }
      for (const tk of dateTicks(bars, from, to, xAt, narrow ? 56 : 72)) s += `<line class="grid" x1="${tk.x.toFixed(1)}" x2="${tk.x.toFixed(1)}" y1="${m.t + ph}" y2="${m.t + ph + 4}"/>` + txt(tk.x, H - 6, tk.label, 'axis', 'middle');
      if (show.bb) {
        const up = [];
        const dn = [];
        for (let i = from; i <= to; i++) if (U.isNum(ind.bb.up[i])) {
          up.push([xAt(i), y(ind.bb.up[i])]);
          dn.push([xAt(i), y(ind.bb.lo[i])]);
        }
        if (up.length > 1) s += `<path class="bb-area" d="${pathFrom(up)}L${dn.slice().reverse().map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}Z"/><path class="bb-edge" d="${pathFrom(up)}"/><path class="bb-edge" d="${pathFrom(dn)}"/>`;
      }
      if (hasVol) {
        let maxV = 0;
        for (let i = from; i <= to; i++) maxV = Math.max(maxV, bars[i].v || 0);
        const vy0 = m.t + ph + gap + volH;
        const vw = Math.max(1, Math.min(24, bw * 0.7));
        let vd = '';
        for (let i = from; i <= to; i++) {
          const hgt = maxV ? ((bars[i].v || 0) / maxV) * volH : 0;
          if (hgt > 0.4) vd += `M${(xAt(i) - vw / 2).toFixed(1)} ${vy0}h${vw.toFixed(1)}v${(-hgt).toFixed(1)}h${(-vw).toFixed(1)}Z`;
        }
        s += `<path class="vol" d="${vd}"/>`;
      }
      const useCandles = o.type !== 'line' && bw >= 3;
      if (useCandles) {
        const cw = Math.max(1, Math.min(9, bw * 0.62));
        let wick = '';
        let upB = '';
        let dnB = '';
        for (let i = from; i <= to; i++) {
          const b = bars[i];
          const x = xAt(i);
          wick += `M${x.toFixed(1)} ${y(b.h).toFixed(1)}V${y(b.l).toFixed(1)}`;
          const top = y(Math.max(b.o, b.c));
          const hgt = Math.max(1, y(Math.min(b.o, b.c)) - top);
          const r = `M${(x - cw / 2).toFixed(1)} ${top.toFixed(1)}h${cw.toFixed(1)}v${hgt.toFixed(1)}h${(-cw).toFixed(1)}Z`;
          if (b.c >= b.o) upB += r;
          else dnB += r;
        }
        s += `<path class="wick" d="${wick}"/><path class="c-up" d="${upB}"/><path class="c-dn" d="${dnB}"/>`;
      } else {
        const pts = [];
        for (let i = from; i <= to; i++) pts.push([xAt(i), y(bars[i].c)]);
        s += `<path class="ln-price" d="${pathFrom(pts)}"/>`;
      }
      const ma = (arr, cls) => {
        const pts = [];
        for (let i = from; i <= to; i++) pts.push([xAt(i), arr[i]]);
        const d = pathFrom(pts.map((p) => (U.isNum(p[1]) ? [p[0], y(p[1])] : null)));
        return d ? `<path class="${cls}" d="${d}"/>` : '';
      };
      if (show.sma50) s += ma(ind.sma50, 'ln-sma50');
      if (show.sma200) s += ma(ind.sma200, 'ln-sma200');
      const labels = [];
      const ptLabels = [];
      for (const l of lv) {
        const yy = y(l.p);
        if (yy < m.t || yy > m.t + ph) continue;
        const x1 = U.clamp(xAt(Math.max(from, l.x.firstI || from)), m.l, m.l + pw);
        s += `<line class="lvl lvl-${l.k}" x1="${x1.toFixed(1)}" x2="${m.l + pw}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/>`;
        labels.push({ y: yy, text: `${l.k === 'S' ? 'Support' : 'Resistance'} ${U.fmtNum(l.p, dec + 1 > 2 ? 2 : dec + 1)}`, cls: 'lvl-lbl lvl-lbl-' + l.k });
      }
      if (pat) {
        const inR = (i) => i >= from && i <= to;
        for (const ln of pat.lines || []) {
          const i1 = Math.max(from, ln.i1);
          const i2 = Math.min(to, ln.i2);
          if (i2 <= i1) continue;
          const slope = (ln.p2 - ln.p1) / (ln.i2 - ln.i1 || 1);
          s += `<line class="pat-line" x1="${xAt(i1).toFixed(1)}" x2="${xAt(i2).toFixed(1)}" y1="${y(ln.p1 + slope * (i1 - ln.i1)).toFixed(1)}" y2="${y(ln.p1 + slope * (i2 - ln.i1)).toFixed(1)}"/>`;
        }
        const lvlLine = (v, cls, text) => {
          if (!U.isNum(v)) return;
          const yy = y(v);
          if (yy < m.t || yy > m.t + ph) return;
          const x1 = xAt(U.clamp(pat.startI, from, to));
          s += `<line class="${cls}" x1="${x1.toFixed(1)}" x2="${m.l + pw}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/>`;
          labels.push({ y: yy, text, cls: cls + '-lbl' });
        };
        lvlLine(pat.confirm && pat.confirm.level, 'pat-conf', `Tasdiq ≈ ${U.fmtNum(pat.confirm && pat.confirm.level)}`);
        lvlLine(pat.invalid && pat.invalid.level, 'pat-inv', `Bekor ≈ ${U.fmtNum(pat.invalid && pat.invalid.level)}`);
        if (pat.target) lvlLine(pat.target.level, 'pat-tgt', `Nazariy mo‘ljal ≈ ${U.fmtNum(pat.target.level)}`);
        for (const p of pat.points || []) {
          if (!inR(p.i)) continue;
          const cx = xAt(p.i);
          const cy = y(p.p);
          const above = p.p >= bars[p.i].c;
          s += `<circle class="pat-pt" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.5"/>`;
          if (!narrow) ptLabels.push({ cx, cy, above, text: p.label });
        }
      }
      // Yorliqlar bir-birini yopmasin: avval pastga suramiz, pastki chegaradan chiqqanlarini yuqoriga qaytaramiz.
      labels.sort((a, b) => a.y - b.y);
      const GAP = 15;
      const top = m.t + 10;
      const bottom = m.t + ph - 3;
      labels.forEach((l, i) => (l.ly = Math.max(l.y - 4, top, i ? labels[i - 1].ly + GAP : -1e9)));
      for (let i = labels.length - 1; i >= 0; i--) labels[i].ly = Math.min(labels[i].ly, i === labels.length - 1 ? bottom : labels[i + 1].ly - GAP);
      const boxes = [];
      for (const l of labels) {
        if (l.ly < top - 1) continue;
        s += txt(m.l + pw - 6, l.ly, l.text, 'lbl ' + l.cls, 'end');
        boxes.push({ x1: m.l + pw - 6 - l.text.length * 6.6, x2: m.l + pw - 6, y1: l.ly - 11, y2: l.ly + 3 });
      }
      // Pattern nuqtalari yorliqlari daraja yorliqlarini yopmasin: to‘qnashsa, nuqtaning boshqa tomoniga o‘tkaziladi.
      const hit = (b) => boxes.some((o) => b.x1 < o.x2 && b.x2 > o.x1 && b.y1 < o.y2 && b.y2 > o.y1);
      for (const pl of ptLabels) {
        const w = pl.text.length * 6.6;
        const mk = (yb) => ({ x1: pl.cx - w / 2, x2: pl.cx + w / 2, y1: yb - 11, y2: yb + 3 });
        const near = pl.above ? pl.cy - 10 : pl.cy + 18;
        const far = pl.above ? pl.cy + 18 : pl.cy - 10;
        const lo = m.t + 11;
        const hi = m.t + ph - 2;
        const cands = [near, far, near - 14, far + 14, near - 28, far + 28].filter((v) => v >= lo && v <= hi);
        const yb = cands.find((v) => !hit(mk(v))) ?? U.clamp(near, lo, hi);
        s += txt(pl.cx, yb, pl.text, 'pat-lbl', 'middle');
        boxes.push(mk(yb));
      }
      s += `<g class="xh" visibility="hidden"><line class="xh-v" y1="${m.t}" y2="${m.t + ph + gap + volH}"/><line class="xh-h" x1="${m.l}" x2="${m.l + pw}"/><rect class="xh-tag" x="${m.l + pw + 1}" width="${m.r - 2}" height="18" rx="3"/><text class="xh-val" x="${m.l + pw + 6}"></text></g>`;
      s += `<rect class="ov" x="${m.l}" y="${m.t}" width="${pw}" height="${ph + gap + volH}"/></svg><div class="tip" hidden></div>`;
      fig.innerHTML = s;
      // Shamlar sig‘masa yopilish chizig‘i chiziladi — afsona (legend) ham shunga moslanadi.
      const lg = fig.parentElement && fig.parentElement.querySelector('.legend');
      if (lg) lg.classList.toggle('as-line', !useCandles);
      const svgEl = fig.querySelector('svg');
      const tip = fig.querySelector('.tip');
      const xh = svgEl.querySelector('.xh');
      const setIdx = (i) => {
        if (i === null || i === undefined || i < from || i > to) {
          xh.setAttribute('visibility', 'hidden');
          tip.hidden = true;
          return;
        }
        const b = bars[i];
        const x = xAt(i);
        const yy = y(b.c);
        xh.setAttribute('visibility', 'visible');
        xh.querySelector('.xh-v').setAttribute('x1', x);
        xh.querySelector('.xh-v').setAttribute('x2', x);
        const hl = xh.querySelector('.xh-h');
        hl.setAttribute('y1', yy);
        hl.setAttribute('y2', yy);
        xh.querySelector('.xh-tag').setAttribute('y', yy - 9);
        const tv = xh.querySelector('.xh-val');
        tv.setAttribute('y', yy + 4);
        tv.textContent = U.fmtNum(b.c);
        const prev = i > 0 ? bars[i - 1].c : NaN;
        const rows = [
          [U.fmtDateHuman(b.t), ''],
          ['Ochilish', U.fmtNum(b.o)],
          ['Yuqori', U.fmtNum(b.h)],
          ['Past', U.fmtNum(b.l)],
          ['Yopilish', `${U.fmtNum(b.c)} (${U.fmtPct(b.c / prev - 1, 2, true)})`],
        ];
        if (b.v > 0) rows.push(['Hajm', U.fmtCompact(b.v)]);
        if (show.sma50 && U.isNum(ind.sma50[i])) rows.push(['SMA50', U.fmtNum(ind.sma50[i])]);
        if (show.sma200 && U.isNum(ind.sma200[i])) rows.push(['SMA200', U.fmtNum(ind.sma200[i])]);
        tip.innerHTML = '';
        for (const [k, v] of rows) {
          const d = document.createElement('div');
          if (!v) {
            d.className = 'tip-h';
            d.textContent = k;
          } else {
            const a = document.createElement('span');
            a.textContent = k;
            const bb = document.createElement('b');
            bb.textContent = v;
            d.append(a, bb);
          }
          tip.appendChild(d);
        }
        tip.hidden = false;
        const tw = tip.offsetWidth;
        const left = x + 14 + tw > W - m.r ? x - 14 - tw : x + 14;
        tip.style.left = Math.max(4, left) + 'px';
        tip.style.top = m.t + 4 + 'px';
      };
      interact(fig, svgEl, Object.assign({}, o, { from, to }), (px) => U.clamp(Math.floor((px - m.l) / bw) + from, from, to), setIdx);
    });
  };

  /* ======================= RSI va MACD panellari ======================= */
  C.osc = (fig, o) => {
    const { ind, kind } = o;
    C.mount(fig, (W, H) => {
      const from = o.from;
      const to = o.to;
      const narrow = W < 520;
      const m = { l: 8, r: narrow ? 50 : 62, t: 20, b: 8 };
      const pw = W - m.l - m.r;
      const ph = H - m.t - m.b;
      const bw = pw / (to - from + 1);
      const xAt = (i) => m.l + (i - from + 0.5) * bw;
      let lo;
      let hi;
      if (kind === 'rsi') {
        lo = 0;
        hi = 100;
      } else {
        let a = 0;
        for (let i = from; i <= to; i++) a = Math.max(a, Math.abs(ind.macd.line[i] || 0), Math.abs(ind.macd.signal[i] || 0), Math.abs(ind.macd.hist[i] || 0));
        lo = -(a || 1) * 1.1;
        hi = (a || 1) * 1.1;
      }
      const y = (v) => m.t + ((hi - v) / (hi - lo)) * ph;
      let s = `<svg xmlns="${NS}" width="${W}" height="${H}" role="img" aria-label="${kind === 'rsi' ? 'RSI(14) paneli' : 'MACD (12, 26, 9) paneli'}">`;
      const title = kind === 'rsi' ? 'RSI(14)' : 'MACD (12, 26, 9)';
      if (kind === 'rsi') {
        for (const v of [30, 50, 70]) s += `<line class="${v === 50 ? 'grid' : 'thr'}" x1="${m.l}" x2="${m.l + pw}" y1="${y(v)}" y2="${y(v)}"/>` + txt(m.l + pw + 6, y(v) + 4, String(v), 'axis');
        const pts = [];
        for (let i = from; i <= to; i++) pts.push(U.isNum(ind.rsi14[i]) ? [xAt(i), y(ind.rsi14[i])] : null);
        s += `<path class="ln-osc" d="${pathFrom(pts)}"/>`;
      } else {
        s += `<line class="grid" x1="${m.l}" x2="${m.l + pw}" y1="${y(0)}" y2="${y(0)}"/>` + txt(m.l + pw + 6, y(0) + 4, '0', 'axis');
        const hw = Math.max(1, Math.min(24, bw * 0.7));
        let up = '';
        let dn = '';
        for (let i = from; i <= to; i++) {
          const h = ind.macd.hist[i];
          if (!U.isNum(h)) continue;
          const y0 = y(0);
          const y1 = y(h);
          const r = `M${(xAt(i) - hw / 2).toFixed(1)} ${Math.min(y0, y1).toFixed(1)}h${hw.toFixed(1)}v${Math.max(0.5, Math.abs(y1 - y0)).toFixed(1)}h${(-hw).toFixed(1)}Z`;
          if (h >= 0) up += r;
          else dn += r;
        }
        s += `<path class="h-up" d="${up}"/><path class="h-dn" d="${dn}"/>`;
        const l1 = [];
        const l2 = [];
        for (let i = from; i <= to; i++) {
          l1.push(U.isNum(ind.macd.line[i]) ? [xAt(i), y(ind.macd.line[i])] : null);
          l2.push(U.isNum(ind.macd.signal[i]) ? [xAt(i), y(ind.macd.signal[i])] : null);
        }
        s += `<path class="ln-osc" d="${pathFrom(l1)}"/><path class="ln-sig" d="${pathFrom(l2)}"/>`;
      }
      s += txt(m.l + 2, 14, title, 'ptitle') + `<text class="pval" x="${m.l + pw}" y="14" text-anchor="end"></text>`;
      s += `<g class="xh" visibility="hidden"><line class="xh-v" y1="${m.t}" y2="${m.t + ph}"/></g><rect class="ov" x="${m.l}" y="${m.t}" width="${pw}" height="${ph}"/></svg>`;
      fig.innerHTML = s;
      const svgEl = fig.querySelector('svg');
      const xh = svgEl.querySelector('.xh');
      const pv = svgEl.querySelector('.pval');
      const setIdx = (i) => {
        if (i === null || i === undefined || i < from || i > to) {
          xh.setAttribute('visibility', 'hidden');
          pv.textContent = '';
          return;
        }
        xh.setAttribute('visibility', 'visible');
        const l = xh.querySelector('.xh-v');
        l.setAttribute('x1', xAt(i));
        l.setAttribute('x2', xAt(i));
        pv.textContent = kind === 'rsi' ? `${U.fmtDate(o.bars[i].t)} · RSI ${U.fmtNum(ind.rsi14[i], 1)}` : `${U.fmtDate(o.bars[i].t)} · MACD ${U.fmtNum(ind.macd.line[i], 3)} · signal ${U.fmtNum(ind.macd.signal[i], 3)}`;
      };
      interact(fig, svgEl, o, (px) => U.clamp(Math.floor((px - m.l) / bw) + from, from, to), setIdx);
    });
  };

  /* ======================= Risk: ssenariylar “fan” grafigi ======================= */
  C.fan = (fig, o) => {
    const { bars, scen } = o;
    C.mount(fig, (W, H) => {
      const narrow = W < 520;
      // “Bugun” yorlig‘i chap chetdan chiqib ketmasin: tor ekranda qisqa matn, kerak bo‘lsa chapga tekislanadi.
      const todayLbl = (x, full) => {
        const t0 = narrow ? 'Bugun' : full;
        return x - 4 - t0.length * 6.6 < 2 ? txt(2, H - 6, t0, 'axis', 'start') : txt(x - 4, H - 6, t0, 'axis', 'end');
      };
      const hist = Math.min(bars.length, narrow ? 40 : 60);
      const h = scen.h;
      const m = { l: 8, r: narrow ? 118 : 150, t: 14, b: 24 };
      const pw = W - m.l - m.r;
      const ph = H - m.t - m.b;
      const N = hist + h;
      const xAt = (k) => m.l + (k / (N - 1)) * pw;
      const last = scen.last;
      const q = scen.qs;
      const med = Math.log(1 + q.p50);
      const at = (key, k) => last * Math.exp(med * (k / h) + (Math.log(1 + q[key]) - med) * Math.sqrt(k / h));
      const hb = bars.slice(-hist);
      let lo = Math.min(...hb.map((b) => b.c), at('p05', h));
      let hi = Math.max(...hb.map((b) => b.c), at('p95', h));
      const pad = (hi - lo) * 0.06;
      lo -= pad;
      hi += pad;
      const y = (v) => m.t + ((hi - v) / (hi - lo)) * ph;
      const ticks = C.niceTicks(lo, hi, narrow ? 4 : 5);
      const dec = decFor(ticks[1] - ticks[0] || 1);
      let s = `<svg xmlns="${NS}" width="${W}" height="${H}" role="img" aria-label="Ssenariylar diapazoni grafigi">` + watermark(W, H, o.simulated);
      for (const tv of ticks) s += `<line class="grid" x1="${m.l}" x2="${m.l + pw}" y1="${y(tv)}" y2="${y(tv)}"/>` + txt(m.l + 2, y(tv) - 4, U.fmtNum(tv, dec), 'axis');
      const band = (a, b, cls) => {
        const top = [];
        const bot = [];
        for (let k = 0; k <= h; k++) {
          top.push([xAt(hist - 1 + k), y(at(b, k))]);
          bot.push([xAt(hist - 1 + k), y(at(a, k))]);
        }
        return `<path class="${cls}" d="${pathFrom(top)}L${bot.reverse().map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}Z"/>`;
      };
      s += band('p05', 'p95', 'fan1') + band('p20', 'p80', 'fan2');
      const medPts = [];
      for (let k = 0; k <= h; k++) medPts.push([xAt(hist - 1 + k), y(at('p50', k))]);
      s += `<path class="fan-med" d="${pathFrom(medPts)}"/>`;
      s += `<path class="ln-price" d="${pathFrom(hb.map((b, i) => [xAt(i), y(b.c)]))}"/>`;
      s += `<line class="thr" x1="${xAt(hist - 1)}" x2="${xAt(hist - 1)}" y1="${m.t}" y2="${m.t + ph}"/>` + todayLbl(xAt(hist - 1), `Bugun (${U.fmtDate(U.last(bars).t)})`) + txt(m.l + pw, H - 6, `+${h} savdo kuni`, 'axis', 'end');
      const lbl = [
        ['p95', '95-persentil'],
        ['p80', 'Bull (p80)'],
        ['p50', 'Base (p50)'],
        ['p20', 'Bear (p20)'],
        ['p05', 'Stress (p05)'],
      ].map(([k, nme]) => ({ y: y(at(k, h)), t: `${nme} ${U.fmtNum(at(k, h), dec + 1 > 2 ? 2 : dec + 1)}` }));
      let lastY = -1e9;
      for (const l of lbl) {
        const yy = Math.max(l.y + 4, lastY + 15);
        s += txt(m.l + pw + 8, yy, l.t, 'lbl');
        lastY = yy;
      }
      s += '</svg>';
      fig.innerHTML = s;
    });
  };

  /* ======================= Kunlik daromadlar gistogrammasi + VaR ======================= */
  C.hist = (fig, o) => {
    const rets = o.rets.filter(U.isNum);
    C.mount(fig, (W, H) => {
      const narrow = W < 520;
      const m = { l: 8, r: 8, t: 30, b: 26 };
      const pw = W - m.l - m.r;
      const ph = H - m.t - m.b;
      const sd = U.std(rets);
      const mu = U.mean(rets);
      const lo = Math.max(Math.min(...rets), mu - 5 * sd);
      const hi = Math.min(Math.max(...rets), mu + 5 * sd);
      const nb = narrow ? 22 : 34;
      const w = (hi - lo) / nb;
      const cnt = new Array(nb).fill(0);
      for (const r of rets) cnt[U.clamp(Math.floor((r - lo) / w), 0, nb - 1)]++;
      const maxC = Math.max(...cnt);
      const x = (v) => m.l + ((v - lo) / (hi - lo)) * pw;
      const bwp = pw / nb;
      let s = `<svg xmlns="${NS}" width="${W}" height="${H}" role="img" aria-label="Kunlik daromadlar taqsimoti">` + watermark(W, H, o.simulated);
      s += `<line class="grid" x1="${m.l}" x2="${m.l + pw}" y1="${m.t + ph}" y2="${m.t + ph}"/>`;
      let tail = '';
      let body = '';
      for (let i = 0; i < nb; i++) {
        if (!cnt[i]) continue;
        const hgt = (cnt[i] / maxC) * ph;
        const r = `M${(m.l + i * bwp + 1).toFixed(1)} ${(m.t + ph).toFixed(1)}v${(-hgt).toFixed(1)}h${Math.max(1, bwp - 2).toFixed(1)}v${hgt.toFixed(1)}Z`;
        if (lo + (i + 1) * w <= o.var95 + 1e-12) tail += r;
        else body += r;
      }
      s += `<path class="hb" d="${body}"/><path class="hb-tail" d="${tail}"/>`;
      const step = C.niceTicks(lo, hi, narrow ? 4 : 7);
      for (const tv of step) s += txt(x(tv), H - 8, U.fmtPct(tv, Math.abs(step[1] - step[0]) < 0.01 ? 1 : 0), 'axis', 'middle');
      const vl = (v, label, yy) => (U.isNum(v) && v >= lo && v <= hi ? `<line class="thr thr-risk" x1="${x(v)}" x2="${x(v)}" y1="${m.t - 4}" y2="${m.t + ph}"/>` + txt(x(v) + 4, yy, label, 'lbl') : '');
      s += vl(o.var95, `VaR 95%: ${U.fmtPct(o.var95, 1)}`, m.t + 8) + vl(o.var99, `VaR 99%: ${U.fmtPct(o.var99, 1)}`, m.t - 10);
      s += '</svg>';
      fig.innerHTML = s;
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);

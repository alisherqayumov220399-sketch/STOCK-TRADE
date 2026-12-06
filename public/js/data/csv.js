/* CSV import: OHLCV (uzun format) va portfel uchun keng format (sana + har bir ticker yopilishi). */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const C = (AIO.csv = {});

  const ALIASES = {
    date: ['date', 'sana', 'дата', 'time', 'timestamp', 'datetime', 'day', 'kun'],
    open: ['open', 'o', 'ochilish', 'открытие', 'opening'],
    high: ['high', 'h', 'yuqori', 'max', 'максимум', 'highest'],
    low: ['low', 'l', 'past', 'min', 'минимум', 'lowest'],
    close: ['close', 'c', 'yopilish', 'закрытие', 'last', 'price', 'narx'],
    adj: ['adj close', 'adj_close', 'adjclose', 'adjusted close'],
    volume: ['volume', 'v', 'vol', 'hajm', 'объем', 'объём'],
  };

  C.detectDelimiter = (line) => {
    const counts = { ',': 0, ';': 0, '\t': 0 };
    let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (!q && ch in counts) counts[ch]++;
    }
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  };

  C.splitLine = (line, d) => {
    const out = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (q && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = !q;
      } else if (ch === d && !q) {
        out.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };

  C.parseNumber = (s, decimalComma) => {
    if (s === undefined || s === null) return NaN;
    let t = String(s).trim().replace(/[\s  ']/g, '');
    if (!t || t === '-' || /^n\/?a$/i.test(t) || t === 'null') return NaN;
    if (decimalComma) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
    const mult = /k$/i.test(t) ? 1e3 : /m$/i.test(t) ? 1e6 : /b$/i.test(t) ? 1e9 : 1;
    t = t.replace(/[kmb]$/i, '');
    const v = parseFloat(t);
    return Number.isFinite(v) ? v * mult : NaN;
  };

  /** Sana: YYYY-MM-DD, YYYYMMDD, DD.MM.YYYY, MM/DD/YYYY (yoki DD/MM/YYYY), unix s/ms. */
  C.parseDate = (s, hint) => {
    const t = String(s || '').trim().replace(/^"|"$/g, '');
    let m;
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t))) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
    if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(t))) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
    if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(t))) return Date.UTC(+m[3], +m[2] - 1, +m[1]);
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t))) {
      const a = +m[1];
      const b = +m[2];
      const dmy = hint === 'dmy' || a > 12;
      return dmy ? Date.UTC(+m[3], b - 1, a) : Date.UTC(+m[3], a - 1, b);
    }
    if (/^\d{10}$/.test(t)) {
      const d = new Date(+t * 1000);
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    }
    if (/^\d{13}$/.test(t)) {
      const d = new Date(+t);
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    }
    return NaN;
  };

  function findCol(header, keys) {
    const h = header.map((x) => x.toLowerCase().replace(/^"|"$/g, '').trim());
    for (const k of keys) {
      const i = h.indexOf(k);
      if (i >= 0) return i;
    }
    return -1;
  }

  /** OHLCV CSV. Natija: {bars, errors, warnings, meta} */
  C.parseOHLCV = (text) => {
    const errors = [];
    const warnings = [];
    const lines = String(text || '')
      .replace(/^﻿/, '')
      .split(/\r?\n/)
      .filter((l) => l.trim());
    if (lines.length < 2) return { bars: [], errors: ['CSV bo‘sh yoki faqat sarlavhadan iborat.'], warnings, meta: {} };
    const d = C.detectDelimiter(lines[0]);
    const decimalComma = d !== ',' && /\d,\d/.test(lines.slice(1, 6).join(' '));
    const header = C.splitLine(lines[0], d);
    const col = {};
    for (const k of Object.keys(ALIASES)) col[k] = findCol(header, ALIASES[k]);
    if (col.date < 0) errors.push('“date/sana” ustuni topilmadi.');
    if (col.close < 0 && col.adj < 0) errors.push('“close/yopilish” ustuni topilmadi.');
    if (errors.length) return { bars: [], errors, warnings, meta: { header } };
    if (col.close < 0 && col.adj >= 0) {
      col.close = col.adj;
      warnings.push('Faqat “Adj Close” topildi — u yopilish sifatida ishlatildi.');
    } else if (col.adj >= 0) warnings.push('“Adj Close” ustuni bor, lekin OHLC izchilligi uchun “Close” ishlatildi; split/dividendlarni tekshiring.');
    if (col.open < 0 || col.high < 0 || col.low < 0) warnings.push('Open/High/Low ustunlaridan biri yo‘q — yo‘q qiymatlar yopilish narxi bilan to‘ldirildi; ATR va shamlar aniqligi pasayadi.');
    if (col.volume < 0) warnings.push('Hajm (volume) ustuni yo‘q — hajm tasdig‘i talab qiladigan signallar baholanmaydi.');
    const sample = lines.slice(1, 40).map((l) => C.splitLine(l, d)[col.date]);
    const dmy = sample.some((s) => /^(\d{1,2})\/(\d{1,2})\//.test(s) && +s.split('/')[0] > 12) ? 'dmy' : 'mdy';
    const bars = [];
    let bad = 0;
    for (let i = 1; i < lines.length; i++) {
      const f = C.splitLine(lines[i], d);
      const t = C.parseDate(f[col.date], dmy);
      const c = C.parseNumber(f[col.close], decimalComma);
      if (!U.isNum(t) || !U.isNum(c)) {
        bad++;
        continue;
      }
      const o = col.open >= 0 ? C.parseNumber(f[col.open], decimalComma) : c;
      const h = col.high >= 0 ? C.parseNumber(f[col.high], decimalComma) : Math.max(o, c);
      const l = col.low >= 0 ? C.parseNumber(f[col.low], decimalComma) : Math.min(o, c);
      const v = col.volume >= 0 ? C.parseNumber(f[col.volume], decimalComma) : 0;
      bars.push({ t, o: U.isNum(o) ? o : c, h: U.isNum(h) ? h : c, l: U.isNum(l) ? l : c, c, v: U.isNum(v) ? v : 0 });
    }
    if (bad) warnings.push(`${bad} ta qator o‘qilmadi (sana yoki yopilish noto‘g‘ri) va tashlab ketildi.`);
    const sortedBefore = bars.every((b, i) => i === 0 || bars[i - 1].t <= b.t);
    bars.sort((a, b) => a.t - b.t);
    const dedup = [];
    let dups = 0;
    for (const b of bars) {
      if (dedup.length && dedup[dedup.length - 1].t === b.t) {
        dups++;
        dedup[dedup.length - 1] = b;
      } else dedup.push(b);
    }
    if (dups) warnings.push(`${dups} ta takroriy sana topildi — oxirgi qiymat qoldirildi.`);
    if (!dedup.length) errors.push('Birorta ham yaroqli qator topilmadi.');
    return {
      bars: dedup,
      errors,
      warnings,
      meta: { delimiter: d === '\t' ? 'TAB' : d, decimalComma, rows: lines.length - 1, header, wasSorted: sortedBefore, duplicates: dups, skipped: bad, dateOrder: dmy },
    };
  };

  /** Keng format: date,TICKER1,TICKER2,... (yopilish narxlari). */
  C.parseWide = (text) => {
    const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 3) return { series: {}, errors: ['Kamida sarlavha va 2 qator kerak.'] };
    const d = C.detectDelimiter(lines[0]);
    const decimalComma = d !== ',' && /\d,\d/.test(lines.slice(1, 6).join(' '));
    const header = C.splitLine(lines[0], d);
    const series = {};
    for (let j = 1; j < header.length; j++) series[header[j].toUpperCase()] = [];
    for (let i = 1; i < lines.length; i++) {
      const f = C.splitLine(lines[i], d);
      const t = C.parseDate(f[0]);
      if (!U.isNum(t)) continue;
      for (let j = 1; j < header.length; j++) {
        const c = C.parseNumber(f[j], decimalComma);
        if (U.isNum(c) && c > 0) series[header[j].toUpperCase()].push({ t, o: c, h: c, l: c, c, v: 0 });
      }
    }
    for (const k of Object.keys(series)) series[k].sort((a, b) => a.t - b.t);
    return { series, errors: [] };
  };

  /** Namuna CSV (foydalanuvchiga format ko‘rsatish uchun; qiymatlar shartli). */
  C.TEMPLATE = 'date,open,high,low,close,volume\n2026-01-05,100.00,101.20,99.40,100.80,1250000\n2026-01-06,100.80,102.10,100.10,101.90,1310000';
})(typeof window !== 'undefined' ? window : globalThis);

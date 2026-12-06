/* AI Stock Market Analysts Office — umumiy yordamchi funksiyalar.
 * Brauzerda oddiy <script> sifatida, Node testlarida esa import orqali ishlaydi. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = (AIO.util = {});

  U.DAY = 86400000;

  U.isNum = (x) => typeof x === 'number' && Number.isFinite(x);
  U.clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  U.last = (arr, k = 1) => (arr && arr.length >= k ? arr[arr.length - k] : undefined);
  U.sum = (a) => a.reduce((s, x) => s + x, 0);
  U.mean = (a) => (a.length ? U.sum(a) / a.length : NaN);
  U.std = (a) => {
    if (a.length < 2) return NaN;
    const m = U.mean(a);
    return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1));
  };
  U.sorted = (a) => a.slice().sort((x, y) => x - y);
  /** Chiziqli interpolatsiya bilan kvantil; `s` saralangan massiv. */
  U.quantile = (s, q) => {
    if (!s.length) return NaN;
    const pos = (s.length - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return s[lo] + (s[hi] - s[lo]) * (pos - lo);
  };
  U.median = (a) => U.quantile(U.sorted(a), 0.5);
  U.compact = (a) => a.filter((x) => U.isNum(x));

  /** HTML ichiga qo‘yiladigan har qanday tashqi matn uchun. */
  U.esc = (s) =>
    String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /* ---------- Deterministik tasodifiy sonlar (simulyatsiya uchun) ---------- */
  U.hashStr = (str) => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  };
  U.rng = (seed) => {
    let a = seed >>> 0 || 0x9e3779b9;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  U.gauss = (rand) => {
    let u = 0;
    let v = 0;
    while (u === 0) u = rand();
    while (v === 0) v = rand();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  };
  U.pick = (rand, arr) => arr[Math.floor(rand() * arr.length) % arr.length];

  /* ---------- Sanalar ----------
   * Narx barlari sanasi UTC yarim tunidagi millisekund sifatida saqlanadi.
   * "Bugun" — foydalanuvchining mahalliy kalendar sanasi (toISOString emas). */
  U.todayUTC = (now = new Date()) => Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  U.dateKey = (ms) => {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
  };
  U.parseDateKey = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  };
  U.isWeekend = (ms) => {
    const d = new Date(ms).getUTCDay();
    return d === 0 || d === 6;
  };
  U.addBusinessDays = (ms, n) => {
    let t = ms;
    const step = n >= 0 ? 1 : -1;
    let left = Math.abs(n);
    while (left > 0) {
      t += step * U.DAY;
      if (!U.isWeekend(t)) left--;
    }
    return t;
  };
  /** a dan b gacha (a < b) oradagi ish kunlari soni (dam olish kunlari hisobga olinmaydi). */
  U.businessDaysBetween = (a, b) => {
    if (!(b > a)) return 0;
    let n = 0;
    for (let t = a + U.DAY; t <= b; t += U.DAY) if (!U.isWeekend(t)) n++;
    return n;
  };
  /** Oxirgi yopilgan savdo kuni: bugundan oldingi ish kuni. */
  U.lastCompletedSession = (now = new Date()) => U.addBusinessDays(U.todayUTC(now), -1);

  const MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
  U.MONTHS = MONTHS;
  U.fmtDate = (ms) => (U.isNum(ms) ? U.dateKey(ms) : '—');
  U.fmtDateHuman = (ms) => {
    if (!U.isNum(ms)) return '—';
    const d = new Date(ms);
    return `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}, ${d.getUTCFullYear()}`;
  };
  /** Mahalliy vaqt (audit va "as of" belgilari uchun). */
  U.fmtDateTime = (ms) => {
    if (!U.isNum(ms)) return '—';
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  U.fmtTime = (ms) => {
    const d = new Date(ms);
    const p = (n, k = 2) => String(n).padStart(k, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
  };
  U.tzLabel = () => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'mahalliy vaqt';
    } catch (e) {
      return 'mahalliy vaqt';
    }
  };

  /* ---------- Raqamlar (o‘zbek formati: 1 234,56) ---------- */
  const nfCache = {};
  const nf = (d) => {
    const key = 'n' + d;
    if (!nfCache[key]) {
      try {
        nfCache[key] = new Intl.NumberFormat('uz-UZ', { minimumFractionDigits: d, maximumFractionDigits: d });
      } catch (e) {
        nfCache[key] = new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
      }
    }
    return nfCache[key];
  };
  U.fmtNum = (x, d = 2) => (U.isNum(x) ? nf(d).format(x).replace(/ /g, ' ') : '—');
  U.fmtInt = (x) => U.fmtNum(Math.round(x), 0);
  /** x — ulush (0.034 → "3,4%"). */
  U.fmtPct = (x, d = 1, signed = false) => {
    if (!U.isNum(x)) return '—';
    const s = U.fmtNum(x * 100, d) + '%';
    return signed && x > 0 ? '+' + s : s.replace('-', '−');
  };
  U.fmtSigned = (x, d = 2) => (U.isNum(x) ? (x > 0 ? '+' : x < 0 ? '−' : '') + U.fmtNum(Math.abs(x), d) : '—');
  U.fmtCompact = (x, d = 1) => {
    if (!U.isNum(x)) return '—';
    const a = Math.abs(x);
    const sign = x < 0 ? '−' : '';
    if (a >= 1e12) return sign + U.fmtNum(a / 1e12, d) + ' trln';
    if (a >= 1e9) return sign + U.fmtNum(a / 1e9, d) + ' mlrd';
    if (a >= 1e6) return sign + U.fmtNum(a / 1e6, d) + ' mln';
    if (a >= 1e4) return sign + U.fmtNum(a / 1e3, d) + ' ming';
    return sign + U.fmtNum(a, a >= 100 ? 0 : 2);
  };
  U.fmtMoney = (x, cur, d = 2) => (U.isNum(x) ? `${U.fmtNum(x, d)} ${cur || ''}`.trim() : '—');

  U.uid = (p = 'id') => `${p}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  U.clone = (o) => JSON.parse(JSON.stringify(o));

  /** "Ishonch" sonini (0..1) so‘zga aylantirish. */
  U.confLabel = (c) => (!U.isNum(c) ? 'Baho yo‘q' : c >= 0.65 ? 'Yuqori' : c >= 0.4 ? 'O‘rta' : 'Past');
  U.stanceLabel = (s) => (s === 1 ? 'Ijobiy' : s === -1 ? 'Salbiy' : s === 0 ? 'Neytral' : 'Baho yo‘q');

  /** Xavfsiz localStorage. */
  U.store = {
    get(key, fallback) {
      try {
        const v = root.localStorage && root.localStorage.getItem(key);
        return v ? JSON.parse(v) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        if (root.localStorage) root.localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        return false;
      }
    },
    remove(key) {
      try {
        if (root.localStorage) root.localStorage.removeItem(key);
      } catch (e) {
        /* ignore */
      }
    },
  };

  U.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  U.debounce = (fn, ms) => {
    let t;
    return (...a) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...a), ms);
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);

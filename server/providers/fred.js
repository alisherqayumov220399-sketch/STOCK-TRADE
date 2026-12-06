// FRED (St. Louis Fed) — AQSh makro ko‘rsatkichlari.
// Hujjat: https://fred.stlouisfed.org/docs/api/fred/series_observations.html
// Diqqat: bu AQSh ma’lumoti. Boshqa bozorlardagi aksiyalar uchun mahalliy makro manba kerak.
import { getJSON, num, HttpError, isDateKey } from '../lib/util.js';

export const id = 'fred';
export const label = 'FRED (St. Louis Fed)';
const BASE = 'https://api.stlouisfed.org/fred/series/observations';

// Seriya → nechta oxirgi kuzatuv kerak.
export const SERIES = { FEDFUNDS: 6, CPIAUCSL: 15, UNRATE: 6, DGS10: 10, DGS2: 10 };

/** Kuzatuvlar: sana bo‘yicha kamayish tartibida, bo‘sh (".") qiymatlarsiz. */
export function normalizeObservations(j) {
  const obs = j && Array.isArray(j.observations) ? j.observations : null;
  if (!obs) throw new HttpError(502, 'upstream_bad_json', 'FRED: kutilmagan javob.');
  return obs
    .map((o) => ({ date: o.date, value: num(o.value) }))
    .filter((o) => isDateKey(o.date) && o.value !== null)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

const r2 = (x) => (x === null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);

/** Seriyalardan makro obyekt: foizlar foizda (4.5 = 4.5%). Oldingi qiymatlar: stavka va ishsizlik — 3 oy oldin, CPI — oldingi oy. */
export function buildMacro(s) {
  const at = (arr, i) => (arr && arr[i] ? arr[i].value : null);
  const yoy = (arr, i) => (arr && arr[i] && arr[i + 12] && arr[i + 12].value ? (arr[i].value / arr[i + 12].value - 1) * 100 : null);
  const data = {
    policyRate: at(s.FEDFUNDS, 0),
    policyRatePrev: at(s.FEDFUNDS, 3),
    cpiYoY: r2(yoy(s.CPIAUCSL, 0)),
    cpiYoYPrev: r2(yoy(s.CPIAUCSL, 1)),
    unemployment: at(s.UNRATE, 0),
    unemploymentPrev: at(s.UNRATE, 3),
    y10: at(s.DGS10, 0),
    y2: at(s.DGS2, 0),
    pmi: null,
    region: 'AQSh',
    dates: {},
  };
  for (const k of Object.keys(SERIES)) if (s[k] && s[k][0]) data.dates[k] = s[k][0].date;
  // Ehtiyotkorlik bilan: asosiy oylik seriyalarning eng eski “oxirgi” sanasi.
  const core = ['FEDFUNDS', 'CPIAUCSL', 'UNRATE'].map((k) => data.dates[k]).filter(Boolean).sort();
  const asOf = core[0] || Object.values(data.dates).sort()[0] || null;
  const notes = ['Oldingi qiymatlar: siyosat stavkasi va ishsizlik — 3 oy oldingi, CPI — oldingi oy.', 'PMI FRED’da mavjud emas — ko‘rsatilmaydi.', 'AQSh makro ma’lumoti: boshqa mamlakat bozorlari uchun mahalliy manba kerak.'];
  return { asOf, data, notes };
}

export async function fetchMacro(key, opts = {}) {
  const ids = Object.keys(SERIES);
  const res = await Promise.allSettled(
    ids.map((sid) => {
      const u = new URL(BASE);
      u.search = new URLSearchParams({ series_id: sid, api_key: key, file_type: 'json', sort_order: 'desc', limit: String(SERIES[sid]) }).toString();
      return getJSON(u, opts);
    })
  );
  const s = {};
  const failed = [];
  res.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      try {
        s[ids[i]] = normalizeObservations(r.value);
      } catch (e) {
        failed.push(ids[i]);
      }
    } else failed.push(ids[i]);
  });
  if (!Object.keys(s).length) throw res.find((r) => r.status === 'rejected')?.reason || new HttpError(502, 'upstream_error', 'FRED: ma’lumot olinmadi.');
  const out = buildMacro(s);
  if (failed.length) out.notes.push('Olinmagan seriyalar: ' + failed.join(', '));
  return { source: `${label} — AQSh`, ...out };
}

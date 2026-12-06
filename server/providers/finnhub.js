// Finnhub — kompaniya yangiliklari va hisobotlar kalendari (katalizatorlar).
// Hujjat: https://finnhub.io/docs/api/company-news , https://finnhub.io/docs/api/earnings-calendar
// Kalit URL’da emas, X-Finnhub-Token sarlavhasida yuboriladi.
// Diqqat: normalizatorlar hujjatdagi javob shakli asosida yozilgan; real kalit bilan sinab ko‘ring.
import { getJSON, num, HttpError, clip, safeUrl, isDateKey, dateKey } from '../lib/util.js';

export const id = 'finnhub';
export const label = 'Finnhub';
const BASE = 'https://finnhub.io/api/v1';

/** Yangiliklar: sana, manba, sarlavha majburiy; sarlavha bo‘yicha takrorlar olib tashlanadi; eng yangisi birinchi. */
export function normalizeNews(arr, days, now = Date.now()) {
  if (!Array.isArray(arr)) throw new HttpError(502, 'upstream_bad_json', 'Finnhub: kutilmagan javob (yangiliklar).');
  const since = dateKey(now - days * 864e5);
  const seen = new Set();
  const out = [];
  for (const x of arr) {
    if (!x || !x.headline) continue;
    const ts = num(x.datetime);
    if (ts === null || ts <= 0) continue;
    const date = dateKey(ts * 1000);
    if (date < since) continue;
    const headline = clip(x.headline, 300);
    const k = headline.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ date, source: clip(x.source || label, 80), headline, url: safeUrl(x.url), summary: clip(x.summary || '', 600) });
  }
  out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return out.slice(0, 40);
}

/** Kelgusi hisobot sanalari → katalizatorlar (faqat bugun va undan keyin). */
export function normalizeEarnings(j, now = Date.now()) {
  const list = j && Array.isArray(j.earningsCalendar) ? j.earningsCalendar : [];
  const today = dateKey(now);
  return list
    .filter((e) => e && isDateKey(e.date) && e.date >= today)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .slice(0, 4)
    .map((e) => {
      const eps = num(e.epsEstimate);
      const qy = e.quarter && e.year ? ` (Q${e.quarter} ${e.year})` : '';
      return { date: e.date, event: `Choraklik hisobot e’loni${qy}${eps !== null ? `; EPS konsensus prognozi ${eps}` : ''}`, importance: 'yuqori', source: `${label} earnings calendar` };
    });
}

export async function fetchNews(symbol, days, key, opts = {}, now = Date.now()) {
  const headers = { 'X-Finnhub-Token': key };
  const nu = new URL(BASE + '/company-news');
  nu.search = new URLSearchParams({ symbol, from: dateKey(now - days * 864e5), to: dateKey(now) }).toString();
  const eu = new URL(BASE + '/calendar/earnings');
  eu.search = new URLSearchParams({ symbol, from: dateKey(now), to: dateKey(now + 120 * 864e5) }).toString();
  const [n, e] = await Promise.allSettled([getJSON(nu, { ...opts, headers }), getJSON(eu, { ...opts, headers })]);
  if (n.status === 'rejected') throw n.reason;
  const notes = [];
  let catalysts = [];
  if (e.status === 'fulfilled') catalysts = normalizeEarnings(e.value, now);
  else notes.push('Hisobotlar kalendari olinmadi: ' + e.reason.message);
  return { source: label, items: normalizeNews(n.value, days, now), catalysts, notes };
}

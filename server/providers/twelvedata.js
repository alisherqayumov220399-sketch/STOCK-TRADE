// Twelve Data — kunlik OHLCV narx tarixi (time_series).
// Hujjat: https://twelvedata.com/docs#time-series
// Diqqat: normalizator hujjatdagi javob shakli asosida yozilgan; real kalit bilan sinab ko‘ring.
import { getJSON, num, cleanBars, HttpError, clip } from '../lib/util.js';

export const id = 'twelvedata';
export const label = 'Twelve Data';

/** time_series javobini ilova formatiga keltirish: { bars:[{t,o,h,l,c,v}], currency, exchange }. */
export function normalizeTimeSeries(j, symbol) {
  if (!j || typeof j !== 'object') throw new HttpError(502, 'upstream_bad_json', 'Twelve Data: kutilmagan javob.');
  if (j.status === 'error') {
    const status = j.code === 429 ? 429 : j.code === 404 || j.code === 400 ? 404 : 502;
    throw new HttpError(status, status === 429 ? 'rate_limited' : status === 404 ? 'no_data' : 'upstream_error', `Twelve Data: ${clip(j.message || 'xato javob', 160)}`);
  }
  const vals = Array.isArray(j.values) ? j.values : [];
  const bars = cleanBars(
    vals.map((v) => ({ t: String(v.datetime || '').slice(0, 10), o: num(v.open), h: num(v.high), l: num(v.low), c: num(v.close), v: num(v.volume) || 0 }))
  );
  if (!bars.length) throw new HttpError(404, 'no_data', `Twelve Data: ${symbol} uchun narx tarixi topilmadi.`);
  const meta = j.meta || {};
  return { source: label, bars, name: symbol, currency: meta.currency || null, exchange: meta.exchange || null, dropped: vals.length - bars.length };
}

export async function fetchPrices(symbol, outputsize, key, opts = {}) {
  const u = new URL('https://api.twelvedata.com/time_series');
  u.search = new URLSearchParams({ symbol, interval: '1day', outputsize: String(Math.min(5000, outputsize)), apikey: key }).toString();
  const j = await getJSON(u, opts);
  return normalizeTimeSeries(j, symbol);
}

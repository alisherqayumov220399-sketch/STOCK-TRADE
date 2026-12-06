// Alpha Vantage — fundamental ko‘rsatkichlar (OVERVIEW, BALANCE_SHEET, CASH_FLOW) va zaxira narx manbasi (TIME_SERIES_DAILY).
// Hujjat: https://www.alphavantage.co/documentation/
// Bepul tarifda kunlik so‘rovlar soni juda cheklangan; server natijani keshlaydi.
// Diqqat: normalizatorlar hujjatdagi javob shakli asosida yozilgan; real kalit bilan sinab ko‘ring.
import { getJSON, num, cleanBars, HttpError, clip, isDateKey } from '../lib/util.js';

export const id = 'alphavantage';
export const label = 'Alpha Vantage';
const BASE = 'https://www.alphavantage.co/query';

/** Chegaralar haqidagi xabarlar (Note/Information) xato sifatida qaytariladi — bo‘sh ma’lumot “to‘ldirilmaydi”. */
function assertNotThrottled(j) {
  if (j && typeof j === 'object' && (j.Note || j.Information)) throw new HttpError(429, 'rate_limited', `Alpha Vantage: ${clip(j.Note || j.Information, 180)}`);
  if (j && j['Error Message']) throw new HttpError(404, 'no_data', `Alpha Vantage: ${clip(j['Error Message'], 160)}`);
}

// Faqat aniq mos keladigan sektorlar o‘zbekchaga o‘giriladi; qolganlari ko‘rsatilmaydi (taxmin qilinmaydi).
const SECTOR_MAP = {
  TECHNOLOGY: 'Texnologiya',
  'INFORMATION TECHNOLOGY': 'Texnologiya',
  FINANCE: 'Moliya',
  'FINANCIAL SERVICES': 'Moliya',
  FINANCIALS: 'Moliya',
  'LIFE SCIENCES': 'Sog‘liqni saqlash',
  HEALTHCARE: 'Sog‘liqni saqlash',
  'HEALTH CARE': 'Sog‘liqni saqlash',
  ENERGY: 'Energetika',
  UTILITIES: 'Kommunal xizmatlar',
  'REAL ESTATE': 'Ko‘chmas mulk',
};
export const mapSector = (s) => SECTOR_MAP[String(s || '').trim().toUpperCase()] || null;

export function normalizeOverview(j, symbol) {
  assertNotThrottled(j);
  if (!j || typeof j !== 'object' || !j.Symbol) throw new HttpError(404, 'no_data', `Alpha Vantage: ${symbol} uchun fundamental ma’lumot topilmadi.`);
  const rev = num(j.RevenueTTM);
  const gp = num(j.GrossProfitTTM);
  const pm = num(j.ProfitMargin);
  const notes = [];
  const data = {
    sector: mapSector(j.Sector),
    revenueTTM: rev,
    revenueGrowth: num(j.QuarterlyRevenueGrowthYOY),
    grossMargin: rev && gp !== null ? gp / rev : null,
    operatingMargin: num(j.OperatingMarginTTM),
    netIncomeTTM: rev !== null && pm !== null ? rev * pm : null,
    ebitdaTTM: num(j.EBITDA),
    sharesOut: num(j.SharesOutstanding),
    epsTTM: num(j.DilutedEPSTTM) ?? num(j.EPS),
    dividendYield: num(j.DividendYield),
  };
  if (!data.sector && j.Sector) notes.push(`Manbadagi sektor nomi: ${clip(j.Sector, 60)} (aniq mos kelmagani uchun o‘zbekchaga o‘girilmadi).`);
  if (data.revenueGrowth !== null) notes.push('Daromad o‘sishi — oxirgi chorakning o‘tgan yil shu chorakiga nisbatan o‘zgarishi.');
  if (data.netIncomeTTM !== null) notes.push('Sof foyda (TTM) = RevenueTTM × ProfitMargin (manba qiymatlaridan hisoblangan).');
  return { asOf: isDateKey(j.LatestQuarter) ? j.LatestQuarter : null, name: j.Name ? clip(j.Name, 120) : null, currency: j.Currency || null, exchange: j.Exchange || null, data, notes };
}

export function normalizeBalance(j) {
  assertNotThrottled(j);
  const q = j && Array.isArray(j.quarterlyReports) ? j.quarterlyReports[0] : null;
  if (!q) return null;
  const lt = num(q.longTermDebt);
  const st = num(q.shortTermDebt);
  const totalDebt = num(q.shortLongTermDebtTotal) ?? (lt !== null || st !== null ? (lt || 0) + (st || 0) : null);
  const cash = num(q.cashAndShortTermInvestments) ?? num(q.cashAndCashEquivalentsAtCarryingValue);
  return { asOf: isDateKey(q.fiscalDateEnding) ? q.fiscalDateEnding : null, totalDebt, cash };
}

/** Erkin pul oqimi (TTM) = oxirgi 4 chorak bo‘yicha (operatsion pul oqimi − kapital xarajatlar). 4 chorak to‘liq bo‘lmasa — null. */
export function normalizeCashFlow(j) {
  assertNotThrottled(j);
  const qs = (j && Array.isArray(j.quarterlyReports) ? j.quarterlyReports : []).slice(0, 4);
  if (qs.length < 4) return null;
  let fcf = 0;
  for (const q of qs) {
    const ocf = num(q.operatingCashflow);
    const capex = num(q.capitalExpenditures);
    if (ocf === null || capex === null) return null;
    fcf += ocf - Math.abs(capex);
  }
  return { asOf: isDateKey(qs[0].fiscalDateEnding) ? qs[0].fiscalDateEnding : null, fcfTTM: fcf };
}

export function normalizeDaily(j, symbol) {
  assertNotThrottled(j);
  const ts = j && j['Time Series (Daily)'];
  if (!ts || typeof ts !== 'object') throw new HttpError(404, 'no_data', `Alpha Vantage: ${symbol} uchun narx tarixi topilmadi.`);
  const keys = Object.keys(ts);
  const bars = cleanBars(keys.map((d) => ({ t: d, o: num(ts[d]['1. open']), h: num(ts[d]['2. high']), l: num(ts[d]['3. low']), c: num(ts[d]['4. close']), v: num(ts[d]['5. volume']) || 0 })));
  if (!bars.length) throw new HttpError(404, 'no_data', `Alpha Vantage: ${symbol} uchun narx tarixi topilmadi.`);
  return { source: label, bars, name: symbol, currency: null, exchange: null, dropped: keys.length - bars.length };
}

const q = (params, key) => {
  const u = new URL(BASE);
  u.search = new URLSearchParams({ ...params, apikey: key }).toString();
  return u;
};

export async function fetchPrices(symbol, outputsize, key, opts = {}) {
  // compact = oxirgi 100 kun; undan ko‘pi uchun full (ba’zi tariflarda premium bo‘lishi mumkin — unda xabar qaytariladi).
  const j = await getJSON(q({ function: 'TIME_SERIES_DAILY', symbol, outputsize: outputsize > 100 ? 'full' : 'compact' }, key), opts);
  const out = normalizeDaily(j, symbol);
  out.bars = out.bars.slice(-outputsize);
  return out;
}

export async function fetchFundamentals(symbol, key, opts = {}) {
  const [ov, bs, cf] = await Promise.allSettled([
    getJSON(q({ function: 'OVERVIEW', symbol }, key), opts),
    getJSON(q({ function: 'BALANCE_SHEET', symbol }, key), opts),
    getJSON(q({ function: 'CASH_FLOW', symbol }, key), opts),
  ]);
  if (ov.status === 'rejected') throw ov.reason;
  const o = normalizeOverview(ov.value, symbol);
  const notes = o.notes.slice();
  const parts = ['OVERVIEW'];
  try {
    const b = bs.status === 'fulfilled' ? normalizeBalance(bs.value) : null;
    if (b) {
      o.data.totalDebt = b.totalDebt;
      o.data.cash = b.cash;
      parts.push('BALANCE_SHEET');
      if (b.asOf) notes.push(`Qarz va pul mablag‘lari: ${b.asOf} holatiga (oxirgi chorak balansi).`);
    } else notes.push('Balans ma’lumoti (qarz, pul mablag‘lari) olinmadi.');
  } catch (e) {
    notes.push('Balans ma’lumoti olinmadi: ' + e.message);
  }
  try {
    const c = cf.status === 'fulfilled' ? normalizeCashFlow(cf.value) : null;
    if (c) {
      o.data.fcfTTM = c.fcfTTM;
      parts.push('CASH_FLOW');
    } else notes.push('Erkin pul oqimi hisoblanmadi (4 chorak pul oqimi ma’lumoti to‘liq emas).');
  } catch (e) {
    notes.push('Pul oqimi ma’lumoti olinmadi: ' + e.message);
  }
  return { source: `${label} (${parts.join(', ')})`, asOf: o.asOf, name: o.name, data: o.data, notes };
}

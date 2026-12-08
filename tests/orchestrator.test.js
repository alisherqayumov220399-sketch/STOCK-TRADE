// 10 agentli tahlil oqimi: tartib, ishonch chegarasi, yetishmayotgan ma’lumot, hisobot va “halollik” tekshiruvi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadClient, simRun, syntheticBars, SETTINGS } from './helpers/client.js';

const AIO = loadClient();
const A = AIO.agents;
const STATUSES = new Set(['done', 'needs_data', 'error', 'idle', 'running']);

/** Matnda kafolat, “100% aniq” yoki qat’iy savdo buyrug‘i bo‘lmasligi kerak. */
export function honestyProblems(text) {
  const out = [];
  if (/100\s*%\s*(aniq|kafolat|ishonch)/i.test(text)) out.push('“100% aniq/kafolat” iborasi');
  const m = text.match(/(^|[^\p{L}])(sotib oling|soting|sotib olish kerak|sotish kerak|buy now|sell now|strong buy|strong sell)(?![\p{L}])/iu);
  if (m) out.push('savdo buyrug‘i: ' + m[2]);
  for (const s of text.split(/(?<=[.!?\n])/)) if (/kafolat/i.test(s) && !/(emas|maydi|yo‘q|yo'q|\bmas\b|bermaydi)/i.test(s)) out.push('inkorsiz “kafolat”: ' + s.trim().slice(0, 120));
  return out;
}

const allText = (run) => {
  const parts = [];
  for (const id of A.list) {
    const r = run.res[id];
    if (!r) continue;
    parts.push(r.headline, r.summary, ...(r.evidence || []), ...(r.uncertainties || []), ...(r.findings || []).map((f) => `${f.label}: ${f.value}. ${f.note || ''}`));
  }
  return parts.filter(Boolean).join('\n');
};

for (const scenario of ['full', 'stale', 'missing', 'conflict']) {
  test(`Oqim (${scenario}): 10 agent, Data Validator birinchi, ishonch chegaradan oshmaydi`, async () => {
    const run = await simRun(AIO, { scenario });
    assert.equal(A.list.length, 10);
    for (const id of A.list) assert.ok(run.res[id] && STATUSES.has(run.res[id].status), id);
    assert.equal(run.res.lead.status, 'done');
    // Tartib: validator yozuvi boshqa agentlarnikidan oldin
    const firstIdx = (id) => run.audit.findIndex((e) => e.agent === id);
    const v = firstIdx('validator');
    assert.ok(v >= 0);
    for (const id of A.list) if (id !== 'validator' && firstIdx(id) >= 0) assert.ok(firstIdx(id) > v, `${id} validatordan keyin boshlanishi kerak`);
    // Ishonch: validator chegarasidan yuqori emas
    const cap = run.res.validator.data.cap;
    for (const id of A.list) {
      const c = run.res[id].confidence;
      if (Number.isFinite(c)) assert.ok(c <= cap + 1e-9, `${id}: ${c} > ${cap}`);
    }
    // Har bir tugagan agentda manba va sana bor
    for (const id of A.list) {
      const r = run.res[id];
      if (r.status !== 'done') continue;
      assert.ok(Array.isArray(r.sources) && r.sources.length > 0, `${id}: manba ko‘rsatilmagan`);
    }
    assert.deepEqual(honestyProblems(allText(run)), []);
  });
}

test('Ma’lumot yetishmasa — “Ma’lumot kerak” va aniq so‘rov (o‘ylab topilmaydi)', async () => {
  const run = await simRun(AIO, { scenario: 'missing' });
  for (const id of ['fundamental', 'news']) {
    const r = run.res[id];
    assert.equal(r.status, 'needs_data', id);
    assert.equal(r.stance, null, id + ': ma’lumotsiz yo‘nalish berilmaydi');
    assert.ok(r.requests.length > 0, id + ': nima kerakligi so‘ralishi kerak');
  }
});

test('Kelishmovchiliklar yashirilmaydi: qarama-qarshi agentlar juftlari ro‘yxatda', async () => {
  const run = await simRun(AIO, { scenario: 'conflict' });
  const le = run.res.lead.data;
  const pos = le.voters.filter((x) => x.stance === 1).length;
  const neg = le.voters.filter((x) => x.stance === -1).length;
  assert.equal(le.disagreements.filter((d) => d.a !== 'redteam').length, pos * neg);
});

test('Hisobot: 10 bo‘lim, SIMULYATSIYA belgisi, ogohlantirish va halollik', async () => {
  const run = await simRun(AIO);
  const rep = AIO.report.build(run);
  assert.equal(rep.sections.length, 10);
  const md = AIO.report.toMarkdown(rep);
  assert.match(md, /SIMULYATSIYA/);
  assert.match(md, /buyurtma yubormaydi/);
  assert.match(md, /Narx holati: \d{4}-\d{2}-\d{2}/);
  assert.deepEqual(honestyProblems(md), []);
  const html = AIO.report.toHTML(rep);
  assert.ok(!/<script/i.test(html));
});

test('Real (CSV) ma’lumot: SIMULYATSIYA yo‘q, namuna chegaralar ishlatilmaydi, kapital so‘raladi', async () => {
  const bars = syntheticBars(320, { start: Date.UTC(2025, 9, 1) });
  const csv = 'date,open,high,low,close,volume\n' + bars.map((b) => [new Date(b.t).toISOString().slice(0, 10), b.o.toFixed(2), b.h.toFixed(2), b.l.toFixed(2), b.c.toFixed(2), b.v].join(',')).join('\n');
  const req = { ticker: 'TEST', market: 'NASDAQ', period: '1y', horizon: 'medium', benchmark: '', scenario: 'full', currency: 'USD' };
  const ds = await AIO.providers.manual.load(req, { csvText: csv, sourceName: 'Sinov CSV' });
  assert.equal(ds.simulated, false);
  const run = await AIO.orch.run({ ds, req, settings: SETTINGS, limits: { sample: false, fx: 1 }, portfolio: [], portSeries: {}, providerName: 'CSV / qo‘lda kiritish' });
  assert.equal(run.res.fundamental.status, 'needs_data');
  assert.ok(run.res.risk.requests.some((q) => /Kapital/.test(q.what)), 'kapital so‘ralishi kerak');
  const md = AIO.report.toMarkdown(AIO.report.build(run));
  assert.ok(!/SIMULYATSIYA/.test(md), 'real ma’lumotda SIMULYATSIYA yozuvi bo‘lmasligi kerak');
  assert.match(md, /Sinov CSV/);
  assert.deepEqual(honestyProblems(md), []);
});

test('Halollik tekshiruvining o‘zi ishlaydi', () => {
  assert.equal(honestyProblems('Bu natija 100% aniq.').length, 1);
  assert.equal(honestyProblems('Hozir sotib oling!').length, 1);
  assert.equal(honestyProblems('Daromad kafolatlangan.').length, 1);
  assert.deepEqual(honestyProblems('Tarixiy natija kelajak kafolati emas. Stop darajasi himoyani kafolatlamaydi.'), []);
});

test('toSpeech: o‘qish qatorlari platforma chegarasida va toza', async () => {
  const AIO2 = loadClient();
  const run = await simRun(AIO2);
  const rep = AIO2.report.build(run);
  for (const mode of ['short', 'full']) {
    const L = AIO2.report.toSpeech(rep, mode);
    assert.ok(L.length >= 3 && L.length <= 100);
    assert.ok(L.every((l) => l.text.length > 0 && l.text.length <= 2000 && l.label));
    const txt = L.map((l) => l.text).join(' ');
    assert.ok(!/NaN|undefined|\[object|[|*#`]/.test(txt), mode);
    assert.match(L[0].text, /SIMULYATSIYA/, 'simulyatsiya ogohlantirishi birinchi qatorda');
    assert.match(L[L.length - 1].text, /kafolat/i, 'oxirida ogohlantirish');
  }
  assert.ok(AIO2.report.toSpeech(rep, 'short').length < AIO2.report.toSpeech(rep, 'full').length);
});

// CSV import va simulyatsiya generatori.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadClient } from './helpers/client.js';

const AIO = loadClient();
const C = AIO.csv;
const day = (s) => Date.parse(s + 'T00:00:00Z');

test('CSV: standart inglizcha sarlavhalar', () => {
  const r = C.parseOHLCV('date,open,high,low,close,volume\n2026-01-05,100,101.2,99.4,100.8,1250000\n2026-01-06,100.8,102.1,100.1,101.9,1310000');
  assert.deepEqual(r.errors, []);
  assert.equal(r.bars.length, 2);
  assert.deepEqual(r.bars[0], { t: day('2026-01-05'), o: 100, h: 101.2, l: 99.4, c: 100.8, v: 1250000 });
});

test('CSV: o‘zbekcha sarlavhalar, nuqtali vergul va o‘nlik vergul', () => {
  const r = C.parseOHLCV('sana;ochilish;yuqori;past;yopilish;hajm\n05.01.2026;100,5;101,0;99,5;100,9;1000\n06.01.2026;100,9;102,0;100,2;101,4;1200');
  assert.deepEqual(r.errors, []);
  assert.equal(r.meta.decimalComma, true);
  assert.equal(r.bars[1].t, day('2026-01-06'));
  assert.equal(r.bars[1].c, 101.4);
});

test('CSV: ruscha sarlavhalar va tartibsiz qatorlar saralanadi', () => {
  const r = C.parseOHLCV('Дата,Открытие,Максимум,Минимум,Закрытие,Объём\n2026-01-07,3,4,2,3.5,10\n2026-01-05,1,2,0.5,1.5,10\n2026-01-06,2,3,1,2.5,10');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.bars.map((b) => b.c), [1.5, 2.5, 3.5]);
  assert.equal(r.meta.wasSorted, false);
});

test('CSV: takroriy sanalar va yaroqsiz qatorlar haqida ogohlantiradi', () => {
  const r = C.parseOHLCV('date,close\n2026-01-05,10\n2026-01-05,11\nnot-a-date,12\n2026-01-06,abc\n2026-01-07,13');
  assert.equal(r.bars.length, 2);
  assert.equal(r.bars[0].c, 11, 'takrorda oxirgi qiymat qoladi');
  assert.ok(r.warnings.some((w) => /takroriy/.test(w)));
  assert.ok(r.warnings.some((w) => /o‘qilmadi/.test(w)));
  assert.ok(r.warnings.some((w) => /hajm/i.test(w)), 'volume yo‘qligi aytiladi');
});

test('CSV: majburiy ustunlar yo‘q bo‘lsa xato (ma’lumot o‘ylab topilmaydi)', () => {
  const r = C.parseOHLCV('foo,bar\n1,2\n3,4');
  assert.equal(r.bars.length, 0);
  assert.ok(r.errors.length >= 1);
});

const REQ = { ticker: 'DEMO', market: 'NASDAQ', period: '1y', horizon: 'medium', benchmark: 'BENCH', scenario: 'full' };
const NOW = new Date('2026-12-06T12:00:00Z');

test('Simulyatsiya: bir xil so‘rov → aynan bir xil ma’lumot (deterministik)', () => {
  const a = AIO.sim.generate(REQ, NOW);
  const b = AIO.sim.generate(REQ, NOW);
  assert.deepEqual(a.bars, b.bars);
  assert.deepEqual(a.fundamentals, b.fundamentals);
});

test('Simulyatsiya: boshqa ticker → boshqa qator; har doim SIMULYATSIYA deb belgilanadi', () => {
  const a = AIO.sim.generate(REQ, NOW);
  const b = AIO.sim.generate({ ...REQ, ticker: 'OTHER' }, NOW);
  assert.notDeepEqual(a.bars.map((x) => x.c), b.bars.map((x) => x.c));
  for (const ds of [a, b]) {
    assert.equal(ds.simulated, true);
    assert.ok(ds.sources.length > 0 && ds.sources.every((s) => s.kind === 'simulated'));
  }
});

test('Simulyatsiya: “eskirgan” ssenariyda oxirgi bar eskiroq, “yetishmaydi” ssenariyda manbalar yo‘q', () => {
  const full = AIO.sim.generate(REQ, NOW);
  const stale = AIO.sim.generate({ ...REQ, scenario: 'stale' }, NOW);
  assert.ok(stale.bars.at(-1).t < full.bars.at(-1).t - 5 * 864e5);
  const miss = AIO.sim.generate({ ...REQ, scenario: 'missing' }, NOW);
  assert.ok(!miss.fundamentals && !miss.macro && !(miss.news && miss.news.length));
});

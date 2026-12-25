import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as e from '../js/engine.js';

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)));
const content = read('../data/content.json');
const reference = read('./reference_values.json');
const published = Object.fromEntries(content.sets.map((s) => [s.id, s.values]));
const steps = e.firstOrderDifference();

test('the hexagrams are 64 distinct figures in valid King Wen pairs', () => {
  assert.equal(new Set(e.KING_WEN).size, 64);
  assert.deepEqual(content.hexagrams.map((x) => x.lines), e.KING_WEN);
  for (let i = 0; i < 64; i += 2) {
    const [a, b] = [e.KING_WEN[i], e.KING_WEN[i + 1]];
    assert.equal(b, e.inverse(a) === a ? e.complement(a) : e.inverse(a));
  }
});

test('derived numbers equal the published tables', () => {
  assert.deepEqual(e.dataSet(steps), published.kelley);
  assert.deepEqual(e.dataSet(steps, false), published.watkins);
  assert.deepEqual(e.dataSet(e.firstOrderDifference(e.huangTiOrder()), false), published.huangti_no_half_twist);
  const differ = published.kelley.flatMap((v, i) => (v === published.kelley_book_variant[i] ? [] : [[i, v, published.kelley_book_variant[i]]]));
  assert.deepEqual(differ, [[119, 32, 22]]);
});

test('the wave matches independently computed reference values', () => {
  const sets = { ...published, huangti: e.dataSet(e.firstOrderDifference(e.huangTiOrder())) };
  let n = 0;
  for (const { set, x, f } of reference.values) {
    assert.ok(Math.abs(e.wave(sets[set], x) - f) <= 1e-12 * Math.max(1e-300, f), `${set} at ${x}`);
    n++;
  }
  assert.equal(n, 162);
});

test('the wave matches values printed by the original software', () => {
  for (const [x, t] of [[1, 0.0000036160151], [24576, 0.046875], [9131.0625, 0.019112586975], [16384, 0.119791666667], [1e12, 5192046.655436]]) {
    const ours = e.wave(published.kelley, x) / 64 ** 3;
    assert.ok(Math.abs(ours - t) <= 2e-8 * t, `${x}: ${ours}`);
  }
});

test('multiplying the distance by 64 multiplies the wave by exactly 64', () => {
  for (const x of [0.37, 5, 77.25, 24609, 1.6e6]) assert.equal(e.wave(published.kelley, 64 * x), 64 * e.wave(published.kelley, x));
  assert.equal(e.wave(published.kelley, 0), 0);
  assert.equal(e.wave(published.kelley, -5), 0);
});

test('only orders that close have a wave', () => {
  const closes = (o) => e.closure(e.firstOrderDifference(o)).closes;
  assert.ok(closes(e.KING_WEN) && closes(e.huangTiOrder()));
  for (const o of [e.fuxiOrder(), e.mawangduiOrder(), e.jingFangOrder()]) { assert.equal(new Set(o).size, 64); assert.ok(!closes(o)); }
  const random = e.seeded(5);
  for (let i = 0; i < 50; i++) assert.deepEqual(e.dataSet(e.firstOrderDifference(e.randomClosingSequence(random))).slice(0, 2), [0, 0]);
});

test('dates', () => {
  assert.equal(e.toJD(2012, 12, 21), 2456283);
  assert.equal(e.toJD(2012, 12, 21, 6) - e.toJD(1945, 8, 6, 6), 24609);
  assert.equal(e.toJD(1582, 10, 15) - e.toJD(1582, 10, 4), 1);
  for (let n = 0; n < 2.6e6; n += 997) { const c = e.fromJD(n); assert.equal(e.toJD(c.year, c.month, c.day, c.hours), n); }
});

test('casting follows the exact odds', () => {
  const random = e.seeded(11);
  const N = 160000;
  for (const [method, odds] of [['coins', [2, 6, 6, 2]], ['yarrow', [1, 5, 7, 3]]]) {
    const n = [0, 0, 0, 0];
    for (let i = 0; i < N; i++) n[e.castLine(method, random) - 6]++;
    odds.forEach((o, i) => assert.ok(Math.abs(n[i] / N - o / 16) < 0.005, `${method} ${i + 6}`));
  }
  assert.deepEqual(e.readCast([9, 8, 7, 6, 7, 8]), { primary: '101010', relating: '001110', changing: [1, 4] });
});

test('King Wen has the features McKenna and Chan described', () => {
  assert.deepEqual(e.sequenceFeatures(e.KING_WEN), {
    noFives: true, threeToOne: true, closesAtNine: true, bigSteps: true, alternates: true, balancedFours: true, widePairs: true,
  });
});

test('the fair test compares like with like', () => {
  const events = content.events.filter((x) => x.who === 'McKenna' && x.date).map((x) => e.toJD(...x.date));
  const zero = e.toJD(2012, 12, 21, 6);
  const fixed = e.fairTest(published.kelley, events, zero, e.seeded(1), 500);
  assert.equal(fixed.events, 18);
  assert.equal(fixed.actual, 14);
  assert.equal(fixed.counts.reduce((a, b) => a + b), 500);
  const free = e.freeEndTest(published.kelley, events, zero, e.seeded(2), 100);
  assert.equal(free.events, 17);
  assert.ok(free.p > 0.5 && fixed.p < 0.05, `free ${free.p}, fixed ${fixed.p}`);
});

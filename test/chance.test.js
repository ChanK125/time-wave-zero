// The jobs behind the Chance section, and the words for very short times.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { jobs } from '../js/chance-worker.js';

globalThis.document = { createElement: () => ({ append() {}, setAttribute() {}, addEventListener() {} }) };
const { shortTime } = await import('../js/wave-view.js');
const { portion, unusual, repeats } = await import('../js/chance-view.js');

test('shuffles are tallied for McKenna’s three features and Chan’s four', () => {
  const [pairs, free] = jobs.order({ seed: 1, trials: 3000 }, () => {});
  const names = ['noFives', 'threeToOne', 'all', 'bigSteps', 'alternates', 'balancedFours', 'widePairs'];
  assert.deepEqual(Object.keys(pairs), names);
  assert.deepEqual(Object.keys(free), names);
  const random = E.seeded(1);
  const seen = Array.from({ length: 3000 }, () => E.sequenceFeatures(E.randomSequence(random, true)));
  for (const k of names.filter((n) => n !== 'all')) assert.equal(pairs[k], seen.filter((f) => f[k]).length, k);
  assert.equal(pairs.all, seen.filter((f) => f.noFives && f.threeToOne && f.closesAtNine).length);
});

test('shuffles are written in the units of the known odds', () => {
  assert.equal(portion(1 / 50000, 'threeToOne'), '0.002%');
  assert.equal(portion(1 / 400000, 'threeToOne'), 'under 0.001%');
  assert.equal(portion(0.0017, 'noFives'), '0.17%');
  assert.equal(portion(0.276, 'threeToOne'), '27.6%');
  assert.equal(portion(0, 'all'), 'none found');
  assert.equal(portion(1 / 7440, 'all'), '1 in 7,440');
});

test('5 in 100 as shown is unusual, and 6 is not', () => {
  assert.equal(unusual(0.054), true);
  assert.equal(unusual(0.056), false);
});

test('waves with the same scores are named, since they count more than once', () => {
  const row = (...n) => n.map((actual) => ({ actual, p: 0.5 }));
  assert.equal(repeats([row(1, 2), row(1, 3), row(2, 2)], ['A', 'B', 'C']), '');
  assert.equal(repeats([row(1, 2), row(1, 2), row(2, 2)], ['A', 'B', 'C']), '“A” and “B” score the same here, so they count twice.');
  assert.equal(repeats([row(1, 2), row(1, 2), row(1, 2)], ['A', 'B', 'C']), '“A”, “B” and “C” score the same here, so they count 3 times.');
});

test('the grid job covers every wave and share, and reports progress to the end', () => {
  const events = [1066, 1347, 1492, 1789, 1914].map((y) => E.toJD(y, 6, 1));
  const said = [];
  const waves = [E.dataSet(), E.dataSet(E.firstOrderDifference(), false)];
  const r = jobs.grid({ waves, events, zero: E.toJD(1971, 11, 16, 6), seed: 2, shares: [1 / 16, 1 / 256] }, (p) => said.push(p));
  for (const view of [r.fixed, r.free]) {
    assert.equal(view.events, 5);
    assert.deepEqual(view.rows.map((row) => row.length), [2, 2]);
  }
  assert.ok(said.every((p, i) => i === 0 || p >= said[i - 1]));
  assert.ok(Math.abs(said.at(-1) - 1) < 1e-9);
});

test('the width of the steepness view is named from hours down to attoseconds', () => {
  assert.equal(shortTime(0.28), '6.7 hours');
  assert.equal(shortTime(0.28 / 64), '6.3 minutes');
  assert.equal(shortTime(0.28 / 64 ** 6), '350 nanoseconds (billionths of a second)');
  assert.equal(shortTime(0.28 / 64 ** 12), '5.1 attoseconds (millionths of a trillionth of a second)');
});

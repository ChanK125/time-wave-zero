// The jobs behind the Chance section, and the words for very short times.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { jobs } from '../js/chance-worker.js';

globalThis.document = { createElement: () => ({ append() {}, setAttribute() {}, addEventListener() {} }) };
const { placeNames } = await import('../js/wave-view.js');
const { shortTime } = await import('../js/maths-view.js');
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

test('no event name is crossed by another line or name', () => {
  const W = 1000;
  // The end of a view such as Recorded history, where names have to stand to the left of their lines.
  const crowded = [[985, 170], [960, 230], [930, 100], [700, 160], [690, 90], [300, 120], [295, 80], [20, 60]].map(([x, width]) => ({ x, width }));
  const spots = placeNames(crowded, 3, W);
  assert.ok(spots.filter(Boolean).length >= 5);
  assert.ok(spots[0], 'the first event, which may be the pinned one, always has room');
  const placed = spots.filter(Boolean);
  for (const a of placed) {
    assert.ok(a.start > 0 && a.end < W);
    for (const b of placed) {
      if (a === b) continue;
      if (a.lane === b.lane) assert.ok(a.end < b.start || b.end < a.start, 'two names touch');
      if (a.lane > b.lane) assert.ok(a.x < b.start || a.x > b.end, 'a line runs through a name');
      const far = b.start < b.x ? b.start : b.end;
      if (a.lane > b.lane) assert.ok(Math.abs(a.x - far) >= 14, 'a name seems to belong to the line of another event');
    }
  }
  assert.deepEqual(placeNames([{ x: 500, width: 80 }], 0, W), [null]);
});

// The features taken from academic papers, checked against values worked out separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';

const w = E.dataSet();
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not within ${d} of ${b}`);

test('the curve steepens by exactly 49 at each zoom, or 51 without the half twist', () => {
  const plain = E.dataSet(E.firstOrderDifference(), false);
  for (const [set, step] of [[w, 49], [plain, 51]]) {
    const slope = (n) => (E.steepCurve(set, n, 0.14) - E.steepCurve(set, n, -0.14)) / 0.28;
    for (let n = 0; n < 12; n++) near(slope(n + 1) - slope(n), step, 1e-9);
  }
  // The same numbers as the wave itself, as far as ordinary arithmetic can follow it.
  for (const n of [0, 1, 2]) for (const d of [-0.14, -0.05, 0.02, 0.14]) {
    near(E.steepCurve(w, n, d), (E.wave(w, E.STEEP + d / 64 ** n) - E.wave(w, E.STEEP)) * 64 ** n, 1e-4);
  }
});

test('King Wen has all seven features, and shuffles have them as often as 20 million did', () => {
  assert.ok(Object.values(E.sequenceFeatures(E.KING_WEN)).every(Boolean));
  const N = 20000;
  const known = {
    true: { noFives: 0.0389, threeToOne: 0.2758, bigSteps: 0.7114, alternates: 0.0631, balancedFours: 0.1018, widePairs: 0.3452 },
    false: { noFives: 0.0017, bigSteps: 0.024, alternates: 0.0382, balancedFours: 0.0088, widePairs: 0.0035 },
  };
  for (const pairs of [true, false]) {
    const random = E.seeded(5);
    const n = {};
    for (let i = 0; i < N; i++) for (const [k, v] of Object.entries(E.sequenceFeatures(E.randomSequence(random, pairs)))) n[k] = (n[k] ?? 0) + v;
    for (const [k, p] of Object.entries(known[pairs])) near(n[k] / N, p, 4 * Math.sqrt((p * (1 - p)) / N));
  }
});

test('pairing rules have the best totals the papers give', () => {
  const best = (rule) => { // the cheapest full pairing within each linked group
    const seen = new Set();
    let total = 0;
    for (const start of E.KING_WEN) {
      if (seen.has(start)) continue;
      const group = [start];
      for (const x of group) for (const y of E.partnersOf(x, rule)) if (!group.includes(y)) group.push(y);
      group.forEach((x) => seen.add(x));
      const cheapest = (left) => {
        if (!left.length) return 0;
        const [a, ...rest] = left;
        return Math.min(...E.partnersOf(a, rule).filter((b) => rest.includes(b)).map((b) => E.hamming(a, b) + cheapest(rest.filter((x) => x !== b))));
      };
      total += cheapest(group);
    }
    return total;
  };
  for (const [rule, { best: b }] of Object.entries(E.PAIRING)) assert.equal(best(rule), b, rule);
  assert.equal(E.KING_WEN.reduce((s, x) => s + E.hamming(x, E.traditionalPartner(x)), 0) / 2, 120);
  for (let i = 0; i < 64; i += 2) assert.equal(E.traditionalPartner(E.KING_WEN[i]), E.KING_WEN[i + 1]);
});

test('each code leaves 48 hexagrams one line away and 8 two lines away', () => {
  for (const code of E.CODES) {
    const n = [0, 0, 0];
    for (const x of E.KING_WEN) n[E.codeDistance(x, code)]++;
    assert.deepEqual(n, [8, 48, 8]);
    assert.equal(code.filter((x) => x.slice(0, 3) === x.slice(3)).length, 4);
    for (const a of code) for (const b of code) if (a !== b) assert.ok(E.hamming(a, b) >= 3);
  }
  assert.deepEqual(E.CODES[0].map(E.inverse).sort(), E.CODES[1]);
});

test('the grid agrees with the single fair test', () => {
  const zero = E.toJD(2012, 12, 21, 6);
  const r = E.seeded(9);
  const events = Array.from({ length: 12 }, () => E.toJD(1000 + Math.floor(r() * 990), 1, 1));
  const shares = [1 / 16, 1 / 64, 1 / 256];
  const plain = E.dataSet(E.firstOrderDifference(), false);
  const grid = E.fairGrid([w, plain], events, zero, E.seeded(3), shares, 100, 20);
  shares.forEach((s, k) => [w, plain].forEach((set, i) => {
    const one = E.fairTest(set, events, zero, E.seeded(3), 100, s);
    assert.deepEqual(grid.fixed.rows[i][k], { actual: one.actual, p: one.p });
  }));
  assert.equal(grid.free.trials, 20);
  assert.equal(E.fairGrid([w], events.slice(0, 4), zero, E.seeded(3), shares, 10, 10).free, null);
});

test('a free end date is judged as in the single test', () => {
  const zero = E.toJD(2012, 12, 21, 6);
  const events = [1066, 1347, 1492, 1789, 1914, 1969].map((y) => E.toJD(y, 6, 1));
  const grid = E.fairGrid([w], events, zero, E.seeded(4), [1 / 64], 0, 40);
  assert.equal(grid.free.rows[0][0].p, E.freeEndTest(w, events, zero, E.seeded(4), 40, 1 / 64).p);
});

test('random dates make a good singularity only when they thin out with age', () => {
  const median = (thin) => {
    const random = E.seeded(8);
    return Array.from({ length: 300 }, () => E.singularityFit(E.randomMilestones(random, 20, thin), 2045).fit).sort((a, b) => a - b)[150];
  };
  assert.ok(median(true) > 0.94, String(median(true)));
  assert.ok(median(false) < 0.15, String(median(false)));
  const exact = E.singularityFit([1000, 100, 10, 1].map((x) => x * 30), E.PRESENT);
  near(exact.slope, -1, 1e-9);
  near(exact.fit, 1, 1e-9);
});

test('blind test: the odds, the decoy and the word code', () => {
  assert.equal(E.atLeastByLuck(0, 5), 1);
  near(E.atLeastByLuck(5, 5), 1 / 32, 1e-15);
  near(E.atLeastByLuck(8, 10), 56 / 1024, 1e-15);
  near(E.atLeastByLuck(500, 1000), 0.5126, 1e-4);
  const random = E.seeded(2);
  const seen = {};
  let first = 0;
  for (let i = 0; i < 12600; i++) { const d = E.decoy('111111', random); seen[d.hex] = (seen[d.hex] ?? 0) + 1; first += d.first; }
  assert.equal(Object.keys(seen).length, 63);
  assert.ok(!seen['111111'] && Object.values(seen).every((n) => n > 130 && n < 280));
  near(first / 12600, 0.5, 0.02);
  assert.equal(E.wordCode(' hello '), '2cf24dba5fb0a30e26e83b2ac5b9e29e');
  assert.equal(E.wordCode('e\u0301'), E.wordCode('é'));
  assert.equal(Object.values(E.EXCAVATED).reduce((a, b) => a + b), 300);
});

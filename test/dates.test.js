import test from 'node:test';
import assert from 'node:assert/strict';
import { toJD, YEAR } from '../js/engine.js';

globalThis.document = { createElement: () => ({ append() {}, setAttribute() {}, addEventListener() {} }) }; // util.js makes one element on load
const { isoToDate, dateToISO, dateTicks, dateName, agoToJD } = await import('../js/util.js');

test('typed years BC have no year 0', () => {
  assert.deepEqual(isoToDate('-44-03-15'), [-43, 3, 15]);
  assert.match(dateName(toJD(...isoToDate('-44-03-15'))), /15 Mar 44 BC/);
  assert.equal(isoToDate('0-01-01'), null);
  for (const d of [[-3000, 1, 2], [-43, 3, 15], [0, 6, 1], [33, 4, 3], [2012, 12, 21]]) assert.deepEqual(isoToDate(dateToISO(d)), d);
});

test('axis labels are distinct words at every scale', () => {
  const ages = [0, 5, 500, 5000, 11990, 12010, 40000, 6.6e7, 4.5e9, 1.38e10, 1.9e10];
  for (const ago of ages) for (let span = 0.002; span < 2e10 * YEAR; span *= 3) {
    const mid = agoToJD(ago);
    const labels = dateTicks(mid - span / 2, mid + span / 2, 8).map((t) => t.label);
    assert.ok(labels.length < 60, `${labels.length} ticks at ${ago} years, ${span} days`);
    for (const l of labels) assert.ok(l && !/undefined|NaN|^\d+,?$/.test(l) || /^\d{4}$/.test(l), `${l} at ${ago} years, ${span} days`);
    if (ago > 12000) assert.equal(new Set(labels).size, labels.length, `${labels} at ${ago} years, ${span} days`);
  }
});

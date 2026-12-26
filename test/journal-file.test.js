import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toFile, fromFile, fileName, merge, restored } from '../js/journal-file.js';

// The Mac app's tests read the same cases, so both apps agree on every one of them.
const cases = JSON.parse(readFileSync(new URL('./journal_copies.json', import.meta.url)));

for (const f of cases.files) test(`reading a copy: ${f.name}`, () => {
  if (f.error) { assert.throws(() => fromFile(f.text), { message: f.error }); return; }
  assert.deepEqual(fromFile(f.text), { readings: f.readings, damaged: f.damaged });
  assert.deepEqual(fromFile(toFile(f.readings)).readings, f.readings);
});

for (const m of cases.merges) test(`restoring: ${m.name}`, () => {
  const before = structuredClone(m.here);
  const did = merge(m.here, m.copy);
  assert.deepEqual(did.casts, m.casts);
  assert.equal(restored(did, m.damaged), m.says);
  assert.deepEqual(m.here, before);
});

test('a copy names itself, and leaves out what is empty', () => {
  const now = new Date(2026, 0, 5, 23, 59);
  assert.equal(fileName(now), 'time-wave-zero-journal-2026-01-05.json');
  const file = JSON.parse(toFile([{ id: 'x', source: 'device', method: 'coins', at: now.toISOString(), lines: [7, 7, 7, 7, 7, 7], question: '', hope: undefined, note: '', other: 1 }], now));
  assert.deepEqual(file, { app: 'Time wave zero', kind: 'journal', format: 1, saved: now.toISOString(), readings: [{ id: 'x', at: now.toISOString(), method: 'coins', source: 'device', lines: [7, 7, 7, 7, 7, 7] }] });
});

test('readings from before there were ids and exact times can be saved', () => {
  const file = toFile([{ id: '1-2', method: 'coins', when: '1 Jan, 10:00', lines: [7, 8, 9, 6, 7, 8] }]);
  assert.equal(fromFile(file).readings[0].when, '1 Jan, 10:00');
});

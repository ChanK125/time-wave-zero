import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Two browser tabs: the same code loaded twice, sharing one storage.
const store = new Map();
let full = false;
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { if (full) throw new Error('quota'); store.set(k, String(v)); } };
const handlers = [];
globalThis.addEventListener = (type, fn) => { if (type === 'storage') handlers.push(fn); };
globalThis.document = { createElement: () => ({ append() {}, setAttribute() {}, addEventListener() {} }) };
globalThis.location = { search: '', pathname: '/', hash: '' };
globalThis.fetch = async (url) => new Response(readFileSync(new URL(url)));
const old = { method: 'coins', when: '1 Jan, 10:00', lines: [7, 8, 9, 6, 7, 8] };
store.set('time-wave-zero', JSON.stringify({ from: 1, to: 2, zero: [2012, 12, 21], casts: [old, { lines: 'broken' }] }));
const [a, b] = await Promise.all(['a', 'b'].map((n) => import(`../js/state.js?${n}`)));
await a.load();
await b.load();
const journal = () => JSON.parse(store.get('time-wave-zero-journal'));
const cast = (id) => ({ id, lines: [7, 7, 7, 7, 7, 7] });

test('older readings move over once, and damaged ones are left behind', () => {
  assert.equal(journal().length, 1);
  assert.ok(journal()[0].id);
  assert.equal(b.state.casts[0].id, a.state.casts[0].id);
  assert.equal(b.state.casts[0].when, old.when);
});

test('two tabs add to one journal', () => {
  assert.ok(a.changeJournal((l) => [cast('from a'), ...l]));
  assert.ok(b.changeJournal((l) => [cast('from b'), ...l]));
  assert.deepEqual(journal().slice(0, 2).map((c) => c.id), ['from b', 'from a']);
  a.changeJournal((l) => l.map((c) => (c.id === 'from b' ? { ...c, note: 'kept' } : c)));
  assert.equal(journal()[0].note, 'kept');
  a.changeJournal((l) => l.filter((c) => c.id !== 'from a'));
  assert.equal(journal().length, 2);
});

test('settings never overwrite the journal, and nothing is dropped at 200', async () => {
  for (let i = 0; i < 250; i++) a.changeJournal((l) => [cast(`n${i}`), ...l]);
  b.update({ markers: false });
  await new Promise((r) => setTimeout(r, 350));
  assert.equal(journal().length, 252);
  assert.equal(JSON.parse(store.get('time-wave-zero')).casts, undefined);
});

test('a refused save is reported, and saved later when it can be', () => {
  full = true;
  assert.equal(a.changeJournal((l) => [cast('unsaved'), ...l]), false);
  assert.equal(a.state.casts[0].id, 'unsaved');
  full = false;
  assert.equal(a.changeJournal((l) => [cast('next'), ...l]), true);
  assert.deepEqual(journal().slice(0, 2).map((c) => c.id), ['next', 'unsaved']);
});

test('a reading that could not be saved survives a change in another tab, and is then saved', () => {
  full = true;
  assert.equal(a.changeJournal((l) => [cast('only here'), ...l.map((c) => (c.id === 'next' ? { ...c, note: 'mine' } : c))]), false);
  full = false;
  b.changeJournal((l) => l.filter((c) => c.id !== 'unsaved')); // makes room
  handlers[0]({ key: 'time-wave-zero-journal' }); // the browser tells tab a
  assert.deepEqual(a.state.casts.slice(0, 2).map((c) => c.id), ['only here', 'next']);
  assert.equal(journal()[0].id, 'only here');
  assert.equal(journal()[1].note, 'mine');
  assert.ok(!journal().some((c) => c.id === 'unsaved'));
});

test('old readings restored while storage was full take their place by date once there is room', () => {
  const dated = (id, at) => ({ ...cast(id), at });
  a.changeJournal(() => [dated('dec', '2026-12-01T00:00:00.000Z'), dated('nov', '2026-11-01T00:00:00.000Z')]);
  handlers[1]({ key: 'time-wave-zero-journal' });
  full = true;
  a.changeJournal((l) => [...l, dated('jan', '2026-01-01T00:00:00.000Z')]);
  full = false;
  b.changeJournal((l) => l.map((c) => ({ ...c, note: 'b' })));
  handlers[0]({ key: 'time-wave-zero-journal' });
  assert.deepEqual(journal().map((c) => c.id), ['dec', 'nov', 'jan']);
});

test('a hope and a test are kept through edits and reloads', async () => {
  const more = { hope: 'a yes', blind: { other: 5, right: false } };
  a.changeJournal((l) => [{ ...cast('tested'), ...more }, ...l]);
  b.changeJournal((l) => l.map((c) => (c.id === 'tested' ? { ...c, note: 'later' } : c)));
  const c = await import('../js/state.js?c');
  await c.load();
  assert.deepEqual(c.state.casts[0], { ...cast('tested'), ...more, note: 'later' });
});

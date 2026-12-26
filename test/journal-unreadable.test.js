import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// A journal that cannot be read must never be written over. Each test opens the page afresh.
const JOURNAL = 'time-wave-zero-journal';
const SETTINGS = 'time-wave-zero';
let store = new Map();
let room = Infinity; // characters the browser will keep
let locked = false;
const used = (skip) => [...store].reduce((n, [k, v]) => (k === skip ? n : n + v.length), 0);
globalThis.localStorage = {
  getItem: (k) => { if (locked) throw new Error('locked'); return store.get(k) ?? null; },
  setItem: (k, v) => { if (locked || used(k) + String(v).length > room) throw new Error('quota'); store.set(k, String(v)); },
  removeItem: (k) => { if (locked) throw new Error('locked'); store.delete(k); },
};
let handlers = [];
globalThis.addEventListener = (type, fn) => { if (type === 'storage') handlers.push(fn); };
globalThis.document = { createElement: () => ({ append() {}, setAttribute() {}, addEventListener() {} }) };
globalThis.location = { search: '', pathname: '/', hash: '' };
globalThis.fetch = async (url) => new Response(readFileSync(new URL(url)));

let pages = 0;
async function open() { const page = await import(`../js/state.js?u${pages++}`); await page.load(); return page; }
async function fresh(items = {}) { store = new Map(Object.entries(items)); room = Infinity; locked = false; handlers = []; return open(); }
const cast = (id, more) => ({ id, method: 'coins', lines: [7, 7, 7, 7, 7, 7], ...more });
const journal = () => JSON.parse(store.get(JOURNAL));
const ids = (list) => list.map((c) => c.id);

test('a journal that is not readable at all is kept exactly, and a new one is started', async () => {
  for (const text of ['[{"id":"a","lines":[7,7', '{"not":"a list"}', '"words"', '7']) {
    const page = await fresh({ [JOURNAL]: text });
    assert.deepEqual(page.state.casts, []);
    assert.equal(page.unreadable().text, text);
    assert.ok(page.unreadable().isNew);
    assert.ok(page.changeJournal((l) => [cast('new'), ...l]));
    assert.deepEqual(ids(journal()), ['new']);
    const later = await open();
    assert.deepEqual(ids(later.state.casts), ['new']);
    assert.equal(later.unreadable().text, text);
    assert.ok(!later.unreadable().isNew);
  }
});

test('readings that cannot be read are kept aside, and the others stay', async () => {
  const bad = [{ id: 'short', lines: [7] }, cast('no such day', { at: '2026-02-30T00:00:00.000Z' }), 'words', null];
  const page = await fresh({ [JOURNAL]: JSON.stringify([cast('one'), ...bad, cast('two', { note: 'mine' })]) });
  assert.deepEqual(ids(page.state.casts), ['one', 'two']);
  assert.deepEqual(JSON.parse(page.unreadable().text), bad);
  assert.deepEqual(ids(journal()), ['one', 'two']);
});

test('nothing is said when there is nothing to keep', async () => {
  for (const items of [{}, { [JOURNAL]: '[]' }, { [JOURNAL]: '' }, { [JOURNAL]: 'null' }, { [JOURNAL]: JSON.stringify([cast('a'), { id: 'old', lines: [6, 7, 8, 9, 7, 8], when: '1 Jan, 10:00' }]) }]) {
    const page = await fresh(items);
    assert.equal(page.unreadable().text, '');
  }
  await fresh();
  locked = true; // storage refused altogether
  const page = await open();
  assert.equal(page.unreadable().text, '');
  assert.equal(page.changeJournal((l) => [cast('x'), ...l]), false);
});

test('without room to keep it aside, it is left where it is and nothing is written over it', async () => {
  const text = `[{"id":"a","note":"${'x'.repeat(1000)}`;
  await fresh({ [JOURNAL]: text });
  store = new Map([[JOURNAL, text]]);
  room = 1500;
  const page = await open();
  assert.equal(page.unreadable().text, text);
  assert.ok(page.unreadable().isStuck);
  assert.equal(page.changeJournal((l) => [cast('new'), ...l]), false);
  assert.equal(page.changeJournal((l) => [cast('newer'), ...l]), false);
  assert.equal(store.get(JOURNAL), text);
  assert.deepEqual(ids(page.state.casts), ['newer', 'new']);
  room = Infinity;
  assert.ok(page.changeJournal((l) => [cast('newest'), ...l]));
  assert.deepEqual(ids(journal()), ['newest', 'newer', 'new']);
  assert.equal(page.unreadable().text, text);
  assert.ok(!page.unreadable().isStuck);
});

test('deleting it when there was no room lets the journal be saved again', async () => {
  const text = `[{"id":"a","note":"${'x'.repeat(1000)}`;
  store = new Map([[JOURNAL, text]]); room = 1500; locked = false; handlers = [];
  const page = await open();
  page.changeJournal((l) => [cast('new'), ...l]);
  assert.ok(page.dropUnreadable());
  assert.equal(page.unreadable().text, '');
  assert.deepEqual(ids(journal()), ['new']);
  assert.ok(page.changeJournal((l) => [cast('newer'), ...l]));
  assert.equal((await open()).unreadable().text, '');
});

test('a journal spoiled while the page is open is kept, and so are the readings on the page', async () => {
  const page = await fresh({ [JOURNAL]: JSON.stringify([cast('one')]) });
  store.set(JOURNAL, 'spoiled');
  assert.ok(page.changeJournal((l) => [cast('two'), ...l]));
  assert.deepEqual(ids(journal()), ['two', 'one']);
  assert.equal(page.unreadable().text, 'spoiled');
  let told = 0;
  page.onJournal(() => told++);
  store.set(JOURNAL, 'spoiled again');
  handlers.at(-1)({ key: JOURNAL }); // another tab did it
  assert.equal(told, 1);
  assert.deepEqual(ids(page.state.casts), ['two', 'one']);
  assert.deepEqual(ids(journal()), ['two', 'one']);
  assert.equal(page.unreadable().text, 'spoiled\n\nspoiled again');
});

test('the same text is kept once, and gone for good once deleted', async () => {
  const page = await fresh({ [JOURNAL]: 'spoiled' });
  store.set(JOURNAL, 'spoiled');
  const again = await open();
  assert.equal(again.unreadable().text, 'spoiled');
  let told = 0;
  page.onJournal(() => told++);
  assert.ok(again.dropUnreadable());
  handlers[0]({ key: 'time-wave-zero-journal-unreadable' });
  assert.equal(told, 1);
  assert.equal(page.unreadable().text, '');
  assert.equal((await open()).unreadable().text, '');
});

test('readings from when they were saved with the settings are not lost either', async () => {
  const bad = { lines: 'broken' };
  let page = await fresh({ [SETTINGS]: JSON.stringify({ from: 1, to: 2, zero: [2012, 12, 21], casts: [cast('old'), bad] }) });
  assert.deepEqual(ids(journal()), ['old']);
  assert.deepEqual(JSON.parse(page.unreadable().text), [bad]);
  assert.ok(page.dropUnreadable());
  assert.equal((await open()).unreadable().text, '');

  page = await fresh({ [SETTINGS]: JSON.stringify({ from: 'spoiled', casts: [cast('old')] }) });
  assert.deepEqual(ids(page.state.casts), ['old']);

  const text = `{"from":1,"casts":${JSON.stringify([cast('old')])},"to`;
  page = await fresh({ [SETTINGS]: text });
  assert.equal(page.unreadable().text, text);
  assert.ok(page.dropUnreadable());
  assert.equal((await open()).unreadable().text, '');

  page = await fresh({ [SETTINGS]: '{"from":1,"to' });
  assert.equal(page.unreadable().text, '');
});

test('a journal the browser would not show for a while is added to, not replaced', async () => {
  const all = JSON.stringify([cast('r1'), cast('r2')]);
  for (const lock of ['locked', 'getItem']) {
    await fresh();
    store = new Map([[JOURNAL, all]]);
    const get = localStorage.getItem;
    if (lock === 'locked') locked = true; else localStorage.getItem = () => { throw new Error('busy'); };
    const page = await open();
    assert.equal(page.changeJournal((l) => [cast('n1'), ...l]), false);
    assert.equal(store.get(JOURNAL), all);
    locked = false; localStorage.getItem = get;
    assert.ok(page.changeJournal((l) => [cast('n2'), ...l]));
    assert.deepEqual(ids(journal()).sort(), ['n1', 'n2', 'r1', 'r2']);
    assert.equal(page.unreadable().text, '');
  }
});

const settings = (casts) => JSON.stringify({ from: 1, to: 2, zero: [2012, 12, 21], casts });
/** Opens the page with these items and only this much room to spare. */
async function tight(items, spare) { store = new Map(Object.entries(items)); room = used() + spare; locked = false; handlers = []; return open(); }

test('unreadable readings among the settings stay there until there is room to put them aside', async () => {
  const bad = { id: 'b', lines: [7], note: 'y'.repeat(800) };
  for (const text of [settings([cast('good'), bad]), settings([bad]).slice(0, -20)]) {
    let page = await tight({ [SETTINGS]: text }, 300);
    for (let i = 0; i < 2; i++) { // on the first visit and the next
      assert.ok(page.unreadable().text.includes('y'.repeat(700)));
      page.update({ markers: false });
      await new Promise((r) => setTimeout(r, 320));
      assert.equal(store.get(SETTINGS), text);
      assert.ok(page.changeJournal((l) => [cast(`new${i}`), ...l]));
      page = await open();
    }
    assert.ok(ids(page.state.casts).includes('new1'));
    assert.ok(page.dropUnreadable());
    page = await open();
    assert.equal(page.unreadable().text, '');
    assert.ok(ids(page.state.casts).includes('new1'));
  }
});

test('two unreadable parts without room are both kept', async () => {
  const text = `[{"note":"${'x'.repeat(500)}`;
  const page = await tight({ [JOURNAL]: text, [SETTINGS]: settings([{ lines: [7], note: 'y'.repeat(400) }]) }, 100);
  assert.ok(page.unreadable().text.includes(text));
  assert.ok(page.unreadable().text.includes('y'.repeat(400)));
  assert.equal(store.get(JOURNAL), text);
  assert.ok(store.get(SETTINGS).includes('y'.repeat(400)));
});

test('a tab that still holds the readings puts them back when another tab finds the journal spoiled', async () => {
  const a = await fresh({ [JOURNAL]: JSON.stringify([cast('one'), cast('two')]) });
  const [toA] = handlers;
  store.set(JOURNAL, 'spoiled');
  await open();
  toA({ key: `${JOURNAL}-unreadable`, oldValue: null, newValue: 'spoiled' });
  toA({ key: JOURNAL, oldValue: 'spoiled', newValue: store.get(JOURNAL) });
  assert.deepEqual(ids(a.state.casts), ['one', 'two']);
  assert.deepEqual(ids(journal()), ['one', 'two']);
  // From then on, what the other tab deletes stays deleted.
  store.set(JOURNAL, JSON.stringify([cast('two')]));
  toA({ key: JOURNAL });
  assert.deepEqual(ids(a.state.casts), ['two']);
});

test('a reading kept only with the settings survives a change in another tab', async () => {
  const text = `[{"note":"${'x'.repeat(900)}`;
  const b = await tight({ [JOURNAL]: text }, 500);
  const first = await open();
  first.changeJournal((l) => [cast('new'), ...l]);
  first.update({ markers: false });
  await new Promise((r) => setTimeout(r, 320));
  const a = await open();
  const toA = handlers.at(-1);
  assert.deepEqual(ids(a.state.casts), ['new']);
  assert.ok(b.dropUnreadable());
  toA({ key: JOURNAL });
  assert.deepEqual(ids(a.state.casts), ['new']);
  assert.deepEqual(ids(journal()), ['new']);
  assert.equal(a.unreadable().text, ''); // and it no longer says that the other part is kept
});

// ---- Several tabs, with the events a browser would send to the others ----
let turn = null; // the tab at work
let mail = [];
const ears = new Map();
{
  const { setItem, removeItem } = localStorage;
  const send = (key, change) => { const oldValue = store.get(key) ?? null; change(); const newValue = store.get(key) ?? null; if (turn && oldValue !== newValue) for (const to of ears.keys()) if (to !== turn) mail.push({ to, event: { key, oldValue, newValue } }); };
  localStorage.setItem = (k, v) => send(k, () => setItem(k, v));
  localStorage.removeItem = (k) => send(k, () => removeItem(k));
}
const as = (tab, work) => { turn = tab; try { return work(tab); } finally { turn = null; } };
const post = () => { while (mail.length) { const { to, event } = mail.shift(); as(to, () => ears.get(to)(event)); } };
async function tab() { const page = await import(`../js/state.js?u${pages++}`); ears.set(page, handlers.at(-1)); turn = page; await page.load(); turn = null; return page; }
/** A new browser with these items in it, and as many tabs open. */
async function tabs(n, items) { ears.clear(); mail = []; store = new Map(Object.entries(items)); room = Infinity; locked = false; handlers = []; const all = []; while (all.length < n) all.push(await tab()); return all; }
const two = () => JSON.stringify([cast('one'), cast('two', { note: 'long note' })]);
const drop = (id) => (t) => t.changeJournal((l) => l.filter((c) => c.id !== id));
const add = (id, more) => (t) => t.changeJournal((l) => [cast(id, more), ...l]);

test('one failed read, at any moment, never empties the journal', async () => {
  const get = localStorage.getItem;
  for (let n = 1; n < 12; n++) {
    let count = 0;
    await tabs(0, { [JOURNAL]: two() });
    localStorage.getItem = (k) => { if (++count === n) throw new Error('busy'); return get(k); };
    const page = await tab();
    page.changeJournal((l) => [cast('new'), ...l]);
    page.changeJournal((l) => [cast('newer'), ...l]);
    localStorage.getItem = get;
    for (const id of ['one', 'two']) assert.ok(ids(journal()).includes(id), `read ${n}`);
  }
});

test('what is deleted when the journal is found damaged stays deleted in every tab', async () => {
  for (const damage of ['spoiled', JSON.stringify([cast('one'), cast('two'), { id: 'three', lines: [7] }])]) {
    let [a, b] = await tabs(2, { [JOURNAL]: two() });
    store.set(JOURNAL, damage);
    assert.ok(as(b, drop('one'))); post();
    for (const list of [journal(), a.state.casts, b.state.casts]) assert.deepEqual(ids(list), ['two']);
    [a, b] = await tabs(2, { [JOURNAL]: two() });
    store.set(JOURNAL, damage);
    assert.ok(as(b, (t) => t.changeJournal(() => []))); post();
    for (const list of [journal(), a.state.casts, b.state.casts]) assert.deepEqual(list, []);
  }
  // Something found among the settings says nothing about the journal.
  const [a] = await tabs(1, { [JOURNAL]: two() });
  store.set(SETTINGS, settings([{ id: 'z', lines: [7] }]));
  const b = await tab(); post();
  assert.ok(as(b, drop('one'))); post();
  assert.deepEqual(ids(a.state.casts), ['two']);
  assert.deepEqual(ids(journal()), ['two']);
});

test('after a failed save, what another tab saved meanwhile is kept', async () => {
  const [a, b] = await tabs(2, { [JOURNAL]: two() });
  room = used() + 20;
  assert.equal(as(a, add('a1')), false);
  assert.equal(as(a, drop('one')), true); // which makes room
  room = used() + 20;
  assert.equal(as(a, add('a2')), false);
  room = Infinity;
  assert.ok(as(b, add('b1')));
  mail = []; // a page in the back and forward cache hears nothing
  assert.ok(as(a, add('a3')));
  assert.deepEqual(ids(journal()).sort(), ['a1', 'a2', 'a3', 'b1', 'two']);
});

test('a deletion that could not be saved is finished by the next save', async () => {
  const [a] = await tabs(1, { [JOURNAL]: two() });
  locked = true;
  assert.equal(as(a, drop('one')), false);
  locked = false;
  assert.ok(as(a, add('new')));
  assert.deepEqual(ids(journal()), ['new', 'two']);
});

test('readings still on a page come back, even when the damage is not new', async () => {
  const [a] = await tabs(1, { [JOURNAL]: two() });
  for (let i = 0; i < 2; i++) {
    store.set(JOURNAL, '[{"id":"o');
    await tab(); post();
    assert.deepEqual(ids(journal()), ['one', 'two']);
    assert.deepEqual(ids(a.state.casts), ['one', 'two']);
  }
  // No room for the journal after the damaged text was put aside.
  const [c] = await tabs(1, { [JOURNAL]: two() });
  store.set(JOURNAL, '[{"id":"o');
  room = used() + 30;
  assert.equal(as(c, add('new')), false);
  await tab(); post();
  room = Infinity;
  as(c, add('newer'));
  assert.deepEqual(ids(journal()), ['newer', 'new', 'one', 'two']);
});

test('a reading damaged in storage is taken from the page that still has it', async () => {
  const [a] = await tabs(1, { [JOURNAL]: two() });
  store.set(JOURNAL, JSON.stringify([cast('one'), null]));
  assert.ok(as(a, add('new')));
  assert.deepEqual(ids(journal()).sort(), ['new', 'one', 'two']);
  assert.equal(journal().find((c) => c.id === 'two').note, 'long note');
});

test('settings that could not be read are not written over, nor is the old journal in them', async () => {
  const text = settings([cast('old')]);
  await tabs(0, { [SETTINGS]: text });
  locked = true;
  const page = await tab();
  locked = false;
  page.update({ markers: false });
  await new Promise((r) => setTimeout(r, 320));
  assert.equal(page.changeJournal((l) => [cast('new'), ...l]), false); // or the old ones would never be looked for again
  assert.equal(store.get(SETTINGS), text);
  assert.deepEqual(ids((await tab()).state.casts), ['old']);
});

test('deleting the unreadable part is final wherever it is, or says that it failed', async () => {
  // Among the settings, which have grown and no longer fit.
  let [a] = await tabs(0, {});
  store = new Map([[JOURNAL, two()], [SETTINGS, settings([{ id: 'bad', lines: [7], note: 'y'.repeat(40) }])]]);
  room = used() + 100;
  a = await tab();
  if (as(a, (t) => t.dropUnreadable())) assert.equal((await tab()).unreadable().text, '');
  else assert.ok(a.unreadable().text);
  // In the journal's place, and only the other tab knows.
  let b;
  [a, b] = await tabs(2, { [JOURNAL]: two() });
  store.set(JOURNAL, '[{"id":"o');
  room = used() + 30;
  as(b, add('new', { note: 'n'.repeat(200) })); post();
  if (as(a, (t) => t.dropUnreadable())) { post(); assert.equal((await tab()).unreadable().text, ''); } else assert.ok(a.unreadable().text);
});

test('the notice goes when another tab has deleted the text, even if this one still cannot save', async () => {
  const [a, b] = await tabs(0, {}).then(async () => { store.set(JOURNAL, `[{"note":"${'x'.repeat(300)}`); room = used() + 50; return [await tab(), await tab()]; });
  assert.equal(as(a, add('big', { note: 'n'.repeat(600) })), false);
  assert.ok(as(b, (t) => t.dropUnreadable())); post();
  assert.equal(a.unreadable().text, '');
  assert.deepEqual(ids(a.state.casts), ['big']);
});

test('the old copy among the settings goes once the readings have moved', async () => {
  const [a] = await tabs(1, { [SETTINGS]: settings([cast('old'), cast('secret')]) });
  assert.ok(as(a, drop('secret')));
  assert.ok(![...store.values()].some((v) => v.includes('secret')));
});

test('nothing is deleted that the page could not show', async () => {
  const [a] = await tabs(1, { [`${JOURNAL}-unreadable`]: 'spoiled' });
  const get = localStorage.getItem;
  localStorage.getItem = () => { throw new Error('busy'); };
  assert.equal(as(a, (t) => t.dropUnreadable()), false);
  localStorage.getItem = get;
  assert.equal(a.unreadable().text, 'spoiled');
});

test('the copy kept with the settings while saves fail goes once a save works', async () => {
  const [a] = await tabs(1, { [JOURNAL]: two() });
  room = used() + 700;
  assert.equal(as(a, add('secret', { note: 'n'.repeat(900) })), false);
  room = Infinity;
  a.update({ markers: false });
  await new Promise((r) => setTimeout(r, 320));
  assert.ok(store.get(SETTINGS).includes('secret'));
  assert.ok(as(a, drop('secret')));
  assert.ok(![...store.values()].some((v) => v.includes('secret')));
});

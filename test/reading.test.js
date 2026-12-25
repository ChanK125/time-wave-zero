import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.document = { createElement: () => ({ append() {}, setAttribute() {}, addEventListener() {} }) };
globalThis.location = { search: '', pathname: '/', hash: '' };
globalThis.fetch = async (url) => new Response(readFileSync(new URL(url)));
const store = await import('../js/state.js');
const { picked, tally, asText, unnamed } = await import('../js/reading.js');
const { cost, verdict } = await import('../js/pair-game.js');
const { KING_WEN, traditionalPartner } = await import('../js/engine.js');
await store.load();
const cast = (blind) => ({ id: 'x', lines: [7, 7, 7, 7, 7, 7], method: 'coins', source: 'device', at: '2026-01-01T00:00:00.000Z', ...(blind !== undefined && { blind }) });

test('the result of a blind test in words', () => {
  assert.equal(picked(cast()), '');
  assert.equal(picked(cast({})), '');
  assert.equal(picked(cast({ other: 2, right: true })), 'You picked the reading you cast.');
  assert.equal(picked(cast({ other: 2, right: false })), `You picked the random one, 2. ${store.content.hexagrams[1].name}.`);
});

test('the tally counts only tested readings', () => {
  const [yes, no] = [cast({ other: 2, right: true }), cast({ other: 2, right: false })];
  assert.equal(tally([cast(), cast(null)]), '');
  assert.equal(tally([yes, no, yes, cast()]), 'Your score so far: 2 of 3. Luck alone gets about half right. It takes at least 20 tests to mean much, so decide now how many you will do.');
  assert.equal(tally([...Array(14).fill(yes), ...Array(6).fill(no)]), 'Your score so far: 14 of 20. Luck alone does at least that well 6% of the time.');
  assert.equal(tally(Array(20).fill(yes)), 'Your score so far: 20 of 20. Luck alone does at least that well less than 1% of the time.');
});

test('a hope goes with the copied reading, and only when there is one', () => {
  assert.match(asText({ ...cast(), question: 'Go?', hope: 'yes' }), /^Question: Go\?\nHoping for: yes\n/);
  assert.doesNotMatch(asText(cast()), /Hoping|undefined/);
});

test('no text in the blind test names its hexagram', () => {
  const { hexagrams, texts } = store.content;
  for (const { number, name, gloss } of hexagrams) {
    const { judgement, image } = texts[number - 1];
    for (const text of [gloss, unnamed(judgement.en, name), unnamed(image.en, name)]) {
      assert.doesNotMatch(text, new RegExp(`\\b${name}\\b`, 'i'));
      assert.doesNotMatch(text, /(the|being|is|are) this figure|^this|  /, text);
      assert.match(text, /^[A-Z].*\.$/);
    }
  }
  const said = (n, key) => unnamed(texts[n - 1][key].en, hexagrams[n - 1].name);
  assert.match(said(3, 'image'), /form this figure\. The wise person/);
  assert.match(said(33, 'judgement'), /^This figure brings success\./);
  assert.match(said(38, 'judgement'), /people are in this figure,/);
  assert.match(said(47, 'image'), /the image of this figure\./);
  assert.equal(said(1, 'judgement'), texts[0].judgement.en);
  assert.equal(unnamed('It rises again and again.', 'Gain'), 'It rises again and again.');
});

test('the pairing game adds up lines and knows the best totals', () => {
  assert.equal(cost(new Map(KING_WEN.map((x) => [x, traditionalPartner(x)]))), 120);
  assert.match(verdict('traditional', 120), /That is the traditional pairing, and the cheapest one this rule allows\.$/);
  assert.match(verdict('both', 96), /That is the least possible, 24 fewer than the traditional 120\.$/);
  assert.match(verdict('both', 120), /24 more than the best possible, 96\.$/);
});

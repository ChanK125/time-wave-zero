// The words of a hexagram, and a finished cast laid out for reading.
import { readCast, whereToLook, kingWenNumber, atLeastByLuck } from './engine.js';
import { content } from './state.js';
import { source } from './sources.js';
import { h, hexagram } from './util.js';

export const LINE = { 6: 'old yin, changing', 7: 'young yang', 8: 'young yin', 9: 'old yang, changing' };
export const info = (hex) => content.hexagrams[kingWenNumber(hex) - 1];
export const title = (x) => `${x.number}. ${x.name}`;
export const castName = (c) => { const r = readCast(c.lines); return title(info(r.primary)) + (r.changing.length ? ` to ${title(info(r.relating))}` : ''); };
export const when = (c) => (c.at ? new Date(c.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : c.when ?? '');
/** A reading may have been restored from another device, so "This device" would not do here. */
export const sourceName = (c) => ((c.source ?? 'device') === 'device' ? 'Random number generator' : source(c.source)?.name ?? c.source);

// ---- The blind test: { other: the decoy's number, right } on a reading ----
/** A text without its hexagram's name, which most of the images and a few judgements give away. */
export const unnamed = (text, name) => text
  .replace(new RegExp(` This is (the )?${name}\\.`), '')
  .replace(new RegExp(`(\\bare )?\\b(being |the )?${name}\\b`, 'gi'), (_, are, the, at) => (at ? `${are ? 'are in ' : ''}this figure` : 'This figure'));
const tested = (c) => typeof c.blind?.right === 'boolean';
/** Which of the two readings was picked, or '' if this one was not tested. */
export function picked(c) {
  if (!tested(c)) return '';
  if (c.blind.right) return 'You picked the reading you cast.';
  const other = content.hexagrams[c.blind.other - 1];
  return `You picked the random one${other ? `, ${title(other)}` : ''}.`;
}
/** How all the tests in the journal have gone, or '' before the first. */
export function tally(casts) {
  const all = casts.filter(tested);
  if (!all.length) return '';
  const right = all.filter((c) => c.blind.right).length;
  const score = `Your score so far: ${right} of ${all.length}.`;
  if (all.length < 20) return `${score} Luck alone gets about half right. It takes at least 20 tests to mean much, so decide now how many you will do.`;
  const luck = atLeastByLuck(right, all.length) * 100;
  return `${score} Luck alone does at least that well ${luck < 1 ? 'less than 1' : Math.round(luck)}% of the time.`;
}

const METHOD = { coins: 'coin odds', yarrow: 'yarrow odds' };

const HEAD = { judgement: 'Judgement', image: 'Image', all: 'When all six lines change' };
const heading = (key) => HEAD[key] ?? `Line ${key}`;
const words = (x, key) => { const t = content.texts[x.number - 1]; return typeof key === 'number' ? t.lines[key - 1] : t[key]; };
const passage = (x, key, name = heading(key)) => {
  const t = words(x, key);
  return h('div', { class: 'passage' }, h('h4', {}, name), h('p', {}, t.en), h('p', { class: 'source', lang: 'zh-Hant' }, `${t.label ? `${t.label}：` : ''}${t.zh}`));
};

/** Everything the book says about one hexagram. */
export const fullText = (x) => [passage(x, 'judgement'), passage(x, 'image'), ...[1, 2, 3, 4, 5, 6].map((n) => passage(x, n)), x.number < 3 && passage(x, 'all')];

const RULE = [
  'No lines change, so read the judgement.', 'One line changes, so read that line.', 'Two lines change. Read both, giving more weight to the upper one.',
  'Three lines change. Read both judgements, starting with the first hexagram.', 'Four lines change. Read the two still lines of the second hexagram, giving more weight to the lower one.',
  'Five lines change. Read the one still line of the second hexagram.', 'All six lines change, so read the judgement of the second hexagram.',
];

const ruleFor = (c) => (whereToLook(c.lines)[0].text === 'all' ? 'All six lines change, and this hexagram has its own text for that.' : RULE[readCast(c.lines).changing.length]);

/** A finished cast. `look(number)` opens a hexagram. */
export function reading(c, look) {
  const r = readCast(c.lines);
  const of = { primary: info(r.primary), relating: info(r.relating) };
  const first = whereToLook(c.lines);
  const n = r.changing.length;
  const figure = (k, label) => h('button', { class: 'figure', onclick: () => look(of[k].number) },
    hexagram(r[k], { size: 84, changing: k === 'primary' ? r.changing : [], label: '' }),
    h('span', {}, h('small', {}, label), h('b', {}, title(of[k])), h('span', { class: 'chinese', lang: 'zh-Hant' }, of[k].chinese)));
  const s = source(c.source ?? 'device');
  return h('div', { class: 'reading' },
    c.question && h('p', { class: 'question' }, c.question),
    c.hope && h('p', { class: 'hope' }, `You were hoping: ${c.hope}`),
    h('div', { class: 'figures-pair' }, figure('primary', n ? 'You cast' : 'You cast, with no changing lines'), n > 0 && figure('relating', 'Changing to')),
    h('section', { class: 'first' }, h('h3', {}, 'Where to look first'), h('p', { class: 'small' }, ruleFor(c)),
      first.map((t) => passage(of[t.of], t.text, `${title(of[t.of])}, ${heading(t.text).toLowerCase()}`))),
    h('div', { class: 'split even' },
      h('section', {}, h('h3', {}, title(of.primary)), h('p', {}, of.primary.gloss), passage(of.primary, 'judgement'), passage(of.primary, 'image'), r.changing.map((i) => passage(of.primary, i, `Line ${i}, changing`))),
      n > 0 && h('section', {}, h('h3', {}, title(of.relating)), h('p', {}, of.relating.gloss), passage(of.relating, 'judgement'), passage(of.relating, 'image'))),
    h('details', {}, h('summary', {}, 'How this was cast'),
      h('p', {}, `${when(c)}. ${sourceName(c)}, ${c.source === 'coins' ? 'entered by hand' : `with ${METHOD[c.method]}`}. Lines from the bottom: ${c.lines.join(', ')}.`),
      tested(c) && h('p', {}, `You tested yourself before reading. ${picked(c)}`),
      c.reading && [h('p', {}, 'The reading used: ', h('span', { class: 'raw' }, c.reading)),
        h('p', { class: 'small' }, `The reading and the exact moment (${c.at}) were scrambled together with SHA-256, which spreads them evenly, and the result decided each line. The odds are the same for every source.`)],
      s?.url && h('p', { class: 'small' }, 'Data from ', h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.by), '.')));
}

/** The same reading as plain text, for copying. */
export function asText(c) {
  const r = readCast(c.lines);
  const a = info(r.primary);
  const b = info(r.relating);
  const line = (x, key, name = heading(key)) => `${name}: ${words(x, key).en}`;
  return [
    c.question ? `Question: ${c.question}` : null, c.hope ? `Hoping for: ${c.hope}` : null, `${when(c)}, ${sourceName(c)}`, `${title(a)}${r.changing.length ? `, changing to ${title(b)}` : ''}`,
    '', 'Where to look first', ruleFor(c), ...whereToLook(c.lines).map((t) => { const x = t.of === 'primary' ? a : b; return line(x, t.text, `${title(x)}, ${heading(t.text).toLowerCase()}`); }), '',
    title(a), a.gloss, line(a, 'judgement'), line(a, 'image'), ...r.changing.map((i) => line(a, i, `Line ${i}, changing`)),
    r.changing.length === 6 && a.number < 3 && line(a, 'all'),
    ...(r.changing.length ? ['', `Changing to ${title(b)}`, b.gloss, line(b, 'judgement'), line(b, 'image')] : []),
    c.note ? `\nNotes: ${c.note}` : null,
  ].filter((x) => typeof x === 'string').join('\n');
}

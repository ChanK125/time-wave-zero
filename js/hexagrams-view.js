import {
  KING_WEN, fuxiOrder, mawangduiOrder, jingFangOrder, complement, inverse, nuclear,
} from './engine.js';
import { content } from './state.js';
import { h, select, hexagram, calm } from './util.js';
import { info, fullText } from './reading.js';

const ORDERS = { kingwen: () => KING_WEN, fuxi: fuxiOrder, mawangdui: mawangduiOrder, jingfang: jingFangOrder };
const ORIGIN = {
  kingwen: 'The traditional order. A Han dynasty text from the tomb of the Marquis of Haihun numbers its hexagrams this way. That is the earliest firm evidence for it.',
  fuxi: 'Counts from 0 to 63 in binary. The idea is credited to Shao Yong in the 11th century; the oldest known drawings date from about 1200.',
  mawangdui: 'From a silk copy made about 175 BC and found in a tomb at Mawangdui. It is grouped by the upper three lines.',
  jingfang: 'A scheme credited to Jing Fang, of the 1st century BC. Each group of eight starts from a doubled figure.',
};
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** All 64 figures, with the complete text of the chosen one. */
export function browsePanel() {
  let current = 1;
  let order = 'kingwen';
  let query = '';

  const grid = h('div', { class: 'grid' });
  function drawGrid() {
    const q = plain(query.trim());
    const list = ORDERS[order]().map(info).filter((x) => !q || String(x.number) === q || plain(`${x.name} ${x.pinyin} ${x.chinese}`).includes(q));
    grid.replaceChildren(...(list.length ? list.map((x) => h('button', {
      class: 'hex', 'aria-pressed': String(x.number === current), onclick: () => choose(x.number, true),
    }, hexagram(x.lines, { size: 40, label: '' }), h('b', {}, x.number), h('span', {}, x.name))) : [h('p', {}, 'No hexagram matches that.')]));
  }

  const detail = h('section', { class: 'detail', tabIndex: -1, 'aria-label': 'Chosen hexagram' });
  const jump = (label, hex, i) => { const x = info(hex); return h('li', {}, h('button', { onclick: () => { choose(x.number); detail.querySelectorAll('.related button')[i].focus(); } }, hexagram(hex, { size: 28, label: '' }), h('span', {}, h('small', {}, label), `${x.number}. ${x.name}`))); };
  function drawDetail() {
    const x = content.hexagrams[current - 1];
    const tri = (k) => content.trigrams.find((t) => t.key === k);
    const flip = (i) => x.lines.slice(0, i) + (x.lines[i] === '1' ? '0' : '1') + x.lines.slice(i + 1);
    detail.replaceChildren(
      h('div', { class: 'big' },
        h('div', { class: 'lines', role: 'group', 'aria-label': 'The six lines. Choose one to flip it.' },
          [5, 4, 3, 2, 1, 0].map((i) => h('button', { class: x.lines[i] === '1' ? 'yang' : 'yin', 'aria-label': `Line ${i + 1}, ${x.lines[i] === '1' ? 'solid' : 'broken'}. Flip it.`, onclick: () => { choose(info(flip(i)).number); detail.querySelectorAll('.lines button')[5 - i].focus(); } }, h('i', {}), h('i', {})))),
        h('div', {}, h('p', { class: 'chinese', lang: 'zh-Hant' }, x.chinese), h('p', {}, x.pinyin), h('h2', {}, `${x.number}. ${x.name}`))),
      h('p', { class: 'lead' }, x.gloss),
      h('p', {}, `${tri(x.upper).image} (${tri(x.upper).chinese}, ${tri(x.upper).quality}) above ${tri(x.lower).image.toLowerCase()} (${tri(x.lower).chinese}, ${tri(x.lower).quality}).`),
      h('p', { class: 'small' }, 'Click a line to flip it and move to a neighbouring hexagram.'),
      h('ul', { class: 'related' },
        jump('Upside down', inverse(x.lines), 0), jump('Opposite, all lines flipped', complement(x.lines), 1), jump('Nuclear, from the inner four lines', nuclear(x.lines), 2)),
      h('h3', {}, 'The text'), h('div', {}, fullText(x)));
  }
  function choose(n, reveal) {
    current = n;
    drawDetail();
    grid.querySelectorAll('.hex').forEach((b) => b.setAttribute('aria-pressed', String(+b.querySelector('b').textContent === n)));
    if (reveal && innerWidth < 900) detail.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
  }

  const origin = h('p', { class: 'small', role: 'status' }, ORIGIN[order]);
  const el = h('div', { class: 'band split' },
    h('div', {}, h('p', {}, 'Six lines, each solid or broken, give 64 figures. The names, short readings and plain English were written for this app from the Chinese text, which is shown beside them.'), h('div', { class: 'row' },
      select('Order', [['kingwen', 'King Wen, traditional'], ['fuxi', 'Fuxi, binary'], ['mawangdui', 'Mawangdui, silk text'], ['jingfang', 'Jing Fang, palaces']], order, (v) => { order = v; origin.textContent = ORIGIN[v]; drawGrid(); }),
      h('label', { class: 'field', for: 'find' }, h('span', {}, 'Find'), h('input', { id: 'find', type: 'search', size: 24, placeholder: 'Number, name or pinyin', oninput: (e) => { query = e.target.value; drawGrid(); } }))), origin, grid),
    detail);
  drawGrid(); drawDetail();
  return Object.assign(el, { choose, detail });
}

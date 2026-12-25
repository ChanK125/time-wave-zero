import {
  KING_WEN, fuxiOrder, mawangduiOrder, jingFangOrder, complement, inverse, nuclear, kingWenNumber, castLine, readCast,
} from './engine.js';
import { state, content, update } from './state.js';
import { h, select, segments, hexagram, calm } from './util.js';

const ORDERS = { kingwen: () => KING_WEN, fuxi: fuxiOrder, mawangdui: mawangduiOrder, jingfang: jingFangOrder };
const ODDS = { coins: [2, 6, 6, 2], yarrow: [1, 5, 7, 3] };
const LINE = { 6: 'old yin, changing', 7: 'young yang', 8: 'young yin', 9: 'old yang, changing' };
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Uniform numbers in [0, 1) from the system's randomness. */
const chance = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export function hexagramsView() {
  let current = 1;
  let order = 'kingwen';
  let query = '';
  let method = 'coins';
  let casting = 0;
  const info = (hex) => content.hexagrams[kingWenNumber(hex) - 1];

  const grid = h('div', { class: 'grid' });
  function drawGrid() {
    const q = plain(query.trim());
    const list = ORDERS[order]().map(info).filter((x) => !q || String(x.number) === q || plain(`${x.name} ${x.pinyin} ${x.chinese}`).includes(q));
    grid.replaceChildren(...(list.length ? list.map((x) => h('button', {
      class: 'hex', 'aria-pressed': String(x.number === current), onclick: () => choose(x.number, true),
    }, hexagram(x.lines, { size: 40, label: '' }), h('b', {}, x.number), h('span', {}, x.name))) : [h('p', {}, 'No hexagram matches that.')]));
  }

  const detail = h('section', { class: 'detail', 'aria-label': 'Chosen hexagram' });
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
        jump('Upside down', inverse(x.lines), 0), jump('Opposite, all lines flipped', complement(x.lines), 1), jump('Nuclear, from the inner four lines', nuclear(x.lines), 2)));
  }
  function choose(n, reveal) {
    current = n;
    drawDetail();
    grid.querySelectorAll('.hex').forEach((b) => b.setAttribute('aria-pressed', String(+b.querySelector('b').textContent === n)));
    if (reveal && innerWidth < 900) detail.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
  }

  // ---- Casting ----
  const table = h('div', { class: 'cast' });
  const spoken = h('p', { class: 'unseen', role: 'status' });
  const odds = h('div', { class: 'odds' });
  const recent = h('ul', { class: 'recent' });
  function drawOdds() {
    odds.replaceChildren(h('h3', {}, method === 'coins' ? 'The odds with three coins' : 'The odds with yarrow stalks'),
      ...ODDS[method].map((n, i) => h('div', { class: 'odd' }, h('span', {}, `${i + 6}, ${LINE[i + 6]}`), h('div', { class: 'track' }, h('i', { style: `width:${(n / 7) * 100}%` })), h('b', {}, `${n} in 16`))),
      h('p', { class: 'small' }, method === 'coins'
        ? 'Each coin counts 2 or 3. Both kinds of changing line are equally likely.'
        : 'This gives the exact odds of the stalk method. Solid lines change three times as often as broken ones.'));
  }
  function drawRecent() {
    recent.replaceChildren(...state.casts.slice(0, 8).map((c) => {
      const r = readCast(c.lines);
      const a = info(r.primary);
      const b = info(r.relating);
      return h('li', {}, h('button', { onclick: () => showCast(c, 6) }, hexagram(r.primary, { size: 24, changing: r.changing, label: '' }),
        h('span', {}, `${a.number}. ${a.name}${r.changing.length ? ` to ${b.number}. ${b.name}` : ''}`, h('small', {}, `${c.when}, ${c.method}`))));
    }));
    recentBox.hidden = !state.casts.length;
  }
  function showCast(c, upTo) {
    const shown = c.lines.slice(0, upTo);
    const done = upTo === 6;
    const r = readCast(c.lines);
    const a = info(r.primary);
    const b = info(r.relating);
    // One sentence for screen readers at the end, not six readings of a growing list.
    spoken.textContent = !done ? '' : `${a.number}. ${a.name}. ${r.changing.length ? `Changing lines: ${r.changing.join(', ')}, leading to ${b.number}. ${b.name}.` : 'No changing lines.'}`;
    table.replaceChildren(
      h('ol', { class: 'throws' }, [5, 4, 3, 2, 1, 0].map((i) => h('li', { class: i < shown.length ? '' : 'waiting' },
        i < shown.length ? [hexagram(c.lines[i] % 2 ? '1' : '0', { size: 120, changing: c.lines[i] === 6 || c.lines[i] === 9 ? [1] : [], label: '' }), h('span', {}, `${c.lines[i]}, ${LINE[c.lines[i]]}`)] : h('span', {}, `Line ${i + 1}`)))),
      done && h('div', { class: 'result' },
        h('h3', {}, `${a.number}. ${a.name} `, h('span', { lang: 'zh-Hant' }, a.chinese)), h('p', {}, a.gloss),
        r.changing.length
          ? [h('p', {}, h('b', {}, r.changing.length === 1 ? `Line ${r.changing[0]} is changing` : `Lines ${r.changing.join(', ')} are changing`), `, which leads to ${b.number}. ${b.name}.`), h('p', {}, b.gloss)]
          : h('p', {}, 'No lines are changing, so the reading rests here.'),
        h('button', { onclick: () => { choose(a.number); detail.scrollIntoView({ block: 'center' }); } }, `Look at ${a.name}`)));
  }
  function cast() {
    clearInterval(casting);
    const c = { method: method === 'coins' ? 'coins' : 'yarrow', when: new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), lines: Array.from({ length: 6 }, () => castLine(method, chance)) };
    const finish = () => { update({ casts: [c, ...state.casts].slice(0, 30) }); drawRecent(); };
    if (calm()) { showCast(c, 6); finish(); return; }
    let n = 1;
    showCast(c, n);
    casting = setInterval(() => { n++; showCast(c, n); if (n === 6) { clearInterval(casting); finish(); } }, 420);
  }

  const recentBox = h('div', {}, h('h3', {}, 'Recent casts'), recent,
    h('button', { class: 'quiet', onclick: () => { update({ casts: [] }); drawRecent(); } }, 'Clear these'));
  const el = h('div', { class: 'view' },
    h('div', { class: 'band' }, h('h1', {}, 'The 64 hexagrams'),
      h('p', { class: 'lead' }, 'Six lines, each solid or broken, give 64 figures. The names and short readings here were written for this app.')),
    h('div', { class: 'band split' },
      h('div', {}, h('div', { class: 'row' },
        select('Order', [['kingwen', 'King Wen, traditional'], ['fuxi', 'Fuxi, binary'], ['mawangdui', 'Mawangdui, silk text'], ['jingfang', 'Jing Fang, palaces']], order, (v) => { order = v; drawGrid(); }),
        h('label', { class: 'field', for: 'find' }, h('span', {}, 'Find'), h('input', { id: 'find', type: 'search', placeholder: 'Number, name or pinyin', oninput: (e) => { query = e.target.value; drawGrid(); } }))), grid),
      detail),
    h('div', { class: 'band' }, h('h2', {}, 'Cast a reading'),
      h('p', {}, 'Six throws build a hexagram from the bottom up. A 6 or a 9 is a changing line, which turns into its opposite and points to a second hexagram. The odds describe chance, not prediction.'),
      h('div', { class: 'row' }, segments('How to cast', [['coins', 'Three coins'], ['yarrow', 'Yarrow stalks']], method, (v) => { method = v; drawOdds(); }), h('button', { class: 'primary', onclick: cast }, 'Cast')),
      spoken, h('div', { class: 'split even' }, table, h('div', {}, odds, recentBox))));
  drawGrid(); drawDetail(); drawOdds(); drawRecent();
  table.append(h('p', { class: 'empty' }, 'Think of a question, then cast.'));
  el.show = drawRecent;
  return el;
}

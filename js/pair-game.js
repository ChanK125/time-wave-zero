import { KING_WEN, PAIRING, partnersOf, traditionalPartner, hamming, kingWenNumber } from './engine.js';
import { h, select, hexagram } from './util.js';
import { info } from './reading.js';

const RULES = [['traditional', 'Upside down or opposite'], ['opposite', 'Opposite only'], ['both', 'Upside down, opposite or both']];
const TRADITIONAL = PAIRING.traditional.best;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Lines changed by all the pairs. `pairs` maps each paired hexagram to its partner. */
export const cost = (pairs) => [...pairs].reduce((sum, [a, b]) => sum + hamming(a, b), 0) / 2;

const same = (a, b) => a.size === b.size && [...a].every(([x, y]) => b.get(x) === y);

/** What to say once all 32 pairs are made. */
export function verdict(rule, total) {
  const { best } = PAIRING[rule];
  const done = `All 32 pairs are made, and ${total} lines changed.`;
  if (total > best) return `${done} That is ${total - best} more than the best possible, ${best}.`;
  if (rule === 'traditional') return `${done} That is the traditional pairing, and the cheapest one this rule allows.`;
  if (rule === 'both') return `${done} That is the least possible, ${TRADITIONAL - total} fewer than the traditional ${TRADITIONAL}.`;
  return `${done} That is the best possible, and the only total this rule allows.`;
}

/** Pair up all 64 hexagrams and change as few lines as possible. */
export function pairGame() {
  let rule = 'traditional';
  let pairs = new Map();
  let chosen = null;
  let past = []; // earlier pairs, for taking a move back

  const free = (hex) => partnersOf(hex, rule).filter((x) => !pairs.has(x));
  const numbers = (list) => list.map(kingWenNumber).sort((a, b) => a - b);

  function options(hex) {
    const n = kingWenNumber(hex);
    const open = numbers(free(hex));
    const all = numbers(partnersOf(hex, rule));
    return open.length ? `Hexagram ${n} can pair with ${open.join(' or ')}.`
      : `No partner is free for hexagram ${n}. It can only pair with ${all.join(' or ')}. Choose ${all.length > 1 ? 'one of those' : 'that one'} to take its pair apart.`;
  }

  const say = h('p', { class: 'said', role: 'status' });
  const score = h('p', { class: 'readout-line' });
  const tiles = new Map(KING_WEN.map((hex) => [hex, h('button', { class: 'hex', onclick: () => press(hex) },
    hexagram(hex, { size: 34, label: '' }), h('b', {}, kingWenNumber(hex)), h('span', {}))]));
  const grid = h('div', { class: 'pairs', role: 'group', 'aria-label': 'The 64 hexagrams', onkeydown: move }, [...tiles.values()]);
  const back = h('button', { onclick: () => {
    if (!past.length) { say.textContent = 'There is nothing to take back.'; return; }
    pairs = past.pop(); chosen = null; draw('Taken back.');
  } }, 'Take back');
  const tradition = h('button', { onclick: () => change(new Map(KING_WEN.map((x) => [x, traditionalPartner(x)])), '') }, 'Use the traditional pairs');
  const again = h('button', { class: 'quiet', onclick: () => change(new Map(), 'Started again.') }, 'Start again');

  function change(next, message) {
    if (!same(next, pairs)) past.push(pairs); // so that taking back always changes something
    pairs = next;
    draw(typeof message === 'function' ? message() : message);
  }

  function press(hex) {
    const n = kingWenNumber(hex);
    const partner = pairs.get(hex);
    if (partner) {
      const next = new Map(pairs);
      next.delete(hex); next.delete(partner);
      change(next, () => `${n} and ${kingWenNumber(partner)} are no longer a pair.${chosen ? ` ${options(chosen)}` : ''}`);
    } else if (chosen === hex) {
      chosen = null;
      draw(`Hexagram ${n} is no longer chosen.`);
    } else if (chosen && partnersOf(chosen, rule).includes(hex)) {
      const other = chosen;
      chosen = null;
      change(new Map([...pairs, [hex, other], [other, hex]]), `${kingWenNumber(other)} and ${n} are a pair. ${count(hamming(hex, other), 'line')} changed.`);
    } else {
      chosen = hex;
      draw(options(hex));
    }
  }

  /** Buttons are changed in place, so keyboard focus stays where it is. */
  function draw(message) {
    if (pairs.has(chosen)) chosen = null;
    const open = chosen ? free(chosen) : [];
    for (const [hex, tile] of tiles) {
      const partner = pairs.get(hex);
      const lines = open.includes(hex) && count(hamming(hex, chosen), 'line');
      const x = info(hex);
      tile.classList.toggle('paired', !!partner);
      tile.classList.toggle('offer', !!lines);
      tile.setAttribute('aria-pressed', String(hex === chosen));
      tile.lastChild.textContent = partner ? `with ${kingWenNumber(partner)}` : lines || (hex === chosen ? 'chosen' : '');
      tile.setAttribute('aria-label', `${x.number}. ${x.name}${partner ? `, paired with ${kingWenNumber(partner)}` : lines ? `, can pair with ${kingWenNumber(chosen)}, changes ${lines}` : ''}`);
    }
    const total = cost(pairs);
    score.textContent = `${pairs.size / 2} of 32 pairs, ${count(total, 'line')} changed. The best possible total under this rule is ${PAIRING[rule].best}.`;
    say.textContent = pairs.size === 64 ? verdict(rule, total) : message;
    tradition.hidden = rule === 'opposite';
  }

  /** Arrow keys step through the grid as it is laid out. */
  function move(e) {
    const all = [...tiles.values()];
    const i = all.indexOf(e.target);
    const columns = all.filter((t) => t.offsetTop === all[0].offsetTop).length;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.key];
    if (i < 0 || !step || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    all[i + step]?.focus();
  }

  draw('Choose a hexagram to see its partners.');
  return h('div', { class: 'band' },
    h('p', {}, 'The traditional order puts the hexagrams in 32 pairs. Can you pair all 64 and change fewer lines?'),
    h('div', { class: 'row' }, select('Partners may be', RULES, rule, (v) => { rule = v; pairs = new Map(); past = []; chosen = null; draw('Started again with the new rule.'); })),
    h('p', { class: 'small' }, 'Choose a hexagram, then one of its partners. Choose a paired hexagram to take its pair apart. The arrow keys move between hexagrams.'),
    grid,
    h('div', { class: 'score' }, score, say, h('div', { class: 'row' }, back, tradition, again)),
    h('p', { class: 'small' }, 'The totals 120, 192 and 96 come from a 2026 preprint by Alejandro Radisic, and this app’s tests confirm them.'));
}

import {
  KING_WEN, fuxiOrder, mawangduiOrder, jingFangOrder, huangTiOrder, randomSequence, randomClosingSequence,
  firstOrderDifference, closure, overlay, dataSet, interpolate, kingWenNumber,
} from './engine.js';
import { state, content, update, frame } from './state.js';
import { h, select, toggle, hexagram, canvas, colours } from './util.js';

const ORDERS = {
  kingwen: ['King Wen, the traditional order', () => KING_WEN],
  fuxi: ['Fuxi, binary counting', fuxiOrder],
  mawangdui: ['Mawangdui silk manuscript', mawangduiOrder],
  jingfang: ['Jing Fang’s Eight Palaces', jingFangOrder],
  huangti: ['Huang Ti, a modern joke', huangTiOrder],
  shuffled: ['Shuffled pairs', () => randomSequence(Math.random, true)],
};

export function buildView(goTo) {
  let id = 'kingwen';
  let seq = KING_WEN;
  let twist = true;
  let levels = 2;
  let focus = 4;
  let calc;
  const work = () => {
    const steps = firstOrderDifference(seq);
    calc = { steps, close: closure(steps), lay: overlay(steps, twist), set: dataSet(steps, twist) };
  };

  const strip = h('div', { class: 'strip scroll', role: 'list', tabindex: 0, 'aria-label': 'The hexagrams in order, with the number of lines that change at each step' });
  const stepNote = h('p', { class: 'note' });

  const layPlot = canvas({ class: 'chart', role: 'img', 'aria-label': 'The step graph and its half-turned copy' }, (ctx, W, H) => {
    const c = colours();
    const { steps, lay } = calc;
    const at = (i) => steps[(((i - 1) % 64) + 64) % 64];
    const X = (j) => 26 + (j / 64) * (W - 36);
    // A single step can be larger than the total, which sends the turned copy below zero.
    const top = Math.max(lay.total, ...steps);
    const low = Math.min(0, lay.total - Math.max(...steps));
    const Y = (v) => H - 26 - ((v - low) / (top - low)) * (H - 44);
    const line = (get, colour) => {
      ctx.strokeStyle = colour; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.beginPath();
      for (let j = 0; j <= 64; j++) ctx.lineTo(X(j), Y(get(j)));
      ctx.stroke();
    };
    ctx.fillStyle = c.r1;
    ctx.beginPath();
    for (let j = 0; j <= 64; j++) ctx.lineTo(X(j), Y(at(j - 1)));
    for (let j = 64; j >= 0; j--) ctx.lineTo(X(j), Y(lay.total - at(-j)));
    ctx.fill();
    line((j) => at(j - 1), c.deep);
    line((j) => lay.total - at(-j), c.r3);
    ctx.fillStyle = c.muted;
    ctx.textAlign = 'right';
    for (let v = 0; v <= top; v += 3) ctx.fillText(v, 18, Y(v) + 4);
    ctx.textAlign = 'center';
    for (let j = 0; j <= 64; j += 16) ctx.fillText(j, X(j), H - 6);
    ctx.fillStyle = c.accent;
    ctx.fillRect(X(focus) - 1, 8, 2, H - 34);
  });
  const layNote = h('p', { class: 'readout-line' });
  const pickPlace = h('input', { id: 'place', type: 'range', min: '0', max: '63', value: '4', oninput: (e) => { focus = +e.target.value; paintLay(); } });
  function paintLay() {
    const { lay } = calc;
    const d = lay.dist[focus];
    layNote.textContent = `At place ${focus} the lines are ${Math.abs(d)} apart${d < 0 ? ` (crossed over, so it counts as −${-d})` : ''} and their slopes differ by ${lay.slope[focus]}.`;
    pickPlace.setAttribute('aria-valuetext', layNote.textContent);
    layPlot.redraw();
  }

  const bars = canvas({ class: 'chart', role: 'img', 'aria-label': 'The 384 numbers as bars' }, (ctx, W, H) => {
    const c = colours();
    const { set, lay } = calc;
    const max = Math.max(...set);
    const bw = W / 384;
    for (let k = 0; k < 384; k++) {
      const parts = [Math.abs(lay.dist[k % 64] + 3 * lay.dist[Math.floor(k / 3) % 64] + 6 * lay.dist[Math.floor(k / 6)])];
      const full = (set[k] / max) * (H - 10);
      const d = (parts[0] / max) * (H - 10);
      ctx.fillStyle = c.r2;
      ctx.fillRect(k * bw, H - full, Math.max(bw - 0.4, 0.6), full);
      ctx.fillStyle = c.r5;
      ctx.fillRect(k * bw, H - d, Math.max(bw - 0.4, 0.6), d);
    }
  });

  const sumPlot = canvas({ class: 'chart', role: 'img', 'aria-label': 'The sum of the chosen number of levels' }, (ctx, W, H) => {
    const c = colours();
    const { set } = calc;
    // One full cycle of 384 days, from coarse to fine.
    const f = (x, n) => { let s = 0; for (let p = 64, i = 0; i < n; i++, p /= 64) s += interpolate(set, x / p) * p; return s; };
    let max = 1;
    const cols = [];
    for (let i = 0; i <= W; i++) cols.push(384 * (1 - i / W));
    for (const x of cols) max = Math.max(max, f(x, 4));
    ['r1', 'r2', 'r3', 'r4'].forEach((name, k) => {
      const n = levels - k;
      if (n < 1) return;
      ctx.fillStyle = c[name];
      ctx.beginPath();
      ctx.moveTo(0, H);
      cols.forEach((x, i) => ctx.lineTo(i, H - (f(x, n) / max) * (H - 12)));
      ctx.lineTo(W, H);
      ctx.fill();
    });
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    cols.forEach((x, i) => ctx.lineTo(i, H - (f(x, levels) / max) * (H - 12)));
    ctx.stroke();
  });
  const levelNote = h('p', { class: 'readout-line' });
  const levelInput = h('input', { id: 'levels', type: 'range', min: '1', max: '4', value: '2', oninput: (e) => { levels = +e.target.value; paintSum(); } });
  const LEVELS = ['One copy of the 384 numbers, stretched 64 times.', 'A second copy at its natural size, added on top.', 'A third, 64 times smaller.', 'A fourth, smaller again. From here the changes are too small to see, but they never end.'];
  function paintSum() { levelNote.textContent = LEVELS[levels - 1]; levelInput.setAttribute('aria-valuetext', levelNote.textContent); sumPlot.redraw(); }

  const verdict = h('div', { class: 'verdict', role: 'status' });
  const after = h('div', {});
  function refresh() {
    work();
    const { steps, close } = calc;
    strip.replaceChildren(...seq.map((hex, i) => {
      const n = kingWenNumber(hex);
      const info = content.hexagrams[n - 1];
      return h('div', { role: 'listitem', class: 'cell', title: `${n}. ${info.name}` },
        hexagram(hex, { size: 34, label: `Hexagram ${n}, ${info.name}` }), h('span', {}, n),
        h('b', { style: `height:${steps[i] * 9}px`, 'aria-label': `${steps[i]} lines change` }, steps[i]));
    }));
    const even = steps.filter((d) => d % 2 === 0).length;
    stepNote.textContent = `${even} of the 64 steps change an even number of lines and ${64 - even} an odd number. ${steps.includes(5) ? `${steps.filter((d) => d === 5).length} change five lines.` : 'None changes five lines.'}`;
    verdict.className = `verdict ${close.closes ? 'good' : 'bad'}`;
    verdict.replaceChildren(...(close.closes
      ? [h('p', {}, h('b', {}, 'This order closes. '), `At place 0 the two lines meet with the same slope, because both ends total ${close.start}. That makes the first numbers zero, which is what lets the endless sum settle on a value.`),
        h('button', { class: 'primary', onclick: send }, 'Show this wave')]
      : [h('p', {}, h('b', {}, 'This order cannot make a wave. '), `Its two ends total ${close.start} and ${close.end}, and they would need to be equal. The first numbers are not zero, and the endless sum grows without limit.`),
        h('button', { class: 'primary', onclick: () => { seq = randomClosingSequence(Math.random); id = 'shuffled'; picker.querySelector('select').value = id; refresh(); verdict.querySelector('button').focus(); } }, 'Shuffle until one closes')]));
    after.classList.toggle('off', !close.closes);
    paintLay();
    bars.redraw();
    paintSum();
  }
  function send() {
    const name = id === 'kingwen' ? (twist ? 'Made in Build: King Wen' : 'Made in Build: no half twist') : `Made in Build: ${ORDERS[id][0].split(',')[0]}`;
    frame(24576);
    update({ custom: { name, values: calc.set }, set: 'custom', compare: 'kelley' });
    goTo('wave');
  }
  const picker = select('Order of the hexagrams', Object.entries(ORDERS).map(([k, v]) => [k, v[0]]), id, (v) => { id = v; seq = ORDERS[v][1](); refresh(); });

  const el = h('div', { class: 'view' },
    h('div', { class: 'band' }, h('h1', {}, 'From hexagrams to wave'),
      h('p', { class: 'lead' }, 'Four steps turn 64 hexagrams into an endless curve. Change any of them and see what survives.')),
    h('section', { class: 'band' }, h('h2', {}, 'Count the lines that change'),
      h('p', {}, 'Go through the hexagrams in order and count how many of the six lines differ from one to the next. The last step runs from the end back to the beginning.'),
      h('div', { class: 'row' }, picker, h('button', { onclick: () => { seq = randomSequence(Math.random, true); id = 'shuffled'; picker.querySelector('select').value = id; refresh(); } }, 'Shuffle the pairs')),
      strip, stepNote),
    h('section', { class: 'band' }, h('h2', {}, 'Lay the graph over its own half turn'),
      h('p', {}, 'Draw the 64 counts as a line, rotate a copy by 180 degrees and slide it on top. At each place, measure how far apart the two lines are and how much their slopes differ.'),
      layPlot,
      h('label', { class: 'field', for: 'place' }, h('span', {}, 'Place along the graph'), pickPlace), layNote,
      toggle('Apply the half twist', twist, (v) => { twist = v; refresh(); }),
      h('p', { class: 'note' }, 'The half twist reverses the sign of half the slopes. It was missing from the published description, and in 1996 Matthew Watkins showed that nothing justifies it. Switch it off to see how much it matters.'),
      verdict),
    after,
  );
  after.append(
    h('section', { class: 'band' }, h('h2', {}, 'Stack it at three sizes'),
      h('p', {}, 'Read the measurements for single lines, for groups of three and for groups of six, weight them 1, 3 and 6, and add. The result is 384 numbers, one for each line of the 64 hexagrams. Dark is the part from distance, light the part from slope.'),
      bars),
    h('section', { class: 'band' }, h('h2', {}, 'Add copies for ever'),
      h('p', {}, 'Join the 384 numbers into a line. Add a copy 64 times smaller, then another, without end, and copies 64 times larger too. The result repeats its own shape at every power of 64.'),
      sumPlot, h('label', { class: 'field', for: 'levels' }, h('span', {}, 'Copies added'), levelInput), levelNote),
  );
  refresh();
  el.show = () => { layPlot.redraw(); bars.redraw(); sumPlot.redraw(); };
  return el;
}

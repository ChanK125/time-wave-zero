import { KING_WEN, fuxiOrder, mawangduiOrder, jingFangOrder, hamming, binaryValue, kingWenNumber, relatedCurve, CODES, codeDistance } from './engine.js';
import { content, setValues } from './state.js';
import { h, select, segments, canvas, colours, hexagram, calm } from './util.js';

const ORDERS = { kingwen: ['King Wen', () => KING_WEN], fuxi: ['Fuxi', fuxiOrder], mawangdui: ['Mawangdui', mawangduiOrder], jingfang: ['Jing Fang', jingFangOrder] };
const CUBE = fuxiOrder();
/** Marks for hexagrams 0, 1 and 2 lines from a code: a square, a dot and an open triangle. */
const MARKS = ['M-7-7H7V7H-7Z', 'M-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0Z', 'M0-9L8.5 6H-8.5Z'];
const NS = 'http://www.w3.org/2000/svg';
function markIcon(d) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-11 -11 22 22');
  svg.setAttribute('class', `mark mark${d}`);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', MARKS[d]);
  svg.append(path);
  return svg;
}

export function mathsView() {
  // ---- The cube ----
  let path = 'kingwen';
  let code = null; // one of CODES, when the corners are coloured by it
  let angle = 0.6;
  let spin = !calm();
  let picked = ['111111', '101010'];
  let spots = [];
  const cube = canvas({ class: 'chart cube', role: 'img', 'aria-label': 'The 64 hexagrams as corners of a six-dimensional cube, flattened to the page' }, (ctx, W, H) => {
    const c = colours();
    const R = Math.min(W, H) / 2 - 24;
    const planes = [[0, 3, 1], [1, 4, 0.62], [2, 5, 0.38], [0, 1, 0.21]];
    const pts = CUBE.map((hex) => {
      const v = [...hex].map((b) => (b === '1' ? 1 : -1));
      for (const [i, j, rate] of planes) {
        const t = angle * rate;
        [v[i], v[j]] = [v[i] * Math.cos(t) - v[j] * Math.sin(t), v[i] * Math.sin(t) + v[j] * Math.cos(t)];
      }
      let x = 0;
      let y = 0;
      v.forEach((q, k) => { x += q * Math.cos((k * Math.PI) / 6); y += q * Math.sin((k * Math.PI) / 6); });
      return { hex, x, y };
    });
    const max = 4.6;
    spots = pts.map((p) => ({ hex: p.hex, x: W / 2 + (p.x / max) * R, y: H / 2 + (p.y / max) * R }));
    ctx.strokeStyle = c.r1;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 64; i++) for (let b = 0; b < 6; b++) { const j = i ^ (1 << b); if (j > i) { ctx.moveTo(spots[i].x, spots[i].y); ctx.lineTo(spots[j].x, spots[j].y); } }
    ctx.stroke();
    if (path) {
      ctx.strokeStyle = c.deep;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ORDERS[path][1]().forEach((hex) => { const p = spots[binaryValue(hex)]; ctx.lineTo(p.x, p.y); });
      ctx.stroke();
    }
    for (const p of spots) {
      const on = picked.includes(p.hex);
      if (code) {
        const d = codeDistance(p.hex, code);
        const shape = new Path2D(MARKS[d]);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.lineWidth = d === 2 ? 2 : 3;
        ctx.strokeStyle = d === 2 ? c.ink : c.bg; // a pale edge lifts the filled marks off the lines
        ctx.fillStyle = [c.deep, c.muted, c.bg][d];
        ctx.stroke(shape);
        ctx.fill(shape);
        if (d === 2) ctx.stroke(shape);
        if (on) {
          ctx.lineWidth = 4;
          ctx.strokeStyle = c.accent;
          ctx.beginPath();
          ctx.arc(0, 0, 15, 0, 7);
          ctx.stroke();
        }
        ctx.restore();
        continue;
      }
      ctx.fillStyle = on ? c.accent : c.deep;
      ctx.beginPath();
      ctx.arc(p.x, p.y, on ? 8 : 4, 0, 7);
      ctx.fill();
    }
  });
  cube.addEventListener('click', (e) => {
    const near = spots.map((s) => ({ s, d: Math.hypot(s.x - e.offsetX, s.y - e.offsetY) })).sort((p, q) => p.d - q.d)[0];
    if (near && near.d < 24 && near.s.hex !== picked[1]) { picked = [picked[1], near.s.hex]; drawPair(); cube.redraw(); }
  });
  const pair = h('div', { class: 'pair', role: 'status' });
  const pathNote = h('p', { class: 'note' });
  const corners = ['Compare', 'With'].map((label, i) => select(label, content.hexagrams.map((x) => [x.lines, `${x.number}. ${x.name}`]), picked[i],
    (v) => { picked[i] = v; drawPair(); cube.redraw(); }));
  function drawPair() {
    corners.forEach((field, i) => { field.querySelector('select').value = picked[i]; });
    const [a, b] = picked.map((p) => content.hexagrams[kingWenNumber(p) - 1]);
    const d = hamming(...picked);
    pair.replaceChildren(...[a, b].map((x) => h('div', {}, hexagram(x.lines, { size: 56, label: '' }), h('span', {}, `${x.number}. ${x.name}`))),
      h('p', {}, h('strong', {}, `${d} ${d === 1 ? 'step' : 'steps'} apart`), ` because ${d} ${d === 1 ? 'line differs' : 'lines differ'}.`));
  }
  function drawPath() {
    if (!path) { pathNote.textContent = 'Each edge joins two hexagrams that differ by a single line. There are 192.'; return; }
    const seq = ORDERS[path][1]();
    const total = seq.slice(1).reduce((n, hex, i) => n + hamming(hex, seq[i]), 0);
    pathNote.textContent = `${ORDERS[path][0]} changes ${total} lines over its 63 steps, ${(total / 63).toFixed(2)} on average. The shortest possible tour changes one line at a time, 63 in all.`;
  }
  const codeNote = h('div', { hidden: true });
  function drawCode() {
    codeNote.hidden = !code;
    if (!code) return;
    const at = [[], [], []];
    for (const hex of CUBE) at[codeDistance(hex, code)].push(kingWenNumber(hex));
    const list = (n) => n.sort((a, b) => a - b).join(', ');
    codeNote.replaceChildren(
      h('ul', { class: 'legend' },
        h('li', {}, markIcon(0), h('span', {}, `${at[0].length} in the code: ${list(at[0])}`)),
        h('li', {}, markIcon(1), h('span', {}, `${at[1].length} one line away: all the rest`)),
        h('li', {}, markIcon(2), h('span', {}, `${at[2].length} two lines away: ${list(at[2])}`))),
      h('p', {}, 'These eight hexagrams differ from each other in at least three lines, so any single wrong line can be put right. Four are doubled trigrams, the most such a set can hold. Only two sets manage it. From a 2026 preprint by Jon-Lark Kim; it says nothing about prediction.'));
  }
  let shown = false;
  let last = 0;
  function tick(t) {
    if (!shown) return;
    if (spin && !document.hidden) { angle += Math.min(50, t - last) * 0.00012; cube.redraw(); }
    last = t;
    requestAnimationFrame(tick);
  }
  const spinButton = h('button', { onclick: () => { spin = !spin; spinButton.textContent = spin ? 'Pause' : 'Turn'; } }, spin ? 'Pause' : 'Turn');

  // ---- Related curves ----
  let kind = 'timewave';
  let H = 1;
  const NOTES = {
    timewave: 'The 384 numbers, copied at every power of 64. With the slider fully to the right, this is the fine part of McKenna’s wave.',
    blancmange: 'A zigzag, copied at every power of 2. Teiji Takagi described it in 1901.',
    weierstrass: 'A cosine, copied at every power of 2. Karl Weierstrass used curves like this to show that a line can be unbroken yet have no slope anywhere.',
  };
  const curve = canvas({ class: 'chart', role: 'img', 'aria-label': 'The chosen curve' }, (ctx, W, Ht) => {
    const c = colours();
    const ys = [];
    const n = Math.ceil(W * 2);
    const set = setValues('kelley');
    for (let i = 0; i <= n; i++) ys.push(relatedCurve(kind, i / n, H, set));
    const lo = Math.min(...ys);
    const hi = Math.max(...ys);
    const Y = (v) => Ht - 8 - ((v - lo) / (hi - lo || 1)) * (Ht - 20);
    ctx.beginPath();
    ctx.moveTo(0, Ht);
    ys.forEach((v, i) => ctx.lineTo((i / n) * W, Y(v)));
    ctx.lineTo(W, Ht);
    ctx.fillStyle = c.r2;
    ctx.fill();
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ys.forEach((v, i) => ctx.lineTo((i / n) * W, Y(v)));
    ctx.stroke();
  });
  const dimension = h('p', { class: 'readout-line' });
  const curveNote = h('p', { class: 'note' });
  const rough = h('input', { id: 'rough', type: 'range', min: '0.3', max: '1', step: '0.01', value: '1', oninput: (e) => { H = +e.target.value; drawCurve(); } });
  function drawCurve() {
    dimension.replaceChildren(h('strong', {}, `Dimension ${(2 - H).toFixed(2)}`), H === 1
      ? ' This is where the timewave sits. The curve is endlessly detailed, but its dimension is exactly 1, the same as a plain line. Published theorems cover curves of this kind; that they apply to the timewave was checked for this project.'
      : ' Fine detail now shrinks more slowly than the copies do, so the curve begins to fill the page.');
    rough.setAttribute('aria-valuetext', `Dimension ${(2 - H).toFixed(2)}`);
    curveNote.textContent = NOTES[kind];
    curve.redraw();
  }

  // ---- Binary ----
  let order = 'fuxi';
  const binary = canvas({ class: 'chart square', role: 'img', 'aria-label': 'Binary value of each hexagram against its position' }, (ctx, W, Ht) => {
    const c = colours();
    const S = Math.min(W, Ht) - 44;
    const X = (i) => 36 + (i / 63) * S;
    const Y = (v) => S + 14 - (v / 63) * S;
    ctx.fillStyle = c.muted;
    ctx.textAlign = 'center';
    ctx.fillText('Position in the order', 36 + S / 2, S + 40);
    for (const v of [0, 63]) { ctx.textAlign = 'right'; ctx.fillText(v, 26, Y(v) + 4); }
    ctx.fillStyle = c.deep;
    ORDERS[order][1]().forEach((hex, i) => { ctx.beginPath(); ctx.arc(X(i), Y(binaryValue(hex)), 4, 0, 7); ctx.fill(); });
  });
  const BINARY = {
    fuxi: 'Read a solid line as 1 and a broken line as 0, from the bottom up, and this order simply counts from 0 to 63. In 1703 Leibniz recognised his own binary numbers in it. The idea is credited to Shao Yong in the 11th century, and the oldest known drawings date from about 1200.',
    kingwen: 'The traditional order shows no such pattern. Its pairs follow a clear rule, but no accepted rule explains the order of the pairs.',
    mawangdui: 'A silk manuscript copied in the 170s BC groups the hexagrams by their upper three lines, which gives eight stripes.',
    jingfang: 'This Han dynasty scheme starts each group of eight from a doubled figure and changes one line at a time, until the last step turns three back together.',
  };
  const binaryNote = h('p', {}, BINARY[order]);

  const orderOptions = Object.entries(ORDERS).map(([k, v]) => [k, v[0]]);
  const el = h('div', { class: 'view' },
    h('div', { class: 'band' }, h('h1', {}, 'The mathematics around it'),
      h('p', { class: 'lead' }, 'These ideas stand on their own, whatever you make of the timewave.')),
    h('section', { class: 'band split' }, cube,
      h('div', {}, h('h2', {}, 'A cube in six dimensions'),
        h('p', {}, 'Six lines with two states each are the 64 corners of a six-dimensional cube. Move along an edge and one line flips. Click two corners to compare them, or choose them below.'),
        h('div', { class: 'row' }, select('Trace an order', [['', 'None'], ...orderOptions], path, (v) => { path = v; drawPath(); cube.redraw(); }),
          select('Colour by code', [['', 'None'], ['0', 'First code'], ['1', 'Second code']], '', (v) => { code = v ? CODES[v] : null; drawCode(); cube.redraw(); }), spinButton),
        pathNote, codeNote, h('div', { class: 'row' }, corners), pair)),
    h('section', { class: 'band' }, h('h2', {}, 'The timewave has famous relatives'),
      h('p', {}, 'Take a shape, add smaller and smaller copies of itself, and never stop. How quickly the copies shrink decides how rough the result is.'),
      segments('Which curve', [['timewave', 'Timewave'], ['blancmange', 'Blancmange'], ['weierstrass', 'Weierstrass']], kind, (v) => { kind = v; drawCurve(); }),
      curveNote, curve,
      h('label', { class: 'field', for: 'rough' }, h('span', {}, 'Rough to smooth'), rough), dimension),
    h('section', { class: 'band split' }, h('div', {}, h('h2', {}, 'Leibniz and the binary order'), binaryNote,
      select('Order', orderOptions, order, (v) => { order = v; binaryNote.textContent = BINARY[v]; binary.redraw(); })), binary));
  drawPair(); drawPath(); drawCurve();
  el.show = () => { shown = true; last = performance.now(); requestAnimationFrame(tick); cube.redraw(); curve.redraw(); binary.redraw(); };
  el.hide = () => { shown = false; };
  return el;
}

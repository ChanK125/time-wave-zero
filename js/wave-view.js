import { wave, interpolate, falls, steepCurve, toJD, YEAR } from './engine.js';
import { state, content, update, onUpdate, frame, setValues, setOptions, link, validDate } from './state.js';
import {
  h, select, toggle, segments, canvas, colours, dateName, duration, dateTicks, agoToJD, isoToDate, dateToISO,
  zeroJD, framed, download, yearName, calm,
} from './util.js';

const SCREEN = 64 ** 3; // the original software divided the sum by this before showing it
const MIN_SPAN = 0.002;
const MAX_SPAN = 20e9 * YEAR;
const VERDICT = { solid: 'Date holds up', rough: 'Approximate', wrong: 'Date is wrong', mine: 'Your event' };

export const eventJD = (e) => (e.date ? toJD(...e.date) : agoToJD(e.ago));
/** Events dated 1 January are known only by their year. */
const eventDate = (e) => (e.date?.[1] === 1 && e.date[2] === 1 ? yearName(e.date[0]) : dateName(eventJD(e)));
export const allEvents = () => [
  ...content.events,
  ...state.mine.map((e) => ({ ...e, verdict: 'mine', who: 'You' })),
];

/** Sum of the levels whose scale is at least `finest`: one ridge of the landscape. */
function ridge(w, x, a, finest) {
  if (!(x > 0)) return 0;
  let p = finest;
  let sum = 0;
  while (x / p > 1) { sum += interpolate(w, x / p) * p; p *= a; }
  return sum;
}

const UNITS = [['hours', 3600], ['minutes', 60], ['seconds', 1], ['milliseconds', 1e-3, 'thousandths of a second'],
  ['microseconds', 1e-6, 'millionths of a second'], ['nanoseconds', 1e-9, 'billionths of a second'],
  ['picoseconds', 1e-12, 'trillionths of a second'], ['femtoseconds', 1e-15, 'thousandths of a trillionth of a second'],
  ['attoseconds', 1e-18, 'millionths of a trillionth of a second']];
/** A span under a day in words, down to the shortest units that have names. */
export function shortTime(days) {
  const s = days * 86400;
  const [name, size, meaning] = UNITS.find(([, u]) => s >= u) ?? UNITS.at(-1);
  return `${Number((s / size).toPrecision(2)).toLocaleString('en-GB')} ${name}${meaning ? ` (${meaning})` : ''}`;
}

/** The point where the slope is infinite, magnified again and again. */
function steepPanel() {
  const HALF = 0.14; // days either side of the point
  const HIGH = 90; // units above and below it, just enough for the last zoom
  const LAST = 12;
  const w = setValues('kelley');
  let zooms = 0;
  let at = 0; // the zoom on screen, between two whole ones while it moves
  let moving = 0;
  const climb = (n) => (steepCurve(w, n, HALF) - steepCurve(w, n, -HALF)) / (2 * HALF);
  const plot = canvas({ class: 'chart steep-plot', role: 'img' }, (ctx, W, H) => {
    const c = colours();
    const base = H - 26;
    const Y = (v) => base / 2 - (v / HIGH) * (base / 2);
    ctx.strokeStyle = c.rule;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, base - 1);
    ctx.beginPath();
    ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, base);
    ctx.moveTo(0, base / 2); ctx.lineTo(W, base / 2);
    ctx.stroke();
    ctx.strokeStyle = c.muted;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(0, Y(-HALF * climb(0))); ctx.lineTo(W, Y(HALF * climb(0)));
    ctx.stroke();
    ctx.setLineDash([]);
    const n = Math.floor(at);
    const more = 64 ** (at - n);
    ctx.strokeStyle = c.deep;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const steps = Math.ceil(W) * 2;
    for (let i = 0; i <= steps; i++) ctx.lineTo((i / steps) * W, Y(steepCurve(w, n, ((i / steps) * 2 - 1) * HALF / more) * more));
    ctx.stroke();
    ctx.fillStyle = c.accent;
    ctx.beginPath();
    ctx.arc(W / 2, base / 2, 5, 0, 7);
    ctx.fill();
    ctx.fillStyle = c.muted;
    ctx.textAlign = 'left';
    ctx.fillText('Nearer the end', 0, H - 6);
    ctx.textAlign = 'right';
    ctx.fillText('Further back', W, H - 6);
  });
  const readout = h('p', { class: 'readout-line', role: 'status' });
  // Only marked as disabled: a button that is really disabled drops the keyboard focus.
  const button = (label, to) => h('button', { onclick: () => { const n = to(); if (n !== zooms && n >= 0 && n <= LAST) move(n); } }, label);
  const nearer = button('Zoom in 64 times', () => zooms + 1);
  const wider = button('Zoom out', () => zooms - 1);
  const again = button('Start again', () => 0);
  function describe() {
    const text = `Zoom ${zooms}: the line climbs ${Math.round(climb(zooms))} units a day on average`;
    readout.replaceChildren(h('strong', {}, `${text}.`), ` This view is ${shortTime((2 * HALF) / 64 ** zooms)} wide.`);
    plot.setAttribute('aria-label', `The curve around its steep point. ${text}.`);
    nearer.setAttribute('aria-disabled', String(zooms === LAST));
    for (const b of [wider, again]) b.setAttribute('aria-disabled', String(zooms === 0));
  }
  function move(to) {
    const from = at;
    const start = performance.now();
    const mine = ++moving;
    zooms = to;
    describe();
    const step = (t) => {
      if (mine !== moving) return;
      const share = Math.max(0, (t - start) / 600);
      at = share < 1 ? from + (to - from) * share : to;
      plot.redraw();
      if (share < 1) requestAnimationFrame(step);
    };
    step(calm() || Math.abs(to - from) > 2 ? Infinity : start);
  }
  describe();
  return h('section', { class: 'band steep' },
    h('div', {}, h('h2', {}, 'Where the slope never settles'),
      h('p', {}, 'The curve has no finite slope at any point. At a few points the slope is infinite. One lies 2,304/7 days before the end, about 329.14. Zoom in there, and every 64-fold step makes the line exactly 49 units steeper, without end.'),
      h('div', { class: 'row' }, nearer, wider, again), readout),
    h('div', {}, plot,
      h('p', { class: 'small' }, 'The dot marks the point, and the dashed line keeps the slope of the first view. That view is 180 units high. Each zoom magnifies height and width alike, so a line with a settled slope would stop changing.')),
    h('p', { class: 'small' }, 'Units are those of the raw sum, before the software divides by 262,144. Without the half twist each step adds 51 instead. This was worked out for this project and has had no outside review.'));
}

export function waveView() {
  let hover = null;
  let drawn = null; // geometry of the last paint, for pointer hits
  const values = () => setValues(state.set) ?? setValues('kelley');
  const zero = () => zeroJD(state.zero);

  /** Far from the end a Julian date cannot hold tiny steps, so the closest zoom is wider there. */
  const allowed = (span, jd) => Math.min(MAX_SPAN, Math.max(MIN_SPAN, Math.abs(zero() - jd) * 1e-12, span));
  function setView(from, to) {
    const mid = (from + to) / 2;
    const span = allowed(to - from, mid);
    const z = zero();
    let a = mid - span / 2;
    let b = mid + span / 2;
    if (b > z + span * 0.5) { b = z + span * 0.5; a = b - span; }
    update({ from: a, to: b });
  }
  function zoom(factor, at = 0.5) {
    const span = state.to - state.from;
    const anchor = state.from + span * at;
    const next = allowed(span * factor, anchor);
    setView(anchor - next * at, anchor + next * (1 - at));
  }
  const pan = (share) => { const d = (state.to - state.from) * share; setView(state.from + d, state.to + d); };
  /** Move every date `factor` times further from the end. The curve keeps its shape exactly. */
  function resonate(factor) {
    const z = zero();
    const from = z - (z - state.from) * factor;
    const to = z - (z - state.to) * factor;
    if (to - from > MAX_SPAN || to - from < MIN_SPAN) return;
    update({ from, to, pin: state.pin === null || state.pin >= z ? state.pin : z - (z - state.pin) * factor });
  }

  function paint(ctx, W, H) {
    const c = colours();
    const w = values();
    const a = state.factor;
    const z = zero();
    const { from, to } = state;
    const base = H - 34;
    const top = Math.min(190, H * 0.34);
    const xOf = (jd) => ((jd - from) / (to - from)) * W;
    const jdOf = (px) => from + (px / W) * (to - from);

    const sky = ctx.createLinearGradient(0, 0, 0, base);
    sky.addColorStop(0, c.bg);
    sky.addColorStop(1, c.sky);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, base);

    const cols = Math.max(2, Math.ceil(W));
    const SUB = 3;
    const lo = new Float64Array(cols + 1);
    const hi = new Float64Array(cols + 1);
    let max = 0;
    let min = Infinity;
    for (let i = 0; i <= cols; i++) {
      let l = Infinity;
      let m = 0;
      for (let s = 0; s < SUB; s++) {
        const x = z - jdOf(i + s / SUB);
        if (x < 0) continue;
        const f = wave(w, x, a);
        if (f < l) l = f;
        if (f > m) m = f;
      }
      lo[i] = l === Infinity ? NaN : l;
      hi[i] = l === Infinity ? NaN : m;
      if (l !== Infinity) { max = Math.max(max, m); min = Math.min(min, l); }
    }
    const other = state.compare && setValues(state.compare);
    const line = [];
    if (other) {
      for (let i = 0; i <= cols && !Number.isNaN(hi[i]); i++) {
        line.push(wave(other, Math.max(0, z - jdOf(i)), a));
        max = Math.max(max, line[i]);
        min = Math.min(min, line[i]);
      }
    }
    if (min === Infinity) { min = 0; max = 1; }
    const floor = state.axis === 'fit' ? min - (max - min) * 0.06 : 0;
    const height = Math.max(max - floor, Number.MIN_VALUE);
    const yOf = (f) => base - ((f - floor) / height) * (base - top);

    const fill = (colour, at) => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(0, base);
      let last = 0;
      for (let i = 0; i <= cols; i++) {
        const f = at(i);
        if (Number.isNaN(f)) break;
        ctx.lineTo(i, Math.min(base, yOf(f)));
        last = i;
      }
      ctx.lineTo(last, base);
      ctx.fill();
    };
    // Ridges, back to front: the whole sum, then the sum with its finest visible levels taken away.
    let finest = 1;
    while (finest * 2000 < max - floor) finest *= a;
    while (finest * 2000 > (max - floor) * a) finest /= a;
    fill(c.r1, (i) => hi[i]);
    const at = (i) => Math.max(0, z - jdOf(i));
    const past = (i) => Number.isNaN(hi[i]);
    // Halving the last level kept gives a ridge midway between two whole levels.
    const mix = (i, share, level) => {
      const x = at(i);
      return ridge(w, x, a, level * a) + share * interpolate(w, x / level) * level;
    };
    fill(c.r2, (i) => (past(i) ? NaN : mix(i, 2 / 3, finest)));
    fill(c.r3, (i) => (past(i) ? NaN : mix(i, 1 / 3, finest)));
    fill(c.r4, (i) => (past(i) ? NaN : mix(i, 0, finest)));
    fill(c.r5, (i) => (past(i) ? NaN : mix(i, 1 / 2, finest * a)));

    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= cols && !past(i); i++) {
      if (i === 0) ctx.moveTo(0, yOf(hi[0]));
      ctx.lineTo(i, yOf(hi[i]));
      if (yOf(lo[i]) - yOf(hi[i]) > 1) ctx.lineTo(i, yOf(lo[i]));
    }
    ctx.stroke();

    if (other) {
      ctx.beginPath();
      line.forEach((f, i) => ctx.lineTo(i, yOf(f)));
      ctx.strokeStyle = c.bg; // a pale edge keeps the dashes readable over the dark ridges
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = c.accent;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Time axis
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, base, W, H - base);
    ctx.textAlign = 'center';
    let edge = -Infinity;
    for (const t of dateTicks(from, to, Math.max(2, W / 130))) {
      const x = xOf(t.jd);
      const half = ctx.measureText(t.label).width / 2;
      if (x < 0 || x > W) continue;
      ctx.fillStyle = c.muted;
      ctx.fillRect(x, base, 1, 6);
      if (x - half < Math.max(4, edge + 14) || x + half > W - 4) continue;
      ctx.fillText(t.label, x, base + 22);
      edge = x + half;
    }

    // The end date
    const zx = xOf(z);
    if (zx > 0 && zx < W) {
      ctx.fillStyle = c.accent;
      ctx.fillRect(zx - 1, top - 20, 2, base - top + 20);
      const text = W - zx > 170 ? 'No wave after the end date' : 'End date';
      ctx.textAlign = W - zx > 170 ? 'left' : 'right';
      ctx.fillText(text, zx + (W - zx > 170 ? 8 : -6), top - 8);
    }

    // Events: a dot on the curve and, where there is room, a name in the sky
    const spots = [];
    if (state.markers) {
      // Right to left, so a marker's line never runs through the name of a later one.
      const lanes = [Infinity, Infinity, Infinity];
      const title = readoutEl.parentElement;
      const clear = title.offsetTop + title.offsetHeight + 14; // names stay below the readout
      const visible = allEvents().map((e) => ({ e, jd: eventJD(e) }))
        .map((s) => ({ ...s, x: xOf(s.jd) })).filter((s) => s.x > 2 && s.x < W - 2 && s.jd < z)
        .sort((p, q) => q.x - p.x);
      ctx.textAlign = 'left';
      for (const s of visible) {
        s.y = yOf(wave(w, z - s.jd, a));
        const width = ctx.measureText(s.e.name).width;
        const right = s.x + width + 8 > W;
        const start = right ? s.x - width : s.x;
        const lane = lanes.findIndex((begin, k) => top - 34 - k * 18 > clear && start + width < begin - 12);
        spots.push(s);
        if (lane >= 0 && start > 0 && !(zx > 0 && zx < W && start + width > zx - 70)) {
          for (let k = 0; k <= lane; k++) lanes[k] = Math.min(lanes[k], start);
          const y = top - 34 - lane * 18;
          ctx.fillStyle = c.muted;
          ctx.fillRect(s.x, y + 5, 1, Math.max(0, s.y - y - 5));
          ctx.fillStyle = c.ink;
          ctx.fillText(s.e.name, start, y);
        }
        ctx.beginPath();
        ctx.arc(s.x, s.y, 4.5, 0, 7);
        ctx.fillStyle = c.bg;
        ctx.fill();
        ctx.strokeStyle = c.ink;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // Pinned date and pointer
    if (state.pin !== null && state.pin >= from && state.pin <= to && state.pin < z) {
      const x = xOf(state.pin);
      ctx.fillStyle = c.accent;
      ctx.fillRect(x - 1, top - 10, 2, base - top + 10);
      ctx.beginPath();
      ctx.arc(x, yOf(wave(w, z - state.pin, a)), 6, 0, 7);
      ctx.fill();
    }
    if (hover !== null) {
      ctx.fillStyle = c.ink;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(hover, top - 10, 1, base - top + 10);
      ctx.globalAlpha = 1;
    }
    drawn = { W, jdOf, spots, max, floor };
    readout(jdOf);
  }

  // ---- Readout, inspector and controls ----

  const readoutEl = h('p', { class: 'readout', 'aria-live': 'off' });
  function readout(jdOf) {
    const z = zero();
    const jd = hover !== null ? jdOf(hover) : state.pin;
    if (jd === null) { readoutEl.replaceChildren(h('strong', {}, 'Click the wave to pin a date')); return; }
    const after = jd >= z;
    readoutEl.replaceChildren(
      h('strong', {}, dateName(jd, state.to - state.from)),
      h('span', {}, after ? 'After the end date, so there is no wave.'
        : `Wave value ${(wave(values(), z - jd, state.factor) / SCREEN).toPrecision(5)}. ${duration(z - jd)} before the end.`),
    );
  }

  const plot = canvas({ class: 'wave', tabindex: 0, role: 'application' }, paint);
  const pointers = new Map();
  let moved = false;
  let pinch = 0;
  plot.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    plot.setPointerCapture(e.pointerId);
    moved = false;
    pinch = 0;
  });
  plot.addEventListener('pointermove', (e) => {
    const W = plot.clientWidth;
    if (!pointers.has(e.pointerId)) { hover = e.pointerType === 'mouse' ? e.offsetX : null; plot.redraw(); return; }
    const before = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (pointers.size === 2) {
      const [p, q] = [...pointers.values()];
      const gap = Math.max(20, Math.hypot(p.x - q.x, p.y - q.y));
      if (pinch) zoom(pinch / gap, (p.x + q.x) / 2 / W);
      pinch = gap;
      moved = true;
    } else if (moved || Math.abs(e.offsetX - before.x) > 2) {
      moved = true;
      hover = null;
      pan((before.x - e.offsetX) / W);
    } else pointers.set(e.pointerId, before);
  });
  // Two fingers always zoom the wave. One finger may still scroll the page.
  plot.addEventListener('touchmove', (e) => { if (e.touches.length === 2) e.preventDefault(); }, { passive: false });
  const release = (e) => {
    if (!pointers.delete(e.pointerId) || moved || e.type === 'pointercancel' || !drawn) return;
    const near = drawn.spots.filter((s) => Math.hypot(s.x - e.offsetX, s.y - e.offsetY) < 16)
      .sort((p, q) => Math.abs(p.x - e.offsetX) - Math.abs(q.x - e.offsetX))[0];
    const jd = near ? near.jd : drawn.jdOf(e.offsetX);
    if (jd < zero()) update({ pin: jd });
  };
  plot.addEventListener('pointerup', release);
  plot.addEventListener('pointercancel', release);
  plot.addEventListener('pointerleave', () => { hover = null; plot.redraw(); });
  plot.addEventListener('dblclick', (e) => zoom(0.4, e.offsetX / plot.clientWidth));
  plot.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.012), e.offsetX / plot.clientWidth); }
    else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); pan(e.deltaX / plot.clientWidth); }
  }, { passive: false });
  const pinMiddle = () => { const jd = (state.from + state.to) / 2; if (jd < zero()) update({ pin: jd }); };
  plot.addEventListener('keydown', (e) => {
    const act = {
      ArrowLeft: () => pan(-0.1), ArrowRight: () => pan(0.1), '+': () => zoom(0.7), '=': () => zoom(0.7), '-': () => zoom(1 / 0.7),
      Enter: pinMiddle, ' ': pinMiddle,
    }[e.key];
    if (act && !e.metaKey && !e.ctrlKey) { e.preventDefault(); act(); }
  });

  const go = (jd) => {
    if (jd >= zero()) { update({ pin: jd }); return; } // nothing to frame: the wave has ended
    const half = (state.to - state.from) / 2;
    const near = Math.max(zero() - jd, MIN_SPAN);
    const span = Math.min(half, near * 0.6);
    update({ pin: jd });
    setView(jd - span, jd + span);
  };

  const inspector = h('section', { class: 'inspector', 'aria-label': 'Pinned date' });
  const WHO = { McKenna: 'McKenna: ', Meyer: 'Meyer: ' };
  const eventBlock = (e) => h('div', { class: `event ${e.verdict}` },
    h('h3', {}, e.name, ' ', h('span', { class: 'tag' }, VERDICT[e.verdict])),
    e.said && h('p', {}, h('b', {}, WHO[e.who] ?? 'Why it is here: '), e.said, '.'),
    e.note && h('p', {}, h('b', {}, 'The record: '), e.note),
    e.source && h('a', { href: e.source, target: '_blank', rel: 'noopener' }, 'Source'),
    e.verdict === 'mine' && h('button', {
      class: 'quiet',
      onclick: () => { update({ mine: state.mine.filter((m) => m.id !== e.id) }); inspector.querySelector('h2').focus(); },
    }, 'Delete this event'));
  function fillInspector() {
    const z = zero();
    const pin = state.pin;
    const found = pin === null ? [] : allEvents().filter((e) => Math.abs(eventJD(e) - pin) < 0.51 || (e.ago && Math.abs(eventJD(e) - pin) < e.ago));
    const heading = (text) => h('h2', { tabindex: -1 }, text);
    if (pin === null || (pin >= z && !found.length)) {
      inspector.replaceChildren(heading('Pin a date'), h('p', {}, 'Click the wave, or pick an event, to see where that date sits and which other times it is said to echo.'));
      return;
    }
    if (pin >= z) {
      inspector.replaceChildren(heading(eventDate(found[0])), h('p', {}, 'This is after the end date, so there is no wave.'), ...found.map(eventBlock));
      return;
    }
    const w = values();
    const x = z - pin;
    const a = state.factor;
    const echoes = [a * a, a, 1 / a, 1 / a / a].map((f) => ({ f, jd: z - x * f }))
      .filter((r) => x * r.f < MAX_SPAN && x * r.f > MIN_SPAN);
    inspector.replaceChildren(
      heading(found.length ? eventDate(found[0]) : dateName(pin, Math.min(1000, x))),
      ...found.map(eventBlock),
      h('dl', {},
        h('dt', {}, 'Before the end'), h('dd', {}, duration(x)),
        h('dt', {}, 'Wave value'), h('dd', {}, (wave(w, x, a) / SCREEN).toPrecision(8)),
        h('dt', {}, `Over the next ${duration(x / 64)}`), h('dd', {}, falls(w, x, x / 64, a) ? 'Falls: more novelty, in McKenna’s reading' : 'Rises: more habit, in McKenna’s reading')),
      h('h3', {}, 'Its resonances'),
      h('p', { class: 'small' }, `Dates ${a} times nearer to or further from the end. The wave has the same shape at each, because the sum is built that way.`),
      h('ul', { class: 'echoes' }, echoes.map((r) => h('li', {},
        h('button', { onclick: () => go(r.jd) },
          h('span', {}, r.f > 1 ? `×${Math.round(r.f).toLocaleString('en-GB')}` : `÷${Math.round(1 / r.f).toLocaleString('en-GB')}`),
          dateName(r.jd, x * r.f < 60 ? 1 : 1000))))),
    );
  }
  /** Rebuild `box` with `fill`, then put keyboard focus back on the control in the same place. */
  function keepFocus(box, fill) {
    const find = () => [...box.querySelectorAll('button, input, select')];
    const at = find().indexOf(document.activeElement);
    fill();
    if (at >= 0) (find()[at] ?? box.querySelector('h2'))?.focus({ preventScroll: true });
  }
  // Read out the pinned date, but only when it changes: the view also updates on every pan.
  const spoken = h('p', { class: 'unseen', role: 'status' });
  let lastPin = state.pin;
  function drawInspector() {
    keepFocus(inspector, fillInspector);
    if (state.pin === lastPin) return;
    lastPin = state.pin;
    const x = state.pin === null ? -1 : zero() - state.pin;
    spoken.textContent = state.pin === null ? '' : `Pinned ${inspector.querySelector('h2').textContent}. ${x > 0
      ? `Wave value ${(wave(values(), x, state.factor) / SCREEN).toPrecision(3)}. The wave ${falls(values(), x, x / 64, state.factor) ? 'falls' : 'rises'} over the next ${duration(x / 64)}.`
      : 'After the end date, so there is no wave.'}`;
  }

  const note = h('p', { class: 'note' });
  const setRow = h('div', { class: 'fields' });
  const sum = h('p', {});
  const zeroInput = h('input', {
    id: 'zero-date', type: 'text', size: 11, 'aria-describedby': 'zero-help',
    onchange: (e) => {
      const d = isoToDate(e.target.value.trim());
      if (d && validDate(d)) setZero(d);
      else { zeroHelp.textContent = 'Use year-month-day, such as 2012-12-21.'; e.target.setAttribute('aria-invalid', 'true'); }
    },
  });
  const zeroHelp = h('span', { id: 'zero-help', class: 'small' });
  function setZero(d) {
    const shift = zeroJD(d) - zero();
    zeroInput.removeAttribute('aria-invalid');
    update({ zero: d, from: state.from + shift, to: state.to + shift });
  }
  function drawControls() {
    const preset = content.zeroDates.find((p) => p.date.join() === state.zero.join());
    if (document.activeElement !== zeroInput) zeroInput.value = dateToISO(state.zero);
    zeroHelp.textContent = preset?.note ?? 'Your own end date. Nothing in the mathematics picks one.';
    const options = setOptions();
    const s = content.sets.find((q) => q.id === state.set);
    note.textContent = [
      s ? s.note : 'The wave you made in Build.',
      state.factor !== 64 && 'McKenna’s wave uses a scaling factor of 64. With any other number this is a different curve.',
    ].filter(Boolean).join(' ');
    const other = state.compare ? ` The dashed line is “${options.find(([id]) => id === state.compare)?.[1]}”.` : '';
    sum.textContent = `Lower means more novelty, in McKenna’s reading. ${state.axis === 'fit'
      ? 'Height is stretched to fill this view, so small wiggles look like plunges.'
      : 'Height starts from zero, so small wiggles look small. The top still rescales to each view.'}${other}`;
    plot.setAttribute('aria-label', `The timewave from ${dateName(state.from)} to ${dateName(Math.min(state.to, zero()))}. Lower means more novelty in McKenna’s reading.${other} Arrow keys move, plus and minus zoom, Enter pins the date in the middle.`);
    // Rebuilding the row would interrupt a drag on the slider.
    if (setRow.contains(document.activeElement) && document.activeElement.type === 'range') return;
    keepFocus(setRow, () => fillControls(preset, options));
  }
  function fillControls(preset, options) {
    setRow.replaceChildren(
      h('div', { class: 'field wide' }, h('label', { for: 'zero-date' }, 'End date'),
        h('div', { class: 'row' }, zeroInput,
          ...content.zeroDates.map((p) => h('button', { class: 'chip', 'aria-pressed': String(p === preset), onclick: () => setZero(p.date) }, p.name))),
        zeroHelp),
      select('Version of the wave', options, state.set, (v) => update({ set: v, compare: state.compare === v ? '' : state.compare })),
      select('Compare with', [['', 'Nothing'], ...options.filter(([id]) => id !== state.set)], state.compare, (v) => update({ compare: v })),
      h('label', { class: 'field', for: 'factor' }, h('span', {}, `Scaling factor: ${state.factor}`),
        h('input', { id: 'factor', type: 'range', min: '18', max: '96', value: String(state.factor), oninput: (e) => { e.target.previousSibling.textContent = `Scaling factor: ${e.target.value}`; update({ factor: +e.target.value }); } })),
      h('div', { class: 'field' }, h('span', {}, 'Height scale'),
        segments('Height scale', [['zero', 'From zero'], ['fit', 'Fitted to view']], state.axis, (v) => update({ axis: v }))),
      toggle('Show events', state.markers, (v) => update({ markers: v })),
    );
  }

  // The visitor's own events
  const keepDraft = () => update({ draft: [nameInput.value, dateInput.value] });
  const nameInput = h('input', { id: 'my-name', type: 'text', maxlength: 60, placeholder: 'What happened', value: state.draft[0], oninput: keepDraft });
  const dateInput = h('input', { id: 'my-date', type: 'text', size: 11, placeholder: '1989-11-09', value: state.draft[1], oninput: keepDraft });
  const mineNote = h('p', { class: 'small', role: 'status' });
  const form = h('form', {
    class: 'row',
    onsubmit: (e) => {
      e.preventDefault();
      const d = isoToDate(dateInput.value.trim());
      if (!nameInput.value.trim() || !d || !validDate(d)) { mineNote.textContent = 'Add a name and a date written year-month-day. Years BC start with a minus sign.'; return; }
      update({ mine: [...state.mine, { id: `me-${Date.now()}`, name: nameInput.value.trim(), date: d }], pin: toJD(...d) });
      mineNote.textContent = `Added ${nameInput.value.trim()}.`;
      nameInput.value = ''; dateInput.value = '';
      keepDraft();
    },
  }, h('label', { class: 'field', for: 'my-name' }, h('span', {}, 'Event'), nameInput),
  h('label', { class: 'field', for: 'my-date' }, h('span', {}, 'Date'), dateInput), h('button', {}, 'Add event'));

  const eventList = h('ul', { class: 'events' });
  function drawEvents() {
    eventList.replaceChildren(...allEvents().map((e) => ({ e, jd: eventJD(e) })).sort((p, q) => p.jd - q.jd)
      .map(({ e, jd }) => h('li', {}, h('button', { onclick: () => { go(jd); plot.scrollIntoView({ block: 'center' }); } },
        h('b', {}, e.name), h('span', {}, eventDate(e)), h('span', { class: `tag ${e.verdict}` }, VERDICT[e.verdict])))));
  }

  const status = h('span', { class: 'small', role: 'status' });
  const csv = () => {
    const rows = ['julian_date,date,days_before_end,value'];
    for (let i = 0; i <= 1000; i++) {
      const jd = state.from + ((state.to - state.from) * i) / 1000;
      const x = zero() - jd;
      if (x >= 0) rows.push(`${jd},"${dateName(jd, state.to - state.from)}",${x},${wave(values(), x, state.factor) / SCREEN}`);
    }
    return rows.join('\n');
  };
  const copy = async (text, done) => {
    try { await navigator.clipboard.writeText(text); status.textContent = done; } catch { status.textContent = 'Your browser did not allow copying.'; }
  };
  const exports = framed
    ? [h('button', { onclick: () => copy(csv(), 'Numbers copied.') }, 'Copy the numbers')]
    : [h('button', { onclick: () => copy(link(), state.set === 'custom' ? 'Link copied. It cannot carry the wave you made, so it opens McKenna’s.' : 'Link copied.') }, 'Copy a link to this view'),
      h('button', { onclick: () => plot.toBlob((b) => download('timewave.png', b)) }, 'Save picture'),
      h('button', { onclick: () => download('timewave.csv', new Blob([csv()], { type: 'text/csv' })) }, 'Save numbers')];

  const back = h('button', { onclick: () => resonate(state.factor) }, 'Step back ×', h('span', { class: 'f' }, '64'));
  const forward = h('button', { onclick: () => resonate(1 / state.factor) }, 'Step forward ÷', h('span', { class: 'f' }, '64'));
  const el = h('div', { class: 'view wave-view' },
    h('div', { class: 'stage' },
      h('div', { class: 'sky' }, h('h1', {}, 'The timewave'), readoutEl),
      plot),
    h('div', { class: 'axis-note' }, sum,
      h('p', {}, 'Terence McKenna claimed this curve charts novelty through history and ends on 21 December 2012. Nothing has ever shown that it does. ', h('a', { href: '#story' }, 'What is true, and what is not')), spoken),
    h('div', { class: 'bar' },
      h('div', { class: 'row' },
        h('button', { 'aria-label': 'Zoom in', onclick: () => zoom(0.5) }, 'Zoom in'),
        h('button', { 'aria-label': 'Zoom out', onclick: () => zoom(2) }, 'Zoom out'),
        back, forward),
      h('div', { class: 'row scroll' }, content.views.map((v) => h('button', { class: 'chip', onclick: () => { frame(v.days); update(); } }, v.name)))),
    h('div', { class: 'columns' },
      h('div', {}, setRow, note,
        h('p', { class: 'small' }, 'Drag to move. Pinch, or hold Ctrl or ⌘ and scroll, to zoom. Each ridge in the landscape adds finer detail from the sum; the palest is the whole wave.'),
        h('div', { class: 'row' }, exports, status)),
      inspector),
    steepPanel(),
    h('div', { class: 'band' }, h('h2', {}, 'Events on the wave'),
      h('p', {}, 'Most are McKenna’s own choices. A few are Peter Meyer’s or were added for reference. Each is marked by how well its date holds up. The link to the wave is interpretation in every case.'),
      eventList, h('h3', {}, 'Add your own'), form, mineNote));

  const refresh = () => {
    plot.redraw(); drawInspector(); drawControls();
    const span = state.to - state.from;
    back.disabled = span * state.factor > MAX_SPAN;
    forward.disabled = span / state.factor < MIN_SPAN;
    el.querySelectorAll('.f').forEach((f) => { f.textContent = state.factor; });
  };
  let mineCount = -1;
  onUpdate(() => { if (el.hidden) return; refresh(); if (state.mine.length !== mineCount) { mineCount = state.mine.length; drawEvents(); } });
  refresh();
  drawEvents();
  mineCount = state.mine.length;
  el.show = refresh;
  return el;
}

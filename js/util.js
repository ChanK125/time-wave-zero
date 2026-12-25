import { toJD, fromJD, YEAR } from './engine.js';

/** Build an element: h('p', { class: 'x', onclick }, 'text', child). Text is never parsed as HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

let selectCount = 0;
/** A labelled select. options: [value, label] pairs. */
export function select(label, options, value, onchange) {
  const id = `sel-${label.toLowerCase().replace(/[^a-z]+/g, '-')}-${selectCount++}`;
  const el = h('select', { id, onchange: (e) => onchange(e.target.value) },
    options.map(([v, t]) => h('option', { value: v }, t)));
  el.value = value;
  return h('label', { class: 'field', for: id }, h('span', {}, label), el);
}

export function toggle(label, checked, onchange) {
  return h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked, onchange: (e) => onchange(e.target.checked) }), h('span', {}, label));
}

/** Segmented choice built on radio buttons, so arrow keys work. */
export function segments(name, options, value, onchange) {
  return h('div', { class: 'segments', role: 'radiogroup', 'aria-label': name },
    options.map(([v, t]) => h('label', {},
      h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }),
      h('span', {}, t))));
}

const NS = 'http://www.w3.org/2000/svg';
/** A hexagram (or trigram) drawn as bars, bottom line first. */
export function hexagram(lines, { size = 40, changing = [], label } = {}) {
  const n = lines.length;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 48 ${n * 8 - 3}`);
  svg.setAttribute('width', size);
  svg.setAttribute('class', 'hexagram');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label ?? `Lines from the bottom: ${[...lines].map((c) => (c === '1' ? 'solid' : 'broken')).join(', ')}`);
  [...lines].forEach((c, i) => {
    const y = (n - 1 - i) * 8;
    for (const [x, w] of c === '1' ? [[0, 48]] : [[0, 21], [27, 21]]) {
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', x); r.setAttribute('y', y); r.setAttribute('width', w); r.setAttribute('height', 5);
      if (changing.includes(i + 1)) r.setAttribute('class', 'changing');
      svg.append(r);
    }
  });
  return svg;
}

// ---- Canvas ------------------------------------------------------------------

const probe = h('i', { hidden: true });
let palette = {};
const NAMES = ['bg', 'sky', 'ink', 'muted', 'rule', 'accent', 'deep', 'r1', 'r2', 'r3', 'r4', 'r5'];
/** Theme colours resolved to rgb, since canvas cannot read light-dark() variables. */
export const colours = () => palette;
function readPalette() {
  document.body.append(probe);
  palette = Object.fromEntries(NAMES.map((n) => {
    probe.style.color = `var(--${n})`;
    return [n, getComputedStyle(probe).color];
  }));
}

const live = new Set();
/** Keep a canvas sharp and redrawn on resize and theme change. draw(ctx, width, height). */
export function canvas(props, draw) {
  const el = h('canvas', props);
  const paint = () => {
    const { clientWidth: w, clientHeight: ht } = el;
    if (!w || !ht) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(ht * dpr)) {
      el.width = Math.round(w * dpr);
      el.height = Math.round(ht * dpr);
    }
    const ctx = el.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, ht);
    ctx.font = '13px Figtree, system-ui, sans-serif';
    draw(ctx, w, ht);
  };
  let queued = false;
  el.redraw = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; paint(); });
  };
  new ResizeObserver(el.redraw).observe(el);
  live.add(new WeakRef(el));
  return el;
}

export function watchTheme() {
  const refresh = () => {
    readPalette();
    for (const ref of live) { const el = ref.deref(); if (el) el.redraw(); else live.delete(ref); }
  };
  readPalette();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refresh);
  new MutationObserver(refresh).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  document.fonts?.ready.then(refresh);
}

/** A row of links to headings further down a long page, added to `place`. Buttons, because the address holds the section. */
export function jumps(heads, place) {
  place.append(h('div', { class: 'jumps', role: 'group', 'aria-label': 'On this page' }, heads.map((head) => {
    head.tabIndex = -1;
    return h('button', { class: 'quiet', onclick: () => { head.focus({ preventScroll: true }); head.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' }); } }, head.textContent);
  })));
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- Dates and numbers ---------------------------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const yearName = (y) => (y > 0 ? (y < 1000 ? `AD ${y}` : `${y}`) : `${(1 - y).toLocaleString('en-GB', { useGrouping: 1 - y > 9999 })} BC`);

const trim = (n) => Number(n.toPrecision(3)).toLocaleString('en-GB');
export function yearsAgo(years) {
  if (years >= 1e9) return `${trim(years / 1e9)} billion years ago`;
  if (years >= 1e6) return `${trim(years / 1e6)} million years ago`;
  return `${trim(years)} years ago`;
}

const EPOCH_2000 = toJD(2000, 1, 1);
export const agoToJD = (years) => EPOCH_2000 - years * YEAR;
const DEEP = agoToJD(12000);

/** A date in words. `span` is the width of the view in days and sets the precision. */
export function dateName(jd, span = 1000) {
  if (jd < DEEP) return yearsAgo((EPOCH_2000 - jd) / YEAR);
  const c = fromJD(jd + 1e-7);
  if (span > 200 * YEAR && c.year < 1500) return yearName(c.year);
  const day = `${c.day} ${MONTHS[c.month - 1]} ${yearName(c.year)}`;
  if (span > 30) return day;
  const min = Math.floor(c.hours * 60 + 1e-3);
  return `${day}, ${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

export function duration(days) {
  const d = Math.abs(days);
  const years = d / YEAR;
  if (years >= 1e9) return `${trim(years / 1e9)} billion years`;
  if (years >= 1e6) return `${trim(years / 1e6)} million years`;
  if (years >= 2) return `${trim(years)} years`;
  if (d >= 2) return `${trim(d)} days`;
  if (d >= 1 / 12) return `${trim(d * 24)} hours`;
  if (d >= 1 / 720) return `${trim(d * 1440)} minutes`;
  return `${trim(d * 86400)} seconds`;
}

function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

/** Axis ticks between two Julian dates, about `count` of them: [{ jd, label }]. */
export function dateTicks(from, to, count) {
  const span = to - from;
  const step = span / count;
  const out = [];
  if (span > 15000 * YEAR || to < DEEP || (from < DEEP && step <= 300)) {
    const s = niceStep(step / YEAR);
    // yearsAgo keeps three digits. Finer steps would repeat one label, so name the middle once.
    if (s < 10 ** (Math.floor(Math.log10((EPOCH_2000 - from) / YEAR)) - 2)) {
      const mid = (from + to) / 2;
      return [{ jd: mid, label: dateName(mid) }];
    }
    const last = Math.max(0, Math.ceil((EPOCH_2000 - to) / YEAR / s));
    for (let i = last; i * s <= (EPOCH_2000 - from) / YEAR; i++) {
      out.push({ jd: agoToJD(i * s), label: i === 0 ? 'AD 2000' : yearsAgo(i * s) });
    }
    return out.reverse();
  }
  if (step > 300) {
    const s = Math.max(1, niceStep(step / YEAR));
    const y0 = fromJD(from).year;
    const y1 = fromJD(to).year;
    for (let y = Math.ceil(y0 / s) * s; y <= y1; y += s) {
      const year = y > 0 ? y : y - 0 === 0 ? 1 : y + 1; // whole BC years, and AD 1 in place of 0
      const jd = toJD(year, 1, 1, 0);
      if (jd >= from && jd <= to) out.push({ jd, label: yearName(year) });
    }
    return out;
  }
  if (step > 24) {
    const s = [1, 2, 3, 6].find((m) => m * 30.4 >= step) ?? 12;
    const c = fromJD(from);
    for (let i = c.year * 12 + Math.ceil(c.month / s) * s; ; i += s) {
      const y = Math.floor(i / 12);
      const m = i - y * 12;
      const jd = toJD(y, m + 1, 1, 0);
      if (jd > to) break;
      if (jd >= from) out.push({ jd, label: `${MONTHS[m]} ${yearName(y)}` });
    }
    return out;
  }
  const day = step > 0.6;
  const s = day ? [1, 2, 5, 7, 14].find((d) => d >= step) ?? 28
    : [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720].find((m) => m / 1440 >= step) / 1440 || 0.5;
  for (let i = Math.ceil((from + 0.5) / s - 1e-9); i * s - 0.5 <= to; i++) {
    const jd = i * s - 0.5;
    const name = dateName(jd, 1);
    out.push({ jd, label: day ? name.split(',')[0] : name.endsWith('00:00') ? name.split(',')[0] : name.split(', ')[1] });
  }
  return out;
}

/** Typed years BC carry a minus sign and there is no year 0. Inside the app, 1 BC is year 0. */
export const isoToDate = (s) => {
  const m = /^(-?\d+)-(\d{1,2})-(\d{1,2})$/.exec(s);
  const y = m && +m[1];
  return y ? [y < 0 ? y + 1 : y, +m[2], +m[3]] : null;
};
export const dateToISO = ([y, m, d]) => `${y > 0 ? '' : '-'}${String(y > 0 ? y : 1 - y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export const zeroJD = ([y, m, d]) => toJD(y, m, d, 6);

export const framed = (() => { try { return window.self !== window.top; } catch { return true; } })();
export function download(name, blob) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

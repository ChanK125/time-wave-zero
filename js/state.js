import { dataSet, firstOrderDifference, toJD, fromJD } from './engine.js';
import { dateToISO, isoToDate, zeroJD } from './util.js';

const KEY = 'time-wave-zero';
const listeners = new Set();
export let content;

export const state = {
  zero: [2012, 12, 21],
  set: 'kelley',
  compare: '',
  factor: 64,
  axis: 'zero',
  from: 0, // Julian dates at the edges of the wave view
  to: 0,
  pin: null,
  markers: true,
  mine: [], // the visitor's own events: { id, name, date }
  draft: ['', ''], // an event typed but not added yet: name, date
  custom: null, // a wave made in Build: { name, values }
  casts: [],
};

/** Show the last `days` before the end date, with a little empty space after it. */
export function frame(days) {
  const z = zeroJD(state.zero);
  state.from = z - days;
  state.to = z + days * 0.04;
}

const usable = (s) => s && Number.isFinite(s.from) && Number.isFinite(s.to) && s.to > s.from
  && Array.isArray(s.zero) && s.zero.length === 3 && s.zero.every(Number.isInteger);

export async function load() {
  content = await (await fetch(new URL('../data/content.json', import.meta.url))).json();
  // Rebuild the derived sets from the hexagrams, so the wave shown is the wave computed.
  const steps = firstOrderDifference();
  content.sets.find((s) => s.id === 'kelley').values = dataSet(steps);
  content.sets.find((s) => s.id === 'watkins').values = dataSet(steps, false);
  frame(25600); // the last cycle, with room for Hiroshima at its edge
  state.pin = toJD(1969, 7, 20);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (usable(saved)) Object.assign(state, saved);
  } catch { /* private browsing, or nothing saved */ }
  readLink();
  if (!setValues(state.set)) state.set = 'kelley';
  if (state.compare && !setValues(state.compare)) state.compare = '';
}

export function setValues(id) {
  if (id === 'custom') return state.custom?.values;
  return content.sets.find((s) => s.id === id)?.values;
}
export const setOptions = () => [
  ...content.sets.map((s) => [s.id, s.name]),
  ...(state.custom ? [['custom', state.custom.name]] : []),
];

let timer;
export function update(patch = {}) {
  Object.assign(state, patch);
  for (const fn of listeners) fn();
  clearTimeout(timer);
  timer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* not kept */ } }, 300);
}
export function onUpdate(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// ---- Links that reopen the same view ----------------------------------------------

export function link() {
  const set = state.set === 'custom' ? 'kelley' : state.set; // a wave made in Build is too long for a link
  const q = new URLSearchParams({
    end: dateToISO(state.zero), set,
    factor: state.factor, axis: state.axis, from: state.from.toFixed(4), to: state.to.toFixed(4),
  });
  if (state.compare && state.compare !== 'custom' && state.compare !== set) q.set('compare', state.compare);
  if (state.pin !== null) q.set('pin', state.pin.toFixed(4));
  return `${location.origin}${location.pathname}?${q}#wave`;
}
function readLink() {
  const q = new URLSearchParams(location.search);
  if (!q.has('from')) return;
  const next = {
    ...state,
    zero: isoToDate(q.get('end') ?? '') ?? state.zero,
    set: q.get('set') ?? state.set,
    compare: q.get('compare') ?? '',
    factor: Math.min(96, Math.max(18, Math.round(+q.get('factor')) || 64)),
    axis: q.get('axis') === 'fit' ? 'fit' : 'zero',
    from: +q.get('from'), to: +q.get('to'),
    pin: q.has('pin') && Number.isFinite(+q.get('pin')) ? +q.get('pin') : null,
  };
  if (usable(next)) Object.assign(state, next);
  history.replaceState(null, '', location.pathname + location.hash); // so a reload keeps later changes
}

export const validDate = ([y, m, d]) => { const c = fromJD(toJD(y, m, d)); return c.year === y && c.month === m && c.day === d; };

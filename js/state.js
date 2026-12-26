import { dataSet, firstOrderDifference, toJD, fromJD } from './engine.js';
import { SOURCES, NOISE } from './sources.js';
import { dateToISO, isoToDate, zeroJD } from './util.js';
import { newestFirst } from './journal-file.js';

const KEY = 'time-wave-zero';
const JOURNAL = 'time-wave-zero-journal';
const listeners = new Set();
const journalListeners = new Set();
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
  casts: [], // the journal, newest first: { id, lines, method, source, at, reading, question, hope, blind, note }
  castFrom: 'device', // where the randomness comes from
  castPlace: null, // a town for the weather: { name, lat, lon }
  castNoise: 'new', // which numbers to ask RANDOM.ORG for
  askHope: false, // before a reading, ask what the visitor hoped for
  blindTest: false, // before a reading, ask which of two is the one cast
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
  const data = async (name) => (await fetch(new URL(`../data/${name}.json`, import.meta.url))).json();
  const [main, texts] = await Promise.all([data('content'), data('iching')]);
  content = { ...main, texts };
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
  openJournal();
  if (!SOURCES.some((s) => s.id === state.castFrom)) state.castFrom = 'device';
  if (!NOISE.some(([id]) => id === state.castNoise)) state.castNoise = 'new';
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

// ---- The journal --------------------------------------------------------------------
// It has its own key and is read again before every change, so two open tabs add to it
// instead of undoing each other.

export const newId = () => crypto.getRandomValues(new Uint32Array(2)).join('-');
const isCast = (c) => Array.isArray(c?.lines) && c.lines.length === 6 && c.lines.every((n) => [6, 7, 8, 9].includes(n));
const named = (list) => (Array.isArray(list) ? list.filter(isCast).map((c) => (c.id ? c : { ...c, id: newId() })) : []);
let stored = true; // whether the last write worked
const unsaved = new Set(); // ids of readings that are newer here than in storage

function readJournal() {
  try { const text = localStorage.getItem(JOURNAL); return text === null ? null : named(JSON.parse(text)); } catch { return null; }
}
function openJournal() {
  const kept = readJournal();
  if (kept) { state.casts = kept; return; }
  const older = named(state.casts); // they used to be saved with the settings
  state.casts = [];
  if (older.length) changeJournal(() => older);
}
/** Replaces the journal with change(journal). Returns false when the browser would not save it. */
export function changeJournal(change) {
  // After a failed write, the copy in memory is the fuller one.
  const before = (stored && readJournal()) || state.casts;
  state.casts = change(before);
  for (const c of state.casts) if (!before.includes(c)) unsaved.add(c.id);
  return saveJournal();
}
function saveJournal() {
  try { localStorage.setItem(JOURNAL, JSON.stringify(state.casts)); stored = true; unsaved.clear(); } catch { stored = false; }
  return stored;
}
/** Runs when another tab changes the journal. */
export function onJournal(fn) { journalListeners.add(fn); }
globalThis.addEventListener?.('storage', (e) => {
  if (e.key !== JOURNAL && e.key !== null) return;
  const theirs = readJournal() ?? [];
  if (!stored) { // keep what could not be saved here, and try again now that there may be room
    const mine = state.casts.filter((c) => unsaved.has(c.id));
    const known = new Set(theirs.map((c) => c.id));
    state.casts = newestFirst([...mine.filter((c) => !known.has(c.id)), ...theirs.map((c) => mine.find((m) => m.id === c.id) ?? c)]);
    saveJournal();
  } else state.casts = theirs;
  for (const fn of journalListeners) fn();
});

let timer;
function write() {
  clearTimeout(timer);
  timer = 0;
  try { localStorage.setItem(KEY, JSON.stringify({ ...state, casts: stored ? undefined : state.casts })); } catch { /* not kept */ }
}
globalThis.addEventListener?.('pagehide', () => { if (timer) write(); });

export function update(patch = {}) {
  Object.assign(state, patch);
  for (const fn of listeners) fn();
  clearTimeout(timer);
  timer = setTimeout(write, 300);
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

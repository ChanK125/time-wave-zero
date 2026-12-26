import { dataSet, firstOrderDifference, toJD, fromJD } from './engine.js';
import { SOURCES, NOISE } from './sources.js';
import { dateToISO, isoToDate, zeroJD } from './util.js';
import { newestFirst, sound } from './journal-file.js';

const KEY = 'time-wave-zero';
const JOURNAL = 'time-wave-zero-journal';
const UNREADABLE = 'time-wave-zero-journal-unreadable';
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
  openSettings();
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

function openSettings() {
  let text = null;
  try { text = localStorage.getItem(KEY); } catch { blind = true; }
  try {
    const saved = JSON.parse(text);
    if (usable(saved)) Object.assign(state, saved); else if (saved?.casts) state.casts = saved.casts;
  } catch { if (text.includes('"casts":[{')) held = text; } // the journal used to be in here too
}

// ---- The journal --------------------------------------------------------------------
// It has its own key, so that several open tabs can add to it instead of undoing each other.
// Every change reads it once, joins what is new here to what is stored, and writes that.
// Whatever cannot be read is put aside under a key of its own first, so it is never written over.

export const newId = () => crypto.getRandomValues(new Uint32Array(2)).join('-');
let stored = true; // whether the last write worked
const unsaved = new Set(); // ids of readings that storage lacks, or has an older version of
const gone = new Set(); // ids of readings deleted here that storage still has
let blind = false; // whether the settings could not be read when the page opened
let stuck = ''; // unreadable text still in the journal's place
let held = ''; // unreadable text still in the settings' place
let isNew = false; // whether something unreadable was found since the page opened

/** The readings that are sound, and the text of those that are not. `casts` is null when none of it could be read. */
function sift(list) {
  if (!Array.isArray(list)) return { casts: null, bad: JSON.stringify(list) };
  const casts = [];
  const bad = [];
  for (const c of list) {
    const whole = { id: newId(), method: 'coins', ...c }; // the oldest readings had neither
    if (sound(whole)) casts.push(c.id ? c : { ...c, id: whole.id }); else bad.push(c);
  }
  return { casts, bad: bad.length ? JSON.stringify(bad, null, 2) : '' };
}
/** Null when there is no journal. */
function parse(text) {
  if (!text || text === 'null') return null;
  let list;
  try { list = JSON.parse(text); } catch { return { casts: null, bad: text }; }
  return Array.isArray(list) ? sift(list) : { casts: null, bad: text };
}
/** `shut` when the browser will not say, which is not the same as no journal. */
function readJournal() {
  let kept;
  try { kept = parse(localStorage.getItem(JOURNAL)); } catch { return { shut: true }; }
  return !kept && blind ? { shut: true } : kept; // it may still be among the settings
}
/** Adds to what is kept aside. Returns false when the browser would not save it. */
function putAside(text) {
  isNew = true;
  try {
    const before = localStorage.getItem(UNREADABLE) ?? '';
    if (!before.includes(text)) localStorage.setItem(UNREADABLE, before ? `${before}\n\n${text}` : text);
    return true;
  } catch { return false; }
}
/** What could not be read. `isStuck` when it is still in the journal's place, so that nothing new can be saved. */
export function unreadable() {
  let text = '';
  try { text = localStorage.getItem(UNREADABLE) ?? ''; } catch { /* nothing to show */ }
  for (const part of [held, stuck]) if (!text.includes(part)) text = text ? `${text}\n\n${part}` : part;
  return { text, isNew, isStuck: !!stuck && !stored };
}
/** Deletes it for good. Returns false when the browser would not. */
export function dropUnreadable() {
  const { text } = unreadable();
  const kept = readJournal();
  if (kept?.shut) return false; // nor could it all be shown
  try { if (text.includes(localStorage.getItem(UNREADABLE) ?? '')) localStorage.removeItem(UNREADABLE); else return false; } catch { return false; }
  if (kept?.bad && text.includes(kept.bad)) { // perhaps only another tab knows that it is still there
    const { bad } = kept;
    state.casts = join(kept);
    if (!saveJournal(null)) { stuck = bad; return false; }
  } else stuck = '';
  const old = held;
  held = '';
  if (old && !write()) { held = old; return false; }
  return true;
}

function openJournal() {
  const older = sift(state.casts ?? []); // they used to be saved with the settings
  if (older.bad) held = older.bad;
  const kept = readJournal();
  if (kept?.casts) {
    state.casts = kept.casts;
    if (kept.bad) saveJournal(kept);
  } else {
    state.casts = older.casts ?? [];
    for (const c of state.casts) unsaved.add(c.id);
    if ((kept || state.casts.length) && saveJournal(kept) && state.casts.length) write(); // the old copy has served
  }
  if (held) write();
}
/** What is stored, with what is newer here. Damage in storage may have taken readings that this page still has. */
function join({ casts, bad }) {
  if (!casts) { for (const c of state.casts) unsaved.add(c.id); return state.casts; }
  const known = new Set(casts.map((c) => c.id));
  if (bad) for (const c of state.casts) if (!known.has(c.id)) unsaved.add(c.id);
  const mine = new Map(state.casts.filter((c) => unsaved.has(c.id)).map((c) => [c.id, c]));
  const all = casts.filter((c) => !gone.has(c.id)).map((c) => mine.get(c.id) ?? c);
  const missing = [...mine.values()].filter((c) => !known.has(c.id));
  return missing.length ? newestFirst([...missing, ...all]) : all;
}
/** Replaces the journal with change(journal). Returns false when the browser would not save it. */
export function changeJournal(change) {
  let kept = readJournal();
  if (kept && !kept.shut) state.casts = join(kept);
  // Mended before it is changed, so that other tabs can tell what was damaged from what is deleted.
  if (kept?.bad && saveJournal(kept)) kept = null;
  const before = state.casts;
  state.casts = change(before);
  const left = new Set(state.casts.map((c) => c.id));
  for (const c of before) if (!left.has(c.id)) { gone.add(c.id); unsaved.delete(c.id); }
  const same = new Set(before);
  for (const c of state.casts) if (!same.has(c)) { unsaved.add(c.id); gone.delete(c.id); }
  return saveJournal(kept);
}
/** Writes the journal in place of `kept`, which was just read. Not if that would destroy something. */
function saveJournal(kept) {
  if (kept?.shut) return (stored = false);
  stuck = kept?.bad ?? '';
  if (stuck && !putAside(stuck)) return (stored = false);
  try { localStorage.setItem(JOURNAL, JSON.stringify(state.casts)); } catch { return (stored = false); }
  unsaved.clear();
  gone.clear();
  stuck = '';
  if (!stored) { stored = true; write(); } // the copy kept with the settings meanwhile has served
  return true;
}
/** Runs when another tab changes the journal. */
export function onJournal(fn) { journalListeners.add(fn); }
globalThis.addEventListener?.('storage', (e) => {
  if (e.key === JOURNAL || e.key === null) follow(e);
  else if (e.key === KEY && held) held = ''; // the other tab has put it aside, or its visitor has deleted it
  else if (e.key !== UNREADABLE) return;
  for (const fn of journalListeners) fn();
});
/** Takes over the journal another tab has written, without losing what only this one has. */
function follow({ oldValue, newValue }) {
  const kept = readJournal();
  if (kept?.shut) return;
  if (parse(oldValue)?.bad) { // the other tab found it damaged, and could not save what it could not read
    const known = new Set(parse(newValue)?.casts?.map((c) => c.id));
    for (const c of state.casts) if (!known.has(c.id)) unsaved.add(c.id);
  }
  state.casts = join(kept ?? { casts: [] });
  if (kept?.bad || unsaved.size || gone.size) saveJournal(kept); else { stored = true; stuck = ''; }
}

let timer;
/** Saves the settings. Returns false when the browser would not, or when that would destroy something. */
function write() {
  clearTimeout(timer);
  timer = 0;
  if (blind || (held && !putAside(held))) return false;
  try { localStorage.setItem(KEY, JSON.stringify({ ...state, casts: stored ? undefined : state.casts })); } catch { return false; }
  held = '';
  return true;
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

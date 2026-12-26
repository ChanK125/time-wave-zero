// The journal as a file: written, read back, and added to the readings already here. No page code.
// The Mac app reads and writes the same file; test/journal_copies.json holds both to the same rules.

const APP = 'Time wave zero';
const FORMAT = 1;
export const TOO_BIG = 20e6; // characters or bytes
const SOURCES = ['device', 'hand', 'coins', 'weather', 'noise', 'quakes', 'sun', 'beacon'];
const WORDS = ['question', 'hope', 'reading', 'when', 'note'];

const WRONG = 'That is not a copy of a journal from Time wave zero. Nothing was changed.';
const NEWER = 'That copy was made by a newer version of the app, so this one cannot read it. Nothing was changed.';

const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);
const isMoment = (s) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString() === s;

export const fileName = (now = new Date(), end = '.json') => `time-wave-zero-journal-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}${end}`;

/** One reading with the parts the file keeps, in order, and nothing empty. `when` is only for old readings with no exact moment. */
function tidy(c) {
  const out = { id: c.id };
  if (c.at) out.at = c.at; else if (c.when) out.when = c.when;
  out.method = c.method ?? 'coins';
  if (c.source) out.source = c.source;
  out.lines = [...c.lines];
  for (const k of ['question', 'hope', 'reading']) if (c[k]) out[k] = c[k];
  if (c.blind) out.blind = { other: c.blind.other, right: c.blind.right };
  if (c.note) out.note = c.note;
  return out;
}

export const toFile = (casts, now = new Date()) => `${JSON.stringify({ app: APP, kind: 'journal', format: FORMAT, saved: now.toISOString(), readings: casts.map(tidy) }, null, 2)}\n`;

/** Whether every part of a reading is as the app writes it. */
export function sound(c) {
  if (!isObject(c)) return false;
  const has = (k) => c[k] !== undefined && c[k] !== null;
  return typeof c.id === 'string' && c.id !== ''
    && Array.isArray(c.lines) && c.lines.length === 6 && c.lines.every((n) => [6, 7, 8, 9].includes(n))
    && ['coins', 'yarrow'].includes(c.method)
    && (!has('source') || SOURCES.includes(c.source))
    && (!has('at') || (typeof c.at === 'string' && isMoment(c.at)))
    && WORDS.every((k) => !has(k) || typeof c[k] === 'string')
    && (!has('blind') || (isObject(c.blind) && Number.isInteger(c.blind.other) && c.blind.other >= 1 && c.blind.other <= 64 && typeof c.blind.right === 'boolean'));
}

/** Reads a file: { readings, damaged }. Throws an Error written for the visitor when it is not a journal. */
export function fromFile(text) {
  let file;
  try { file = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error(WRONG); }
  if (!isObject(file) || file.app !== APP || file.kind !== 'journal' || !Number.isInteger(file.format) || file.format < 1) throw new Error(WRONG);
  if (file.format > FORMAT) throw new Error(NEWER);
  if (!Array.isArray(file.readings)) throw new Error(WRONG);
  const readings = file.readings.filter(sound).map(tidy);
  return { readings, damaged: file.readings.length - readings.length };
}

const JOIN = '\n\nFrom the restored copy: ';
/** Whether `long` is `short`, or goes on from it after a whole word. */
const goesOn = (long, short) => long.startsWith(short) && !/^[\p{L}\p{M}\p{N}]/u.test(long.slice(short.length));

/** Both notes when they differ, so that nothing anyone wrote is lost. Each part is kept once, however often copies are swapped. */
function joinNotes(here, theirs) {
  const parts = here ? here.split(JOIN) : [];
  for (const t of theirs.split(JOIN)) {
    if (!t || parts.some((p) => goesOn(p, t))) continue;
    const shorter = parts.findIndex((p) => goesOn(t, p));
    if (shorter < 0) parts.push(t); else parts[shorter] = t;
  }
  return parts.join(JOIN);
}

/** Newest first. Readings without a date go last. */
export function newestFirst(casts) {
  const at = (c) => c.at ?? '';
  return [...casts].sort((a, b) => (at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : 0));
}

/** Adds the readings that are missing here, newest first. Nothing here is removed. */
export function merge(here, readings) {
  const all = new Map(here.map((c) => [c.id, c]));
  let added = 0;
  const known = new Set();
  const noted = new Set();
  for (const c of readings) {
    const mine = all.get(c.id);
    if (!mine) { all.set(c.id, c); added++; continue; }
    known.add(c.id);
    const note = joinNotes(mine.note ?? '', c.note ?? '');
    if (note !== (mine.note ?? '')) { all.set(c.id, { ...mine, note }); noted.add(c.id); }
  }
  const casts = [...all.values()];
  return { casts: added ? newestFirst(casts) : casts, added, known: known.size, noted: noted.size };
}

const count = (n) => `${n} ${n === 1 ? 'reading' : 'readings'}`;
/** What a restore did, in words. */
export function restored({ added, known, noted }, damaged) {
  const out = [];
  if (added) out.push(`${count(added)} restored.`);
  if (known) out.push(added ? `${known} ${known === 1 ? 'was' : 'were'} already here.` : `${noted ? 'No new readings' : 'Nothing to add'}. ${count(known)} in that copy ${known === 1 ? 'is' : 'are'} already here.`);
  if (noted) out.push(`Notes from the copy were added to ${count(noted)}.`);
  if (!added && !known) out.push(damaged ? 'Nothing could be restored.' : 'That copy has no readings in it.');
  if (damaged) out.push(`${count(damaged)} in the file ${damaged === 1 ? 'was' : 'were'} damaged and left out.`);
  return out.join(' ');
}

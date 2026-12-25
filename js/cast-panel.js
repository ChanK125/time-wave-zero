import { castFromBytes, coinFaces, mixReading, sha256 } from './engine.js';
import { state, update, changeJournal, newId } from './state.js';
import { SOURCES, source, takeReading, findPlace } from './sources.js';
import { h, select, segments, hexagram, calm } from './util.js';
import { LINE, reading, castName, asText } from './reading.js';

const ODDS = { coins: [2, 6, 6, 2], yarrow: [1, 5, 7, 3] };
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const MOVES = 150;

export function castPanel(look) {
  let method = 'coins';
  let from = state.castFrom;
  let place = state.castPlace;
  let now = null; // the cast in progress: { cast, faces, shown }
  let timer = 0;
  let waiting = 0; // counts requests, so a late answer to an abandoned one is ignored
  let busy = false;
  let entered = [];
  let moves = [];
  let last = null; // the finished cast on show

  const question = h('input', { id: 'question', type: 'text', maxLength: 300, autocomplete: 'off' });
  const status = h('p', { class: 'status', role: 'status' });
  const note = h('p', { class: 'small' });
  const extra = h('div', {});
  const actions = h('div', { class: 'row' });
  const table = h('ol', { class: 'throws', 'aria-label': 'The six lines, top line first' });
  const result = h('div', { class: 'result', tabIndex: -1, hidden: true });
  const noteBox = h('div', {});
  const odds = h('div', { class: 'odds' });
  const methods = h('div', {}, segments('How to cast', [['coins', 'Three coins'], ['yarrow', 'Yarrow stalks']], method, (v) => { method = v; drawOdds(); reset(); }));

  function drawOdds() {
    odds.replaceChildren(h('h3', {}, method === 'coins' ? 'The odds with three coins' : 'The odds with yarrow stalks'),
      ...ODDS[method].map((n, i) => h('div', { class: 'odd' }, h('span', {}, `${i + 6}, ${LINE[i + 6]}`), h('div', { class: 'track' }, h('i', { style: `width:${(n / 7) * 100}%` })), h('b', {}, `${n} in 16`))),
      h('p', { class: 'small' }, method === 'coins'
        ? 'Each coin counts 2 or 3. Both kinds of changing line are equally likely.'
        : 'This gives the exact odds of the stalk method. Solid lines change three times as often as broken ones.'),
      h('p', { class: 'small' }, 'The source of the numbers does not change these odds.'));
  }

  function reset(message = '') {
    clearInterval(timer);
    timer = 0; waiting++; busy = false; now = null; entered = []; moves = []; last = null;
    result.hidden = true;
    status.textContent = message;
    drawSource(); drawTable(); drawActions();
  }
  const lines = () => (from === 'coins' ? entered : now ? now.cast.lines.slice(0, now.shown) : []);

  function drawTable() {
    const shown = lines();
    table.replaceChildren(...[5, 4, 3, 2, 1, 0].map((i) => {
      const n = shown[i];
      if (!n) return h('li', { class: 'waiting' }, h('i', { class: 'slot' }), h('span', {}, `Line ${i + 1}`));
      const faces = from !== 'coins' && method === 'coins' && now?.faces?.[i];
      return h('li', {}, hexagram(n % 2 ? '1' : '0', { size: 120, changing: n === 6 || n === 9 ? [1] : [], label: '' }), h('span', {}, `${faces ? `${faces.join(' + ')} = ` : ''}${n}, ${LINE[n]}`));
    }));
  }

  function drawActions() {
    const done = !result.hidden;
    if (done) actions.replaceChildren(h('button', { class: 'primary', onclick: () => { reset(); question.focus(); } }, 'Cast again'));
    else if (from === 'coins') {
      actions.replaceChildren(h('div', { class: 'enter', role: 'group', 'aria-label': `Total for line ${entered.length + 1}` },
        [6, 7, 8, 9].map((n) => h('button', { 'aria-label': `${n}, ${LINE[n]}`, onclick: () => enter(n) }, n))),
      h('button', { disabled: !entered.length, onclick: () => { entered.pop(); status.textContent = `Line ${entered.length + 1} removed.`; drawTable(); drawActions(); focusEntry(); } }, 'Undo'));
    } else {
      // Not disabled while working, which would drop keyboard focus.
      actions.replaceChildren(h('button', { class: 'primary', onclick: () => go(true) }, now ? 'Finish the cast' : 'Cast'), h('button', { onclick: () => go(false) }, 'Throw one line'));
    }
  }
  const focusEntry = () => actions.querySelector('button')?.focus();

  function drawSource() {
    const s = source(from);
    note.replaceChildren(s.note, ...(s.by ? [' From ', h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.by), '.'] : []));
    methods.hidden = from === 'coins';
    odds.hidden = from === 'coins';
    extra.replaceChildren(...(from === 'weather' ? [weather()] : from === 'hand' ? [pad()] : from === 'coins' ? [h('p', {}, 'Count heads as 3 and tails as 2, then add up the three coins. Start with the bottom line.')] : []));
  }

  // ---- Weather: the world, or one town ----
  function weather() {
    const choices = h('ul', { class: 'places' });
    const say = h('p', { class: 'small', role: 'status' }, place ? `Using ${place.name}.` : 'Using six cities around the world.');
    const field = h('input', { id: 'town', type: 'text', maxLength: 80, autocomplete: 'off' });
    const use = (p) => { place = p; update({ castPlace: p }); reset(p ? `Now using ${p.name}.` : 'Now using six cities around the world.'); extra.querySelector('#town').focus(); };
    let search = 0; // answers can come back out of order
    const find = async (e) => {
      e.preventDefault();
      const mine = ++search;
      const name = field.value.trim();
      if (!name) return;
      say.textContent = 'Looking for that town…';
      choices.replaceChildren();
      try {
        const list = await findPlace(name);
        if (mine !== search) return;
        say.textContent = list.length ? 'Which one?' : 'No town by that name was found. Check the spelling, or try a larger place nearby.';
        choices.replaceChildren(...list.map((p) => h('li', {}, h('button', { onclick: () => use(p) }, p.name))));
      } catch (error) { if (mine === search) say.textContent = error.message; }
    };
    return h('div', { class: 'extra' }, h('form', { class: 'row', onsubmit: find }, h('label', { class: 'field', for: 'town' }, h('span', {}, 'Use one town instead (optional)'), field), h('button', { type: 'submit' }, 'Find')),
      say, choices, place && h('button', { class: 'quiet', onclick: () => use(null) }, 'Go back to six cities'));
  }

  // ---- Movement, or key presses for those who don't use a pointer ----
  function pad() {
    const bar = h('i', {});
    const label = h('span', {}, 'Move or drag around in here');
    let last = '';
    const add = (...sample) => {
      if (moves.length >= MOVES) return;
      moves.push(sample.join(','));
      bar.style.width = `${(moves.length / MOVES) * 100}%`;
      if (moves.length >= MOVES) { label.textContent = 'Enough. Now cast.'; status.textContent = 'Movement collected. You can cast now.'; }
    };
    return h('div', { class: 'extra' }, h('div', {
      class: 'pad', tabIndex: 0, role: 'group', 'aria-label': 'Movement pad. Move a pointer here, or press letter keys at random.',
      onpointermove: (e) => { const at = `${Math.round(e.offsetX)},${Math.round(e.offsetY)}`; if (at !== last) { last = at; add(at, performance.now()); } },
      // One key press carries far more chance than one step of a pointer.
      onkeydown: (e) => { if (e.key.length === 1 && e.key !== ' ' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) for (let i = 0; i < 5; i++) add(e.key, performance.now(), i); },
    }, bar, label), h('p', { class: 'small' }, 'Without a pointer, focus the box and press letter keys at random.'));
  }

  // ---- Casting ----
  function enter(n) {
    entered.push(n);
    drawTable();
    if (entered.length < 6) { status.textContent = `Line ${entered.length}: ${n}, ${LINE[n]}.`; drawActions(); actions.querySelectorAll('button')[n - 6].focus(); return; }
    finish({ id: newId(), source: 'coins', method: 'coins', at: new Date().toISOString(), lines: entered.slice() });
  }

  async function prepare() {
    const s = source(from);
    const base = { id: newId(), source: from, method };
    let bytes;
    if (from === 'device') { bytes = crypto.getRandomValues(new Uint8Array(32)); base.at = new Date().toISOString(); } else {
      if (from === 'hand') {
        if (moves.length < MOVES) { status.textContent = 'Move around in the box until the bar is full, then cast.'; return null; }
        base.reading = `${MOVES} movements, scrambled to ${hex(sha256(moves.join(';')).slice(0, 16))}`;
      } else {
        const mine = ++waiting;
        busy = true;
        status.textContent = `Asking ${s.by}…`;
        try { base.reading = await takeReading(from, place); } catch (error) { if (mine === waiting) { busy = false; status.textContent = error.message; } return null; }
        if (mine !== waiting) return null;
        busy = false;
        status.textContent = '';
      }
      base.at = new Date().toISOString();
      bytes = mixReading(base.reading, base.at);
    }
    return { cast: { ...base, lines: castFromBytes(bytes, method) }, faces: method === 'coins' ? coinFaces(bytes) : null, shown: 0 };
  }

  async function go(all) {
    if (busy || timer) return;
    if (!now) {
      const made = await prepare(); // null if it failed, or was abandoned for another cast meanwhile
      if (!made) return;
      now = made;
    }
    const next = () => {
      now.shown++;
      drawTable();
      if (now.shown === 6) { clearInterval(timer); timer = 0; finish(now.cast); } else if (!all) status.textContent = `Line ${now.shown}: ${now.cast.lines[now.shown - 1]}, ${LINE[now.cast.lines[now.shown - 1]]}.`;
    };
    if (all && calm()) { now.shown = 5; next(); return; }
    next();
    if (!all) { const at = document.activeElement?.textContent; drawActions(); if (at === 'Throw one line') actions.querySelectorAll('button')[1]?.focus(); }
    if (all && now?.shown < 6) timer = setInterval(next, 420);
  }

  function finish(c) {
    c.question = question.value.trim();
    const saved = changeJournal((list) => [c, ...list]);
    last = c;
    noteBox.replaceChildren(notes(c));
    result.replaceChildren(reading(c, look), noteBox);
    result.hidden = false;
    drawTable(); drawActions();
    status.textContent = `${castName(c)}. ${saved ? 'Saved in your journal.' : UNSAVED}`;
    result.focus({ preventScroll: true });
    result.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
  }

  drawOdds(); reset();
  const group = (name) => h('optgroup', { label: name }, SOURCES.filter((s) => s.group === name).map((s) => h('option', { value: s.id }, s.name)));
  const picker = select('Where the chance comes from', [], from, (v) => { from = v; update({ castFrom: v }); reset(); });
  picker.querySelector('select').append(group('No connection needed'), group('Live from outside'));
  picker.querySelector('select').value = from;
  const el = h('div', {}, h('div', { class: 'band split' },
    h('div', {}, h('div', { class: 'fields' }, h('label', { class: 'field wide', for: 'question' }, h('span', {}, 'Your question (optional, stays in this browser)'), question), picker, methods),
      note, extra, table, actions, status),
    odds), h('div', { class: 'band after' }, result));
  el.hide = () => { if (timer || busy) reset(); };
  /** The reading on show may have been edited or deleted in the journal, or in another tab. */
  el.show = () => {
    if (!last) return;
    const kept = state.casts.find((c) => c.id === last.id);
    if (!kept) reset('That reading was deleted from your journal.');
    else syncNote(noteBox, kept);
  };
  return el;
}

const UNSAVED = 'Your browser is not letting this page save it. Copy this reading to keep it.';
let noteCount = 0;
/** Shows a note changed elsewhere, without taking the box away from someone typing in it. */
export function syncNote(box, c) {
  const area = box.querySelector('textarea');
  const note = c.note ?? '';
  if (!area || area.value === note) return;
  const { selectionStart: from, selectionEnd: to } = area;
  area.value = note;
  area.setSelectionRange(Math.min(from, note.length), Math.min(to, note.length));
}
/** Notes, copying and deleting, under a finished cast. */
export function notes(c, removed) {
  const id = `note-${noteCount++}`; // the same reading can be open in two places
  const said = h('span', { class: 'small', role: 'status' });
  const save = (e) => {
    c.note = e.target.value;
    let found = false;
    const saved = changeJournal((list) => list.map((x) => { if (x.id !== c.id) return x; found = true; return { ...x, note: c.note }; }));
    said.textContent = !found ? 'This reading was deleted, so notes on it are not kept.' : saved ? '' : UNSAVED;
  };
  return h('div', { class: 'notes' }, h('label', { class: 'field', for: id }, h('span', {}, 'Your notes'), h('textarea', { id, rows: 3, maxLength: 5000, oninput: save }, c.note ?? '')),
    h('div', { class: 'row' }, h('button', { onclick: async () => { try { await navigator.clipboard.writeText(asText(state.casts.find((x) => x.id === c.id) ?? c)); said.textContent = 'Copied.'; } catch { said.textContent = 'Your browser did not allow copying.'; } } }, 'Copy this reading'),
      removed && h('button', { class: 'quiet', onclick: removed }, 'Delete this reading'), said));
}

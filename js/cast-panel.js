import { castFromBytes, coinFaces, mixReading, sha256, readCast, decoy, EXCAVATED } from './engine.js';
import { state, content, update, changeJournal, newId, unreadable } from './state.js';
import { SOURCES, NOISE, source, takeReading, findPlace } from './sources.js';
import { h, select, segments, toggle, hexagram, calm } from './util.js';
import { LINE, info, reading, castName, asText, picked, tally, unnamed } from './reading.js';

const ODDS = { coins: [2, 6, 6, 2], yarrow: [1, 5, 7, 3] };
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const MOVES = 150;
const DROPPED = 'That cast was dropped before you read it.';
const secure = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/** `look(number)` opens a hexagram, `toJournal()` the journal. */
export function castPanel(look, toJournal) {
  let method = 'coins';
  let from = state.castFrom;
  let place = state.castPlace;
  const noise = { kind: state.castNoise, day: '', word: '' };
  let now = null; // the cast in progress: { cast, faces, shown, blind }
  let timer = 0;
  let waiting = 0; // counts requests, so a late answer to an abandoned one is ignored
  let call = null; // stops the request on its way
  let busy = false;
  let entered = [];
  let moves = [];
  let last = null; // the finished cast on show

  const question = h('input', { id: 'question', type: 'text', maxLength: 300, autocomplete: 'off' });
  const status = h('p', { class: 'status', role: 'status' });
  const note = h('p', { class: 'small' });
  const extra = h('div', {});
  const howLine = h('summary', {});
  const actions = h('div', { class: 'row' });
  const table = h('ol', { class: 'throws', 'aria-label': 'The six lines, top line first' });
  const secret = h('p', { class: 'secret' }, 'Your lines are hidden until you choose.');
  // Open from the sixth line until the reading is shown. Until then the cast is only in memory.
  const before = h('section', { class: 'result before', tabIndex: -1, 'aria-labelledby': 'before-title', hidden: true });
  const result = h('div', { class: 'result', tabIndex: -1, hidden: true });
  const testBox = h('div', {});
  const noteBox = h('div', {});
  const chances = h('div', { class: 'odds' });
  // Folded: numbers are not the first thing to meet beside a personal question.
  const odds = h('details', {}, h('summary', {}, 'The odds, and what excavated castings show'), chances);
  const methods = h('div', {}, segments('How to cast', [['coins', 'Three coins'], ['yarrow', 'Yarrow stalks']], method, (v) => { method = v; drawOdds(); reset(); }));

  // ---- Two questions before the reading ----
  const LATER = 'That will apply from your next cast.';
  // Said once, not again for every letter typed.
  const later = () => { if (!last && (now || busy || !before.hidden) && status.textContent !== LATER) status.textContent = LATER; };
  const hopeBox = toggle('Ask what I was hoping for', state.askHope, (v) => { update({ askHope: v }); drawHow(); if (!before.hidden) later(); });
  const testToggle = toggle('Test me: hide which reading is mine', state.blindTest, (v) => { update({ blindTest: v }); drawHow(); drawTable(); drawActions(); later(); });
  /** Whether the lines must stay out of sight. Whoever throws real coins knows them already. */
  const hiding = () => !last && (now ? now.blind : state.blindTest && from !== 'coins');

  function drawOdds() {
    chances.replaceChildren(h('h3', {}, method === 'coins' ? 'The odds with three coins' : 'The odds with yarrow stalks'),
      ...ODDS[method].map((n, i) => h('div', { class: 'odd' }, h('span', {}, `${i + 6}, ${LINE[i + 6]}`), h('div', { class: 'track' }, h('i', { style: `width:${(n / 7) * 100}%` })), h('b', {}, `${n} in 16`))),
      h('p', { class: 'small' }, method === 'coins'
        ? 'Each coin counts 2 or 3. Both kinds of changing line are equally likely.'
        : 'These are the odds of the stalk method as Zhu Xi rebuilt it in 1186. Solid lines change three times as often as broken ones. Whether anyone cast this way in ancient times is unknown.'),
      h('p', { class: 'small' }, 'The source of the numbers does not change these odds.'),
      h('section', { class: 'found' }, h('h3', {}, 'What excavated castings show'),
        [6, 7, 8, 9, 5].map((n) => h('div', { class: 'odd' }, h('span', {}, n), h('div', { class: 'track' }, h('i', { style: `width:${(EXCAVATED[n] / EXCAVATED[6]) * 100}%` })), h('b', {}, `${Math.round(EXCAVATED[n] / 3)}%`))),
        h('p', { class: 'small' }, '300 numbers from castings of the 5th to 3rd centuries BC. They match neither method, and they include fives. How they were cast is unknown.')));
  }

  function reset(message = '') {
    const dropped = !before.hidden;
    clearInterval(timer);
    call?.abort(); call = null;
    timer = 0; waiting++; busy = false; now = null; entered = []; moves = []; last = null;
    result.hidden = true;
    before.hidden = true; before.replaceChildren();
    status.textContent = [message, dropped && DROPPED].filter(Boolean).join(' ');
    drawSource(); drawTable(); drawActions();
  }
  const lines = () => (from === 'coins' ? entered : now ? now.cast.lines.slice(0, now.shown) : []);

  function drawTable() {
    table.hidden = hiding();
    secret.hidden = !table.hidden;
    if (table.hidden) { table.replaceChildren(); return; }
    const shown = lines();
    table.replaceChildren(...[5, 4, 3, 2, 1, 0].map((i) => {
      const n = shown[i];
      if (!n) return h('li', { class: 'waiting' }, h('i', { class: 'slot' }), h('span', {}, `Line ${i + 1}`));
      const faces = from !== 'coins' && method === 'coins' && now?.faces?.[i];
      return h('li', {}, hexagram(n % 2 ? '1' : '0', { size: 120, changing: n === 6 || n === 9 ? [1] : [], label: '' }), h('span', {}, `${faces ? `${faces.join(' + ')} = ` : ''}${n}, ${LINE[n]}`));
    }));
  }

  function drawActions() {
    if (last || !before.hidden) actions.replaceChildren(h('button', { class: 'primary', onclick: () => { reset(); question.focus(); } }, 'Cast again'));
    else if (from === 'coins') {
      actions.replaceChildren(h('div', { class: 'enter', role: 'group', 'aria-label': `Total for line ${entered.length + 1}` },
        [6, 7, 8, 9].map((n) => h('button', { 'aria-label': `${n}, ${LINE[n]}`, onclick: () => enter(n) }, n))),
      h('button', { disabled: !entered.length, onclick: () => { entered.pop(); status.textContent = `Line ${entered.length + 1} removed.`; drawTable(); drawActions(); focusEntry(); } }, 'Undo'));
    } else {
      // Not disabled while working, which would drop keyboard focus.
      actions.replaceChildren(h('button', { class: 'primary', onclick: () => go(true) }, now ? 'Finish the cast' : 'Cast'), ...(hiding() ? [] : [h('button', { onclick: () => go(false) }, 'Throw one line')]));
    }
  }
  const focusEntry = () => actions.querySelector('button')?.focus();

  /** What is chosen, for when the choices are folded away. */
  const drawHow = () => {
    const parts = [source(from).name.replace(/^./, (x) => x.toLowerCase()), from !== 'coins' && { coins: 'three coins', yarrow: 'yarrow stalks' }[method],
      state.askHope && 'asking for your hope', state.blindTest && from !== 'coins' && 'testing you'].filter(Boolean);
    howLine.replaceChildren(h('b', {}, 'How to cast: '), parts.join(', '));
  };

  function drawSource() {
    const s = source(from);
    drawHow();
    note.replaceChildren(s.note, ...(s.by ? [' From ', h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.by), '.'] : []));
    methods.hidden = from === 'coins';
    odds.hidden = from === 'coins';
    testToggle.hidden = from === 'coins';
    extra.replaceChildren(...(from === 'weather' ? [weather()] : from === 'hand' ? [pad()] : from === 'noise' ? [numbers()] : from === 'coins' ? [h('p', {}, 'Count heads as 3 and tails as 2, then add up the three coins. Start with the bottom line.'),
      h('p', { class: 'small' }, 'Shake them well first, so the starting faces are mixed. A flipped coin lands the way it started slightly more often than not, about 51 times in 100.')] : []));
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

  // ---- Atmospheric noise: fresh, from a day, or for a word ----
  function numbers() {
    const typed = (key, label, max, hint, about) => [
      h('label', { class: 'field', for: `noise-${key}` }, h('span', {}, label), h('input', {
        id: `noise-${key}`, type: 'text', maxLength: max, placeholder: hint, autocomplete: 'off', 'aria-describedby': 'noise-about',
        oninput: (e) => { noise[key] = e.target.value; e.target.removeAttribute('aria-invalid'); later(); },
      })),
      h('p', { class: 'small', id: 'noise-about' }, `${about} The numbers are still mixed with the exact moment, so each cast is new.`)];
    const el = h('div', { class: 'extra' }, h('p', { class: 'field' }, 'Which numbers'),
      segments('Which numbers', NOISE, noise.kind, (v) => { noise.kind = v; update({ castNoise: v }); reset(); extra.querySelector('input:checked').focus(); }),
      noise.kind === 'day' && typed('day', 'Day, as year-month-day', 10, '2012-12-21', 'RANDOM.ORG keeps the noise it recorded each day since 11 March 2006. Pick a day that matters to you.'),
      noise.kind === 'word' && typed('word', 'A word or a name', 80, undefined, 'The same word always draws the same numbers. RANDOM.ORG gets a scrambled code, not the word itself.'));
    const field = el.querySelector('input[type=text]');
    if (field) field.value = noise[noise.kind];
    return el;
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
  /** On a small screen the lines fill in below the button, where they could be out of sight. */
  const seeLines = () => { if (!table.hidden) table.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'nearest' }); };
  function enter(n) {
    entered.push(n);
    drawTable(); seeLines();
    if (entered.length < 6) { status.textContent = `Line ${entered.length}: ${n}, ${LINE[n]}.`; drawActions(); actions.querySelectorAll('button')[n - 6].focus(); return; }
    ready({ id: newId(), source: 'coins', method: 'coins', at: new Date().toISOString(), lines: entered.slice() });
  }

  async function prepare() {
    const s = source(from);
    const base = { id: newId(), source: from, method };
    const blind = hiding(); // settled now, whatever is ticked while the answer is on its way
    let bytes;
    if (from === 'device') { bytes = crypto.getRandomValues(new Uint8Array(32)); base.at = new Date().toISOString(); } else {
      if (from === 'hand') {
        if (moves.length < MOVES) { status.textContent = 'Move around in the box until the bar is full, then cast.'; return null; }
        base.reading = `${MOVES} movements, scrambled to ${hex(sha256(moves.join(';')).slice(0, 16))}`;
      } else {
        const mine = ++waiting;
        busy = true;
        call = new AbortController();
        status.textContent = `Asking ${s.by}…`;
        try { base.reading = await takeReading(from, from === 'noise' ? { ...noise } : place, call.signal); } catch (error) {
          if (mine !== waiting) return null;
          busy = false;
          status.textContent = error.message;
          const field = error.input && extra.querySelector('input[type=text]');
          if (field) { field.setAttribute('aria-invalid', 'true'); if (actions.contains(document.activeElement)) field.focus(); }
          return null;
        }
        if (mine !== waiting) return null;
        busy = false;
        status.textContent = '';
      }
      base.at = new Date().toISOString();
      bytes = mixReading(base.reading, base.at);
    }
    return { cast: { ...base, lines: castFromBytes(bytes, method) }, faces: method === 'coins' ? coinFaces(bytes) : null, shown: 0, blind };
  }

  async function go(all) {
    if (busy || timer) return;
    if (!now) {
      const made = await prepare(); // null if it failed, or was abandoned for another cast meanwhile
      if (!made) return;
      now = made;
    }
    if (now.blind) { ready(now.cast); return; }
    const next = () => {
      now.shown++;
      drawTable(); seeLines();
      if (now.shown === 6) { clearInterval(timer); timer = 0; ready(now.cast); } else if (!all) status.textContent = `Line ${now.shown}: ${now.cast.lines[now.shown - 1]}, ${LINE[now.cast.lines[now.shown - 1]]}.`;
    };
    if (all && calm()) { now.shown = 5; next(); return; }
    if (all) status.textContent = 'Casting…'; // first, because it moves the lines down
    next();
    if (!all) { const at = document.activeElement?.textContent; drawActions(); if (at === 'Throw one line') actions.querySelectorAll('button')[1]?.focus(); }
    if (all && now?.shown < 6) timer = setInterval(next, 420);
  }

  /** All six lines are there. Whatever was asked for comes before the reading. */
  function ready(c) {
    const steps = [state.askHope && hopeStep, now?.blind && testStep].filter(Boolean);
    const next = () => {
      const step = steps.shift();
      if (!step) { finish(c); return; }
      before.replaceChildren(h('h2', { id: 'before-title' }, 'Before you read'), h('p', { class: 'small' }, 'Your cast is saved when you show the reading.'), step(c, next, !steps.length));
    };
    if (!steps.length) { finish(c); return; }
    before.hidden = false;
    next();
    drawTable(); drawActions();
    status.textContent = 'Your cast is ready.';
    // Straight into the box, so that typing works at once.
    (before.querySelector('textarea') ?? before).focus({ preventScroll: true });
    before.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
  }

  function hopeStep(c, next, final) {
    const box = h('textarea', { id: 'hope', rows: 3, maxLength: 1000, 'aria-describedby': 'hope-about' });
    return h('div', {}, h('label', { class: 'field', for: 'hope' }, h('span', {}, 'What were you hoping it would say?'), box),
      h('p', { class: 'small', id: 'hope-about' }, 'Naming a hope can show you what you already want. It is a way to reflect, not a proven benefit.'),
      h('button', { class: 'primary', onclick: () => { if (box.value.trim()) c.hope = box.value.trim(); next(); before.querySelector('h3')?.focus(); } }, final ? 'Show my reading' : 'Continue'));
  }

  function testStep(c, next) {
    const mine = readCast(c.lines).primary;
    const other = decoy(mine, secure);
    const pair = other.first ? [other.hex, mine] : [mine, other.hex];
    const choose = (hex) => { c.blind = { other: info(other.hex).number, right: hex === mine }; next(); };
    // Only the plain words: a name, a number or the Chinese could give the cast away.
    const side = (hex, i) => {
      const x = info(hex);
      const text = content.texts[x.number - 1];
      return h('section', {}, h('h4', {}, `Reading ${'AB'[i]}`), h('p', {}, x.gloss), h('h5', {}, 'Judgement'), h('p', {}, unnamed(text.judgement.en, x.name)), h('h5', {}, 'Image'), h('p', {}, unnamed(text.image.en, x.name)));
    };
    return h('div', {}, h('h3', { tabIndex: -1 }, 'Which of these fits your question better?'),
      h('p', { class: 'small' }, 'One is the hexagram you cast. The other was picked at random.'),
      h('div', { class: 'split even' }, pair.map(side)),
      h('div', { class: 'row' }, pair.map((hex, i) => h('button', { onclick: () => choose(hex) }, `${'AB'[i]} fits better`)), h('button', { class: 'quiet', onclick: next }, 'Skip the test')));
  }

  const drawTest = (c) => { const said = picked(c); testBox.replaceChildren(...(said ? [h('p', { class: 'picked' }, h('b', {}, said), ` ${tally(state.casts)}`)] : [])); };

  function finish(c) {
    before.hidden = true; before.replaceChildren();
    if (now) now.shown = 6;
    c.question = question.value.trim();
    const saved = changeJournal((list) => [c, ...list]);
    last = c;
    drawTest(c);
    noteBox.replaceChildren(notes(c));
    result.replaceChildren(testBox, reading(c, look), noteBox);
    result.hidden = false;
    drawTable(); drawActions(); drawLost();
    status.textContent = `${castName(c)}. ${saved ? 'Saved in your journal.' : UNSAVED}`;
    result.focus({ preventScroll: true });
    result.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
  }

  drawOdds(); reset();
  const group = (name) => h('optgroup', { label: name }, SOURCES.filter((s) => s.group === name).map((s) => h('option', { value: s.id }, s.name)));
  const picker = select('Where the chance comes from', [], from, (v) => { from = v; update({ castFrom: v }); reset(); });
  picker.querySelector('select').append(group('No connection needed'), group('Live from outside'));
  picker.querySelector('select').value = from;
  // Folded on a small screen, so that the button to cast is in sight.
  const roomy = matchMedia('(min-width: 901px) and (min-height: 600px)');
  const how = h('details', { class: 'how', open: roomy.matches }, howLine,
    h('div', { class: 'fields' }, picker, methods, h('div', { class: 'wide checks' }, hopeBox, testToggle)), note);
  let ownChoice = false; // once someone folds or unfolds it, it stays that way
  howLine.addEventListener('click', () => { ownChoice = true; });
  roomy.addEventListener('change', () => { if (!ownChoice) how.open = roomy.matches; });
  // Only when it was found on this visit. The journal itself says so for as long as it is kept.
  const lost = h('div', { class: 'lost' }, h('p', {}, 'Some of your journal could not be read. Nothing has been deleted.'), h('button', { onclick: toJournal }, 'See your journal'));
  const drawLost = () => { const { text, isNew } = unreadable(); lost.hidden = !text || !isNew; };
  drawLost();
  const el = h('div', {}, h('div', { class: 'band split' },
    h('div', {}, lost, h('div', { class: 'fields' }, h('label', { class: 'field wide', for: 'question' }, h('span', {}, 'Your question (optional, stays in this browser)'), question)),
      how, extra, actions, status),
    h('div', {}, table, secret, odds)), h('div', { class: 'band after' }, before), h('div', { class: 'band after' }, result));
  el.hide = () => { if (timer || busy) reset(); };
  /** The reading on show may have been edited or deleted in the journal, or in another tab. */
  el.show = () => {
    drawLost();
    if (!last) return;
    const kept = state.casts.find((c) => c.id === last.id);
    if (!kept) reset('That reading was deleted from your journal.');
    else { syncNote(noteBox, kept); drawTest(kept); }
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
      removed && h('button', { class: 'quiet danger', onclick: removed }, 'Delete this reading'), said));
}

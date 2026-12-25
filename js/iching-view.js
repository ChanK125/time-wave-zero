import { readCast } from './engine.js';
import { state, changeJournal, onJournal } from './state.js';
import { h, segments, hexagram, calm } from './util.js';
import { castPanel, notes, syncNote } from './cast-panel.js';
import { browsePanel } from './hexagrams-view.js';
import { pairGame } from './pair-game.js';
import { reading, castName, when, sourceName, tally } from './reading.js';

const TABS = [['cast', 'Cast a reading'], ['browse', 'The 64 hexagrams'], ['pair', 'Pair them'], ['journal', 'Journal']];

function journalPanel(look) {
  let open = null;
  let query = '';
  let clearing = false;
  const list = h('ul', { class: 'journal' });
  const say = h('p', { role: 'status', class: 'small', tabIndex: -1 });
  const same = (a, b) => !!a && a.id === b.id;
  const remove = (c) => { changeJournal((all) => all.filter((x) => !same(x, c))); open = null; draw(); say.textContent = 'Reading deleted.'; (list.querySelector('button') ?? say).focus(); };
  const clear = h('button', { class: 'quiet danger', onclick: () => {
    if (!clearing) { clearing = true; clear.textContent = `Really delete all ${state.casts.length}? This can’t be undone.`; return; }
    changeJournal(() => []); open = null; draw(); say.textContent = 'Journal cleared.'; say.focus();
  }, onblur: () => { if (clearing) { clearing = false; clear.textContent = 'Delete all'; } } }, 'Delete all');
  const find = h('label', { class: 'field', for: 'find-cast' }, h('span', {}, 'Find in your journal'), h('input', { id: 'find-cast', type: 'search', oninput: (e) => { query = e.target.value.trim().toLowerCase(); draw(); } }));
  const empty = h('p', { class: 'empty' });
  const tests = h('p', {});
  const drawTests = () => { tests.textContent = tally(state.casts); tests.hidden = !tests.textContent; };
  function draw() {
    clearing = false; clear.textContent = 'Delete all'; say.textContent = ''; drawTests();
    const shown = state.casts.filter((c) => !query || `${castName(c)} ${c.question ?? ''} ${c.hope ?? ''} ${c.note ?? ''} ${sourceName(c)} ${when(c)}`.toLowerCase().includes(query));
    find.hidden = clear.hidden = !state.casts.length;
    empty.hidden = shown.length > 0;
    empty.textContent = state.casts.length ? 'Nothing in your journal matches that.' : 'Your readings are saved here, in this browser only. Cast one to begin.';
    list.replaceChildren(...shown.map((c) => {
      const r = readCast(c.lines);
      const isOpen = same(open, c);
      return h('li', {}, h('button', { class: 'entry', 'aria-expanded': String(isOpen), onclick: (e) => { const i = [...list.children].indexOf(e.currentTarget.parentElement); open = isOpen ? null : c; draw(); list.children[i].querySelector('button').focus(); } },
        hexagram(r.primary, { size: 30, changing: r.changing, label: '' }),
        h('span', {}, h('b', {}, c.question || castName(c)), h('small', {}, [c.question && castName(c), when(c), sourceName(c)].filter(Boolean).join(', ')))),
      isOpen && h('div', { class: 'opened' }, reading(c, look), notes(c, () => remove(c))));
    }));
  }
  const el = h('div', { class: 'band' }, h('div', { class: 'row' }, find, clear), tests, say, empty, list);
  el.show = draw;
  /** After a change in another tab. Focus in the list stays where it is. */
  el.refresh = () => {
    const kept = open && state.casts.find((c) => same(open, c));
    drawTests();
    if (kept && list.contains(document.activeElement)) syncNote(list, kept); else draw();
  };
  return el;
}

export function ichingView() {
  let tab = 'cast';
  const look = (n) => { pick('browse'); panels.browse.choose(n); panels.browse.detail.focus({ preventScroll: true }); panels.browse.detail.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'center' }); };
  const panels = { cast: castPanel(look), browse: browsePanel(), pair: pairGame(), journal: journalPanel(look) };
  function pick(id) {
    if (tab !== id) panels[tab].hide?.();
    tab = id;
    for (const [k, p] of Object.entries(panels)) p.hidden = k !== id;
    panels[id].show?.();
    tabs.querySelector(`input[value='${id}']`).checked = true;
  }
  const tabs = segments('I Ching', TABS, tab, pick);
  const el = h('div', { class: 'view' },
    h('div', { class: 'band intro' }, h('h1', {}, 'The I Ching'),
      h('p', { class: 'lead' }, 'Ask a question, let chance build a hexagram from the bottom up, and read what the old text says. A 6 or a 9 is a changing line, which points to a second hexagram.'), tabs),
    ...Object.values(panels));
  pick(tab);
  onJournal(() => { if (tab === 'journal') panels.journal.refresh(); if (tab === 'cast') panels.cast.show(); });
  el.hide = () => panels[tab].hide?.();
  el.show = () => panels[tab].show?.();
  return el;
}

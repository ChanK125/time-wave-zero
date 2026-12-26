import { readCast } from './engine.js';
import { state, changeJournal, onJournal, unreadable, dropUnreadable } from './state.js';
import { h, segments, hexagram, calm, framed, download } from './util.js';
import { toFile, fromFile, fileName, merge, restored, TOO_BIG } from './journal-file.js';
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
  const remove = (c) => { const kept = changeJournal((all) => all.filter((x) => !same(x, c))); open = null; draw(); say.textContent = kept ? 'Reading deleted.' : 'Reading deleted here, but your browser would not save the change, so it may be back when you reopen this page.'; (list.querySelector('button') ?? say).focus(); };
  const clear = h('button', { class: 'quiet danger', onclick: () => {
    if (!clearing) { clearing = true; clear.textContent = `Really delete all ${state.casts.length}? This can’t be undone.`; return; }
    const kept = changeJournal(() => []); open = null; draw(); say.textContent = kept ? 'Journal cleared.' : 'Journal cleared here, but your browser would not save the change, so your readings may be back when you reopen this page.'; say.focus();
  }, onblur: () => { if (clearing) { clearing = false; clear.textContent = 'Delete all'; } } }, 'Delete all');
  const find = h('label', { class: 'field', for: 'find-cast' }, h('span', {}, 'Find in your journal'), h('input', { id: 'find-cast', type: 'search', oninput: (e) => { query = e.target.value.trim().toLowerCase(); draw(); } }));
  // ---- What could not be read ----
  const lostSaid = h('p', { role: 'status', class: 'small' });
  const lostStuck = h('p', {}, `There is no room left here for both, so new readings are not being saved. ${framed ? 'Copy the unreadable part and keep it somewhere safe' : 'Save the unreadable part as a file'}, then delete it.`);
  let lostText = ''; // what the notice last spoke of
  const lostSave = h('button', { onclick: async () => {
    if (framed) { try { await navigator.clipboard.writeText(unreadable().text); lostSaid.textContent = 'Copied. Paste it into a note or an email to yourself and keep it.'; } catch { lostSaid.textContent = 'Your browser did not allow copying, so don’t delete it yet.'; } return; }
    download(fileName(new Date(), '-unreadable.txt'), new Blob([unreadable().text], { type: 'text/plain' }));
    lostSaid.textContent = 'Saving it. Look in your downloads for a file whose name starts with time-wave-zero-journal and ends with unreadable.';
  } }, framed ? 'Copy the unreadable part' : 'Save the unreadable part');
  let dropping = false;
  const calmDrop = () => { dropping = false; lostDrop.textContent = 'Delete it'; };
  const lostDrop = h('button', { class: 'quiet danger', onclick: () => {
    if (!dropping) { dropping = true; lostDrop.textContent = 'Really delete it? This can’t be undone.'; return; }
    calmDrop();
    if (!dropUnreadable()) { lostSaid.textContent = 'Your browser would not delete it.'; return; }
    draw(); say.textContent = 'The unreadable part was deleted.'; say.focus();
  }, onblur: calmDrop }, 'Delete it');
  const lost = h('section', { class: 'lost', 'aria-labelledby': 'lost-title' }, h('h2', { id: 'lost-title' }, 'Some of your journal could not be read'),
    h('p', {}, 'Any reading missing from the list below has not been deleted. What could not be read is still kept in this browser, exactly as it was. If you have a saved copy of your journal, you can restore it below.'),
    lostStuck, h('div', { class: 'row' }, lostSave, lostDrop), lostSaid);
  const drawLost = () => { const { text, isStuck } = unreadable(); if (text !== lostText) { lostSaid.textContent = ''; lostText = text; } lost.hidden = !text; lostStuck.hidden = !isStuck; };
  // ---- Saving a copy and restoring it ----
  const paste = h('textarea', { id: 'paste-journal', rows: 4, spellcheck: 'false' });
  const save = async () => {
    const n = state.casts.length;
    const text = toFile(state.casts);
    if (framed) { // a page inside another may not save files
      try { await navigator.clipboard.writeText(text); say.textContent = `${n === 1 ? 'Your reading is' : `Your ${n} readings are`} copied. Paste ${n === 1 ? 'it' : 'them'} into a note or an email to yourself and keep it.`; } catch { say.textContent = 'Your browser did not allow copying.'; }
      return;
    }
    download(fileName(), new Blob([text], { type: 'application/json' }));
    say.textContent = `Saving ${n} ${n === 1 ? 'reading' : 'readings'}. Look in your downloads for the newest file whose name starts with time-wave-zero-journal.`;
  };
  function restore(text) {
    let found;
    try { found = fromFile(text); } catch (e) { say.textContent = e.message; return false; }
    let did;
    const kept = changeJournal((all) => { did = merge(all, found.readings); return did.casts; });
    query = ''; find.querySelector('input').value = '';
    draw();
    say.textContent = restored(did, found.damaged) + (kept ? '' : ' Your browser is not letting this page save your journal, so anything new in it will be gone when you close it.');
    return true;
  }
  const chooser = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'A saved copy of your journal', onchange: async () => {
    const file = chooser.files[0];
    chooser.value = ''; // so the same file can be chosen again
    if (!file) return;
    let text = '';
    try { if (file.size <= TOO_BIG) text = await file.text(); } catch { say.textContent = 'Your browser could not open that file.'; return; }
    restore(text);
  } });
  const saver = h('button', { onclick: save }, framed ? 'Copy the whole journal' : 'Save a copy');
  const keep = h('div', { class: 'keep' },
    h('p', { class: 'small' }, 'Your readings are kept in this browser only. Some browsers, such as Safari, can clear them if you stay away for a while, so save a copy now and then. Anyone who has the copy can read it.'),
    h('div', { class: 'row' }, saver, h('button', { onclick: () => chooser.click() }, 'Restore from a copy'), chooser),
    h('details', {}, h('summary', {}, 'Paste a copy instead'), h('label', { class: 'field', for: 'paste-journal' }, h('span', {}, 'The whole text of the copy'), paste),
      h('div', { class: 'row' }, h('button', { onclick: () => { if (restore(paste.value)) paste.value = ''; } }, 'Restore this text'))));
  const empty = h('p', { class: 'empty' });
  const tests = h('p', {});
  const drawTests = () => { tests.textContent = tally(state.casts); tests.hidden = !tests.textContent; };
  function draw() {
    clearing = false; clear.textContent = 'Delete all'; say.textContent = ''; drawTests(); drawLost();
    const shown = state.casts.filter((c) => !query || `${castName(c)} ${c.question ?? ''} ${c.hope ?? ''} ${c.note ?? ''} ${sourceName(c)} ${when(c)}`.toLowerCase().includes(query));
    find.hidden = clear.hidden = saver.hidden = !state.casts.length;
    empty.hidden = shown.length > 0;
    empty.textContent = state.casts.length ? 'Nothing in your journal matches that.' : 'No readings yet. Cast one to begin, or restore a copy you saved.';
    list.replaceChildren(...shown.map((c) => {
      const r = readCast(c.lines);
      const isOpen = same(open, c);
      return h('li', {}, h('button', { class: 'entry', 'aria-expanded': String(isOpen), onclick: (e) => { const i = [...list.children].indexOf(e.currentTarget.parentElement); open = isOpen ? null : c; draw(); list.children[i].querySelector('button').focus(); } },
        hexagram(r.primary, { size: 30, changing: r.changing, label: '' }),
        h('span', {}, h('b', {}, c.question || castName(c)), h('small', {}, [c.question && castName(c), when(c), sourceName(c)].filter(Boolean).join(', ')))),
      isOpen && h('div', { class: 'opened' }, reading(c, look), notes(c, () => remove(c))));
    }));
  }
  const el = h('div', { class: 'band' }, lost, keep, say, h('div', { class: 'row' }, find, clear), tests, empty, list);
  el.show = draw;
  /** After a change in another tab. Focus in the list stays where it is. */
  el.refresh = () => {
    const kept = open && state.casts.find((c) => same(open, c));
    drawTests(); drawLost(); saver.hidden = !state.casts.length;
    if (kept && list.contains(document.activeElement)) syncNote(list, kept); else draw();
  };
  return el;
}

export function ichingView() {
  let tab = 'cast';
  const look = (n) => { pick('browse'); panels.browse.choose(n); panels.browse.detail.focus({ preventScroll: true }); panels.browse.detail.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'center' }); };
  const panels = { cast: castPanel(look, () => { pick('journal'); tabs.querySelector('input:checked').focus(); }), browse: browsePanel(), pair: pairGame(), journal: journalPanel(look) };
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

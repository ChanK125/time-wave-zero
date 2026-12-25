import { load } from './state.js';
import { h, watchTheme, framed } from './util.js';
import { waveView } from './wave-view.js';
import { buildView } from './build-view.js';
import { ichingView } from './iching-view.js';
import { mathsView } from './maths-view.js';
import { chanceView } from './chance-view.js';
import { storyView } from './story-view.js';

const VIEWS = {
  wave: ['Wave', waveView], build: ['Build', buildView], iching: ['I Ching', ichingView],
  mathematics: ['Mathematics', mathsView], chance: ['Chance', chanceView], story: ['Story', storyView],
};
const main = document.querySelector('main');
const made = {};
let open;

function show(id) {
  if (id === 'hexagrams') id = 'iching'; // its name in older links
  if (!(id in VIEWS)) id = 'wave';
  if (open === id) return;
  if (open) { made[open].hidden = true; made[open].hide?.(); }
  open = id;
  if (!made[id]) { made[id] = VIEWS[id][1](go); main.append(made[id]); }
  made[id].hidden = false;
  made[id].show?.();
  document.querySelectorAll('nav a').forEach((a) => { if (a.hash === `#${id}`) { a.setAttribute('aria-current', 'page'); a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } else a.removeAttribute('aria-current'); });
  scrollTo(0, 0);
}
const go = (id) => { location.hash = id; show(id); main.focus({ preventScroll: true }); };

document.querySelector('nav').append(...Object.entries(VIEWS).map(([id, [name]]) => h('a', { href: `#${id}` }, name)));
document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
addEventListener('hashchange', () => show(location.hash.slice(1)));

try {
  await load();
  watchTheme();
  document.querySelector('#loading')?.remove();
  show(location.hash.slice(1));
} catch (error) {
  console.error(error);
  main.replaceChildren(h('div', { class: 'band' }, h('h1', {}, 'The wave did not load'),
    h('p', {}, 'Check your connection and reload the page.')));
}
if ('serviceWorker' in navigator && !framed && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});

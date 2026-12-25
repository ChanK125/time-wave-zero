import { content } from './state.js';
import { h, jumps } from './util.js';

const KIND = {
  calculated: ['Calculated', 'You can check these yourself in the other sections.'],
  claim: ['McKenna’s claims', 'These are interpretation. Nothing in the mathematics supports them.'],
  open: ['Open questions', 'Nobody knows, as far as we could find.'],
};

export function storyView() {
  const s = content.story;
  const out = (x) => h('a', { href: x.url, target: '_blank', rel: 'noopener' }, x.title);
  const el = h('div', { class: 'view' },
    h('div', { class: 'band' }, h('h1', {}, 'What is true, and what is not'), h('p', { class: 'lead' }, s.lead)),
    h('div', { class: 'band kinds' }, Object.entries(KIND).map(([k, [title, note]]) => h('section', { class: k }, h('h2', {}, title), h('p', { class: 'small' }, note),
      s.statements.filter((x) => x.kind === k).map((x) => h('article', {}, h('h3', {}, x.title), h('p', {}, x.text)))))),
    h('section', { class: 'band' }, h('h2', {}, 'How it happened'),
      h('ol', { class: 'timeline' }, s.timeline.map((t) => h('li', {}, h('time', {}, t.when), h('div', {}, h('h3', {}, t.title), h('p', {}, t.text)))))),
    h('section', { class: 'band' }, h('h2', {}, 'Coincidences to be careful with'),
      h('div', { class: 'three' }, s.cautions.map((x) => h('article', {}, h('h3', {}, x.title), h('p', {}, x.text))))),
    h('section', { class: 'band' }, h('h2', {}, 'Sources'), h('ul', { class: 'sources' }, s.sources.map((x) => h('li', {}, out(x))))));
  jumps([...el.querySelectorAll('h2')], el.firstElementChild);
  return el;
}

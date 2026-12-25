import { state, content, setValues, setOptions } from './state.js';
import { allEvents, eventJD } from './wave-view.js';
import { h, canvas, colours, dateName, dateToISO, zeroJD, select } from './util.js';

let worker;
let next = 0;
const waiting = new Map();
/** Run a job in the worker, or here if this browser will not start one. */
async function run(job, input, onProgress = () => {}) {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL('./chance-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        const w = waiting.get(data.id);
        if ('progress' in data) w.onProgress(data.progress);
        else { waiting.delete(data.id); w.resolve(data.result); }
      };
      worker.onerror = () => { worker = null; for (const w of waiting.values()) w.local(); waiting.clear(); };
    } catch { worker = null; }
  }
  const local = async () => (await import('./chance-worker.js')).jobs[job](input, onProgress);
  if (!worker) return local();
  return new Promise((resolve) => {
    const id = ++next;
    waiting.set(id, { resolve, onProgress, local: () => resolve(local()) });
    worker.postMessage({ id, job, input });
  });
}
const seed = () => (Math.random() * 2 ** 32) >>> 0;
const percent = (x) => (x === 0 ? 'none found' : x < 0.001 ? `1 in ${Math.round(1 / x).toLocaleString('en-GB')}` : `${(x * 100).toFixed(1)}%`);

export function chanceView() {
  // ---- Slide the end date ----
  let slide = null;
  const slidePlot = canvas({ class: 'chart', role: 'img', 'aria-label': 'Score out of ten for each possible end date from 2001 to 2050' }, (ctx, W, H) => {
    if (!slide) return;
    const c = colours();
    const bw = W / slide.scores.length;
    slide.scores.forEach((s, i) => {
      ctx.fillStyle = s === slide.best.score ? c.accent : c.r2;
      const top = (s / 10) * (H - 24);
      ctx.fillRect(i * bw, H - 22 - top, bw + 0.4, top);
    });
    ctx.fillStyle = c.muted;
    ctx.textAlign = 'left';
    ctx.fillText('2001', 0, H - 5);
    ctx.textAlign = 'center';
    ctx.fillText('End date', W / 2, H - 5);
    ctx.textAlign = 'right';
    ctx.fillText('2050', W, H - 5);
  });
  const slideNote = h('div', { class: 'figures', role: 'status' });
  const slideButton = h('button', { class: 'primary', onclick: runSlide }, 'Try ten new random dates');
  async function runSlide() {
    slideButton.disabled = true;
    slide = await run('slide', { values: setValues('kelley'), zero: zeroJD([2012, 12, 21]), seed: seed() });
    slideButton.disabled = false;
    slideNote.replaceChildren(
      h('p', {}, h('strong', {}, `${slide.fixed} of 10`), ' with the end fixed at 21 December 2012'),
      h('p', {}, h('strong', { class: 'accent' }, `${slide.best.score} of 10`), ` with the end moved to ${dateName(slide.best.jd)}`),
      h('p', { class: 'small' }, `Over 100 rounds: ${slide.meanFixed.toFixed(1)} on average with a fixed date, ${slide.meanBest.toFixed(1)} with a free one.`));
    slidePlot.redraw();
  }

  // ---- King Wen ----
  const orderTable = h('tbody', {});
  const orderBar = h('progress', { max: 1, value: 0, hidden: true, 'aria-label': 'Shuffling' });
  const totals = { trials: 0, pairs: { noFives: 0, threeToOne: 0, all: 0 }, free: { noFives: 0, threeToOne: 0, all: 0 } };
  const orderCaption = h('caption', {}, 'Not run yet');
  const drawOrder = () => {
    const cell = (n) => (totals.trials ? percent(n / totals.trials) : '');
    orderCaption.textContent = totals.trials ? `Your shuffles so far: ${totals.trials.toLocaleString('en-GB')} of each kind` : 'Press the button to shuffle';
    orderTable.replaceChildren(...[['No step changes five lines', 'noFives', '3.9%'], ['Even steps beat odd exactly 3 to 1', 'threeToOne', '27.6%'], ['Both, and both ends total 9', 'all', '1 in 7,440']]
      .map(([name, k, known]) => h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, cell(totals.pairs[k])), h('td', {}, cell(totals.free[k])), h('td', {}, known))));
  };
  const orderButton = h('button', { class: 'primary', onclick: async () => {
    orderButton.disabled = true;
    orderBar.hidden = false;
    const trials = 50000;
    const [a, b] = await run('order', { seed: seed(), trials }, (p) => { orderBar.value = p; });
    totals.trials += trials;
    for (const k of Object.keys(a)) { totals.pairs[k] += a[k]; totals.free[k] += b[k]; }
    orderBar.hidden = true;
    orderButton.disabled = false;
    drawOrder();
  } }, 'Shuffle 50,000 times');

  // ---- Fair test ----
  let test = null;
  let ranWith = null; // the settings behind the result on screen
  let set = 'kelley';
  let share = 64;
  const chosen = new Set(content.events.filter((e) => e.who === 'McKenna' && e.date).map((e) => e.id));
  const boxes = h('div', { class: 'boxes' });
  function drawBoxes() {
    boxes.replaceChildren(...allEvents().filter((e) => eventJD(e) < zeroJD(state.zero)).map((e) => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: e.verdict === 'mine' ? !chosen.has(`off-${e.id}`) : chosen.has(e.id), onchange: (v) => {
        const key = e.verdict === 'mine' ? `off-${e.id}` : e.id;
        if (v.target.checked === (e.verdict !== 'mine')) chosen.add(key); else chosen.delete(key);
        clearStale();
      } }), h('span', {}, e.name))));
  }
  const selected = () => allEvents().filter((e) => eventJD(e) < zeroJD(state.zero) && (e.verdict === 'mine' ? !chosen.has(`off-${e.id}`) : chosen.has(e.id)));
  const settings = () => JSON.stringify([state.zero, setValues(set), share, selected().map(eventJD)]);
  function clearStale() {
    if (!test || ranWith === settings()) return;
    test = null;
    testNote.replaceChildren();
    testPlot.redraw();
  }
  const testPlot = canvas({ class: 'chart', role: 'img', 'aria-label': 'Scores of 1,000 shuffled waves, with the real score marked' }, (ctx, W, H) => {
    if (!test) return;
    const c = colours();
    const max = Math.max(...test.counts);
    const bw = W / test.counts.length;
    ctx.textAlign = 'center';
    test.counts.forEach((n, i) => {
      const top = (n / max) * (H - 48);
      ctx.fillStyle = i === test.actual ? c.accent : c.r2;
      ctx.fillRect(i * bw + 1, H - 22 - Math.max(top, i === test.actual ? 3 : 0), bw - 2, Math.max(top, i === test.actual ? 3 : 0));
      ctx.fillStyle = c.muted;
      if (bw > 18 || i % 5 === 0) ctx.fillText(i, (i + 0.5) * bw, H - 5);
      if (i === test.actual) { ctx.fillStyle = c.accent; ctx.textAlign = i < 2 ? 'left' : i > test.counts.length - 3 ? 'right' : 'center'; ctx.fillText('This wave', i < 2 ? i * bw : i > test.counts.length - 3 ? (i + 1) * bw : (i + 0.5) * bw, H - 30 - Math.max(top, 3)); ctx.textAlign = 'center'; }
    });
  });
  const testNote = h('div', { role: 'status' });
  const testButton = h('button', { class: 'primary', onclick: async () => {
    const events = selected();
    if (events.length < 5) { testNote.replaceChildren(h('p', {}, 'Choose at least five events, or the result will mean little.')); return; }
    testButton.disabled = true;
    ranWith = settings();
    test = await run('fair', { values: setValues(set) ?? setValues('kelley'), events: events.map(eventJD), zero: zeroJD(state.zero), seed: seed(), share: 1 / share });
    testButton.disabled = false;
    if (ranWith !== settings()) { clearStale(); testNote.replaceChildren(h('p', {}, 'The settings changed while the test ran. Run it again.')); return; }
    const inHundred = (p) => (p < 0.01 ? 'Fewer than 1' : String(Math.round(p * 100)));
    const { free } = test;
    testNote.replaceChildren(
      h('p', { class: 'readout-line' }, h('strong', {}, `${test.actual} of ${test.events}`), ' events fall where the wave drops.'),
      h('div', { class: 'figures' },
        h('p', {}, h('strong', {}, `${inHundred(test.p)} in 100`), ' shuffled waves do as well with the same end date'),
        free.events >= 5 && h('p', {}, h('strong', {}, `${inHundred(free.p)} in 100`), ` do as well when each may choose its own end date, as McKenna did (${free.actual} of ${free.events} events before 2001)`)),
      h('p', {}, test.p > 0.05
        ? 'Shuffled waves match this score too often to rule out luck.'
        : free.events < 5
          ? 'With the end date fixed, that looks unusual. Too few of these events fall before 2001 to compare with waves that choose their own end date.'
          : free.p > 0.05
            ? 'With the end date fixed, that looks unusual. But the date was a choice, and once the other waves get the same choice it is no longer clearly unusual.'
            : 'That is unusual even when the end date is free. Before believing it, check that you picked the events without looking at the wave, that this is the first list you tried, and that a different rule gives the same answer.'));
    testPlot.redraw();
  } }, 'Run the test');
  const endNote = h('p', { class: 'small' });
  const pick = h('div', { class: 'row' });

  const el = h('div', { class: 'view' },
    h('div', { class: 'band' }, h('h1', {}, 'Could it be chance?'),
      h('p', { class: 'lead' }, 'A curve that seems to match history is impressive only if other curves do not. Here are three ways to check.')),
    h('section', { class: 'band' }, h('h2', {}, 'Slide the end date and anything fits'),
      h('p', {}, 'Take ten random dates from the 20th century, with no meaning at all. Count a hit when the wave falls in the year after a date. Then move the end date until the score looks good.'),
      slideButton, slideNote, slidePlot),
    h('section', { class: 'band' }, h('h2', {}, 'How special is the King Wen order?'),
      h('p', {}, 'McKenna noticed three features of the traditional order and took them as signs of design. They are real. But the hexagrams were already known to come in pairs, and shuffling whole pairs makes the 3 to 1 ratio common and the missing fives about 1 in 26.'),
      h('div', { class: 'row' }, orderButton, orderBar),
      h('div', { class: 'scroll' }, h('table', {}, orderCaption, h('thead', {}, h('tr', {}, ['Feature', 'Pairs kept', 'Any order', 'Pairs kept, 20 million shuffles'].map((t) => h('th', { scope: 'col' }, t)))), orderTable)),
      h('p', { class: 'small' }, 'The features were chosen after looking at the order, so even 1 in 7,440 is not a fair measure of surprise. If any matching total counts, it is about 1 in 835. None of this says anything about time.')),
    h('section', { class: 'band' }, h('h2', {}, 'Give the wave a fair test'),
      h('p', {}, 'Fix the events, the end date and the rule first. An event scores if the wave falls over the next stretch of time, set as a share of the time left. Then score the same events on 1,000 waves made from shuffled pairs.'),
      endNote, pick, h('h3', {}, 'Events to use'),
      h('p', { class: 'small' }, 'McKenna chose the events that are ticked at first, so they are not independent. Changing the rule changes the answer too, which is a sign of a weak match. For a better test, untick them and add your own in the Wave section.'),
      boxes, testButton, testNote, testPlot));
  drawOrder();
  const sync = () => {
    drawBoxes();
    endNote.textContent = `End date: ${dateName(zeroJD(state.zero))}. Change it in the Wave section.`;
    if (!setValues(set)) set = 'kelley';
    pick.replaceChildren(select('Version of the wave', setOptions(), set, (v) => { set = v; clearStale(); }), select('Look ahead by', [16, 32, 64, 128, 256].map((n) => [n, `1/${n} of the time left`]), share, (v) => { share = +v; clearStale(); }));
    clearStale();
  };
  el.show = () => { sync(); if (!slide) runSlide(); slidePlot.redraw(); testPlot.redraw(); };
  sync();
  return el;
}

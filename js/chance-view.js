import { state, content, setValues, setOptions } from './state.js';
import { allEvents, eventJD } from './wave-view.js';
import { randomMilestones, singularityFit, seeded } from './engine.js';
import { h, canvas, colours, dateName, zeroJD, select, segments, jumps } from './util.js';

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
const oneIn = (x) => `1 in ${Math.round(1 / x).toLocaleString('en-GB')}`;
/** Part of all shuffles, in the units of the known odds beside it. */
export const portion = (x, key) => (x === 0 ? 'none found' : key === 'all' ? oneIn(x)
  : x < 0.000005 ? 'under 0.001%' : `${(x * 100).toFixed(x < 0.001 ? 3 : x < 0.01 ? 2 : 1)}%`);
const inHundred = (p) => (p < 0.01 ? 'Fewer than 1' : String(Math.round(p * 100)));
/** Judged on the rounded figure, so that nothing reads 5 in 100 without being called unusual. */
export const unusual = (p) => Math.round(p * 100) <= 5;
/** Says which waves have the same scores throughout, since each of their results is counted again. */
export function repeats(rows, names) {
  const groups = new Map();
  rows.forEach((row, i) => { const k = row.map((c) => c.actual).join(); groups.set(k, [...(groups.get(k) ?? []), i]); });
  return [...groups.values()].filter((g) => g.length > 1).map((g) => {
    const list = g.map((i) => `“${names[i]}”`);
    return `${list.slice(0, -1).join(', ')} and ${list.at(-1)} score the same here, so they count ${g.length === 2 ? 'twice' : `${g.length} times`}.`;
  }).join(' ');
}
const SHARES = [16, 32, 64, 128, 256];
/** A button that runs one job at a time. Really disabling it would drop the keyboard focus. */
function jobButton(label, job) {
  const el = h('button', { class: 'primary', onclick: async () => {
    if (el.getAttribute('aria-disabled') === 'true') return;
    el.setAttribute('aria-disabled', 'true');
    try { await job(); } finally { el.removeAttribute('aria-disabled'); }
  } }, label);
  return el;
}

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
  const slideButton = jobButton('Try ten new random dates', runSlide);
  async function runSlide() {
    slide = await run('slide', { values: setValues('kelley'), zero: zeroJD([2012, 12, 21]), seed: seed() });
    slideNote.replaceChildren(
      h('p', {}, h('strong', {}, `${slide.fixed} of 10`), ' with the end fixed at 21 December 2012'),
      h('p', {}, h('strong', { class: 'accent' }, `${slide.best.score} of 10`), ` with the end moved to ${dateName(slide.best.jd)}`),
      h('p', { class: 'small' }, `Over 100 rounds: ${slide.meanFixed.toFixed(1)} on average with a fixed date, ${slide.meanBest.toFixed(1)} with a free one.`));
    slidePlot.redraw();
  }

  // ---- King Wen ----
  const orderTable = h('table', { class: 'features' });
  const orderBar = h('progress', { max: 1, value: 0, hidden: true, 'aria-label': 'Shuffling' });
  // Each feature, its name in the tally, and its odds in 20 million shuffles of each kind.
  const FEATURES = {
    'McKenna’s three': [
      ['No step changes five lines', 'noFives', '3.9%', '0.17%'],
      ['Even steps beat odd exactly 3 to 1', 'threeToOne', '27.6%', '0.003%'],
      ['Both, and both ends total 9', 'all', '1 in 7,440', 'none found']],
    'Chan’s four': [
      ['Steps are as large on average', 'bigSteps', '71.1%', '2.4%'],
      ['Large and small steps alternate as much', 'alternates', '6.3%', '3.8%'],
      ['Seven or more balanced groups of four', 'balancedFours', '10.2%', '0.88%'],
      ['Steps inside pairs are as much larger', 'widePairs', '34.5%', '0.35%']],
  };
  const totals = { trials: 0, pairs: {}, free: {} };
  const orderCaption = h('caption', {}, 'Not run yet');
  const drawOrder = () => {
    const cell = (kind, k) => (totals.trials ? portion(totals[kind][k] / totals.trials, k) : '');
    orderCaption.textContent = totals.trials ? `Your shuffles so far: ${totals.trials.toLocaleString('en-GB')} of each kind` : 'Press the button to shuffle';
    const head = (scope, text, colspan = 1) => h('th', { scope, colspan: String(colspan) }, text);
    orderTable.replaceChildren(orderCaption,
      h('thead', {}, h('tr', {}, h('td', {}), head('colgroup', 'Your shuffles', 2), head('colgroup', '20 million shuffles of each kind', 2)),
        h('tr', {}, ['Feature', 'Pairs kept', 'Any order', 'Pairs kept', 'Any order'].map((t) => head('col', t)))),
      ...Object.entries(FEATURES).map(([group, rows]) => h('tbody', {}, h('tr', { class: 'group' }, head('rowgroup', group, 5)),
        rows.map(([name, k, pairs, free]) => h('tr', {}, head('row', name), [cell('pairs', k), cell('free', k), pairs, free].map((t) => h('td', {}, t)))))));
  };
  const orderButton = jobButton('Shuffle 50,000 times', async () => {
    orderBar.value = 0;
    orderBar.hidden = false;
    const trials = 50000;
    const [a, b] = await run('order', { seed: seed(), trials }, (p) => { orderBar.value = p; });
    totals.trials += trials;
    for (const k of Object.keys(a)) { totals.pairs[k] = (totals.pairs[k] ?? 0) + a[k]; totals.free[k] = (totals.free[k] ?? 0) + b[k]; }
    orderBar.hidden = true;
    drawOrder();
  });

  // ---- Fair test ----
  let test = null;
  let ranWith = null; // the settings behind the result on screen
  let set = 'kelley';
  let share = 64;
  const chosen = new Set(content.events.filter((e) => e.who === 'McKenna' && e.date).map((e) => e.id));
  const boxes = h('div', { class: 'boxes' });
  const boxCount = h('summary', {});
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
    boxCount.textContent = `Events to use: ${selected().length} of ${boxes.children.length} chosen`;
    if (grid && gridWith !== gridSettings()) { grid = null; drawGrid(); }
    if (!test || ranWith === settings()) return;
    test = null;
    testNote.replaceChildren();
    testPlot.hidden = true;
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
  testPlot.hidden = true; // no empty space before the first run
  const testNote = h('div', { role: 'status' });
  const testButton = jobButton('Run the test', async () => {
    const events = selected();
    if (events.length < 5) { testNote.replaceChildren(h('p', {}, 'Choose at least five events, or the result will mean little.')); return; }
    ranWith = settings();
    test = await run('fair', { values: setValues(set) ?? setValues('kelley'), events: events.map(eventJD), zero: zeroJD(state.zero), seed: seed(), share: 1 / share });
    if (ranWith !== settings()) { clearStale(); testNote.replaceChildren(h('p', {}, 'The settings changed while the test ran. Run it again.')); return; }
    const { free } = test;
    testNote.replaceChildren(
      h('p', { class: 'readout-line' }, h('strong', {}, `${test.actual} of ${test.events}`), ' events fall where the wave drops.'),
      h('div', { class: 'figures' },
        h('p', {}, h('strong', {}, `${inHundred(test.p)} in 100`), ' shuffled waves do as well with the same end date'),
        free.events >= 5 && h('p', {}, h('strong', {}, `${inHundred(free.p)} in 100`), ` do as well when each may choose its own end date, as McKenna did (${free.actual} of ${free.events} events before 2001)`)),
      h('p', {}, !unusual(test.p)
        ? 'Shuffled waves match this score too often to rule out luck.'
        : free.events < 5
          ? 'With the end date fixed, that looks unusual. Too few of these events fall before 2001 to compare with waves that choose their own end date.'
          : !unusual(free.p)
            ? 'With the end date fixed, that looks unusual. But the date was a choice, and once the other waves get the same choice it is no longer clearly unusual.'
            : 'That is unusual even when the end date is free. Before believing it, check that you picked the events without looking at the wave, that this is the first list you tried, and that a different rule gives the same answer.'));
    testPlot.hidden = false;
    testPlot.redraw();
  });

  // Every version and every look-ahead at once
  let grid = null;
  let gridWith = null;
  let gridView = 'fixed';
  const gridSettings = () => JSON.stringify([state.zero, setOptions().map(([id, name]) => [name, setValues(id)]), selected().map(eventJD)]);
  const gridBar = h('progress', { max: 1, value: 0, hidden: true, 'aria-label': 'Trying every combination' });
  const gridNote = h('p', { class: 'readout-line', role: 'status' });
  const gridTable = h('div', { hidden: true });
  const gridChoice = h('div', { class: 'row', hidden: true },
    segments('End date of the shuffled waves', [['fixed', 'Same end date'], ['free', 'Each may choose its end date']], gridView, (v) => { gridView = v; drawGrid(); }));
  function drawGrid() {
    gridChoice.hidden = !grid;
    gridTable.hidden = !grid?.[gridView];
    if (!grid) { gridNote.textContent = ''; return; }
    const seen = grid[gridView];
    if (!seen) { gridNote.textContent = 'Too few of these events fall before 2001. This view needs at least five.'; return; }
    const cells = seen.rows.flat();
    gridNote.textContent = `${cells.filter((c) => unusual(c.p)).length} of ${cells.length} combinations look unusual, at 5 in 100 or less.`;
    const again = repeats(seen.rows, grid.names);
    gridTable.replaceChildren(
      h('p', {}, `With this many tries, luck alone turns up a few. These combinations share the same events and shuffles, so they are not separate pieces of evidence.${again && ` ${again}`}`),
      h('p', { id: 'grid-caption', class: 'note' }, `How many shuffled waves do as well on ${seen.events} events${gridView === 'free' ? ' before 2001' : ''}. Each column looks ahead by that share of the time left. A box marks 5 in 100 or less.`),
      h('div', { class: 'scroll' }, h('table', { class: 'grid-table', 'aria-labelledby': 'grid-caption' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Version of the wave'), SHARES.map((n) => h('th', { scope: 'col' }, `1/${n}`)))),
        h('tbody', {}, seen.rows.map((row, i) => h('tr', {}, h('th', { scope: 'row' }, grid.names[i]),
          row.map((c) => h('td', {}, unusual(c.p)
            ? h('b', { class: 'boxed' }, `${inHundred(c.p)} in 100`, h('span', { class: 'unseen' }, ', unusual')) : `${inHundred(c.p)} in 100`))))))),
      h('p', { class: 'small' }, 'A shuffled wave always uses the full rule with the half twist, whichever row it is compared with.'));
  }
  const gridButton = jobButton('Try every combination', async () => {
    const events = selected().map(eventJD);
    grid = null;
    drawGrid();
    if (events.length < 5) { gridNote.textContent = 'Choose at least five events, or the result will mean little.'; return; }
    const options = setOptions();
    const asked = gridSettings();
    gridBar.value = 0;
    gridBar.hidden = false;
    const found = await run('grid', { waves: options.map(([id]) => setValues(id)), events, zero: zeroJD(state.zero), seed: seed(), shares: SHARES.map((n) => 1 / n) }, (p) => { gridBar.value = p; });
    gridBar.hidden = true;
    if (asked !== gridSettings()) { gridNote.textContent = 'The settings changed while the test ran. Run it again.'; return; }
    gridWith = asked;
    grid = { ...found, names: options.map(([, name]) => name) };
    drawGrid();
  });
  const endNote = h('p', { class: 'small' });
  const pick = h('div', { class: 'row' });

  // ---- Make your own singularity ----
  let thinning = true;
  let year = 2045;
  const ROUNDS = 200;
  const manySets = { true: null, false: null }; // kept, so that moving the year changes nothing else
  const newAges = () => randomMilestones(seeded(seed()), 20, thinning);
  let ages = newAges();
  let fitted;
  const explained = (x) => (x > 0.995 ? 'more than 99%' : x < 0.005 ? 'less than 1%' : `${Math.round(x * 100)}%`);
  const POWERS = { 0: '1', 1: '10', 3: '1,000', 6: '1 million', 9: '1 billion' };
  const boomPlot = canvas({ class: 'chart boom', role: 'img' }, (ctx, W, H) => {
    const c = colours();
    const left = 74;
    const right = W - 8;
    const top = 26;
    const base = H - 44;
    // Fixed scales, so that moving the year or changing the kind shows. Only a very small gap stretches them.
    const high = Math.max(1, Math.ceil(Math.max(...fitted.points.map((p) => p.y))));
    const low = -10;
    const X = (x) => left + ((10 - x) / 9) * (right - left); // time runs forward, towards the singularity
    const Y = (y) => base - ((y - low) / (high - low)) * (base - top);
    ctx.lineWidth = 1;
    ctx.fillStyle = c.muted;
    ctx.strokeStyle = c.rule;
    ctx.textAlign = 'center';
    for (let p = 1; p <= 10; p++) {
      ctx.strokeRect(X(p), top, 0, base - top);
      if (POWERS[p]) ctx.fillText(POWERS[p], Math.min(X(p), W - 12), base + 18);
    }
    ctx.textAlign = 'right';
    for (let p = low; p <= high; p++) {
      if (p % 3) continue;
      ctx.strokeRect(left, Y(p), right - left, 0);
      ctx.fillText(p > 0 ? (10 ** p).toLocaleString('en-GB') : p === 0 ? '1' : `1/${POWERS[-p].replace('1 ', '')}`, left - 8, Y(p) + 4);
    }
    ctx.textAlign = 'left';
    ctx.fillText('Milestones per year', 0, 12);
    ctx.textAlign = 'center';
    ctx.fillText('Years before the singularity', (left + right) / 2, H - 6);
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, base - top);
    ctx.clip();
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const x of [10, 1]) ctx.lineTo(X(x), Y(fitted.start + fitted.slope * x));
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = c.deep;
    for (const p of fitted.points) { ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 4.5, 0, 7); ctx.fill(); }
  });
  const boomNote = h('p', { class: 'readout-line', role: 'status' });
  const boomText = h('p', {});
  const boomRule = h('span', {}, ' The only rule is that they thin out with age.');
  const yearName = h('span', {});
  const yearInput = h('input', { id: 'boom-year', type: 'range', min: '2027', max: '2150', value: String(year), oninput: (e) => { year = +e.target.value; drawBoom(); } });
  function drawBoom() {
    manySets[thinning] ??= Array.from({ length: ROUNDS }, newAges);
    fitted = singularityFit(ages, year);
    const all = manySets[thinning].map((a) => singularityFit(a, year).fit).sort((a, b) => a - b);
    yearName.textContent = `The year it becomes infinite: ${year}`;
    const text = `The curve explains ${explained(fitted.fit)} of the variation.`;
    const typical = ` Over ${ROUNDS} sets of random dates, the typical figure is ${explained((all[ROUNDS / 2 - 1] + all[ROUNDS / 2]) / 2)}.`;
    // Left alone when nothing changed, or a screen reader would repeat it at every step of the slider.
    if (boomNote.textContent !== text + typical) boomNote.replaceChildren(h('strong', {}, text), typical);
    boomRule.hidden = !thinning;
    boomText.textContent = thinning
      ? 'Move the year: almost any will do. A good fit shows that the dates are spread evenly on a scale of powers of ten. It cannot show whether history or the person making the list did the spreading.'
      : 'Spread evenly, the same number of dates gives no such curve.';
    boomPlot.setAttribute('aria-label', `Milestones per year against years before ${year}, both on scales of powers of ten, with a fitted line. ${text}`);
    boomPlot.redraw();
  }
  const newDates = () => { ages = newAges(); drawBoom(); };

  const el = h('div', { class: 'view' },
    h('div', { class: 'band' }, h('h1', {}, 'Could it be chance?'),
      h('p', { class: 'lead' }, 'A curve that seems to match history is impressive only if other curves do not. Here are four ways to check.')),
    h('section', { class: 'band' }, h('h2', {}, 'Slide the end date and anything fits'),
      h('p', {}, 'Take ten random dates from the 20th century, with no meaning at all. Count a hit when the wave falls in the year after a date. Then move the end date until the score looks good.'),
      slideButton, slideNote, slidePlot),
    h('section', { class: 'band' }, h('h2', {}, 'How special is the King Wen order?'),
      h('p', {}, 'McKenna pointed to three features of the traditional order and took them as signs of design. They are real. But the hexagrams were already known to come in pairs, and shuffling whole pairs makes the 3 to 1 ratio common and the missing fives about 1 in 26. The four below them come from a 2026 preprint by Augustin Chan, who compared the order with free shuffles. Keep the pairs together and none of the four stands out clearly.'),
      h('div', { class: 'row' }, orderButton, orderBar),
      h('div', { class: 'scroll' }, orderTable),
      h('p', { class: 'small' }, 'The features were chosen after looking at the order, so even 1 in 7,440 is not a fair measure of surprise. If any matching total counts, it is about 1 in 835. None of this says anything about time.')),
    h('section', { class: 'band' }, h('h2', {}, 'Give the wave a fair test'),
      h('p', {}, 'Fix the events, the end date and the rule first. An event scores if the wave falls over the next stretch of time, set as a share of the time left. Then score the same events on 1,000 waves made from shuffled pairs.'),
      endNote, pick, h('details', {}, boxCount, boxes),
      h('p', { class: 'small' }, 'McKenna chose the events that are ticked at first, so they are not independent. Changing the rule changes the answer too, which is a sign of a weak match. For a better test, open the list, untick them and add your own in the Wave section.'),
      h('div', { class: 'row' }, testButton), testNote, testPlot,
      h('h3', {}, 'Every combination at once'),
      h('p', {}, 'Picking one version and one rule after seeing the answer proves nothing. This runs them all.'),
      h('div', { class: 'row' }, gridButton, gridBar), gridChoice, gridNote, gridTable),
    h('section', { class: 'band' }, h('h2', {}, 'Make your own singularity'),
      h('p', {}, 'Some writers plot milestones of history against time and find a curve that shoots to infinity in a year near now. Here are 20 made-up milestones with random dates.', boomRule),
      h('div', { class: 'row' },
        h('div', { class: 'field' }, h('span', {}, 'Random dates that'),
          segments('Random dates that', [['thin', 'Thin out with age'], ['even', 'Spread evenly through time']], 'thin', (v) => { thinning = v === 'thin'; newDates(); })),
        h('label', { class: 'field', for: 'boom-year' }, yearName, yearInput),
        h('button', { class: 'primary', onclick: newDates }, 'New random dates')),
      boomPlot, boomNote, boomText,
      h('p', {}, 'Andrey Korotayev, who studies these curves, accepts this bias but argues that the main lists mostly reflect real change.')));
  jumps([...el.querySelectorAll('h2')], el.firstElementChild);
  drawOrder();
  drawBoom();
  const sync = () => {
    drawBoxes();
    endNote.textContent = `End date: ${dateName(zeroJD(state.zero))}. Change it in the Wave section.`;
    if (!setValues(set)) set = 'kelley';
    pick.replaceChildren(select('Version of the wave', setOptions(), set, (v) => { set = v; clearStale(); }), select('Look ahead by', SHARES.map((n) => [n, `1/${n} of the time left`]), share, (v) => { share = +v; clearStale(); }));
    clearStale();
  };
  el.show = () => { sync(); if (!slide) slideButton.click(); slidePlot.redraw(); testPlot.redraw(); boomPlot.redraw(); };
  sync();
  return el;
}

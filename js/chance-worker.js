import * as engine from './engine.js';

const { toJD, seeded, hitsAt, slideZero, randomSequence, sequenceFeatures, fairTest, freeEndTest, fairGrid } = engine;

/** Each job returns plain numbers. `say` reports progress from 0 to 1. */
export const jobs = {
  slide({ values, zero, seed }) {
    const random = seeded(seed);
    const a = toJD(1900, 1, 1);
    const b = toJD(2000, 1, 1);
    const round = () => {
      const events = Array.from({ length: 10 }, () => a + random() * (b - a));
      return { events, fixed: hitsAt(values, events, zero), ...slideZero(values, events, toJD(2001, 1, 1, 6), toJD(2050, 12, 31, 6), 30) };
    };
    const first = round();
    let fixed = first.fixed;
    let best = first.best.score;
    const N = 100;
    for (let i = 1; i < N; i++) { const r = round(); fixed += r.fixed; best += r.best.score; }
    return { ...first, from: toJD(2001, 1, 1, 6), step: 30, meanFixed: fixed / N, meanBest: best / N };
  },
  order({ seed, trials }, say) {
    const random = seeded(seed);
    return [true, false].map((pairs, k) => {
      const n = { noFives: 0, threeToOne: 0, all: 0, bigSteps: 0, alternates: 0, balancedFours: 0, widePairs: 0 };
      for (let i = 0; i < trials; i++) {
        const f = sequenceFeatures(randomSequence(random, pairs));
        f.all = f.noFives && f.threeToOne && f.closesAtNine;
        for (const k in n) if (f[k]) n[k]++;
        if (i % 5000 === 0) say((k + i / trials) / 2);
      }
      return n;
    });
  },
  fair: ({ values, events, zero, seed, share }) => ({
    ...fairTest(values, events, zero, seeded(seed), 1000, share),
    free: freeEndTest(values, events, zero, seeded(seed + 1), 300, share),
  }),
  grid: ({ waves, events, zero, seed, shares }, say) => fairGrid(waves, events, zero, seeded(seed), shares, 1000, 200, say),
};

if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  onmessage = ({ data: { id, job, input } }) => postMessage({ id, result: jobs[job](input, (progress) => postMessage({ id, progress })) });
}

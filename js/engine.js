// Timewave engine: pure maths, no DOM. Mirrored by mac-app/Sources/TimewaveCore.

/** The 64 hexagrams in King Wen order. Each string reads bottom line to top; 1 = yang. */
export const KING_WEN = (
  '111111 000000 100010 010001 111010 010111 010000 000010 ' +
  '111011 110111 111000 000111 101111 111101 001000 000100 ' +
  '100110 011001 110000 000011 100101 101001 000001 100000 ' +
  '100111 111001 100001 011110 010010 101101 001110 011100 ' +
  '001111 111100 000101 101000 101011 110101 001010 010100 ' +
  '110001 100011 111110 011111 000110 011000 010110 011010 ' +
  '101110 011101 100100 001001 001011 110100 101100 001101 ' +
  '011011 110110 010011 110010 110011 001100 101010 010101'
).split(' ');

export const mod = (a, n) => ((a % n) + n) % n;

export function hamming(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}

/** First order of difference: lines that change between neighbours, wrapping 64 -> 1. */
export function firstOrderDifference(seq = KING_WEN) {
  return seq.map((hex, i) => hamming(hex, seq[(i + 1) % seq.length]));
}

/**
 * Whether an order closes: the first two layers of distance agree, so the first two
 * of the 384 numbers are zero. Without that the infinite sum below diverges and
 * there is no wave. King Wen closes with a total of 9.
 */
export function closure(h) {
  const H = (i) => h[mod(i - 1, 64)];
  const start = H(63) + H(64);
  const end = H(62) + H(1);
  return { closes: start === end, start, end };
}

/** Distance and slope between the step graph and its own half-turn rotation. */
export function overlay(h, halfTwist = true) {
  const H = (i) => h[mod(i - 1, 64)];
  const total = H(63) + H(64);
  const dist = [];
  const slope = [];
  for (let j = 0; j < 64; j++) {
    dist.push(total - H(-j) - H(j - 1));
    const s = H(j - 1) - H(j - 2) - (H(1 - j) - H(-j));
    slope.push(halfTwist && j >= 1 && j <= 32 ? 0 - s : s);
  }
  return { dist, slope, total };
}

/**
 * The 384 numbers. The overlay is read at three scales, standing for lines, trigrams
 * and hexagrams, and weighted 1, 3 and 6.
 * halfTwist is the sign change over half the slopes for which Matthew Watkins found
 * no justification; switching it off gives the set that carries his name.
 */
export function dataSet(h = firstOrderDifference(), halfTwist = true) {
  const { dist, slope } = overlay(h, halfTwist);
  const out = [];
  for (let k = 0; k < 384; k++) {
    const a = k % 64;
    const b = Math.floor(k / 3) % 64;
    const c = Math.floor(k / 6);
    out.push(
      Math.abs(slope[a] + 3 * slope[b] + 6 * slope[c]) +
        Math.abs(dist[a] + 3 * dist[b] + 6 * dist[c]),
    );
  }
  return out;
}

/** Piecewise-linear reading of the 384 points, repeating for ever. */
export function interpolate(w, y) {
  const m = mod(y, 384);
  const i = Math.floor(m);
  const a = w[i];
  return a + (w[(i + 1) % 384] - a) * (m - i);
}

/**
 * The fractal timewave at x days before the zero date:
 *   f(x) = sum over all integers i of v(x * a^i) / a^i
 * v is zero just above 0, so terms with very negative i vanish; terms with large i
 * shrink like a^-i. With a = 64 every scaling is a power of two, so it is exact.
 */
export function wave(w, x, a = 64) {
  if (!(x > 0) || !Number.isFinite(x)) return 0;
  let p = 1;
  while (x / p >= a) p *= a;
  while (x / p < 1) p /= a;
  let sum = 0;
  const terms = Math.ceil(36 / Math.log(a)) + 2;
  for (let i = 0; i < terms; i++) {
    sum += interpolate(w, x / p) * p;
    p /= a;
  }
  return sum;
}

/** Lowest and highest wave value in each of n equal columns between x0 and x1. */
export function sampleWindow(w, x0, x1, n, a = 64, sub = 4) {
  const lo = new Float64Array(n);
  const hi = new Float64Array(n);
  const step = (x1 - x0) / n;
  for (let c = 0; c < n; c++) {
    let l = Infinity;
    let h = -Infinity;
    for (let s = 0; s <= sub; s++) {
      const f = wave(w, x0 + (c + s / sub) * step, a);
      if (f < l) l = f;
      if (f > h) h = f;
    }
    lo[c] = l;
    hi[c] = h;
  }
  return { lo, hi };
}

// ---- Dates -----------------------------------------------------------------
// Julian Day Numbers. Civil dates are Gregorian from 15 October 1582 and Julian
// before it, as historians write them. Years are astronomical (0 = 1 BCE).

export function toJD(y, m = 1, d = 1, hours = 12) {
  const gregorian = y > 1582 || (y === 1582 && (m > 10 || (m === 10 && d >= 15)));
  const q = Math.floor((14 - m) / 12);
  const yy = y + 4800 - q;
  const mm = m + 12 * q - 3;
  let n = d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4);
  n += gregorian ? -Math.floor(yy / 100) + Math.floor(yy / 400) - 32045 : -32083;
  return n + (hours - 12) / 24;
}

export function fromJD(jd) {
  const n = Math.floor(jd + 0.5);
  const hours = (jd + 0.5 - n) * 24;
  let b = 0;
  let c = n + 32082;
  if (n >= 2299161) {
    const t = n + 32044;
    b = Math.floor((4 * t + 3) / 146097);
    c = t - Math.floor((146097 * b) / 4);
  }
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return {
    year: 100 * b + d - 4800 + Math.floor(m / 10),
    month: m + 3 - 12 * Math.floor(m / 10),
    day: e - Math.floor((153 * m + 2) / 5) + 1,
    hours,
  };
}

// ---- Hexagrams ---------------------------------------------------------------

export const complement = (hex) => [...hex].map((c) => (c === '1' ? '0' : '1')).join('');
export const inverse = (hex) => [...hex].reverse().join('');
export const nuclear = (hex) => hex.slice(1, 4) + hex.slice(2, 5);
export const kingWenNumber = (hex) => KING_WEN.indexOf(hex) + 1;
/** Shao Yong's order read as binary: bottom line is the most significant bit. */
export const binaryValue = (hex) => parseInt(hex, 2);

/** One cast line, 6 to 9, from a function returning uniform numbers in [0, 1). */
export function castLine(method, random) {
  if (method === 'coins') {
    let s = 0;
    for (let i = 0; i < 3; i++) s += random() < 0.5 ? 2 : 3;
    return s;
  }
  const r = Math.floor(random() * 16); // yarrow: 1, 5, 7, 3 sixteenths for 6, 7, 8, 9
  return r < 1 ? 6 : r < 6 ? 7 : r < 13 ? 8 : 9;
}

export function readCast(lines) {
  const primary = lines.map((l) => (l % 2 ? '1' : '0')).join('');
  const relating = lines.map((l) => (l === 6 || l === 7 ? '1' : '0')).join('');
  return { primary, relating, changing: lines.flatMap((l, i) => (l === 6 || l === 9 ? [i + 1] : [])) };
}

/** The face of each coin, 2 or 3, for the six lines. A byte below 128 is a 2. */
export const coinFaces = (bytes) => Array.from({ length: 6 }, (_, i) => [0, 1, 2].map((j) => (bytes[i * 3 + j] < 128 ? 2 : 3)));

/** Six lines from random bytes: 18 are used for coins, 6 for yarrow. Both give the exact odds. */
export function castFromBytes(bytes, method) {
  let i = 0;
  return Array.from({ length: 6 }, () => castLine(method, () => bytes[i++] / 256));
}

/**
 * Which texts to read first, by the usual reading of Zhu Xi's rules (12th century).
 * Each is { of: 'primary' | 'relating', text: 'judgement' | 'all' | 1 to 6 }, weightiest first.
 */
export function whereToLook(lines) {
  const { primary, changing } = readCast(lines);
  const still = [1, 2, 3, 4, 5, 6].filter((n) => !changing.includes(n));
  const at = (of, text) => ({ of, text });
  switch (changing.length) {
    case 0: return [at('primary', 'judgement')];
    case 1: return [at('primary', changing[0])];
    case 2: return [at('primary', changing[1]), at('primary', changing[0])];
    case 3: return [at('primary', 'judgement'), at('relating', 'judgement')];
    case 4: return [at('relating', still[0]), at('relating', still[1])];
    case 5: return [at('relating', still[0])];
    default: return [/^(1+|0+)$/.test(primary) ? at('primary', 'all') : at('relating', 'judgement')];
  }
}

const firstPrimes = (n) => {
  const primes = [];
  for (let k = 2; primes.length < n; k++) if (primes.every((p) => k % p)) primes.push(k);
  return primes;
};
/** The first 32 bits after the point, which is how SHA-256 defines its constants. */
const fraction = (x) => ((x - Math.floor(x)) * 2 ** 32) | 0;
const ROUND = firstPrimes(64).map((p) => fraction(Math.cbrt(p)));
const START = firstPrimes(8).map((p) => fraction(Math.sqrt(p)));

/** SHA-256 of a text, as 32 bytes. Written out because browsers only offer it over HTTPS. */
export function sha256(text) {
  const data = new TextEncoder().encode(text);
  const size = (((data.length + 8) >> 6) + 1) << 6;
  const block = new Uint8Array(size);
  block.set(data);
  block[data.length] = 0x80;
  const view = new DataView(block.buffer);
  view.setUint32(size - 8, Math.floor(data.length / 2 ** 29));
  view.setUint32(size - 4, (data.length * 8) >>> 0);
  const turn = (x, n) => (x >>> n) | (x << (32 - n));
  const hash = START.slice();
  const w = new Int32Array(64);
  for (let o = 0; o < size; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getInt32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      w[i] = w[i - 16] + (turn(a, 7) ^ turn(a, 18) ^ (a >>> 3)) + w[i - 7] + (turn(b, 17) ^ turn(b, 19) ^ (b >>> 10));
    }
    let [a, b, c, d, e, f, g, k] = hash;
    for (let i = 0; i < 64; i++) {
      const t = (k + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + ROUND[i] + w[i]) | 0;
      const u = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [k, g, f, e, d, c, b, a] = [g, f, e, (d + t) | 0, c, b, a, (t + u) | 0];
    }
    [a, b, c, d, e, f, g, k].forEach((x, i) => { hash[i] = (hash[i] + x) | 0; });
  }
  const out = new DataView(new ArrayBuffer(32));
  hash.forEach((x, i) => out.setInt32(i * 4, x));
  return new Uint8Array(out.buffer);
}

/** The bytes behind a cast from an outside reading. The same reading and moment always give the same cast. */
export const mixReading = (reading, at) => sha256(`${reading} | ${at}`);

// ---- Seeded randomness and sequence statistics ---------------------------------

/** mulberry32: small, seedable, and identical in the Mac app. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A random order of the hexagrams, free or keeping the traditional pairs together. */
export function randomSequence(random, keepPairs) {
  if (!keepPairs) return shuffle(KING_WEN, random);
  const pairs = [];
  for (let i = 0; i < 64; i += 2) pairs.push([KING_WEN[i], KING_WEN[i + 1]]);
  return shuffle(pairs, random).flatMap((p) => (random() < 0.5 ? p : [p[1], p[0]]));
}

// ---- Other orders of the hexagrams ---------------------------------------------

const TRIGRAM = {
  qian: '111', dui: '110', li: '101', zhen: '100', xun: '011', kan: '010', gen: '001', kun: '000',
};
const flip = (hex, ...lines) =>
  [...hex].map((c, i) => (lines.includes(i + 1) ? (c === '1' ? '0' : '1') : c)).join('');

/** Plain binary counting, bottom line most significant. */
export function fuxiOrder() {
  return Array.from({ length: 64 }, (_, n) => n.toString(2).padStart(6, '0'));
}

/** The Mawangdui silk manuscript: grouped by upper trigram, doubled hexagram first. */
export function mawangduiOrder() {
  const upper = ['qian', 'gen', 'kan', 'zhen', 'kun', 'dui', 'li', 'xun'];
  const lower = ['qian', 'kun', 'gen', 'dui', 'kan', 'li', 'zhen', 'xun'];
  return upper.flatMap((u) =>
    [u, ...lower.filter((l) => l !== u)].map((l) => TRIGRAM[l] + TRIGRAM[u]),
  );
}

/** Jing Fang's Eight Palaces: each doubled trigram transformed line by line. */
export function jingFangOrder() {
  return ['qian', 'zhen', 'kan', 'gen', 'kun', 'xun', 'li', 'dui'].flatMap((t) => {
    const row = [TRIGRAM[t] + TRIGRAM[t]];
    for (const line of [1, 2, 3, 4, 5]) row.push(flip(row.at(-1), line));
    row.push(flip(row.at(-1), 4));
    row.push(flip(row.at(-1), 1, 2, 3));
    return row;
  });
}

const HUANG_TI = [
  1, 2, 33, 34, 4, 3, 26, 25, 40, 39, 31, 32, 36, 35, 28, 27, 24, 23, 45, 46, 60, 59, 18, 17, 43, 44,
  57, 58, 8, 7, 54, 53, 6, 5, 47, 48, 37, 38, 12, 11, 42, 41, 30, 29, 63, 64, 56, 55, 15, 16, 19, 20,
  10, 9, 14, 13, 21, 22, 49, 50, 51, 52, 62, 61,
];
/** Peter Meyer's invented order, made as a joke. */
export const huangTiOrder = () => HUANG_TI.map((n) => KING_WEN[n - 1]);

/** Keep shuffling until the order closes, so that it has a wave (about 1 try in 8). */
export function randomClosingSequence(random) {
  for (;;) {
    const seq = randomSequence(random, true);
    if (closure(firstOrderDifference(seq)).closes) return seq;
  }
}

/** The three properties McKenna pointed to in the King Wen order. */
export function sequenceFeatures(seq) {
  const h = firstOrderDifference(seq);
  const { closes, start } = closure(h);
  return {
    noFives: !h.includes(5),
    threeToOne: h.filter((d) => d % 2 === 0).length === 48,
    closesAtNine: closes && start === 9,
  };
}

// ---- Chance tests ---------------------------------------------------------------

export const YEAR = 365.2425;

/** Does the wave fall (gain novelty, in McKenna's reading) over the `span` days after x? */
export const falls = (w, x, span, a = 64) => x > span && wave(w, x - span, a) < wave(w, x, a);

/** Hits for one end date: events followed by a year of falling wave. */
export function hitsAt(w, eventJDs, zeroJD, a = 64) {
  let n = 0;
  for (const jd of eventJDs) if (falls(w, zeroJD - jd, YEAR, a)) n++;
  return n;
}

/** Slide the end date and keep the best score. Returns every score, for charting. */
export function slideZero(w, eventJDs, fromJD_, toJD_, stepDays, a = 64) {
  const scores = [];
  let best = { score: -1, jd: fromJD_ };
  for (let jd = fromJD_; jd <= toJD_; jd += stepDays) {
    const score = hitsAt(w, eventJDs, jd, a);
    scores.push(score);
    if (score > best.score) best = { score, jd };
  }
  return { scores, best };
}

const fallingCount = (w, eventJDs, zeroJD, share) =>
  eventJDs.filter((jd) => { const x = zeroJD - jd; return x > 0 && falls(w, x, x * share); }).length;

/**
 * Fair test: the event list, end date and rule are fixed first. An event scores if the
 * wave falls over the next `share` of the time left, so old and recent events count alike.
 * The same events are then scored on waves from shuffled hexagram pairs.
 */
export function fairTest(w, eventJDs, zeroJD, random, trials = 1000, share = 1 / 64) {
  const events = eventJDs.filter((jd) => jd < zeroJD);
  const actual = fallingCount(w, events, zeroJD, share);
  const counts = new Array(events.length + 1).fill(0);
  let atLeast = 0;
  for (let i = 0; i < trials; i++) {
    const s = fallingCount(dataSet(firstOrderDifference(randomClosingSequence(random))), events, zeroJD, share);
    counts[s]++;
    if (s >= actual) atLeast++;
  }
  return { events: events.length, actual, counts, trials, p: (atLeast + 1) / (trials + 1) };
}

/**
 * The same test when every shuffled wave may also choose its end date, the best of the
 * years 2001 to 2050. McKenna's date was a choice, so this is the closer comparison.
 * Only events before 2001 can be used.
 */
export function freeEndTest(w, eventJDs, zeroJD, random, trials = 300, share = 1 / 64) {
  const from = toJD(2001, 1, 1, 6);
  const to = toJD(2050, 12, 31, 6);
  const events = eventJDs.filter((jd) => jd < from && jd < zeroJD);
  const actual = fallingCount(w, events, zeroJD, share);
  let atLeast = 0;
  for (let i = 0; i < trials; i++) {
    const set = dataSet(firstOrderDifference(randomClosingSequence(random)));
    for (let z = from; z <= to; z += 60) {
      if (fallingCount(set, events, z, share) >= actual) { atLeast++; break; }
    }
  }
  return { events: events.length, actual, trials, p: (atLeast + 1) / (trials + 1) };
}

// ---- Related curves --------------------------------------------------------------

const triangle = (x) => Math.abs(x - Math.round(x));

/**
 * sum over n of b^(-H n) * shape(b^n x) for x in [0, 1].
 * H = 1 is the borderline where the graph has dimension 1 (the blancmange curve and
 * the timewave); for H < 1 the box dimension is 2 - H.
 */
export function relatedCurve(kind, x, H, w) {
  const b = kind === 'timewave' ? 64 : 2;
  const levels = kind === 'timewave' ? 5 : 22;
  let sum = 0;
  let f = 1;
  let g = 1;
  for (let n = 0; n < levels; n++) {
    const y = x * f;
    sum += g * (kind === 'blancmange' ? triangle(y)
      : kind === 'weierstrass' ? Math.cos(2 * Math.PI * (y % 1))
      : interpolate(w, y * 384));
    f *= b;
    g *= b ** -H;
  }
  return sum;
}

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

/** Days before the end where McKenna's curve has an infinite slope: 2304/7, about 329.14. */
export const STEEP = 2304 / 7;
/**
 * The curve around that point, magnified 64^zooms times both ways: its height at d relative
 * to the point, for d from -0.14 to 0.14. Multiplying 2304/7 by 64 adds a whole number of
 * repeats, so every level reads the same place in the numbers and each zoom adds the same
 * steepness, w[330] - w[329]: 49 for McKenna's numbers, 51 without the half twist.
 */
export function steepCurve(w, zooms, d) {
  const here = interpolate(w, STEEP);
  let sum = d * (zooms * (w[330] - w[329]) + w[6] - w[5]);
  for (let j = 0, p = 1; j < 9; j++, p *= 64) sum += (interpolate(w, STEEP + d * p) - here) / p;
  return sum;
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

/**
 * Six lines from random bytes: 18 are used for coins, 6 for yarrow. Coins get the exact odds
 * of fair coins, yarrow those of Zhu Xi's reconstruction of 1186.
 */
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

/**
 * Another hexagram for a blind reading test, any of the other 63 with equal chance, and
 * whether it is shown first. Cast hexagrams are equally likely too, so nothing gives it away.
 */
export function decoy(primary, random) {
  const i = Math.floor(random() * 63);
  return { hex: KING_WEN.filter((x) => x !== primary)[i], first: random() < 0.5 };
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

/** What RANDOM.ORG is sent in place of a word: half of its SHA-256, in hexadecimal. */
export const wordCode = (word) => [...sha256(word.trim().normalize('NFC')).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');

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

/** Lines that 300 excavated castings came out as, 5th to 3rd centuries BC (Shaughnessy 2022). */
export const EXCAVATED = { 5: 8, 6: 155, 7: 118, 8: 16, 9: 3 };

// ---- Pairing the hexagrams ---------------------------------------------------------

/**
 * Who may partner whom, and the fewest lines all 32 pairs can change in total. The
 * traditional pairs reach the best total for `traditional` (Radisic 2026).
 */
export const PAIRING = {
  traditional: { best: 120, partners: (hex) => [inverse(hex), complement(hex)] },
  opposite: { best: 192, partners: (hex) => [complement(hex)] },
  both: { best: 96, partners: (hex) => [inverse(hex), complement(hex), inverse(complement(hex))] },
};
/** The hexagrams that may partner this one: never itself, and none twice. */
export const partnersOf = (hex, rule) => [...new Set(PAIRING[rule].partners(hex))].filter((x) => x !== hex);
/** The traditional partner: turned upside down or, if that changes nothing, opposite. */
export const traditionalPartner = (hex) => (inverse(hex) === hex ? complement(hex) : inverse(hex));

/**
 * The two sets of eight hexagrams, at least three lines apart, that hold four doubled
 * trigrams, the most possible (Kim 2026). Each is the other turned upside down.
 */
export const CODES = [
  ['000000', '000111', '011011', '011100', '101010', '101101', '110001', '110110'],
  ['000000', '001110', '010101', '011011', '100011', '101101', '110110', '111000'],
];
/** Lines to change to reach the nearest hexagram of the code: 0, 1 or 2. */
export const codeDistance = (hex, code) => Math.min(...code.map((c) => hamming(hex, c)));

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

/**
 * Three properties McKenna pointed to in the King Wen order, then four from Chan's 2026
 * preprint. Chan's use the 63 steps from first to last, without the step back to the start.
 * Each asks whether the order does at least as well as King Wen.
 */
export function sequenceFeatures(seq) {
  const h = firstOrderDifference(seq);
  const { closes, start } = closure(h);
  let total = 0;
  let within = 0;
  let squares = 0;
  let products = 0;
  for (let i = 0; i < 63; i++) {
    total += h[i];
    squares += h[i] * h[i];
    if (i % 2 === 0) within += h[i];
    if (i < 62) products += h[i] * h[i + 1];
  }
  // How strongly each step resembles the next. Below zero, large and small steps alternate.
  const mean = total / 63;
  const echo = (products - mean * (2 * total - h[0] - h[62]) + 62 * mean * mean) / (squares - 63 * mean * mean);
  let balanced = 0;
  for (let i = 0; i < 64; i += 4) {
    let solid = 0;
    for (let j = i; j < i + 4; j++) for (const c of seq[j]) if (c === '1') solid++;
    if (solid === 12) balanced++;
  }
  return {
    noFives: !h.includes(5),
    threeToOne: h.filter((d) => d % 2 === 0).length === 48,
    closesAtNine: closes && start === 9,
    bigSteps: total >= 211,
    alternates: echo <= KING_WEN_ECHO + 1e-9,
    balancedFours: balanced >= 7,
    widePairs: within / 32 - (total - within) / 31 >= 120 / 32 - 91 / 31 - 1e-9,
  };
}
const KING_WEN_ECHO = -29479 / 119385; // the same sum for King Wen, worked out exactly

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

/**
 * The fair test for every wave and every look-ahead share at once, so that no one answer can
 * be picked out. All cells use the same shuffled waves. `waves` is a list of number sets.
 * `free` lets each shuffled wave choose the best of the end dates 2001 to 2050; it is null
 * with fewer than five events before 2001. Each cell is { actual, p }.
 */
export function fairGrid(waves, eventJDs, zeroJD, random, shares, trials = 1000, freeTrials = 200, say = () => {}) {
  const events = eventJDs.filter((jd) => jd < zeroJD);
  const from = toJD(2001, 1, 1, 6);
  const to = toJD(2050, 12, 31, 6);
  const early = events.filter((jd) => jd < from);
  /** Scores under every share, working out the wave at each event only once. */
  const scores = (w, list, z) => {
    const n = shares.map(() => 0);
    for (const jd of list) {
      const x = z - jd;
      const f = wave(w, x);
      shares.forEach((s, k) => { if (wave(w, x - x * s) < f) n[k]++; });
    }
    return n;
  };
  const compare = (list, count, chance, done) => {
    const actual = waves.map((w) => scores(w, list, zeroJD));
    const atLeast = waves.map(() => shares.map(() => 0));
    for (let i = 0; i < count; i++) {
      const s = chance(dataSet(firstOrderDifference(randomClosingSequence(random))));
      actual.forEach((row, r) => row.forEach((a, k) => { if (s[k] >= a) atLeast[r][k]++; }));
      if (i % 10 === 9) done((i + 1) / count);
    }
    return { events: list.length, trials: count, rows: actual.map((row, r) => row.map((a, k) => ({ actual: a, p: (atLeast[r][k] + 1) / (count + 1) }))) };
  };
  const fixed = compare(events, trials, (w) => scores(w, events, zeroJD), (p) => say(p * 0.1));
  const free = early.length < 5 ? null : compare(early, freeTrials, (w) => {
    const best = shares.map(() => -1);
    for (let z = from; z <= to; z += 60) scores(w, early, z).forEach((n, k) => { if (n > best[k]) best[k] = n; });
    return best;
  }, (p) => say(0.1 + p * 0.9));
  return { shares, fixed, free };
}

/** The chance of at least `hits` successes in `tries` fair coin tosses. */
export function atLeastByLuck(hits, tries) {
  if (hits <= 0) return 1;
  let term = 0.5 ** tries; // the chance of all tries succeeding
  let sum = 0;
  for (let k = tries; k >= hits; k--) { sum += term; term *= k / (tries - k + 1); }
  return Math.min(1, sum);
}

// ---- A singularity from random dates ----------------------------------------------

export const PRESENT = 2026;
/**
 * Ages in years of made-up milestones, oldest first, from 30 to 4 billion years ago. With
 * `thinning` they get rarer with age, evenly spread on a scale of powers of ten; without it
 * every year is equally likely.
 */
export function randomMilestones(random, n = 20, thinning = true) {
  const a = Math.log(30);
  const b = Math.log(4e9);
  return Array.from({ length: n }, () => (thinning ? Math.exp(a + random() * (b - a)) : 30 + random() * (4e9 - 30)))
    .sort((p, q) => q - p);
}
/**
 * Milestones per year (one over the gap to the next) against the time left before `year`,
 * with a straight line fitted to the powers of ten. A slope of -1 is the curve that becomes
 * infinite in that year. `fit` is R squared, the share of the variation the line explains.
 */
export function singularityFit(ages, year) {
  const points = ages.slice(0, -1).map((age, i) => ({ x: Math.log10(year - PRESENT + age), y: -Math.log10(age - ages[i + 1]) }));
  const mx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const my = points.reduce((s, p) => s + p.y, 0) / points.length;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const { x, y } of points) { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my); }
  return { points, slope: xy / xx, start: my - (xy / xx) * mx, fit: (xy * xy) / (xx * yy) };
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

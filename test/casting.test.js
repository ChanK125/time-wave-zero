import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { sha256, wordCode, castFromBytes, coinFaces, whereToLook, readCast, mixReading, KING_WEN } from '../js/engine.js';
import { takeReading, findPlace, noiseChoice, SourceError, SOURCES } from '../js/sources.js';

test('SHA-256 matches the platform at every padding length', () => {
  for (let n = 0; n < 200; n++) {
    const text = 'é北a°'.repeat(50).slice(0, n);
    assert.equal(Buffer.from(sha256(text)).toString('hex'), createHash('sha256').update(text).digest('hex'));
  }
});

test('casting from bytes gives the exact odds', () => {
  const yarrow = [0, 0, 0, 0], coins = [0, 0, 0, 0];
  for (let b = 0; b < 256; b++) yarrow[castFromBytes(new Uint8Array(6).fill(b), 'yarrow')[0] - 6]++;
  assert.deepEqual(yarrow, [16, 80, 112, 48]);
  for (let n = 0; n < 8; n++) coins[castFromBytes(new Uint8Array(18).map((_, i) => ((n >> (i % 3)) & 1) * 128), 'coins')[5] - 6]++;
  assert.deepEqual(coins, [1, 3, 3, 1]);
});

test('coins shown add up to the lines cast, and a reading repeats exactly', () => {
  for (let n = 0; n < 500; n++) {
    const bytes = mixReading(`reading ${n}`, '2026-01-01T00:00:00.000Z');
    const lines = castFromBytes(bytes, 'coins');
    assert.deepEqual(coinFaces(bytes).map((f) => f[0] + f[1] + f[2]), lines);
    assert.deepEqual(castFromBytes(mixReading(`reading ${n}`, '2026-01-01T00:00:00.000Z'), 'coins'), lines);
  }
});

test('where to look first', () => {
  assert.deepEqual(whereToLook([7, 8, 7, 8, 7, 8]), [{ of: 'primary', text: 'judgement' }]);
  assert.deepEqual(whereToLook([7, 8, 9, 8, 7, 8]), [{ of: 'primary', text: 3 }]);
  assert.deepEqual(whereToLook([7, 6, 9, 8, 7, 8]).map((t) => t.text), [3, 2]);
  assert.deepEqual(whereToLook([9, 6, 9, 8, 7, 8]).map((t) => t.of), ['primary', 'relating']);
  assert.deepEqual(whereToLook([9, 6, 9, 8, 7, 6]), [{ of: 'relating', text: 4 }, { of: 'relating', text: 5 }]);
  assert.deepEqual(whereToLook([9, 6, 9, 8, 9, 6]), [{ of: 'relating', text: 4 }]);
  assert.deepEqual(whereToLook([9, 6, 9, 6, 9, 6]), [{ of: 'relating', text: 'judgement' }]);
  assert.deepEqual(whereToLook([9, 9, 9, 9, 9, 9]), [{ of: 'primary', text: 'all' }]);
  assert.deepEqual(whereToLook([6, 6, 6, 6, 6, 6]), [{ of: 'primary', text: 'all' }]);
});

test('every hexagram has its complete text', () => {
  const texts = JSON.parse(readFileSync(new URL('../data/iching.json', import.meta.url)));
  assert.equal(texts.length, 64);
  texts.forEach((t, i) => {
    assert.equal(t.number, i + 1);
    assert.equal(t.lines.length, 6);
    assert.equal(!!t.all, i < 2);
    for (const x of [t.judgement, t.image, ...t.lines, ...(t.all ? [t.all] : [])]) {
      assert.match(x.zh, /^[\p{Script=Han}，。；：、？！「」『』]+$/u);
      assert.match(x.en, /^[A-Z‘“].*[.?!’”]$/);
      assert.doesNotMatch(x.en, /\p{Script=Han}|undefined/u);
    }
    // The labels in the Chinese say which lines are solid (nine) and broken (six).
    assert.equal(t.lines.map((l) => (l.label.includes('九') ? '1' : '0')).join(''), KING_WEN[i]);
  });
});

// ---- Sources, with the network replaced ----
const answer = (map) => { globalThis.fetch = async (url) => { const hit = Object.entries(map).find(([k]) => url.includes(k)); if (!hit) throw new TypeError('offline'); const v = hit[1]; return v instanceof Response ? v : new Response(typeof v === 'string' ? v : JSON.stringify(v)); }; };
const current = { temperature_2m: 12.9, relative_humidity_2m: 85, surface_pressure: 1023.2, wind_speed_10m: 13.7, wind_direction_10m: 251, cloud_cover: 83 };
const quake = (mag, time) => ({ properties: { mag, time, place: 'Somewhere' } });

test('sources put their figures into words', async () => {
  answer({ 'api.open-meteo': { current }, 'integers': Array(16).fill('0f').join('\n'), all_hour: { features: [quake(1, 1000), quake(0, 3000), quake(null, 9000)] }, '2.5_day': { features: [quake(5, 1000), quake(3, 3000)] },
    'speed.json': [{ proton_speed: 602, time_tag: 'T1' }], 'mag-field': [{ bt: 6, bz_gsm: 0, time_tag: 'T2' }], beacon: { pulse: { pulseIndex: 7, timeStamp: 'T3', outputValue: 'AB'.repeat(64) } } });
  assert.equal(await takeReading('weather', { name: 'Paris', lat: 1, lon: 2 }), 'Paris 12.9°C, 85% humidity, 1023.2 hPa, wind 13.7 km/h from 251°, 83% cloud');
  assert.equal(await takeReading('noise'), '0f'.repeat(16));
  assert.equal(await takeReading('quakes'), 'magnitude 3, Somewhere, 1970-01-01 00:00:03.000; magnitude 5, Somewhere, 1970-01-01 00:00:01.000');
  assert.equal(await takeReading('sun'), '602 km/s at T1, magnetic field 6 nT, north-south part 0 nT at T2');
  assert.equal(await takeReading('beacon'), `pulse 7 at T3, starting ${'ab'.repeat(16)}`);
});

test('a failing source says so and never invents a reading', async () => {
  const live = SOURCES.filter((s) => s.by).map((s) => s.id);
  assert.equal(live.length, 5);
  for (const map of [{}, { http: 'not json' }, { http: {} }, { http: [] }]) {
    answer(map);
    for (const id of live) await assert.rejects(takeReading(id), SourceError, `${id} ${JSON.stringify(map)}`);
  }
  answer({ http: new Response('quota', { status: 503 }) });
  await assert.rejects(takeReading('noise'), /limit/);
  answer({ geocoding: {} });
  assert.deepEqual(await findPlace('zzz'), []);
});

test('the noise of a day, or for a word', async () => {
  const today = new Date('2026-12-25T01:00:00Z');
  const day = (d) => noiseChoice({ kind: 'day', day: d }, today);
  assert.deepEqual(noiseChoice(), { rnd: 'new', name: '' });
  assert.deepEqual(day(' 2012-12-21 '), { rnd: 'date.2012-12-21', name: 'the numbers of 2012-12-21: ' });
  assert.equal(day('2012-1-5').rnd, 'date.2012-01-05');
  assert.equal(day('2006-03-11').rnd, 'date.2006-03-11');
  assert.equal(day('2026-12-25').rnd, 'date.2026-12-25');
  for (const bad of ['', 'soon', '2013-02-30', '2006-03-10', '2026-12-26', '-2012-12-21', '20120-1-1']) assert.throws(() => day(bad), (e) => e instanceof SourceError && e.input);
  assert.throws(() => noiseChoice({ kind: 'word', word: '  ' }), SourceError);

  const asked = [];
  globalThis.fetch = async (url) => { asked.push(url); return new Response(Array(16).fill('0F').join('\n')); };
  assert.equal(await takeReading('noise', { kind: 'day', day: '2012-12-21' }), `the numbers of 2012-12-21: ${'0f'.repeat(16)}`);
  assert.equal(await takeReading('noise', { kind: 'word', word: ' Cafe\u0301 ' }), `the numbers for “Caf\u00e9”: ${'0f'.repeat(16)}`);
  await assert.rejects(takeReading('noise', { kind: 'day' }), SourceError);
  const url = 'https://www.random.org/integers/?num=16&min=0&max=255&col=1&base=16&format=plain&rnd=';
  assert.deepEqual(asked, [`${url}date.2012-12-21`, `${url}id.${wordCode('Café')}`]);

  answer({ http: new Response('Error: No randomization exists for that date', { status: 503 }) });
  await assert.rejects(takeReading('noise', { kind: 'day', day: '2012-12-21' }), /no numbers for that day/);
});

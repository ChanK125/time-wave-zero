// Where the randomness for a cast comes from. Each reading is kept in words, so anyone can
// repeat the sum: SHA-256 of "reading | moment" gives the bytes that decide the lines.

export const SOURCES = [
  { id: 'device', name: 'This device', group: 'No connection needed', note: 'Your device’s own secure random number generator. Quick, private and works offline.' },
  { id: 'hand', name: 'Your hand', group: 'No connection needed', note: 'The small irregularities in how you move. Nothing leaves this page.' },
  { id: 'coins', name: 'Coins you throw', group: 'No connection needed', note: 'Throw three real coins six times and enter each total.' },
  { id: 'weather', name: 'The weather', group: 'Live from outside', note: 'Current temperature, pressure, wind and cloud, updated every 15 minutes.', by: 'Open-Meteo', url: 'https://open-meteo.com/' },
  { id: 'noise', name: 'Atmospheric noise', group: 'Live from outside', note: 'Radio static, mostly from lightning, turned into random numbers.', by: 'RANDOM.ORG', url: 'https://www.random.org/' },
  { id: 'quakes', name: 'Earthquakes', group: 'Live from outside', note: 'The time, place and strength of the latest earthquakes.', by: 'the US Geological Survey', url: 'https://earthquake.usgs.gov/earthquakes/map/' },
  { id: 'sun', name: 'The solar wind', group: 'Live from outside', note: 'Speed and magnetism of the wind from the Sun, measured in space before it reaches Earth.', by: 'NOAA', url: 'https://www.swpc.noaa.gov/products/real-time-solar-wind' },
  { id: 'beacon', name: 'Public random beacon', group: 'Live from outside', note: 'A random number published every minute for anyone to check.', by: 'NIST', url: 'https://beacon.nist.gov/home' },
];
export const source = (id) => SOURCES.find((s) => s.id === id);

const WORLD = [['London', 51.51, -0.13], ['Cairo', 30.04, 31.24], ['Beijing', 39.9, 116.4], ['Sydney', -33.87, 151.21], ['São Paulo', -23.55, -46.63], ['San Francisco', 37.77, -122.42]]
  .map(([name, lat, lon]) => ({ name, lat, lon }));

export class SourceError extends Error {}
const number = (x) => typeof x === 'number' && Number.isFinite(x);

async function get(url, by) {
  let r;
  try {
    r = await fetch(url, { signal: AbortSignal.timeout(30000), cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit' });
  } catch { throw new SourceError(`${by} did not answer. Check your connection, or choose another source.`); }
  if (!r.ok) throw new SourceError(r.status === 429 || r.status === 503 ? `${by} is busy or has reached its limit for now. Try later, or choose another source.` : `${by} had a problem (${r.status}). Try again, or choose another source.`);
  return r;
}
async function json(url, by) {
  const r = await get(url, by);
  try { return await r.json(); } catch { throw new SourceError(`${by} sent something this app could not read. Choose another source.`); }
}
const unusable = (by) => new SourceError(`${by} has no usable figures right now. Choose another source.`);

/** Towns matching a name, best first. */
export async function findPlace(name) {
  const q = new URLSearchParams({ name, count: 5, language: 'en', format: 'json' });
  const d = await json(`https://geocoding-api.open-meteo.com/v1/search?${q}`, 'Open-Meteo');
  return (Array.isArray(d.results) ? d.results : []).filter((p) => p.name && number(p.latitude) && number(p.longitude))
    .map((p) => ({ name: [p.name, p.admin1, p.country].filter((x, i, a) => x && a.indexOf(x) === i).join(', '), lat: p.latitude, lon: p.longitude }));
}

const READ = {
  async weather(place) {
    const by = 'Open-Meteo';
    const at = place ? [place] : WORLD;
    const fields = ['temperature_2m', 'relative_humidity_2m', 'surface_pressure', 'wind_speed_10m', 'wind_direction_10m', 'cloud_cover'];
    const d = await json(`https://api.open-meteo.com/v1/forecast?latitude=${at.map((p) => p.lat)}&longitude=${at.map((p) => p.lon)}&current=${fields}`, by);
    const rows = [d].flat().map((x) => x?.current);
    const words = at.flatMap((p, i) => {
      const c = rows[i];
      if (!c || !fields.every((f) => number(c[f]))) return [];
      return `${p.name} ${c.temperature_2m}°C, ${c.relative_humidity_2m}% humidity, ${c.surface_pressure} hPa, wind ${c.wind_speed_10m} km/h from ${c.wind_direction_10m}°, ${c.cloud_cover}% cloud`;
    });
    if (!words.length) throw unusable(by);
    return words.join('; ');
  },
  async noise() {
    const by = 'RANDOM.ORG';
    const text = await (await get('https://www.random.org/integers/?num=16&min=0&max=255&col=1&base=16&format=plain&rnd=new', by)).text();
    const bytes = text.trim().split(/\s+/);
    if (bytes.length !== 16 || !bytes.every((b) => /^[0-9a-f]{2}$/i.test(b))) throw unusable(by);
    return bytes.join('').toLowerCase();
  },
  async quakes() {
    const by = 'The US Geological Survey';
    const feed = async (name) => {
      const d = await json(`https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${name}.geojson`, by);
      return (Array.isArray(d.features) ? d.features : []).map((f) => f?.properties).filter((p) => p && number(p.mag) && number(p.time) && p.place);
    };
    let list = await feed('all_hour');
    if (list.length < 3) list = await feed('2.5_day'); // a quiet hour
    if (!list.length) throw unusable(by);
    return list.sort((a, b) => b.time - a.time).slice(0, 4)
      .map((p) => `magnitude ${p.mag}, ${p.place}, ${new Date(p.time).toISOString().slice(0, 23).replace('T', ' ')}`).join('; ');
  },
  async sun() {
    const by = 'NOAA';
    const at = 'https://services.swpc.noaa.gov/products/summary/';
    const [[wind], [field]] = await Promise.all([json(`${at}solar-wind-speed.json`, by), json(`${at}solar-wind-mag-field.json`, by)])
      .then((all) => all.map((x) => (Array.isArray(x) ? x : [])));
    if (!number(wind?.proton_speed) || !number(field?.bt) || !number(field?.bz_gsm)) throw unusable(by);
    return `${wind.proton_speed} km/s at ${wind.time_tag}, magnetic field ${field.bt} nT, north-south part ${field.bz_gsm} nT at ${field.time_tag}`;
  },
  async beacon() {
    const by = 'NIST';
    const { pulse } = await json('https://beacon.nist.gov/beacon/2.0/pulse/last', by);
    if (!/^[0-9A-F]{128}$/i.test(pulse?.outputValue ?? '')) throw unusable(by);
    return `pulse ${pulse.pulseIndex} at ${pulse.timeStamp}, starting ${pulse.outputValue.slice(0, 32).toLowerCase()}`;
  },
};
/** A live reading in words. Throws a SourceError with a message to show. */
export const takeReading = (id, place) => READ[id](place);

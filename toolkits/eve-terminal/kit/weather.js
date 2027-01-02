// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// The weather outside, inside your terminal: it rains, snows, or shines in the window.
// Watch it:  node weather.js              (the weather where your clock is set, until you press Ctrl-C)
//            node weather.js tokyo
//            node weather.js --demo snow  (no network: clear, cloudy, fog, drizzle, rain, snow, or storm)
// Only text: const { weather } = require('./weather.js'); const lines = weather('rain', seconds, { city: 'New York', temp: '58°F' })
//
// weather(kind, t, { city, temp, night, color }) gives 18 lines of text, 43 characters wide.
// The forecast comes from open-meteo.com, which needs no account. Only the place name is sent.
(function () {
  const W = 43, H = 18, GROUND = H - 1, TOP = 5, KINDS = ['clear', 'cloudy', 'fog', 'drizzle', 'rain', 'snow', 'storm'];
  const CODE = { 1: '2', blue: '34', yellow: '33' };
  // the buildings: where each one starts, how wide, how tall
  const TOWN = [[1, 5, 4], [7, 5, 6], [13, 7, 3], [21, 5, 7], [27, 5, 4], [33, 5, 5], [38, 5, 3]];
  const CLOUD = ['   .--.    ', '.-(    ).  ', '(___.__)__)'], SUN = [['  \\ | /  ', ' -- O -- ', '  / | \\  '], ['    |    ', ' -  O  - ', '    |    ']], MOON = [' ,-.', '(  (', " `-'"];
  // the same input always gives the same number from 0 to 1, so nothing flickers
  const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

  // the picture as rows of [text, tone]: 0 plain, 1 dim, 'blue', 'yellow'
  function pieces(kind, t, city = '', temp = '', night = false) {
    const grid = Array.from({ length: H }, () => Array.from({ length: W }, () => [' ', 0]));
    const put = (r, c, s, tone) => [...s].forEach((ch, i) => { if (ch !== ' ' && r >= 0 && r < H && c + i >= 0 && c + i < W) grid[r][c + i] = [ch, tone]; });
    const wet = kind === 'drizzle' || kind === 'rain' || kind === 'storm', grey = wet || kind === 'snow' || kind === 'cloudy';
    // the line at the top: the place on the left, the reading on the right
    const label = (temp ? temp + ' ' : '') + kind;
    put(0, 0, city.slice(0, W - label.length - 2), 0); put(0, W - label.length, label, 1); if (temp) put(0, W - label.length, temp, 0);
    // the sky
    if (!grey && kind !== 'fog') {
      if (night) { put(2, W - 8, MOON[0], 0); put(3, W - 8, MOON[1], 0); put(4, W - 8, MOON[2], 0); for (let i = 0; i < 26; i++) { const r = 2 + Math.floor(hash(i, 11) * 9), c = Math.floor(hash(i, 12) * (W - 10)), k = Math.floor(hash(i, 13 + Math.floor(t * 1.5 + hash(i, 14) * 4)) * 4); put(r, c, '.·+*'[k], k > 1 ? 0 : 1); } }
      else SUN[Math.floor(t) % 2].forEach((s, j) => put(2 + j, W - 11, s, 'yellow'));
    }
    if (grey) [[2, 2], [20, 2], [38, 2]].forEach(([at, row]) => { const x = Math.floor((at + t) % (W + 11)) - 11; CLOUD.forEach((s, j) => put(row + j, x, s, kind === 'cloudy' && !night ? 0 : 1)); });
    if (kind === 'fog') for (let r = 3; r < GROUND; r += 2) for (let c = 0; c < W; c++) if ((c + Math.floor(t * (1 + r % 3)) + r * 5) % 11 < 7) put(r, c, r % 4 === 1 ? '~' : '-', 1);
    // a few buildings, with lights on at night
    TOWN.forEach(([x, wide, tall], b) => { const roof = GROUND - tall; put(roof, x + 1, '_'.repeat(wide - 2), 1); for (let r = roof + 1; r < GROUND; r++) { put(r, x, '|', 1); put(r, x + wide - 1, '|', 1); for (let c = x + 1; c < x + wide - 1; c++) if ((c - x) % 2 === 1 && (r - roof) % 2 === 1) { const lit = night && hash(b * 31 + c, r + Math.floor(t / 5 + hash(c, r))) > .45; put(r, c, lit ? '▪' : '.', lit ? 'yellow' : 1); } } });
    // what falls
    if (wet) {
      const thick = kind === 'drizzle' ? .3 : kind === 'rain' ? .55 : .7, span = GROUND - TOP;
      for (let c = 0; c < W; c++) for (let k = 0; k < 2; k++) { if (hash(c, 1 + k) >= thick) continue; const y = (t * (kind === 'drizzle' ? 7 : 12 + 5 * hash(c, 3)) + hash(c, 4 + k) * span) % span; put(TOP + Math.floor(y), c, kind === 'drizzle' ? "'" : '|', 'blue'); }
      if (kind === 'storm' && t % 4 < .2) ['  /', ' / ', '/_ ', ' / ', '/  '].forEach((s, j) => put(TOP + j, 8 + Math.floor(hash(Math.floor(t / 4), 9) * 24), s, 'yellow'));
    }
    if (kind === 'snow') for (let i = 0; i < 34; i++) { const span = GROUND - TOP, y = (t * (2.2 + 1.6 * hash(i, 21)) + hash(i, 22) * span) % span, c = Math.floor(hash(i, 23) * W + 1.6 * Math.sin(t * .9 + i)); put(TOP + Math.floor(y), (c + W) % W, i % 3 ? '*' : '.', i % 3 ? 0 : 1); }
    // the ground: puddles spread while it rains, and snow piles up
    for (let c = 0; c < W; c++) {
      if (wet) { const on = hash(c, 31) < Math.min(1, t / 12) * .75; put(GROUND, c, on ? ((c + Math.floor(t * 3)) % 3 ? '~' : '-') : '_', on ? 'blue' : 1); }
      else if (kind === 'snow') { const level = Math.min(4, Math.floor(t / 4 * (.5 + hash(c, 32)))); put(GROUND, c, '_▁▂▃▄'[level], level ? 0 : 1); }
      else put(GROUND, c, '_', 1);
    }
    return grid.map(row => { const out = []; row.forEach(([ch, tone]) => { const p = out[out.length - 1]; if (p && p[1] === tone) p[0] += ch; else out.push([ch, tone]); }); return out; });
  }

  // the picture as lines of text, ready to print
  function weather(kind, t, { city = '', temp = '', night = false, color = true } = {}) {
    if (!KINDS.includes(kind)) throw new Error(`No weather called "${kind}". Try one of these: ${KINDS.join(', ')}`);
    return pieces(kind, t, city, temp, night).map(row => row.map(([s, tone]) => (color && tone ? `\x1b[${CODE[tone]}m${s}\x1b[0m` : s)).join('').replace(/\s+$/, ''));
  }

  // the forecast's number for the weather (a WMO code) as one of the kinds above
  const kindOf = code => (code <= 1 ? 'clear' : code <= 3 ? 'cloudy' : code <= 48 ? 'fog' : code <= 57 ? 'drizzle' : code <= 67 ? 'rain' : code <= 77 ? 'snow' : code <= 82 ? 'rain' : code <= 86 ? 'snow' : 'storm');

  const get = url => { throw Error('Unavailable in Eve'); };

  // "paris, texas" or "portland maine": the words after the name pick the state or the country
  const STATES = Object.fromEntries('AL:Alabama AK:Alaska AZ:Arizona AR:Arkansas CA:California CO:Colorado CT:Connecticut DE:Delaware FL:Florida GA:Georgia HI:Hawaii ID:Idaho IL:Illinois IN:Indiana IA:Iowa KS:Kansas KY:Kentucky LA:Louisiana ME:Maine MD:Maryland MA:Massachusetts MI:Michigan MN:Minnesota MS:Mississippi MO:Missouri MT:Montana NE:Nebraska NV:Nevada NH:New_Hampshire NJ:New_Jersey NM:New_Mexico NY:New_York NC:North_Carolina ND:North_Dakota OH:Ohio OK:Oklahoma OR:Oregon PA:Pennsylvania RI:Rhode_Island SC:South_Carolina SD:South_Dakota TN:Tennessee TX:Texas UT:Utah VT:Vermont VA:Virginia WA:Washington WV:West_Virginia WI:Wisconsin WY:Wyoming DC:District_of_Columbia'.split(' ').map(p => p.replace(/_/g, ' ').split(':')));
  const NAMES = Object.values(STATES).map(s => s.toLowerCase()), same = (a, b) => String(a || '').toLowerCase() === b;
  async function find(place) {
    const words = place.trim().split(/\s+/), tries = [];
    if (place.includes(',')) tries.push([place.slice(0, place.indexOf(',')).trim(), place.slice(place.indexOf(',') + 1).trim()]);
    else {
      const whole = [[place.trim(), '']], first = [], rest = [];   // a state at the end goes first: "portland me" is Portland, Maine
      for (let k = 1; k <= 2 && k < words.length; k++) { const w = words.slice(-k).join(' ').replace(/\./g, ''); (STATES[w.toUpperCase()] || NAMES.includes(w.toLowerCase()) ? first : rest).push([words.slice(0, -k).join(' '), w]); }
      tries.push(...first, ...whole, ...rest);
    }
    for (const [name0, where] of tries) for (const name of /^saint /i.test(name0) && where ? [name0, 'St. ' + name0.slice(6)] : [name0]) {
      const rows = (await get('https://geocoding-api.open-meteo.com/v1/search?count=' + (where ? 20 : 1) + '&name=' + encodeURIComponent(name))).results || [], w = where.toLowerCase().replace(/\./g, '');
      const row = where ? rows.find(r => same(r.admin1, w) || same(r.country, w) || same(r.country_code, w) || (r.country_code === 'US' && same(STATES[w.toUpperCase()], String(r.admin1 || '').toLowerCase()))) : rows[0];
      if (row) return row;
    }
    throw new Error(`Could not find a place called "${place}".`);
  }

  // the reading for a place by name: { city, kind, temp, night }
  async function look(place) {
    const found = [await find(place)];
    const { name, latitude, longitude, country_code: country } = found[0], f = ['US', 'BS', 'KY', 'LR', 'PW', 'FM', 'MH'].includes(country);
    const now = (await get(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code,is_day${f ? '&temperature_unit=fahrenheit' : ''}`)).current;
    return { city: name, kind: kindOf(now.weather_code), temp: Math.floor(now.temperature_2m + .5) + (f ? '°F' : '°C'), night: !now.is_day };
  }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  const api = { weather, weatherPieces: pieces, weatherKind: kindOf, look, KINDS, main };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api;  }
  if (typeof window !== 'undefined') window.weatherPieces = pieces;
})();

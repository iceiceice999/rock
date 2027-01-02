// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// A globe for network requests: a small globe of dots turns while the request is out, then stops on the city the reply came from.
//   cli-kit globe example.com    ask a site, and see where on Earth the reply came from, the status, and how long it took
//   cli-kit globe                the same for the npm registry
// The city is read from the reply's own headers (Cloudflare, CloudFront, Fastly, Vercel, and Fly name the place that answered).
// Nothing is sent anywhere else to look it up. A site that does not say gets a globe with no dot.
// The pieces, as plain functions that only make text:
//   globe(lon, lat, { size, mark, color })   the globe as lines of braille dots, facing this longitude and latitude
//   globeWhere(headers)                      { code, city, region, country, name, lat, lon, via } from a reply's headers, or null. name reads like Manhattan, NY, USA
//   globeDone(status, seconds, { color })    the line it ends on: ✔ 200 OK in 0.3s
(function () {
  'use strict';
  // land, on a grid of 48 by 24 squares, 7.5 degrees each, from 180 west and 90 north: per row, the runs of squares that are land
  const LAND = [[], [[11, 13], [15, 21], [26, 26], [37, 37]], [[2, 5], [7, 13], [17, 21], [26, 27], [30, 47]], [[2, 10], [13, 15], [17, 18], [21, 21], [25, 47]], [[3, 3], [7, 11], [13, 15], [23, 23], [25, 42], [45, 45]], [[7, 15], [23, 43]],
    [[7, 14], [23, 29], [31, 42]], [[8, 13], [23, 40], [42, 42]], [[9, 10], [13, 13], [22, 40]], [[10, 12], [13, 14], [22, 31], [34, 35], [36, 38], [40, 40]], [[12, 12], [14, 15], [22, 30], [34, 34], [37, 38], [40, 40]], [[14, 17], [23, 30], [34, 34], [37, 39]],
    [[13, 19], [25, 29], [37, 40], [42, 43]], [[14, 19], [26, 29], [38, 39], [41, 43]], [[14, 18], [26, 30], [40, 43]], [[14, 17], [26, 28], [30, 30], [39, 44]], [[14, 16], [26, 27], [39, 40], [42, 44]], [[14, 15], [43, 43], [46, 47]], [[14, 15], [46, 46]], [[14, 14]], [[15, 16], [30, 43]], [[0, 47]], [[0, 47]], [[0, 47]]];
  const PLACES = 'IAD|Ashburn|VA|USA|39|-77.5;EWR|Newark|NJ|USA|40.7|-74.2;JFK|Manhattan|NY|USA|40.75|-74;LGA|Manhattan|NY|USA|40.75|-74;BOS|Boston|MA|USA|42.4|-71;PHL|Philadelphia|PA|USA|39.9|-75.2;ATL|Atlanta|GA|USA|33.6|-84.4;MIA|Miami|FL|USA|25.8|-80.3;ORD|Chicago|IL|USA|42|-87.9;MSP|Minneapolis|MN|USA|44.9|-93.2;DEN|Denver|CO|USA|39.9|-104.7;DFW|Dallas|TX|USA|32.9|-97;IAH|Houston|TX|USA|30|-95.3;PHX|Phoenix|AZ|USA|33.4|-112;LAX|Los Angeles|CA|USA|33.9|-118.4;SJC|San Jose|CA|USA|37.4|-121.9;SFO|San Francisco|CA|USA|37.6|-122.4;SEA|Seattle|WA|USA|47.4|-122.3;PDX|Portland|OR|USA|45.6|-122.6;CLE|Cleveland|OH|USA|41.4|-81.8;CMH|Columbus|OH|USA|40|-82.9;SLC|Salt Lake City|UT|USA|40.8|-112;LAS|Las Vegas|NV|USA|36.1|-115.2;BNA|Nashville|TN|USA|36.1|-86.7;DTW|Detroit|MI|USA|42.2|-83.4;PIT|Pittsburgh|PA|USA|40.5|-80.2;MCI|Kansas City|MO|USA|39.3|-94.7;STL|St. Louis|MO|USA|38.7|-90.4;CLT|Charlotte|NC|USA|35.2|-80.9;TPA|Tampa|FL|USA|28|-82.5;HNL|Honolulu|HI|USA|21.3|-157.9;YYZ|Toronto|ON|Canada|43.7|-79.6;YUL|Montreal|QC|Canada|45.5|-73.7;YVR|Vancouver|BC|Canada|49.2|-123.2;MEX|Mexico City||Mexico|19.4|-99.1;QRO|Querétaro||Mexico|20.6|-100.2;GRU|São Paulo||Brazil|-23.4|-46.5;GIG|Rio de Janeiro||Brazil|-22.8|-43.2;EZE|Buenos Aires||Argentina|-34.8|-58.5;SCL|Santiago||Chile|-33.4|-70.8;BOG|Bogotá||Colombia|4.7|-74.1;LIM|Lima||Peru|-12|-77.1;LHR|London||UK|51.5|-0.5;MAN|Manchester||UK|53.4|-2.3;DUB|Dublin||Ireland|53.4|-6.3;AMS|Amsterdam||Netherlands|52.3|4.8;FRA|Frankfurt||Germany|50|8.6;MUC|Munich||Germany|48.4|11.8;DUS|Düsseldorf||Germany|51.3|6.8;HAM|Hamburg||Germany|53.6|10;BER|Berlin||Germany|52.4|13.5;TXL|Berlin||Germany|52.6|13.3;CDG|Paris||France|49|2.5;MRS|Marseille||France|43.4|5.2;MAD|Madrid||Spain|40.5|-3.6;BCN|Barcelona||Spain|41.3|2.1;LIS|Lisbon||Portugal|38.8|-9.1;MXP|Milan||Italy|45.6|8.7;FCO|Rome||Italy|41.8|12.2;ZRH|Zurich||Switzerland|47.5|8.5;GVA|Geneva||Switzerland|46.2|6.1;VIE|Vienna||Austria|48.1|16.6;PRG|Prague||Czechia|50.1|14.3;WAW|Warsaw||Poland|52.2|21;BRU|Brussels||Belgium|50.9|4.5;CPH|Copenhagen||Denmark|55.6|12.6;ARN|Stockholm||Sweden|59.6|17.9;OSL|Oslo||Norway|60.2|11.1;HEL|Helsinki||Finland|60.3|24.9;ATH|Athens||Greece|37.9|23.9;IST|Istanbul||Türkiye|41.3|28.7;OTP|Bucharest||Romania|44.6|26.1;BUD|Budapest||Hungary|47.4|19.3;SOF|Sofia||Bulgaria|42.7|23.4;KBP|Kyiv||Ukraine|50.3|30.9;DXB|Dubai||UAE|25.3|55.4;TLV|Tel Aviv||Israel|32|34.9;DOH|Doha||Qatar|25.3|51.6;RUH|Riyadh||Saudi Arabia|25|46.7;BAH|Manama||Bahrain|26.3|50.6;JNB|Johannesburg||South Africa|-26.1|28.2;CPT|Cape Town||South Africa|-34|18.6;LOS|Lagos||Nigeria|6.6|3.3;NBO|Nairobi||Kenya|-1.3|36.9;CAI|Cairo||Egypt|30.1|31.4;BOM|Mumbai||India|19.1|72.9;DEL|Delhi||India|28.6|77.1;MAA|Chennai||India|13|80.2;BLR|Bengaluru||India|13.2|77.7;HYD|Hyderabad||India|17.2|78.4;SIN|Singapore||Singapore|1.4|104;KUL|Kuala Lumpur||Malaysia|2.7|101.7;BKK|Bangkok||Thailand|13.7|100.7;CGK|Jakarta||Indonesia|-6.1|106.7;MNL|Manila||Philippines|14.5|121;HKG|Hong Kong||China|22.3|113.9;TPE|Taipei||Taiwan|25.1|121.2;NRT|Tokyo||Japan|35.8|140.4;HND|Tokyo||Japan|35.5|139.8;KIX|Osaka||Japan|34.4|135.2;ICN|Seoul||South Korea|37.5|126.4;SGN|Ho Chi Minh City||Vietnam|10.8|106.7;HAN|Hanoi||Vietnam|21.2|105.8;SYD|Sydney||Australia|-33.9|151.2;MEL|Melbourne||Australia|-37.7|144.8;BNE|Brisbane||Australia|-27.4|153.1;PER|Perth||Australia|-31.9|116;AKL|Auckland||New Zealand|-37|174.8';
  const WHERE = {}; for (const p of PLACES.split(';')) { const [code, city, region, country, lat, lon] = p.split('|'); WHERE[code] = { code, city, region, country, name: [city, region, country].filter(Boolean).join(', '), lat: Number(lat), lon: Number(lon) }; }
  const STATUS = { 200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 301: 'Moved Permanently', 302: 'Found', 304: 'Not Modified', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 429: 'Too Many Requests', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout' };
  const RAD = Math.PI / 180, BIT = [[1, 2, 4, 64], [8, 16, 32, 128]], TICK = 0.08;

  const land = (lat, lon) => { const r = Math.min(23, Math.max(0, Math.floor((90 - lat) / 7.5))), c = ((Math.floor((lon + 180) / 7.5) % 48) + 48) % 48; for (const [a, b] of LAND[r]) if (c >= a && c <= b) return true; return false; };

  // the globe as lines of braille dots: size characters wide, half as many tall, which is round in a terminal
  function globe(lon = 0, lat = 0, { size = 16, mark = null, color = false } = {}) {
    const W = Math.max(4, size - size % 2), H = W / 2, D = W * 2, R = D / 2, cells = new Array(W * H).fill(0), sl = Math.sin(lat * RAD), cl = Math.cos(lat * RAD);
    for (let py = 0; py < D; py++) for (let px = 0; px < D; px++) {
      const x = (px + 0.5 - R) / R, y = (R - py - 0.5) / R, rr = x * x + y * y; if (rr > 1) continue;
      const z = Math.sqrt(1 - rr), wy = y * cl + z * sl, wz = z * cl - y * sl, edge = rr > (1 - 1.9 / R) * (1 - 1.9 / R);
      if (edge || land(Math.asin(Math.max(-1, Math.min(1, wy))) / RAD, lon + Math.atan2(x, wz) / RAD)) cells[(py >> 2) * W + (px >> 1)] |= BIT[px & 1][py & 3];
    }
    let at = -1;
    if (mark) { const p = mark.lat * RAD, d = (mark.lon - lon) * RAD, x = Math.cos(p) * Math.sin(d), y0 = Math.sin(p), z0 = Math.cos(p) * Math.cos(d), y = y0 * cl - z0 * sl, z = y0 * sl + z0 * cl;
      if (z > 0.05) at = Math.min(H - 1, Math.max(0, Math.floor((R - y * R) / 4))) * W + Math.min(W - 1, Math.max(0, Math.floor((x * R + R) / 2))); }
    return Array.from({ length: H }, (_, r) => { let s = ''; for (let c = 0; c < W; c++) s += r * W + c === at ? (color ? '\x1b[38;5;214m●\x1b[39m' : '●') : String.fromCharCode(0x2800 + cells[r * W + c]); return s; });
  }

  // where the reply came from, read from its own headers
  function globeWhere(headers) {
    const h = {}; for (const k of Object.keys(headers || {})) h[k.toLowerCase()] = String(headers[k]);
    const tries = [['x-vercel-id', /^([a-z]{3})\d/, 'Vercel'], ['fly-request-id', /-([a-z]{3})$/, 'Fly'], ['cf-ray', /-([A-Z]{3})$/, 'Cloudflare'], ['x-amz-cf-pop', /^([A-Z]{3})/, 'CloudFront'], ['x-served-by', /-([A-Z]{3})$/, 'Fastly']];
    for (const [name, re, via] of tries) { if (!h[name]) continue; const v = h[name].split(',').pop().trim(), m = re.exec(v), w = m && WHERE[m[1].toUpperCase()]; if (w) return Object.assign({}, w, { via }); }
    return null;
  }

  const took = s => (s < 0.9995 ? Math.max(1, Math.floor(s * 1000 + 0.5)) + 'ms' : Math.floor(s * 10 + 0.5) / 10 + 's');
  function globeDone(status, seconds, { color = true } = {}) {
    const ok = status >= 200 && status < 400, mark = ok ? '✔' : '✘', text = status + (STATUS[status] ? ' ' + STATUS[status] : '') + ' in ' + took(seconds);
    return color ? `\x1b[${ok ? 32 : 31}m${mark}\x1b[0m ${text}` : mark + ' ' + text;
  }

  // asks the site with the globe turning. Gives back { status, seconds, where }
  async function globeRun(url, { ui = process.stdout, size = 16 } = {}) { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { globe, globeWhere, globeDone, globeRun, main };

})();

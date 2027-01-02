// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Sunset terminal: the window's background warms through golden hour, turns to dusk, and cools at night, from your real sunrise and sunset.
// Set up:     eval "$(cli-kit sunset init)"      add this line to ~/.zshrc. The background then keeps in step, checked once a minute at the prompt
// See it:     cli-kit sunset                     today's times, then the last 24 hours played through in eight seconds, ending on the color for now
//             cli-kit sunset --at 40.75,-74      say where you are, once. Without it the place comes from your time zone, on this machine only
//             cli-kit sunset off                 back to your own background
// The pieces, as plain functions:
//   sunTimes(year, month, day, lat, lon)         { rise, set } in minutes after midnight, UTC
//   sunsetTint(minute, rise, set, base)          { name, rgb } for a minute of the day: the phase, and the background to use over your own
//   sunsetStrip(rise, set, base, width)          the whole day as a strip of colored cells
//   sunsetPlay(now, rise, set, steps)            the minutes to show when the last 24 hours are played through
(function () {
  'use strict';
  const fs = undefined, os = undefined, path = require('path');
  const RAD = Math.PI / 180;
  // the tints over a dark background, and over a light one
  const DARK = { night: [8, 14, 36], dawn: [76, 42, 52], gold: [92, 50, 12], dusk: [66, 28, 76] }, LIGHT = { night: [214, 222, 240], dawn: [255, 228, 225], gold: [255, 232, 196], dusk: [240, 214, 240] };
  const ZONES = 'America/New_York|40.7|-74;America/Detroit|42.3|-83;America/Toronto|43.7|-79.4;America/Chicago|41.9|-87.6;America/Denver|39.7|-105;America/Phoenix|33.4|-112.1;America/Los_Angeles|34.1|-118.2;America/Vancouver|49.3|-123.1;America/Anchorage|61.2|-149.9;Pacific/Honolulu|21.3|-157.9;America/Mexico_City|19.4|-99.1;America/Bogota|4.7|-74.1;America/Lima|-12|-77;America/Santiago|-33.4|-70.7;America/Sao_Paulo|-23.5|-46.6;America/Argentina/Buenos_Aires|-34.6|-58.4;America/Halifax|44.6|-63.6;Europe/London|51.5|-0.1;Europe/Dublin|53.3|-6.3;Europe/Lisbon|38.7|-9.1;Europe/Madrid|40.4|-3.7;Europe/Paris|48.9|2.4;Europe/Brussels|50.8|4.4;Europe/Amsterdam|52.4|4.9;Europe/Berlin|52.5|13.4;Europe/Zurich|47.4|8.5;Europe/Rome|41.9|12.5;Europe/Vienna|48.2|16.4;Europe/Prague|50.1|14.4;Europe/Warsaw|52.2|21;Europe/Copenhagen|55.7|12.6;Europe/Stockholm|59.3|18.1;Europe/Oslo|59.9|10.8;Europe/Helsinki|60.2|24.9;Europe/Athens|38|23.7;Europe/Istanbul|41|29;Europe/Kyiv|50.5|30.5;Europe/Bucharest|44.4|26.1;Europe/Moscow|55.8|37.6;Africa/Cairo|30|31.2;Africa/Lagos|6.5|3.4;Africa/Nairobi|-1.3|36.8;Africa/Johannesburg|-26.2|28;Asia/Jerusalem|31.8|35.2;Asia/Dubai|25.2|55.3;Asia/Riyadh|24.7|46.7;Asia/Tehran|35.7|51.4;Asia/Karachi|24.9|67;Asia/Kolkata|22.6|88.4;Asia/Dhaka|23.8|90.4;Asia/Bangkok|13.8|100.5;Asia/Ho_Chi_Minh|10.8|106.7;Asia/Jakarta|-6.2|106.8;Asia/Singapore|1.4|103.8;Asia/Kuala_Lumpur|3.1|101.7;Asia/Manila|14.6|121;Asia/Hong_Kong|22.3|114.2;Asia/Shanghai|31.2|121.5;Asia/Taipei|25|121.6;Asia/Seoul|37.6|127;Asia/Tokyo|35.7|139.7;Australia/Perth|-32|115.9;Australia/Adelaide|-34.9|138.6;Australia/Brisbane|-27.5|153;Australia/Sydney|-33.9|151.2;Australia/Melbourne|-37.8|145;Pacific/Auckland|-36.8|174.8';
  const ZSH = `# cli-kit sunset: the window's background follows the sun, checked once a minute at the prompt
zmodload zsh/datetime
autoload -Uz add-zsh-hook
_cli_kit_sunset_ask() { [[ -t 0 && -t 1 ]] || return; local r=""; printf '\\e]11;?\\a' > /dev/tty; IFS= read -rs -t 0.15 -d $'\\a' r < /dev/tty 2>/dev/null; [[ $r == *rgb:* ]] && export CLI_KIT_SUNSET_BASE="\${r##*rgb:}" }
[[ -z $CLI_KIT_SUNSET_BASE ]] && _cli_kit_sunset_ask
_cli_kit_sunset_at=0
_cli_kit_sunset() { (( EPOCHSECONDS - _cli_kit_sunset_at < 60 )) && return; _cli_kit_sunset_at=$EPOCHSECONDS; command cli-kit sunset --apply > /dev/tty 2>/dev/null }
add-zsh-hook precmd _cli_kit_sunset
sunset-off() { add-zsh-hook -d precmd _cli_kit_sunset; printf '\\e]111\\a' > /dev/tty }
`;

  // sunrise and sunset for a date and a place, in minutes after midnight UTC (the NOAA formulas)
  function sunTimes(year, month, day, lat, lon) {
    const n = Math.floor((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000), g = 2 * Math.PI / 365 * n;
    const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const c = Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(dec)) - Math.tan(lat * RAD) * Math.tan(dec), ha = Math.acos(Math.max(-1, Math.min(1, c))) / RAD;
    return { rise: 720 - 4 * (lon + ha) - eq, set: 720 - 4 * (lon - ha) - eq };
  }

  const mix = (a, b, k) => [0, 1, 2].map(i => Math.floor(a[i] + (b[i] - a[i]) * k + 0.5));
  // the phase and the background for a minute of the day, given the day's sunrise and sunset in the same clock
  function sunsetTint(minute, rise, set, base = [30, 30, 30]) {
    const T = (base[0] * 299 + base[1] * 587 + base[2] * 114) / 1000 > 128 ? LIGHT : DARK, m = ((minute % 1440) + 1440) % 1440;
    const keys = [[rise - 40, T.night, 1], [rise, T.dawn, 1], [rise + 30, T.dawn, 0], [set - 60, T.gold, 0], [set - 15, T.gold, 1], [set + 15, T.dusk, 1], [set + 50, T.night, 1]];
    let color = T.night, k = 1;
    for (let i = 0; i < keys.length - 1; i++) if (m >= keys[i][0] && m < keys[i + 1][0]) { const p = (m - keys[i][0]) / (keys[i + 1][0] - keys[i][0]); color = [0, 1, 2].map(j => keys[i][1][j] + (keys[i + 1][1][j] - keys[i][1][j]) * p); k = keys[i][2] + (keys[i + 1][2] - keys[i][2]) * p; }
    const name = m < rise - 40 ? 'night' : m < rise + 30 ? 'sunrise' : m < set - 60 ? 'day' : m < set ? 'golden hour' : m < set + 50 ? 'dusk' : 'night';
    return { name, rgb: mix(base, color, 0.85 * k) };
  }
  function sunsetStrip(rise, set, base = [30, 30, 30], width = 40) {
    let s = ''; for (let i = 0; i < width; i++) { const [r, g, b] = sunsetTint((i + 0.5) * 1440 / width, rise, set, base).rgb; s += `\x1b[48;2;${r};${g};${b}m `; }
    return s + '\x1b[0m';
  }
  // the minutes to show when the last 24 hours are played through in this many steps: it lingers around sunrise, and longer around sunset
  function sunsetPlay(now, rise, set, steps = 160) {
    const start = now - 1440, w = [], near = (m, a, b) => { const d = (((m - a) % 1440) + 1440) % 1440; return d < b - a; }; let total = 0;
    for (let k = 0; k < 1440; k++) { const m = start + k + 0.5, v = near(m, set - 75, set + 55) ? 9 : near(m, rise - 45, rise + 35) ? 5 : 1; w.push(v); total += v; }
    const out = []; let k = 0, done = 0;
    for (let i = 0; i <= steps; i++) { const want = total * i / steps; while (k < 1440 && done + w[k] <= want) { done += w[k]; k++; } out.push(k >= 1440 ? now : start + k + (want - done) / w[k]); }
    return out;
  }
  const clock = minute => { const m = ((Math.floor(minute + 0.5) % 1440) + 1440) % 1440, h = Math.floor(m / 60); return (h % 12 || 12) + ':' + String(m % 60).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
  const hex = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');

  const file = () => { throw Error('Unavailable in Eve'); };
  // where you are: what you said with --at, else the city of your time zone, else a guess from the clock
  function place() { throw Error('Unavailable in Eve'); }
  // the background you started with, as the shell hook noted it: "1e1e/1e1e/1e1e"
  function baseColor() { const m = /^([0-9a-f]{2,4})\/([0-9a-f]{2,4})\/([0-9a-f]{2,4})/i.exec(process.env.CLI_KIT_SUNSET_BASE || ''); return m ? [1, 2, 3].map(i => parseInt(m[i].slice(0, 2), 16)) : [30, 30, 30]; }
  // today's sunrise and sunset on your own clock, and the minute it is now
  function today(now = new Date()) {
    const p = place(), off = -now.getTimezoneOffset(), t = sunTimes(now.getFullYear(), now.getMonth() + 1, now.getDate(), p.lat, p.lon);
    return { rise: t.rise + off, set: t.set + off, minute: now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60, place: p };
  }

  // asks the terminal for its own background, after putting it back, so a tint from an earlier run is not taken for yours
  function askBase() { throw Error('Unavailable in Eve'); }
  function sleep(ms) { throw Error('Unavailable in Eve'); }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { sunTimes, sunsetTint, sunsetStrip, sunsetPlay, main };

})();

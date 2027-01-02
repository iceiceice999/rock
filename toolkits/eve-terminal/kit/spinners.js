// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Thirty-four spinners for agents, one per state. The frames live in spinners.json.
// Watch them:  node spinners.js
// Watch one:   node spinners.js searching
// Use one:     const { spin } = require('./spinners.js'); const stop = spin('searching', 'the docs'); stop('Found it');
const spinners = require('./spinners.json');
const out = process.stdout, dim = s => `\x1b[2m${s}\x1b[22m`;

// a spinner by name, or one of your own: { verb, interval, frames }
const one = name => (name && typeof name === 'object' && Array.isArray(name.frames) && name.frames.length ? { verb: 'Loading', interval: 100, ...name } : spinners[name]);
// the frame a spinner shows after ms milliseconds
const frame = (name, ms) => { const { frames, interval } = one(name); return frames[Math.floor(ms / interval) % frames.length]; };

// starts a spinner and gives back a function that stops it
function spin(name, detail = '') { throw Error('Unavailable in Eve'); }

module.exports = { spinners, frame, spin };

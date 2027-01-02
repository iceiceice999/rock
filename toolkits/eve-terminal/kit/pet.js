// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// A small pet that lives on your prompt. It jumps when a command works, winces when one fails,
// blinks, yawns, falls asleep after five idle seconds, and gets bigger the more days in a row you show up.
// Turn it on:  eval "$(cli-kit pet --shell)"     (zsh puts it at the right end of the prompt, bash at the start)
// See it:      node pet.js
// Only text:   const { pet } = require('./pet.js'); pet({ mood: 'good', since: 0 }).face
//
// pet({ mood, since, idle, clock, days }) gives { face, tone }.
// mood = how the last command went: 'ok', 'good', or 'bad'. since = seconds since it finished. idle = seconds since you last typed.
// clock = the time in whole seconds, for the blink. days = days in a row. tone = '', 'good', 'bad', or 'asleep'.
(function () {
  function pet({ mood = 'ok', since = 99, idle = 0, clock = 0, days = 1 } = {}) {
    let eyes = 'o.o', left = '(', right = ')', tail = '', tone = '';
    if (since < 2 && mood === 'good') { eyes = '^o^'; left = '\\('; right = ')/'; tone = 'good'; }
    else if (since < 2 && mood === 'bad') { eyes = '>.<'; tone = 'bad'; }
    else if (idle >= 5) { eyes = '-.-'; tone = 'asleep'; tail = clock % 2 ? ' zZ' : ' zz'; }
    else if (idle === 4) eyes = '-o-';
    else if (clock % 4 === 3) eyes = '-.-';
    const pad = days >= 7 ? '  ' : days >= 3 ? ' ' : '';
    return { face: left + pad + eyes + pad + right + tail, tone };
  }

  // the lines for your shell. They are plain shell, so nothing else runs while you type.
  const SHELL = '';

  // days in a row, from the same file the shell lines keep
  function streak() { throw Error('Unavailable in Eve'); }

  function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  const api = { pet, PET_SHELL: SHELL, main };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api;  }
  if (typeof window !== 'undefined') window.pet = pet;
})();

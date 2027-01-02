// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// The mouse, for things you can grab in the terminal. lamp, unzip, and chrome are built on it.
//   touchParse(text)            { events, rest }: what the terminal sent, as events. rest is a piece still waiting for its other half
//                               an event is { t: 'down' | 'drag' | 'move' | 'up' | 'wheel', x, y } in characters from the top left, or { t: 'key', k }
//   touchStage({ rows })        a strip of the window to draw in: { cols, rows, draw(lines), on(fn), close(lines) }
(function () {
  'use strict';
  const ARROWS = { A: 'up', B: 'down', C: 'right', D: 'left', H: 'home', F: 'end' };
  function touchParse(text) {
    const events = []; let i = 0;
    while (i < text.length) {
      const s = text.slice(i);
      if (s[0] !== '\x1b') { const k = String.fromCodePoint(s.codePointAt(0)); events.push({ t: 'key', k: k === '\x03' ? 'int' : k === '\r' || k === '\n' ? 'enter' : k === ' ' ? 'space' : k }); i += k.length; continue; }
      let m = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])/.exec(s);
      if (m) { const b = +m[1], x = +m[2] - 1, y = +m[3] - 1; i += m[0].length;
        if (b & 64) events.push({ t: 'wheel', x, y, by: b & 1 ? 1 : -1 });
        else if (b & 32) events.push({ t: (b & 3) === 3 ? 'move' : 'drag', x, y });
        else events.push({ t: m[4] === 'M' ? 'down' : 'up', x, y });
        continue; }
      m = /^\x1b[[O]([A-Z])/.exec(s); if (m) { if (ARROWS[m[1]]) events.push({ t: 'key', k: ARROWS[m[1]] }); i += m[0].length; continue; }
      if (/^\x1b\[[<0-9;?]*$/.test(s) && s.length > 1) return { events, rest: s };
      m = /^\x1b\[[0-9;?]*[ -/]*[@-~]/.exec(s); if (m) { i += m[0].length; continue; }
      events.push({ t: 'key', k: 'esc' }); i += 1;
    }
    return { events, rest: '' };
  }

  const ON = '\x1b[?1000h\x1b[?1002h\x1b[?1003h\x1b[?1006h', OFF = '\x1b[?1006l\x1b[?1003l\x1b[?1002l\x1b[?1000l';
  // asks the terminal something and waits a moment for the answer that matches
  const ask = (out, input, q, re, ms = 250) => { throw Error('Unavailable in Eve'); };

  async function touchStage({ rows = 12, alt = false, out = process.stdout, input = process.stdin, colors = false } = {}) { throw Error('Unavailable in Eve'); }
  const touchOk = (what, cols = 38) => { throw Error('Unavailable in Eve'); };
  module.exports = { touchParse, touchStage, touchOk };
})();

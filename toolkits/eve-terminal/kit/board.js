// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// A departure board: tasks on a split-flap board like the ones in train stations. Letters flip through the alphabet until they land.
// Use it:    cli-kit board "npm test" "npm run lint" "npm run build"     runs them all at once, one row each
//            cli-kit board --show "npm test" "npm run lint"              prints what each one printed, too
//            ./deploy.sh | cli-kit board -     each line it prints, like "api: building", sets that row's status
//            cli-kit board                     a sample
// In code:   const b = require('./board.js').boardLive(); b.set('api', 'building'); b.set('api', 'done'); b.stop();
//
// A row is { name, status, time, tone }. tone colors the status: 'yellow', 'green', 'red', 1 for dim, or 0 for white.
// Left out, it follows the word: DONE, OK, PASSED, and READY are green, FAILED and ERROR are red, WAITING and QUEUED are dim, and anything else is yellow.
(function () {
  const ALPHA = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.:-/', N = ALPHA.length, RATE = 28, STAGGER = .035, STATW = 8, TIMEW = 5;
  const CODE = { 0: ['\x1b[1;97m', ''], 1: ['\x1b[38;5;245m', ''], yellow: ['\x1b[1;38;5;221m', ''], green: ['\x1b[1;38;5;114m', ''], red: ['\x1b[1;38;5;203m', ''], head: ['\x1b[38;5;179m', ''] }, TILE = ['\x1b[48;5;238m', '\x1b[48;5;240m'];
  // capitals, the way a board has them. Only a to z change, so every language's letters stay as they are
  const caps = s => String(s).replace(/[a-z]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 32));
  const fit = (s, w) => { const a = [...caps(s).replace(/[\x00-\x1f\x7f]/g, ' ')]; return a.slice(0, w).concat(Array(Math.max(0, w - a.length)).fill(' ')); };
  // one flap, a number of steps after it started turning from a to b
  const turn = (a, b, steps) => { if (a === b) return b; const ia = ALPHA.indexOf(a), ib = ALPHA.indexOf(b); if (ia < 0 || ib < 0) return steps > 0 ? b : a; return steps >= (ib - ia + N) % N ? b : ALPHA[(ia + steps) % N]; };
  // what a field shows t seconds after it started changing: each flap steps through the alphabet until it lands, and they start left to right
  function boardFlap(from, to, t, width) { const a = fit(from, width), b = fit(to, width); return a.map((ch, i) => turn(ch, b[i], Math.floor(Math.max(0, t - i * STAGGER) * RATE + 1e-9))).join(''); }
  // how long the longest change can take, in seconds
  const boardSettle = width => (width - 1) * STAGGER + (N - 1) / RATE;
  const WORDS = { DONE: 'green', OK: 'green', PASSED: 'green', READY: 'green', FAILED: 'red', ERROR: 'red', WAITING: 1, QUEUED: 1, '': 1 };
  const toneOf = status => { const w = caps(status).trim(); return w in WORDS ? WORDS[w] : 'yellow'; };
  // 64 is 1:04
  const clock = s => { s = Math.max(0, Math.floor(s)); return Math.min(99, Math.floor(s / 60)) + ':' + String(s % 60).padStart(2, '0'); };

  // the board as rows of [text, tone, tile]: tile is 0 or 1 for the two shades of flap, and left out where there is no flap
  function pieces({ rows = [], width = 41 } = {}) {
    const W = Math.max(24, Math.floor(width)), NAMEW = W - 2 - STATW - 2 - TIMEW, out = [];
    out.push([['TASK'.padEnd(NAMEW) + '  ' + 'STATUS'.padEnd(STATW) + '  ' + 'TIME', 'head']]);
    rows.forEach((row, r) => {
      const line = [], tone = row.tone === undefined || row.tone === null ? toneOf(row.status) : row.tone; let c = 0;
      const field = (text, w, t) => { fit(text === undefined || text === null ? '' : text, w).forEach(ch => { line.push([ch, t, (r + c) % 2]); c++; }); };
      field(row.name, NAMEW, 0); line.push(['  ', 0]); c += 2; field(row.status, STATW, tone); line.push(['  ', 0]); c += 2; field(row.time, TIMEW, 0);
      out.push(line);
    });
    return out;
  }
  const paint = (rows, color) => rows.map(row => (color ? row.map(([s, tone, tile]) => (tile === undefined ? (CODE[tone][0] ? CODE[tone][0] + s + '\x1b[0m' : s) : TILE[tile] + CODE[tone][0] + s + '\x1b[0m')).join('') : row.map(p => p[0]).join('').replace(/ +$/, '')));
  // the board as lines of text
  function board({ rows = [], width = 41, color = true } = {}) { return paint(pieces({ rows, width }), color); }

  // the sample: four tasks, each waiting, then running, then done, with its own clock
  const DEMO = [['fix checkout bug', 0, 3.4], ['write tests', 1.2, 5.6], ['update docs', 2.4, 4.6], ['review pull request', 3.6, 6.4]], DEMO_END = 6.4;
  function boardDemo(t, width = 41) {
    const NAMEW = Math.max(24, Math.floor(width)) - 2 - STATW - 2 - TIMEW;
    return {
      width, rows: DEMO.map(([name, from, to], r) => {
        const start = r * .12, state = t >= to ? 'DONE' : t >= from ? 'RUNNING' : 'WAITING', was = t >= to ? 'RUNNING' : t >= from && from > 0 ? 'WAITING' : '', since = t >= to ? to : t >= from && from > 0 ? from : start;
        const time = t >= from ? clock(Math.min(t, to) - from) : '';
        return { name: boardFlap('', name, t - start, NAMEW), status: boardFlap(was, state, t - since, STATW), time: t >= from ? boardFlap('', time, t - Math.max(from, start), TIMEW) : '', tone: toneOf(state) };
      }),
    };
  }

  // a live board: set(name, status) adds a row or flips it to its new status, stop() ends it
  function boardLive({ out = process.stderr, width } = {}) { throw Error('Unavailable in Eve'); }

  // runs every command at once, one row each: gives back { code, results }, where a result is { cmd, code, seconds, output }
  function boardRun(cmds, { out = process.stderr, show = process.stdout, always = false, width } = {}) { throw Error('Unavailable in Eve'); }

  // a line like "api: building" or "api<tab>building" is a row and its status
  const boardLine = line => { const m = /^\s*(.*?)\s*(?:\t|: )\s*(.*?)\s*$/.exec(line); return m && m[1] ? [m[1], m[2]] : null; };

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  if (typeof window !== 'undefined') { window.boardPieces = pieces; window.boardFlap = boardFlap; window.boardSettle = boardSettle; window.boardDemo = boardDemo; window.BOARD_END = DEMO_END; }
  if (typeof module !== 'undefined' && module && module.exports) { module.exports = { board, boardPieces: pieces, boardFlap, boardSettle, boardDemo, boardLive, boardRun, boardLine, main };  }
})();

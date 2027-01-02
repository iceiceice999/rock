// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// An agent receipt: what a run took, printed as a paper receipt. Time, tool calls, files, tests, and what the tokens cost.
// Use it:    cli-kit receipt                                  prints a sample
//            cli-kit receipt '{"title":"Fix the checkout bug","seconds":134,"cost":0.42}'
//            cat run.json | cli-kit receipt -                 the same, from a pipe
//            Control-C while it prints cuts the paper there
// In code:   const { receipt } = require('./receipt.js'); console.log(receipt({ title, model, seconds, cost }).join('\n'))
//
// Every field is optional, and a row is left off when its number is missing:
// title, model, date, seconds, turns, tools, files, added, removed, tests: [passed, total], tokensIn, tokensOut, costIn, costOut, cost, items: [[label, value]]
(function () {
  const W = 32, IN = W - 4, BARS = '▌│█║▌║ █▐│║▌█║';
  const len = s => [...s].length, cut = (s, w) => (len(s) <= w ? s : [...s].slice(0, w - 1).join('') + '…');
  const took = s => { s = Math.max(0, Math.floor(s)); return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's' : Math.floor(s / 3600) + 'h ' + String(Math.floor(s % 3600 / 60)).padStart(2, '0') + 'm'; };
  // 84210 is 84,210
  const count = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  // 0.42 is $0.42
  const money = n => '$' + (Math.floor(Number(n) * 100 + .5) / 100).toFixed(2);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Dec 26, 2026  3:14 PM
  const stamp = d => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}  ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
  // a barcode that is always the same for the same words
  const barcode = (seed, w) => { let h = 2166136261; for (const ch of String(seed)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; let out = ''; for (let i = 0; i < w; i++) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; out += BARS[(h >>> 16) % BARS.length]; } return out; };

  // the receipt as rows of [text, tone]: 'paper' is dark on white, 'bold' is the same in bold, 0 is the torn edge under it
  function pieces(run = {}) {
    const rows = [], has = v => v !== undefined && v !== null && v !== '';
    const mid = (s, tone = 'paper') => { s = cut(String(s), IN); const left = Math.floor((W - len(s)) / 2); rows.push([[' '.repeat(left) + s + ' '.repeat(W - left - len(s)), tone]]); };
    const blank = () => rows.push([[' '.repeat(W), 'paper']]), rule = () => rows.push([['  ' + '-'.repeat(IN) + '  ', 'paper']]);
    const left = s => rows.push([['  ' + cut(String(s), IN).padEnd(IN) + '  ', 'paper']]);
    const pair = (label, value, tone = 'paper') => { value = cut(String(value), IN - 2); label = cut(String(label), IN - len(value) - 1); rows.push([['  ' + label + ' '.repeat(IN - len(label) - len(value)) + value + '  ', tone]]); };
    blank(); mid('AGENT RECEIPT', 'bold'); mid(has(run.date) ? run.date : stamp(new Date())); blank();
    if (has(run.title)) left(run.title);
    if (has(run.model)) left(run.model);
    const work = [];
    if (has(run.seconds)) work.push(['Time', took(run.seconds)]);
    if (has(run.turns)) work.push(['Turns', count(run.turns)]);
    if (has(run.tools)) work.push(['Tool calls', count(run.tools)]);
    if (has(run.files)) work.push(['Files changed', count(run.files)]);
    if (has(run.added)) work.push(['Lines added', count(run.added)]);
    if (has(run.removed)) work.push(['Lines removed', count(run.removed)]);
    if (Array.isArray(run.tests) && run.tests.length === 2) work.push(['Tests passed', `${count(run.tests[0])} of ${count(run.tests[1])}`]);
    for (const item of run.items || []) work.push([item[0], item[1]]);
    if (work.length) { rule(); work.forEach(([a, b]) => pair(a, b)); }
    // a token row has its count, and its price beside it when you give one
    const priced = (n, price) => count(n) + (has(price) ? money(price).padStart(9) : '');
    if (has(run.tokensIn) || has(run.tokensOut)) { rule(); if (has(run.tokensIn)) pair('Tokens in', priced(run.tokensIn, run.costIn)); if (has(run.tokensOut)) pair('Tokens out', priced(run.tokensOut, run.costOut)); }
    // the total is the cost you give, or the two token prices added up
    const total = has(run.cost) ? Number(run.cost) : has(run.costIn) || has(run.costOut) ? Number(run.costIn || 0) + Number(run.costOut || 0) : null;
    if (total !== null) { rule(); pair('TOTAL', money(total), 'bold'); }
    blank(); mid(barcode((run.title || '') + (run.date || '') + (run.cost || ''), IN - 4)); blank();
    rows.push([['◥◤'.repeat(W / 2), 0]]);
    return rows;
  }

  const CODE = { paper: ['\x1b[7m', '\x1b[27m'], bold: ['\x1b[1;7m', '\x1b[22;27m'] };
  const paint = (rows, color) => rows.map(row => row.map(([s, tone]) => (!color || !tone ? s : CODE[tone][0] + s + CODE[tone][1])).join(''));
  // the receipt as lines of text, ready to print. Without color the paper is left out and the lines end where the words do.
  function receipt(run = {}) { const color = run.color !== false; return paint(pieces(run), color).map(l => (color ? l : l.replace(/\s+$/, ''))); }

  const SAMPLE = { title: 'Fix the checkout bug', model: 'Fable 5.2', seconds: 134, tools: 31, files: 3, added: 48, removed: 12, tests: [12, 12], tokensIn: 84210, tokensOut: 6932, costIn: 0.25, costOut: 0.17 };
  // how long the printer waits before each line, in milliseconds
  const FEED = 110;

  function read() { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  const root = typeof window !== 'undefined' ? window : {};
  root.receiptPieces = pieces; root.RECEIPT_SAMPLE = SAMPLE; root.RECEIPT_FEED = FEED;
  if (typeof module !== 'undefined') {
    module.exports = { receipt, receiptPieces: pieces, RECEIPT_SAMPLE: SAMPLE, main };

  }
})();

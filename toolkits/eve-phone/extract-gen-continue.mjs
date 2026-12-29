// 抜き出しの学習・検証・試験の束を作る。文章ごとに束を分ける。hold の種類（知らない項目）は、試験だけに使う。
// 使い方: node --experimental-strip-types extract-gen.mjs --bank=extract-bank.jsonl --out=<Gitの外> --train=6000
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { extractAnswer, extractPrompt, extractText } from '../../lib/eve-extract.ts';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const hash = t => createHash('sha256').update(t).digest('hex');
const keyFor = text => extractText(text).normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
const hand = JSON.parse(fs.readFileSync(new URL('./extract-hand.json', import.meta.url), 'utf8'));
const reserved = new Set(hand.map(row => keyFor(row[3])));
const unique = new Map();
for (const line of fs.readFileSync(arg.bank, 'utf8').split('\n').filter(Boolean)) {
  const row = JSON.parse(line), key = keyFor(row.text);
  if (!reserved.has(key) && (!unique.has(key) || row.hold)) unique.set(key, row);
}
const all = [...unique.values()].sort((a, b) => hash(a.text).localeCompare(hash(b.text)));
let state = 7;
const rand = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = list => list[Math.floor(rand() * list.length)], some = (list, n) => { const rest = [...list]; return [...Array(Math.min(n, rest.length))].map(() => rest.splice(Math.floor(rand() * rest.length), 1)[0]); };
const known = all.filter(row => !row.hold), cut = { test: Math.round(known.length * 0.15), valid: Math.round(known.length * 0.12) };
const parts = { test: [...known.slice(0, cut.test), ...all.filter(row => row.hold)], valid: known.slice(cut.test, cut.test + cut.valid), train: known.slice(cut.test + cut.valid) };
if (parts.train.length < 40 || parts.valid.length < 5) throw Error('文章が足りません。');
for (const kind of ['transport', 'lost', 'jobs']) {
  if (!parts.test.some(row => row.hold && row.kind === kind)) throw Error(`未知種類の試験がありません: ${kind}`);
}
for (const row of [...parts.valid, ...parts.test]) reserved.add(keyFor(row.text));
const cells = {};
const columnKey = (row, i) => [row.lang, row.kind, row.fields[i]].join(':');
for (const row of parts.train) row.rows.forEach(values => values.forEach((part, i) => { if (part) (cells[columnKey(row, i)] ??= new Set()).add(part); }));
/** 同じ文章の言葉だけを、同じ種類のほかの文章の言葉に替える。印に置き換えてから入れ、入れた言葉が次の置き換えに当たらないようにする。 */
function swap(row) {
  const flat = row.rows.flatMap((values, r) => values.map((part, i) => ({ part, r, i }))).filter(c => c.part).sort((a, b) => b.part.length - a.part.length);
  if (flat.length > 200 || new Set(flat.map(c => c.part)).size !== flat.length) return null; // 同じ言葉が 2 か所にある時は、替えない。
  let text = row.text; const rows = row.rows.map(values => [...values]), used = new Set(flat.map(c => c.part));
  flat.forEach((c, at) => { text = text.replaceAll(c.part, () => String.fromCharCode(0xE100 + at)); });
  for (const [at, c] of flat.entries()) {
    const options = rand() < 0.7 ? [...(cells[columnKey(row, c.i)] ?? [])].filter(part => !used.has(part) && !row.text.includes(part)) : [], next = options.length ? pick(options) : c.part;
    if (!text.includes(String.fromCharCode(0xE100 + at))) return null;
    used.add(next); rows[c.r][c.i] = next; text = text.replaceAll(String.fromCharCode(0xE100 + at), () => next);
  }
  return { ...row, text, rows };
}
/** 頼む項目を減らす・並べ替える。「言われた項目だけを、言われた順に」を覚えさせる。 */
function reshape(row) {
  if (rand() < 0.5) return row;
  const order = some(row.fields.map((_, i) => i), 1 + Math.floor(rand() * row.fields.length));
  const rows = row.rows.map(values => order.map(i => values[i]));
  return rows.every(r => r.some(Boolean)) && new Set(rows.map(r => JSON.stringify(r))).size === rows.length
    ? { ...row, fields: order.map(i => row.fields[i]), rows } : row;
}
/** 表や箇条書き。学習だけに混ぜる。 */
const DRAW = [(f, v) => '- ' + v.filter(Boolean).join(', '), (f, v) => v.map(x => x || '-').join(' | '), (f, v) => f.map((name, i) => v[i] ? `${name}: ${v[i]}` : '').filter(Boolean).join(' / '), (f, v) => v.filter(Boolean).join(' — '), (f, v) => v.filter(Boolean).join('\t')];
function listed() {
  const like = pick(parts.train), column = i => [...(cells[columnKey(like, i)] ?? [])], n = Math.min(pick([1, 2, 3, 4, 5, 6, 8]), column(0).length);
  if (!n) return null;
  const first = some(column(0), n), rows = first.map(value => [value, ...like.fields.slice(1).map((_, i) => rand() < 0.15 || !column(i + 1).length ? '' : pick(column(i + 1)))]), draw = pick(rows.flat().every(Boolean) ? DRAW : DRAW.slice(1, 3)); // 空の欄がある時は、どの欄が空かが分かる形だけにする。
  return { ...like, rows, text: (draw === DRAW[1] && rand() < 0.7 ? like.fields.join(' | ') + '\n' : '') + rows.map(values => draw(like.fields, values)).join('\n') };
}
fs.mkdirSync(arg.out, { recursive: true });
const size = { train: Number(arg.train ?? 6000), valid: parts.valid.length, test: parts.test.length };
for (const split of ['train', 'valid', 'test']) {
  const rows = [], seen = new Set();
  // 検証と試験は、先生が書いた文章をそのまま 1 回ずつ使う。数を水増ししない。
  for (let guard = 0; rows.length < size[split] && guard < size[split] * 30; guard++) {
    const row = parts[split][guard % parts[split].length], made = split !== 'train' ? row : rand() < 0.15 ? listed() : guard < parts.train.length ? row : swap(row);
    if (!made) continue;
    const item = split === 'train' ? reshape(made) : made, text = extractText(item.text), key = item.fields.join() + text;
    if (seen.has(key) || (split === 'train' && reserved.has(keyFor(text))) || item.rows.some(values => values.some(part => !text.includes(extractText(part))))) continue;
    seen.add(key); rows.push({ lang: item.lang, kind: item.kind, hold: item.hold, find: item.find, fields: item.fields, request: text, prompt: extractPrompt(item, text), answer: extractAnswer(item.rows) });
  }
  const body = rows.map(r => JSON.stringify(r)).join('\n') + '\n';
  fs.writeFileSync(`${arg.out}/${split}.jsonl`, body);
  console.log(split, rows.length, '件 / 文章', parts[split].length, '本', '知らない種類', rows.filter(r => r.hold).length, hash(body));
}

// 抜き出しの採点。行ごとに、全部の項目が合って「1 行正解」。抜けも余りも無い時だけ「全部合った」。文章に無い言葉は、合いにしない。
// 使い方: node --experimental-strip-types extract-eval.mjs --port=8099 --data=extract-hand.json --out=result.json [--examples=1]
import fs from 'node:fs';
import { extractGrammar, extractPrompt, readExtract } from '../../lib/eve-extract.ts';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const raw = fs.readFileSync(arg.data, 'utf8');
const rows = arg.data.endsWith('.jsonl') ? raw.split('\n').filter(Boolean).map(l => JSON.parse(l)).map(r => ({ lang: r.hold ? 'new' : r.lang, ask: r, text: r.request, want: JSON.parse(r.answer) }))
  : JSON.parse(raw).map(([lang, find, fields, text, want]) => ({ lang, ask: { find, fields }, text, want }));
// 学習していない土台には、出力の例を 2 つ見せる。例を見せるだけで足りるなら、学習は要らない。
const SHOTS = [[{ find: 'pets at the hotel', fields: ['pet', 'owner', 'leaves'] }, 'Biscuit (owner: Dana) goes home on Tuesday, sorry, Wednesday. We also have a parrot, no owner written down. The cat Momo was cancelled.', '[["Biscuit","Dana","Wednesday"],["parrot","",""]]'], [{ find: '考试', fields: ['科目', '教室'] }, '今天没有考试，大家可以早点回家。', '[]']];
const prompt = row => { const p = extractPrompt(row.ask, row.text), at = p.indexOf('<|im_start|>user'); return arg.examples ? p.slice(0, at) + SHOTS.map(([ask, text, answer]) => extractPrompt(ask, text).slice(at) + answer + '<|im_end|>\n').join('') + p.slice(at) : p; };
const plain = t => t.normalize('NFKC').toLowerCase().replace(/[\s.,。、，"'「」]/gu, '');
const pairs = t => { const c = [...t]; return new Set(c.length < 2 ? c : c.slice(1).map((x, i) => c[i] + x)); };
// 「the 11th」と「11th」は同じ。長い言い回しは、6 割以上重なれば同じ。
const near = (a, b) => { a = plain(a); b = plain(b); if (!a !== !b) return false; if (a === b || a.includes(b) && b.length * 2 >= a.length || b.includes(a) && a.length * 2 >= b.length) return true; const x = pairs(a), y = pairs(b); return Math.min(a.length, b.length) > 5 && 2 * [...x].filter(p => y.has(p)).length / (x.size + y.size) >= 0.6; };
const sum = {}, wrong = [], times = [];
for (const row of rows) {
  const start = performance.now();
  const res = await fetch(`http://127.0.0.1:${Number(arg.port)}/completion`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: prompt(row), grammar: extractGrammar(row.ask), temperature: 0, n_predict: 800, cache_prompt: false }) });
  if (!res.ok) throw Error('モデルの応答 ' + res.status);
  const body = await res.json(); times.push(performance.now() - start);
  const s = (sum[row.lang] ??= { n: 0, readable: 0, all: 0, items: 0, itemsOk: 0, extra: 0, missing: 0 }); s.n++; s.items += row.want.length;
  let found; try { const read = readExtract(row.ask, row.text, body.content); found = read.rows.map(r => r.values); s.missing += read.missing; s.readable++; } catch { wrong.push({ text: row.text, fields: row.ask.fields, want: row.want, answer: body.content }); continue; }
  const rest = [...found]; let ok = 0;
  for (const want of row.want) { const i = rest.findIndex(values => values.every((part, at) => near(part, want[at]))); if (i >= 0) { rest.splice(i, 1); ok++; } }
  s.itemsOk += ok; s.extra += rest.length;
  if (ok === row.want.length && !rest.length) s.all++; else wrong.push({ text: row.text, fields: row.ask.fields, want: row.want, got: found });
}
times.sort((a, b) => a - b);
if (arg.out) fs.writeFileSync(arg.out, JSON.stringify({ data: arg.data, sum, medianMs: Math.round(times[times.length >> 1]), wrong }, null, 1));
console.log(JSON.stringify(sum), 'median', Math.round(times[times.length >> 1]), 'ms');

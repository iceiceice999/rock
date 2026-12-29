// 抜き出しの採点。担当と期限は、どちらかがもう一方を含めば合い、やる事は 6 割以上重なれば合い。全部の行が合って、余りも抜けも無い時だけ「全部合った」。
// 使い方: node --experimental-strip-types extract-eval.mjs --port=8099 --data=extract-hand.json --out=result.json [--examples=1]
import fs from 'node:fs';
import { extractGrammar, extractPrompt, readExtract } from '../../lib/eve-extract.ts';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const raw = fs.readFileSync(arg.data, 'utf8');
const rows = arg.data.endsWith('.jsonl') ? raw.split('\n').filter(Boolean).map(l => JSON.parse(l)).map(r => ({ lang: r.lang, memo: r.request, items: JSON.parse(r.answer) }))
  : JSON.parse(raw).map(([lang, memo, items]) => ({ lang, memo, items: items.map(([task, who, due]) => ({ task, who, due })) }));
// 学習していない土台には、出力の例を2つ見せる。例を見せるだけで足りるなら、学習は要らない。
const SHOTS = [['Notes: Leo will wash the van by Saturday. The tyres were already changed. Someone should call the printer.', '[{"task":"wash the van","who":"Leo","due":"Saturday"},{"task":"call the printer","who":"","due":""}]'], ['昨天开会很顺利，海报已经贴好了。大家辛苦了。', '[]']];
const withExamples = memo => { const p = extractPrompt(memo), at = p.indexOf('<|im_start|>user'); return p.slice(0, at) + SHOTS.map(([m, a]) => extractPrompt(m).slice(at) + a + '<|im_end|>\n').join('') + p.slice(at); };
const plain = t => t.normalize('NFKC').toLowerCase().replace(/[\s.,。、，"'「」]/gu, '');
const close = (a, b) => !a === !b && (a.includes(b) || b.includes(a)); // 「the 11th」と「11th」は同じ
const pairs = t => { const c = [...plain(t)]; return new Set(c.length < 2 ? c : c.slice(1).map((x, i) => c[i] + x)); };
const near = (a, b) => { const x = pairs(a), y = pairs(b); return 2 * [...x].filter(p => y.has(p)).length / Math.max(1, x.size + y.size) >= 0.6; };
const sum = {}, wrong = [], times = [];
for (const row of rows) {
  const start = performance.now();
  const res = await fetch(`http://127.0.0.1:${Number(arg.port)}/completion`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: arg.examples ? withExamples(row.memo) : extractPrompt(row.memo), grammar: extractGrammar(), temperature: 0, n_predict: 700, cache_prompt: false }) });
  if (!res.ok) throw Error('モデルの応答 ' + res.status);
  const body = await res.json(); times.push(performance.now() - start);
  const s = (sum[row.lang] ??= { n: 0, readable: 0, all: 0, items: 0, itemsOk: 0, extra: 0 }); s.n++; s.items += row.items.length;
  let found; try { found = readExtract(row.memo, body.content).items; s.readable++; } catch { wrong.push({ memo: row.memo, want: row.items, answer: body.content }); continue; }
  const rest = [...found]; let ok = 0;
  for (const item of row.items) { const i = rest.findIndex(f => close(plain(f.who), plain(item.who)) && close(plain(f.due), plain(item.due)) && near(f.task, item.task)); if (i >= 0) { rest.splice(i, 1); ok++; } }
  s.itemsOk += ok; s.extra += rest.length;
  if (ok === row.items.length && !rest.length) s.all++; else wrong.push({ memo: row.memo, want: row.items, got: found.map(({ task, who, due }) => ({ task, who, due })) });
}
times.sort((a, b) => a - b);
if (arg.out) fs.writeFileSync(arg.out, JSON.stringify({ data: arg.data, sum, medianMs: Math.round(times[times.length >> 1]), wrong }, null, 1));
console.log(JSON.stringify(sum), 'median', Math.round(times[times.length >> 1]), 'ms');

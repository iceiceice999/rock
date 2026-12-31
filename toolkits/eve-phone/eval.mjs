// 携帯と同じ指示文・同じ形で答えさせて、合格の線と比べる。
// 使い方: llama-server を 127.0.0.1 で動かした後に
// node --experimental-strip-types eval.mjs --port=8099 --data=hand.json --out=result.json
import fs from 'node:fs';
import { phoneGrammar, phonePrompt, readPhoneLabels } from '../../lib/eve-phone.ts';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const raw = fs.readFileSync(arg.data, 'utf8');
const rows = arg.data.endsWith('.jsonl')
  ? raw.split('\n').filter(Boolean).map(l => JSON.parse(l)).map(r => ({ lang: r.lang, request: r.request, labels: JSON.parse(r.answer) }))
  : JSON.parse(raw).map(([lang, request, works]) => ({ lang, request, works }));
const worksOf = labels => [...new Set(labels.filter(Array.isArray).flat())].sort().join('+');
const sum = {}, wrong = [], times = [];
for (const row of rows) {
  const start = performance.now();
  const res = await fetch(`http://127.0.0.1:${Number(arg.port)}/completion`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
    prompt: phonePrompt(row.request), grammar: phoneGrammar(row.request), temperature: 0, n_predict: 400, cache_prompt: false }) });
  if (!res.ok) throw Error('モデルの応答 ' + res.status);
  const body = await res.json(); times.push(performance.now() - start);
  const s = (sum[row.lang] ??= { n: 0, readable: 0, works: 0, lines: 0, linesOk: 0, tokens: 0 });
  s.n++; s.tokens += body.tokens_predicted ?? 0;
  let labels; try { labels = readPhoneLabels(row.request, body.content); s.readable++; } catch { wrong.push({ request: row.request, answer: body.content }); continue; }
  const want = row.labels ? worksOf(row.labels) : [...row.works].sort().join('+');
  if (worksOf(labels) === want) s.works++; else wrong.push({ request: row.request, want, got: worksOf(labels) });
  if (row.labels) row.labels.forEach((l, i) => { s.lines++; if (JSON.stringify([l].flat().sort()) === JSON.stringify([labels[i]].flat().sort())) s.linesOk++; });
}
times.sort((a, b) => a - b);
const result = { model: arg.name ?? '', data: arg.data, sum, medianMs: Math.round(times[Math.floor(times.length / 2)]), wrong };
if (arg.out) fs.writeFileSync(arg.out, JSON.stringify(result, null, 1));
console.log(JSON.stringify(sum), 'median', result.medianMs, 'ms'); for (const w of wrong.slice(0, 40)) console.log(' ', w.want, '->', w.got ?? w.answer?.slice(0, 80), '|', w.request.slice(0, 70));

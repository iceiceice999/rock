// 抜き出しのお手本。正解を先に決めて、無検閲の先生にメモを書かせる。先生に正解を隠して抜き出させ、一致したメモだけを残す。
// 使い方: node --experimental-strip-types extract-bank.mjs --port=8080 --out=<Gitの外>/extract-bank.jsonl --memos=240 --minutes=12 [--parallel=3]
// 終わり方: 0 = 使える。2 = 先生が書けない。3 = メモが足りない（--least。既定 60）。もう一度動かすと、続きから足す。
import fs from 'node:fs';
import { EXTRACT_SYSTEM, extractMemo } from '../../lib/eve-extract.ts';
import { DUES, NAMES } from './extract-words.mjs';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const url = `http://127.0.0.1:${Number(arg.port)}/v1/chat/completions`, out = arg.out, want = Number(arg.memos ?? 240), least = Number(arg.least ?? 60), minutes = Number(arg.minutes ?? 12);
const LANG = { en: 'English', zh: 'Simplified Chinese', ja: 'Japanese' };
const PLACES = ['a cafe', 'a school club', 'a small web shop', 'a clinic', 'a band', 'a farm', 'a museum', 'a family trip', 'a charity', 'a film shoot', 'a housing association', 'a software team', 'a wedding', 'a sports team', 'a library', 'a bakery', 'a local festival', 'a repair shop', 'a language class', 'a photo studio'];
const STYLES = ['meeting minutes in full sentences', 'a chat log with several people', 'an email to the team', 'short bullet notes', 'a voice memo written down, a little rambling', 'a notice with headings', 'a diary-like work log', 'a phone call summary'];
const EXTRA = ['one thing that is already finished', 'one idea that was cancelled', 'one date that is not a deadline', 'a small complaint', 'a remark about the weather', 'a number that has nothing to do with the tasks', 'a thank you to someone', 'a question nobody answered'];
let state = 20261229 + (fs.existsSync(out) ? fs.statSync(out).size : 0);
const rand = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = list => list[Math.floor(rand() * list.length)], some = (list, n) => { const rest = [...list]; return [...Array(n)].map(() => rest.splice(Math.floor(rand() * rest.length), 1)[0]); };
async function ask(messages, schema, temperature) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(180_000), body: JSON.stringify({
    messages, temperature, seed: Math.floor(rand() * 1e9), max_tokens: 1200, chat_template_kwargs: { enable_thinking: false }, response_format: { type: 'json_schema', json_schema: { name: 'a', schema } } }) });
  if (!res.ok) throw Error('モデルの応答 ' + res.status);
  const text = String((await res.json()).choices[0].message.content ?? ''), object = text.search(/[{[]/u), end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (object < 0 || end < object) throw Error('JSON ではない返事: ' + text.slice(0, 80));
  return JSON.parse(text.slice(object, end + 1));
}
const ITEMS = { type: 'object', required: ['items'], additionalProperties: false, properties: { items: { type: 'array', maxItems: 8, items: { type: 'object', required: ['task', 'who', 'due'], additionalProperties: false, properties: { task: { type: 'string' }, who: { type: 'string' }, due: { type: 'string' } } } } } };
const times = (text, part) => text.split(part).length - 1;
const plain = t => t.normalize('NFKC').toLowerCase().replace(/[\s.,。、，"'「」]/gu, '');
/** 先生の答えと正解が同じか。どれも、どちらかがもう一方を含めばよい（「by Friday」と「Friday」など）。残す正解は、先に決めた方。 */
const close = (a, b) => !a === !b && (a.includes(b) || b.includes(a));
const same = (found, truth) => found.length === truth.length && truth.every(t => found.some(f => close(plain(f.who), plain(t.who)) && close(plain(f.due), plain(t.due)) && (plain(f.task).includes(plain(t.task)) || plain(t.task).includes(plain(f.task)) && plain(f.task).length > 2)));
const missed = { 言葉が足りない: 0, 言葉がメモに無い: 0, 二回目と違う: 0 };
let kept = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).length : 0, tried = 0, failures = 0, worked = kept > 0, broken = false, shown = 0;
const began = Date.now(), late = () => Date.now() - began > minutes * 60_000;
async function one(turn) {
  tried++;
  try {
    const lang = ['en', 'zh', 'en', 'zh', 'ja'][turn % 5], place = pick(PLACES), n = pick([0, 1, 1, 2, 2, 2, 3, 3, 4, 5]);
    const tasks = n ? (await ask([{ role: 'user', content: `Write ${n + 2} different short task phrases in ${LANG[lang]} for ${place}. Each says only what to do${lang === 'ja' ? ', as a noun phrase such as 「見積書の送付」' : lang === 'zh' ? ', such as 订购纸杯' : ', starting with a plain verb, such as "order the paper cups"'}. No names, no dates, no full stop. 2 to 8 words. Do not use the example itself.` }],
      { type: 'object', required: ['s'], additionalProperties: false, properties: { s: { type: 'array', minItems: n + 2, maxItems: n + 2, items: { type: 'string' } } } }, 0.9)).s.map(t => t.trim().replace(/[.。]$/u, '')).filter((t, i, all) => t.length > 2 && t.length < 60 && !/["\\\n]/u.test(t) && all.indexOf(t) === i).slice(0, n) : [];
    if (tasks.length !== n) { missed.言葉が足りない++; return; }
    const who = some(NAMES[lang], n), due = some(DUES[lang], n);
    const truth = tasks.map((task, i) => ({ task, who: rand() < 0.2 ? '' : who[i], due: rand() < 0.25 ? '' : due[i] }));
    const memo = extractMemo((await ask([{ role: 'user', content: `Write one memo in ${LANG[lang]} for ${place}, in the style of ${pick(STYLES)}. 40 to 140 words.\n` +
      (n ? `It must give exactly these open tasks and no others. Use every quoted string exactly once, letter for letter:\n${truth.map(t => `- task "${t.task}"` + (t.who ? `, in charge "${t.who}"` : ', nobody is in charge yet (do not name anyone for it)') + (t.due ? `, deadline "${t.due}"` : ', no deadline is given')).join('\n')}\n` : 'It must contain no open task at all: only news and things already finished.\n') +
      `Also mention ${some(EXTRA, 2).join(' and ')}. Do not list the tasks a second time. Write it the way a real person would: no quotation marks around the strings, and when nobody is in charge or there is no deadline, simply leave it out.` }], { type: 'object', required: ['memo'], additionalProperties: false, properties: { memo: { type: 'string' } } }, 0.8)).memo);
    if (memo.length < 30 || memo.length > 1100 || truth.some(t => [t.task, t.who, t.due].some(part => part && (times(memo, part) < 1 || part === t.task && times(memo, part) > 1)))) { missed.言葉がメモに無い++; if (arg.debug) console.log('MISS', truth, memo); return; }
    const found = (await ask([{ role: 'system', content: EXTRACT_SYSTEM + ' Put the list in "items".' }, { role: 'user', content: memo }], ITEMS, 0)).items;
    failures = 0; worked = true;
    if (!same(found, truth)) { missed.二回目と違う++; if (arg.debug) console.log('DIFF', JSON.stringify(truth), JSON.stringify(found), memo); return; }
    truth.sort((a, b) => memo.indexOf(a.task) - memo.indexOf(b.task));
    fs.appendFileSync(out, JSON.stringify({ lang, memo, items: truth }) + '\n'); kept++;
  } catch (error) { failures++; if (failures < 4) console.log(String(error).slice(0, 140)); if (failures >= (worked ? 24 : 6)) broken = true; }
  finally { if (Date.now() - shown > 20_000) { shown = Date.now(); console.log(`抜き出しのお手本 ${kept} / ${want} 本（試した数 ${tried}） ${((Date.now() - began) / 60_000).toFixed(1)} 分`); } }
}
let turn = 0;
await Promise.all([...Array(Number(arg.parallel ?? 3))].map(async () => { while (kept < want && !late() && !broken) await one(turn++); }));
console.log(`抜き出しのお手本 ${kept} 本、試した数 ${tried}`, missed);
if (broken) process.exitCode = 2; else if (kept < least) process.exitCode = 3;

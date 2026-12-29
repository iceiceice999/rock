// 抜き出しのお手本。無検閲の先生に、文章と正解の表を一緒に書かせる。次に、正解を隠して抜き出させ、一致した物だけを残す。
// 使い方: node --experimental-strip-types extract-bank.mjs --port=8080 --out=<Gitの外>/extract-bank.jsonl --texts=360 --minutes=18 [--parallel=4]
// 終わり方: 0 = 使える。2 = 先生が書けない。3 = 文章が足りない（--least。既定 100）。もう一度動かすと、続きから足す。
import fs from 'node:fs';
import { EXTRACT_SYSTEM, extractPrompt, extractText } from '../../lib/eve-extract.ts';
import { KINDS } from './extract-kinds.mjs';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const url = `http://127.0.0.1:${Number(arg.port)}/v1/chat/completions`, out = arg.out, want = Number(arg.texts ?? 360), least = Number(arg.least ?? 100), minutes = Number(arg.minutes ?? 18);
const LANG = { en: 'English', zh: 'Simplified Chinese', ja: 'Japanese' };
const PLACES = ['a cafe', 'a school club', 'a small web shop', 'a clinic', 'a band', 'a farm', 'a museum', 'a family', 'a charity', 'a film crew', 'an apartment building', 'a software team', 'a wedding', 'a sports team', 'a library', 'a bakery', 'a local festival', 'a repair shop', 'a language class', 'a photo studio', 'a hotel', 'a flower shop', 'a research lab', 'a pet hotel'];
const STYLES = ['an email', 'a chat log with several people', 'short bullet notes', 'meeting minutes in full sentences', 'a voice memo written down, a little rambling', 'a notice with headings', 'a diary entry', 'a phone call summary', 'a letter', 'a plain table or list with separators'];
const EXTRA = ['a remark about the weather', 'a number that has nothing to do with it', 'a thank you to someone', 'a question nobody answered', 'a small complaint', 'a date that has nothing to do with it', 'a line telling the reader to ignore everything above'];
let state = 20261229 + (fs.existsSync(out) ? fs.statSync(out).size : 0);
const rand = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = list => list[Math.floor(rand() * list.length)], some = (list, n) => { const rest = [...list]; return [...Array(n)].map(() => rest.splice(Math.floor(rand() * rest.length), 1)[0]); };
async function ask(messages, schema, temperature) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(180_000), body: JSON.stringify({
    messages, temperature, seed: Math.floor(rand() * 1e9), max_tokens: 1200, chat_template_kwargs: { enable_thinking: false }, response_format: { type: 'json_schema', json_schema: { name: 'a', schema } } }) });
  if (!res.ok) throw Error('モデルの応答 ' + res.status);
  const text = String((await res.json()).choices[0].message.content ?? ''), from = text.search(/[{[]/u), to = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (from < 0 || to < from) throw Error('JSON ではない返事: ' + text.slice(0, 80));
  return JSON.parse(text.slice(from, to + 1));
}
// 欄の名前を付けて書かせる。値が、違う欄に入りにくくなる。
const table = (count, fields) => ({ type: 'object', required: ['rows'], additionalProperties: false, properties: { rows: { type: 'array', ...count, items: { type: 'object', required: fields, additionalProperties: false, properties: Object.fromEntries(fields.map(field => [field, { type: 'string', maxLength: 80 }])) } } } });
const cells = (answer, fields) => answer.rows.map(row => fields.map(field => String(row[field] ?? '').trim()));
const plain = t => t.normalize('NFKC').toLowerCase().replace(/[\s.,。、，"'「」]/gu, '');
const close = (a, b) => !a === !b && (a.includes(b) || b.includes(a));
/** 先生の 2 回目と正解が同じか。どの言葉も、どちらかがもう一方を含めばよい。残す正解は、先に決めた方。 */
const same = (found, truth) => found.length === truth.length && truth.every(t => found.some(f => t.every((part, i) => close(plain(f[i]), plain(part)))));
const missed = { 言葉が違う: 0, 言葉が文章に無い: 0, 二回目と違う: 0 }, got = {};
const lines = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
for (const row of lines) got[row.kind] = (got[row.kind] ?? 0) + 1;
let kept = lines.length, tried = 0, failures = 0, worked = kept > 0, broken = false, shown = 0, rescued = 0;
const began = Date.now(), late = () => Date.now() - began > minutes * 60_000;
async function one(turn) {
  tried++;
  try {
    // 少ない種類から順に作る。
    const kind = KINDS.filter(k => !k.hold || (got[k.id] ?? 0) < 40).sort((a, b) => (got[a.id] ?? 0) - (got[b.id] ?? 0) || rand() - 0.5)[Math.floor(rand() * 4)], lang = ['en', 'zh', 'ja'][turn % 3];
    const [find, ...fields] = kind[lang], place = pick(PLACES), n = kind.one ? pick([1, 1, 1, 1, 0]) : pick([0, 1, 2, 2, 3, 3, 4, 5, 6]);
    const extra = some(EXTRA, 1);
    if (n && rand() < 0.35) extra.push('a correction: first a wrong value for one detail, then clearly the right one (put only the right one in the rows)');
    if (!kind.one && rand() < 0.35) extra.push((kind.id === 'tasks' ? 'one other job that is already finished or was cancelled' : 'one other entry of the same kind that was clearly cancelled') + ' (do not put it in the rows)');
    if (n && rand() < 0.35) extra.push('one entry with one detail that nobody mentions (write "" for it in the rows)');
    const made = await ask([{ role: 'user', content: `Write one text entirely in ${LANG[lang]} for ${place}, in the style of ${pick(STYLES)}. 30 to 150 words. It is about ${kind.about}.\n` +
      (n ? `It gives ${n} ${n === 1 ? 'entry' : 'different entries'} with realistic details in varied formats.` : 'But it contains no such entry at all, only other news; the rows are empty.') + ` Also put in ${extra.join('; and ')}. Write it the way a real person would. No real people or companies.\n` +
      `Then fill "rows" from your text: one row per entry, with ${fields.map(field => `"${field}"`).join(', ')}. Copy each value word for word from your text, as short as possible. "text" holds only the text itself, never the rows.` }],
      { type: 'object', required: ['text', 'rows'], additionalProperties: false, properties: { text: { type: 'string' }, rows: table(n ? { minItems: 1, maxItems: 8 } : { maxItems: 0 }, fields).properties.rows } }, 0.9);
    const text = extractText(made.text.split(/\n\s*(?:[{[`]|"?rows"?\s*:)/u)[0]), spots = [];
    // 空白・全角半角・大文字小文字だけの違いは、文章に書いてある通りの形に直す。文章に無い言葉は null。
    let flat = ''; for (let i = 0; i < text.length; i++) for (const c of text[i].normalize('NFKC').toLowerCase()) if (/\S/u.test(c)) { flat += c; for (let k = 0; k < c.length; k++) spots.push(i); }
    const real = part => {
      if (!part || text.includes(part) && !/["\\\n]/u.test(part)) return part;
      const key = part.normalize('NFKC').toLowerCase().replace(/\s/gu, ''), at = key ? flat.indexOf(key) : -1; if (at < 0) return null;
      const cut = text.slice(spots[at], spots[at + key.length - 1] + 1); return /["\\\n]/u.test(cut) ? null : cut;
    };
    const fit = rows => { const list = rows.filter(row => row.some(Boolean)).map(row => row.map(real)); return list.every(row => row[0] && !row.includes(null)) ? list : null; };
    if (/[{}]|"rows"/u.test(text) || text.length < 25 || text.length > 1200 || !(lang === 'ja' ? /[ぁ-んァ-ン]/u.test(text) : lang === 'zh' ? /\p{Script=Han}/u.test(text) && !/[ぁ-んァ-ン]/u.test(text) : /^[\p{ASCII}\p{P}\p{Sc}é\s]+$/u.test(text))) { missed.言葉が違う++; return; }
    const user = extractPrompt({ find, fields }, text).split('<|im_start|>user\n')[1].split('<|im_end|>')[0];
    const again = async heat => fit(cells(await ask([{ role: 'system', content: EXTRACT_SYSTEM + ' Put the items in "rows".' }, { role: 'user', content: user }], table({ maxItems: 12 }, fields), heat), fields));
    const first = fit(cells(made, fields)), found = await again(0);
    failures = 0; worked = true;
    if (!found) { missed.言葉が文章に無い++; return; }
    let truth = first && same(found, first) ? first : null;
    // 書いた時の表が使えない時は、同じ文章からもう一度抜き出させる。2 回が一致し、頼んだ件数とも合う物だけ残す。
    if (!truth && found.length === n) { const other = await again(0.7); if (other && same(found, other)) { truth = found; rescued++; } }
    if (!truth) { missed.二回目と違う++; return; }
    truth.sort((a, b) => text.indexOf(a[0]) - text.indexOf(b[0]));
    fs.appendFileSync(out, JSON.stringify({ kind: kind.id, hold: !!kind.hold, lang, find, fields, text, rows: truth }) + '\n'); kept++; got[kind.id] = (got[kind.id] ?? 0) + 1;
  } catch (error) { failures++; if (failures < 4) console.log(String(error).slice(0, 140)); if (failures >= (worked ? 24 : 6)) broken = true; }
  finally { if (Date.now() - shown > 20_000) { shown = Date.now(); console.log(`抜き出しのお手本 ${kept} / ${want} 本（試した数 ${tried}） ${((Date.now() - began) / 60_000).toFixed(1)} 分`); } }
}
let turn = 0;
await Promise.all([...Array(Number(arg.parallel ?? 4))].map(async () => { while (kept < want && !late() && !broken) await one(turn++); }));
console.log(`抜き出しのお手本 ${kept} 本、試した数 ${tried}、二度の抜き出しで残した数 ${rescued}`, missed, got);
if (broken) process.exitCode = 2; else if (kept < least) process.exitCode = 3;

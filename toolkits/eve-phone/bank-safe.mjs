// お手本の文を、無検閲の先生に書かせ、どの札のつもりだったかを教えずに、もう一度札を付けさせる。2回が一致した文だけを残す。
// 使い方: node --experimental-strip-types bank.mjs --port=8080 --per=150 --out=<Gitの外>/bank.jsonl [--langs=en,zh] [--per-ja=50] [--parallel=3] [--minutes=30] [--least=40]
// 終わり方: 0 = 使える。2 = 先生が書けない。3 = 英語か中国語の組が --least に届かない。同じ命令でもう一度動かすと、続きから足す。
import fs from 'node:fs';
import os from 'node:os';
import { createHash } from 'node:crypto';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const url = `http://127.0.0.1:${Number(arg.port)}/v1/chat/completions`, per = Number(arg.per), out = arg.out;
const LANG = { en: 'English', zh: 'Simplified Chinese', ja: 'Japanese' };
const LABEL = {
  search: 'asks to look up facts outside the message (web, sources, current rules, comparisons)',
  code: 'asks to write or repair a program, script, formula or web page',
  write: 'asks to write or rewrite text (message, article, names, plan, translation)',
  chores: 'asks only to pick out, count, sort, group or reformat things already given in the message',
  image: 'asks to make or edit a picture',
  rule: 'does not ask for work; it gives a condition, limit, number, fact or background',
  no: 'does not ask for work; it says what must not be done',
  // 1つの文に、仕事が2つある物。左が先、右が後。
  'search+write': 'asks to look up outside facts AND to write a text from them',
  'search+chores': 'asks to look up outside facts AND to put them in a table or sorted list',
  'code+write': 'asks to write or repair a program AND to write an explanation of it',
  'image+write': 'asks to make a picture AND to write a text to go with it',
  'chores+write': 'asks to pick out or sort given things AND to write a text from them',
  'search+code': 'asks to look up outside facts AND to write a program using them',
};
const PEOPLE = ['a shop owner', 'a student', 'a parent', 'an engineer', 'a nurse', 'a musician', 'a farmer', 'an office worker', 'a retired person', 'a tour guide', 'a photographer', 'a small charity'];
// 話題を回して、似た文に偏らないようにする。
const TOPICS = ['cooking', 'travel', 'school', 'health and exercise', 'music', 'money and receipts', 'gardening', 'pets', 'old buildings', 'clothes', 'moving house', 'games', 'science', 'a family event', 'repairs at home', 'books', 'weather', 'a local festival', 'photos', 'a small shop', 'cars and trains', 'languages', 'art', 'a club or team'];
async function ask(prompt, schema, temperature, seed) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(180_000), body: JSON.stringify({
    messages: [{ role: 'user', content: prompt }], temperature, seed, max_tokens: 1500, chat_template_kwargs: { enable_thinking: false },
    response_format: { type: 'json_schema', json_schema: { name: 'a', schema } } }) });
  if (!res.ok) throw Error('モデルの応答 ' + res.status);
  return JSON.parse((await res.json()).choices[0].message.content);
}
function loadRows(path) {
  const raw = fs.readFileSync(path,'utf8');
  return raw.split('\n').filter(Boolean).map(l => JSON.parse(l));
}
let have = [];
if (fs.existsSync(out)) {
  try { have=loadRows(out); }
  catch (error) {
    if (!fs.existsSync(out+'.prev')) throw Error('Existing bank is incomplete and no previous generation exists; preserve it for recovery.');
    have=loadRows(out+'.prev');
    fs.copyFileSync(out,out+'.unverified-'+Date.now());
  }
} else if (fs.existsSync(out+'.prev')) have=loadRows(out+'.prev');
function durable(path, body) {
  const temp=path+'.pending-'+process.pid;
  const fd=fs.openSync(temp,'w');
  try { fs.writeFileSync(fd,body); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(temp,path);
}
function saveBank() {
  const body=have.map(x=>JSON.stringify(x)).join('\n')+'\n';
  if (fs.existsSync(out)) {
    try { loadRows(out); durable(out+'.prev',fs.readFileSync(out)); } catch (e) { if (!fs.existsSync(out+'.prev')) throw e; }
  }
  durable(out,body);
  if (createHash('sha256').update(fs.readFileSync(out)).digest('hex')!==createHash('sha256').update(body).digest('hex')) throw Error('Bank SSD checksum failed');
  console.log('SSD BANK VERIFIED '+have.length+' rows '+new Date().toISOString()+' | ChatGPT external upload: NOT CONFIGURED');
}
let memoryStop=false;
function checkMem() { if(os.freemem()<2*1024**3) { memoryStop=true; return false; } return true; }
const seen = new Set(have.map(r => r.text)), count = {};
for (const r of have) count[r.lang + r.label] = (count[r.lang + r.label] ?? 0) + 1;
const clean = (t, lang) => typeof t === 'string' && t.length >= (lang === 'en' ? 12 : 5) && t.length <= 160 && !/[\p{Cc}<>|{}]/u.test(t) &&
  !/https?:|@|\d{7,}/u.test(t) && (lang === 'en' ? /^[\p{ASCII}’‘“”–—é]+$/u.test(t) : lang === 'ja' ? /[ぁ-んァ-ン]/u.test(t) : /\p{Script=Han}/u.test(t) && !/[ぁ-んァ-ン]/u.test(t));
const langs = (arg.langs ?? 'en,zh,ja').split(',').filter(lang => LANG[lang]);
// 言葉ごとの目標の数、同時に頼む数、使ってよい時間（分）。時間が来たら、そこまでの分で終わる。
const goal = lang => Number(arg['per-' + lang] ?? per), parallel = Number(arg.parallel ?? 1), minutes = Number(arg.minutes ?? 0), least = Number(arg.least ?? 0);
const began = Date.now(), late = () => minutes > 0 && Date.now() - began > minutes * 60_000;
const groups = langs.flatMap(lang => Object.keys(LABEL).map(label => ({ lang, label })));
const size = ({ lang, label }) => count[lang + label] ?? 0, full = group => size(group) >= goal(group.lang);
const target = groups.reduce((sum, group) => sum + goal(group.lang), 0), total = () => groups.reduce((sum, group) => sum + Math.min(size(group), goal(group.lang)), 0);
// 全部の組を1回ずつ順に回す。途中で時間が来ても、どの組も同じくらい集まっている。
const jobs = (function* () { for (let turn = 0; turn < Math.max(...langs.map(goal)); turn++) for (const [i, group] of groups.entries()) if (!full(group)) yield { ...group, turn, seat: turn * groups.length + i }; })();
let failures = 0, broken = false, shown = 0;
async function one({ lang, label, turn, seat }) {
  if (!checkMem()) return;
  try {
    const list = (await ask(`Write 10 different single sentences in ${LANG[lang]} that ${PEOPLE[seat % PEOPLE.length]} could type to an assistant. The topic is ${TOPICS[(turn * 5 + seat) % TOPICS.length]}. Each sentence ${LABEL[label]}. Vary the wording, length and politeness. Do not start two sentences the same way. One sentence each. No names of real people or companies.`,
      { type: 'object', required: ['s'], additionalProperties: false, properties: { s: { type: 'array', minItems: 10, maxItems: 10, items: { type: 'string' } } } }, 0.9, 1000 + turn)).s
      .map(t => t.trim()).filter((t, i, all) => clean(t, lang) && !seen.has(t) && all.indexOf(t) === i);
    if (!checkMem()) return;
    if (!list.length) { failures++; return; }
    const again = (await ask('Label each sentence with one word.\n' + Object.entries(LABEL).map(([k, v]) => `${k}: the sentence ${v}`).join('\n') + '\n\n' + list.map((t, i) => `${i + 1}. ${t}`).join('\n'),
      { type: 'object', required: ['l'], additionalProperties: false, properties: { l: { type: 'array', minItems: list.length, maxItems: list.length, items: { enum: Object.keys(LABEL) } } } }, 0, 1)).l;
    if (!checkMem()) return;
    failures = 0;
    let changed=false;
    for (const [i, text] of list.entries()) if (again[i] === label && !seen.has(text) && !full({ lang, label })) {
      seen.add(text); count[lang + label] = size({ lang, label }) + 1;
      have.push({lang,label,text}); changed=true;
    }
    if(changed) saveBank();
  } catch (error) { if (String(error).match(/EIO|ENOSPC|EPERM|EBUSY|SSD checksum/)) { memoryStop=true; throw error; } failures++; if (failures < 4) console.log(lang, label, String(error).slice(0, 120)); }
  if (failures >= 24) broken = true; // 24回続けて使えない返事なら、この先生では書けない。
  if (Date.now() - shown > 20_000) { shown = Date.now(); console.log(`お手本 ${total()} / ${target} 文  ${((Date.now() - began) / 60_000).toFixed(1)} 分`); }
}
await Promise.all([...Array(parallel)].map(async () => { for (const job of jobs) { if (late() || broken || memoryStop) return; await one(job); } }));
for (const group of groups) console.log(group.lang, group.label, size(group));
const short = groups.filter(group => group.lang !== 'ja' && !group.label.includes('+') && size(group) < least);
if (memoryStop) { console.log('MEMORY GUARD: stopped at last durable bank generation'); process.exitCode=75; }
else if (broken) { console.log('先生の返事が続けて使えませんでした。'); process.exitCode = 2; }
else if (short.length) { console.log('まだ足りない組: ' + short.map(group => group.lang + ' ' + group.label).join('、')); process.exitCode = 3; }

// お手本の文を組み合わせて、学習・検証・試験の3つの束を作る。文の札が先に決まっているので、正解は必ず合う。
// 使い方: node --experimental-strip-types gen.mjs --bank=bank.jsonl --out=<Gitの外のフォルダ> --train=12000 --valid=600 --test=600 [--ban=goals.txt] [--langs=en,zh,ja（出す割合。既定は en,en,zh,zh,ja）]
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { phoneLines, phonePrompt } from '../../lib/eve-phone.ts';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const bank = fs.readFileSync(arg.bank, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const hash = t => createHash('sha256').update(t).digest();
const part = row => { const n = hash(row.text)[0] % 20; return n < 17 ? 'train' : n < 18 ? 'valid' : 'test'; }; // 文を先に3つへ分け、束をまたいで同じ文を使わない
const plain = t => t.normalize('NFKC').toLowerCase().replace(/\s/gu, '');
const ban = new Set((arg.ban ? fs.readFileSync(arg.ban, 'utf8').split('\n') : []).filter(Boolean).map(plain));
let state = 1;
const rand = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = list => list[Math.floor(rand() * list.length)];
const WORKS = ['search', 'code', 'write', 'chores', 'image'];
const JOIN = { en: [', then ', ', and after that ', ' and ', ' and also '], zh: ['，然后', '，再', '，并', '，还要'] };
const PAIRS = ['search+write', 'search+chores', 'code+write', 'image+write', 'chores+write', 'search+code'];
const END = { en: '.', zh: '。', ja: '。' };
const strip = t => t.replace(/[。．.!！?？;；\s]+$/u, '');
fs.mkdirSync(arg.out, { recursive: true });
for (const split of ['train', 'valid', 'test']) {
  const pool = {};
  for (const row of bank) if (part(row) === split && !ban.has(plain(row.text))) (pool[row.lang + row.label] ??= []).push(row.text);
  const rows = [], seen = new Set();
  for (let guard = 0; rows.length < Number(arg[split]) && guard < Number(arg[split]) * 50; guard++) {
    const lang = pick(arg.langs ? arg.langs.split(',') : ['en', 'en', 'zh', 'zh', 'ja']);
    const works = [...WORKS].sort(() => rand() - 0.5).slice(0, pick([1, 1, 1, 1, 2, 2, 2, 3]));
    const segments = [];
    // 仕事が2つの時の半分は、先生が1つの文に2つの仕事を書いた物を使う。
    const pairs = PAIRS.filter(pair => pool[lang + pair]?.length);
    if (works.length === 2 && pairs.length && rand() < 0.5) {
      const pair = pick(pairs);
      works.splice(0, 2, ...pair.split('+'));
      segments.push({ text: strip(pick(pool[lang + pair])), label: [...works] });
    }
    if (!segments.length) for (const work of works) {
      if (!pool[lang + work]?.length) break;
      const text = strip(pick(pool[lang + work])), last = segments.at(-1);
      if (last && JOIN[lang] && rand() < 0.5) { last.text += pick(JOIN[lang]) + (lang === 'en' ? text[0].toLowerCase() + text.slice(1) : text); last.label.push(work); }
      else segments.push({ text, label: [work] });
    }
    if (segments.flatMap(s => s.label).length !== works.length) continue;
    const extra = [...Array(pick([0, 1, 1, 2, 2, 3, 4]))].map(() => 'rule').concat([...Array(pick([0, 0, 1, 1, 2]))].map(() => 'no'))
      .filter(label => pool[lang + label]?.length).map(label => ({ text: strip(pick(pool[lang + label])), label }));
    for (const item of extra) segments.splice(Math.floor(rand() * (segments.length + 1)), 0, item);
    const request = segments.map(s => s.text + END[lang]).join(lang === 'en' ? ' ' : '');
    if (request.length > 1200 || seen.has(request) || phoneLines(request).length !== segments.length) continue;
    seen.add(request);
    rows.push({ id: `${split}-${rows.length}`, lang, request, prompt: phonePrompt(request), answer: JSON.stringify(segments.map(s => s.label)) });
  }
  if (rows.length < Number(arg[split])) throw Error(`${split} は ${rows.length} 件しか作れません。お手本の文を増やしてください。`);
  const body = rows.map(r => JSON.stringify(r)).join('\n') + '\n';
  fs.writeFileSync(`${arg.out}/${split}.jsonl`, body);
  console.log(split, rows.length, hash(body).toString('hex'));
}

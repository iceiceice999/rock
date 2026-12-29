// 抜き出しの学習・検証・試験の束を作る。メモの文章ごとに束を分け、試験の文章・名前・期限は、学習に1つも出さない。
// 使い方: node --experimental-strip-types extract-gen.mjs --bank=extract-bank.jsonl --out=<Gitの外> --train=4000
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { extractAnswer, extractMemo, extractPrompt } from '../../lib/eve-extract.ts';
import { DUES, NAMES } from './extract-words.mjs';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const hash = t => createHash('sha256').update(t).digest('hex');
const bank = fs.readFileSync(arg.bank, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).sort((a, b) => hash(a.memo) < hash(b.memo) ? -1 : 1);
let state = 7;
const rand = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = list => list[Math.floor(rand() * list.length)], some = (list, n) => { const rest = [...list]; return [...Array(n)].map(() => rest.splice(Math.floor(rand() * rest.length), 1)[0]); };
const cut = { valid: Math.max(8, Math.round(bank.length * 0.1)), test: Math.max(15, Math.round(bank.length * 0.2)) };
const parts = { test: bank.slice(0, cut.test), valid: bank.slice(cut.test, cut.test + cut.valid), train: bank.slice(cut.test + cut.valid) };
if (parts.train.length < 25) throw Error('メモが足りません。');
/** 名前と期限の後ろ 3 割は、試験だけで使う。 */
const words = (table, lang, test) => { const at = Math.floor(table[lang].length * 0.7); return test ? table[lang].slice(at) : table[lang].slice(0, at); };
const tasksOf = rows => rows.reduce((all, row) => { (all[row.lang] ??= []).push(...row.items.map(i => i.task)); return all; }, {});
/** 担当・期限・やる事の言葉だけを替えて、同じ文章から別の問いを作る。 */
function swap(row, test, tasks) {
  const n = row.items.length, who = some(words(NAMES, row.lang, test), n), due = some(words(DUES, row.lang, test), n), other = [...new Set(tasks[row.lang] ?? [])];
  const task = !test && rand() < 0.4 && other.length > n + 4 ? some(other, n) : row.items.map(i => i.task);
  const items = row.items.map((item, i) => ({ task: task[i], who: item.who && who[i], due: item.due && due[i] }));
  // 印に置き換えてから入れる。入れた言葉が、次の置き換えに当たらないようにする。
  let memo = row.memo;
  row.items.forEach((item, i) => { for (const [k, mark] of [['task', '\uE000'], ['who', '\uE001'], ['due', '\uE002']]) if (item[k]) memo = memo.replaceAll(item[k], () => mark + String.fromCharCode(0xE100 + i)); });
  items.forEach((item, i) => { for (const [k, mark] of [['task', '\uE000'], ['who', '\uE001'], ['due', '\uE002']]) if (item[k]) memo = memo.replaceAll(mark + String.fromCharCode(0xE100 + i), () => item[k]); });
  if (/[\uE000-\uE200]/u.test(memo)) return null;
  return { lang: row.lang, memo, items };
}
/** 形のはっきりしたメモ（表・箇条書き・記録）。学習だけに混ぜる。 */
const LAYOUTS = [i => `- ${i.task}${i.who || i.due ? ` (${[i.who, i.due].filter(Boolean).join(', ')})` : ''}`, i => `${i.who ? i.who + ': ' : ''}${i.task}${i.due ? ' — ' + i.due : ''}`, i => `[ ] ${[i.due, i.task, i.who].filter(Boolean).join(' / ')}`, i => `${i.task} | ${i.who || '-'} | ${i.due || '-'}`];
const DONE = { en: ['Done: ', ' (finished)', 'Cancelled: '], zh: ['已完成：', '（已完成）', '取消：'], ja: ['完了：', '（済み）', '中止：'] };
function listed(tasks) {
  const lang = pick(['en', 'zh', 'ja'].filter(l => (tasks[l] ?? []).length > 12)), n = pick([1, 2, 3, 4, 5]), names = some(words(NAMES, lang), n + 1), dues = some(words(DUES, lang), n), all = some([...new Set(tasks[lang])], n + 1);
  const items = all.slice(0, n).map((task, i) => ({ task, who: rand() < 0.2 ? '' : names[i], due: rand() < 0.25 ? '' : dues[i] })), draw = pick(LAYOUTS), lines = items.map(draw);
  const done = DONE[lang], kind = pick([0, 1, 2]);
  if (rand() < 0.6) lines.splice(Math.floor(rand() * (n + 1)), 0, kind === 1 ? `- ${all[n]}${done[1]}` : `- ${done[kind]}${all[n]}`);
  return { lang, memo: lines.join('\n'), items };
}
const rowOf = made => ({ lang: made.lang, request: extractMemo(made.memo), prompt: extractPrompt(made.memo), answer: extractAnswer(made.items) });
fs.mkdirSync(arg.out, { recursive: true });
const tasks = tasksOf(parts.train), size = { train: Number(arg.train ?? 4000), valid: 120, test: 200 };
for (const split of ['train', 'valid', 'test']) {
  const rows = [], seen = new Set(), at = parts[split].map(() => 0);
  for (let guard = 0; rows.length < size[split] && guard < size[split] * 40; guard++) {
    const i = guard % parts[split].length;
    const made = split === 'train' && rand() < 0.2 ? listed(tasks) : swap(parts[split][i], split === 'test', tasks);
    if (!made) continue;
    const row = rowOf(made); if (seen.has(row.request)) continue;
    if (split !== 'train' && ++at[i] > 6) continue;
    seen.add(row.request); rows.push(row);
  }
  const body = rows.map(r => JSON.stringify(r)).join('\n') + '\n';
  fs.writeFileSync(`${arg.out}/${split}.jsonl`, body);
  console.log(split, rows.length, '件 / 文章', parts[split].length, '本', hash(body));
}

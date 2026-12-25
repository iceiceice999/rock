// 段 ②: 今日の本番にある文だけで描く（新しい文を 1 つも足さない）。
// 使い方: node --experimental-strip-types today.mjs <Agent> [<Agent> …]
// 見出し = 部品のカード（data/noah-part-cards.json）の「困りごと」（pain）。そのまま。
// 図の矢印 = 左は、部品のカードの道具（本番で動いた道具）の日本語の 1 行（plainJa）の「を入れると、」の前。右は、その道具の名前（labelJa）。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { render, OUT, REPO } from './lib.mjs';
import { agent } from './data.mjs';
import { TYPES } from './types.mjs';
const cards = JSON.parse(readFileSync(new URL('data/noah-part-cards.json', REPO), 'utf8')).cards;
const clip = (text, max) => { const c = Array.from(text.replace(/\s+/gu, ' ').trim()); return c.length <= max ? c.join('') : `${c.slice(0, max).join('').trimEnd()}…`; };
/** 「A を入れると、…」→ { give: A }（A が 14 字まで）。分けられない時は null。 */
export function splitPlain(line) {
  const m = /^(.+?)を入れると、/u.exec(line ?? '');
  return m && Array.from(m[1]).length <= 14 ? { give: m[1] } : null;
}
mkdirSync(OUT, { recursive: true });
for (const key of process.argv.slice(2)) {
  const a = agent(key);
  const card = cards.find((c) => c.server === a.id);
  const step = a.steps.find((s) => s.id.startsWith('tool:') && s.label === card?.tool) ?? a.steps.find((s) => s.id.startsWith('tool:') && s.plainJa);
  const io = splitPlain(step?.plainJa);
  // 入れる物: 1 行の「を入れると、」の前（14 字まで）。無ければ「依頼」。返る物の札: 道具の名前（日本語。20 字まで）。無ければ「成果」。
  const today = { ...a, plain: true, pain: card?.pain ?? a.summaryJa, does: step?.plainJa ?? '', give: io?.give ?? null, get: step?.labelJa ?? null };
  for (const t of ['b', 'a']) {
    const { png } = await render(TYPES[t](today));
    writeFileSync(`${OUT}/card-${t}-${key}-today.png`, png);
  }
  console.log(key, '|', card?.tool, '|', today.pain, '|', today.give, '→', today.get);
}

// 段 ③: 書いた言葉も、部品のカードの「困りごと」も無い Agent の見え方（本番にある文だけで描く。新しい文を 1 つも足さない）。
// 使い方: node --experimental-strip-types fallback.mjs <Agent> [<Agent> …]
// 見出し = 提供者の説明の日本語（summaryJa）の最初の 1 文（44 字まで）。2 行目 = 最初の道具の日本語の 1 行（plainJa）の最初の 1 文（44 字まで）。
import { mkdirSync, writeFileSync } from 'node:fs';
import { render, OUT } from './lib.mjs';
import { agent } from './data.mjs';
import { TYPES } from './types.mjs';
const clip = (text, max) => { const c = Array.from(text.replace(/\s+/gu, ' ').trim()); return c.length <= max ? c.join('') : `${c.slice(0, max).join('').trimEnd()}…`; };
/** 最初の 1 文（「。」まで）。それが max 字を超える時だけ、max 字で切って「…」。 */
const firstSentence = (text, max) => { const clean = text.replace(/\s+/gu, ' ').trim(); const end = clean.indexOf('。'); const one = end >= 0 ? clean.slice(0, end + 1) : clean; return clip(one, max); };
mkdirSync(OUT, { recursive: true });
for (const key of process.argv.slice(2)) {
  const a = agent(key);
  const tool = a.steps.find((s) => s.id.startsWith('tool:') && s.plainJa);
  const plain = { ...a, plain: true, pain: firstSentence(a.summaryJa, 44), does: firstSentence(tool?.plainJa ?? '', 44) };
  // 図の矢印: 左 = 最初の道具の 1 行の「を入れると、」の前（14 字まで。無ければ「依頼」）。右 = その道具の名前（無ければ「成果」）。
  const m = /^(.+?)を入れると、/u.exec(tool?.plainJa ?? '');
  const give = m && Array.from(m[1]).length <= 14 ? m[1] : null;
  for (const t of ['a', 'b']) {
    const { png } = await render(TYPES[t]({ ...plain, give, get: tool?.labelJa ?? null }));
    writeFileSync(`${OUT}/card-${t}-${key}-plain.png`, png);
    console.log(`card-${t}-${key}-plain`, png.length, '|', plain.pain, '|', plain.does);
  }
}

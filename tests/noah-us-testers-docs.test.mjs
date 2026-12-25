// 米国の学生のテスターの下書き（W-noah-launch-1〜5。受入の条件 1・2・4・5・6）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const doc = (name) => read(`docs/noah/us-testers/${name}.md`);
const names = ['posting', 'tasks', 'notes-sheet', 'consent', 'site-rules', 'records'];

void test('6 枚の全部と作業票に、下書きの印がある。作業票から全部へ行ける', () => {
  const ticket = read('codex/tasks/365-noah-us-testers.md');
  for (const name of names) {
    assert.match(doc(name), /下書き。本人の許可の前は出さない/, name);
    assert.ok(ticket.includes(`us-testers/${name}.md`), name);
  }
  assert.match(ticket, /本人の許可の前は出さない/);
  assert.ok(read('docs/services/noah-us-referral.md').includes('365-noah-us-testers.md'));
});

void test('求人の文: 要る事が 2 つの言葉でそろう。紹介のお礼と、稼げる額が無い', () => {
  const [, english, japanese] = doc('posting').split(/^## (?:English|日本語.*)$/m);
  for (const word of ['What you will do', 'Time:', 'Pay:', 'Your information', 'You can stop at any time', 'Cost to you:']) assert.ok(english.includes(word), word);
  for (const word of ['仕事の中身', 'かかる時間', '報酬', '個人の情報', 'いつでもやめられます']) assert.ok(japanese.includes(word), word);
  assert.doesNotMatch(english, /\b(refer(?:ral|red)?|invite|bonus|cash ?back|commission|earn(?:ings?)?|income|per friend|up to \$)\b/i);
  assert.doesNotMatch(japanese, /紹介|招待|キャッシュバック|歩合|稼|収入|儲/);
  // 額は本人が決めるまで空けておく。
  assert.doesNotMatch(english, /(?:\$|USD )\d/);
  assert.match(english, /USD \[amount: to be decided\]/);
});

void test('作業は 10 個。本番で通した記録が無い事を隠さない', () => {
  const [tasks, check] = doc('tasks').split('## 出す前の確かめ');
  const table = tasks.slice(tasks.indexOf('## 10 tasks'), tasks.indexOf('## する時の決まり'));
  assert.deepEqual([...table.matchAll(/^\| (\d+) \|/gm)].map((row) => Number(row[1])), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual([...check.matchAll(/^\| (\d+) \|/gm)].map((row) => Number(row[1])), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.match(tasks, /本番で最後まで通した記録は、まだ無い/);
});

void test('記録の表は 5 列だけ。番号のほかに、人を示す物が無い', () => {
  const table = doc('records').split('## 記録\n')[1].split('## わかった事')[0].trim().split('\n');
  assert.equal(table[0], '| 番号 | 作業 | できたか | かかった時間（分） | 困った所 |');
  for (const row of table.slice(2)) assert.match(row, /^\| U\d{2} \|/);
  for (const name of names) assert.doesNotMatch(doc(name), /[\w.+-]+@[\w-]+\.[a-z]{2,}/i, name);
});

void test('2 つの設計書に、同じ順番が仮の決めとして書いてある。3 つの数に、数え方と数えない物がある', () => {
  for (const path of ['docs/services/noah-us-referral.md', 'docs/noah/memo-20261222-design.md']) {
    assert.match(read(path), /順番（仮の決め。[^\n]*国内のお年寄り 5 人の試し[^\n]*が先、米国の学生が次/, path);
  }
  const ticket = read('codex/tasks/302-mii-box-and-agent-only-network.md');
  const rows = ticket.split('### 測る数の数え方')[1].split('## やらない事')[0];
  assert.match(rows, /\| 数 \| 数え方 \| 数えない物 \|/);
  for (const name of ['つないだ人の数', '最初の成果までの時間', '共有の回数']) {
    const cells = rows.split('\n').find((line) => line.startsWith(`| ${name} |`)).split('|').map((cell) => cell.trim());
    assert.ok(cells[2] && cells[3], name);
  }
});

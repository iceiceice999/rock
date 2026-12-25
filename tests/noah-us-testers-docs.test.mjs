// 米国の学生のテスターの下書き（W-noah-launch-1〜5。受入の条件 1・2・4・5・6）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const doc = (name) => read(`docs/noah/us-testers/${name}.md`);
const names = ['posting', 'tasks', 'notes-sheet', 'consent', 'site-rules', 'records'];

void test('6 枚の全部と作業票に、下書きの印がある。作業票から全部へ行ける', () => {
  const ticket = read('codex/tasks/372-noah-us-testers.md');
  for (const name of names) {
    assert.match(doc(name), /下書き。本人の許可の前は出さない/, name);
    assert.ok(ticket.includes(`us-testers/${name}.md`), name);
  }
  assert.match(ticket, /本人の許可の前は出さない/);
  assert.ok(read('docs/services/noah-us-referral.md').includes('372-noah-us-testers.md'));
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
  // R-noah-launch-07: 途中でやめた時の額・1 人 1 回だけ・合計の上限。上限も、本人が決めるまで空けておく。
  for (const pattern of [/If you stop early, you are still paid the same fixed amount/, /Each person is paid once only/, /USD \[total limit: to be decided\]/, /closes when [^\n]*total pay reaches the limit/]) assert.match(english, pattern);
  for (const pattern of [/途中でやめた時も、同じ額/, /1 人に 1 回だけ/, /\[合計の上限は本人が決める\]/, /合計が上限に届いたら、募集を閉じます/]) assert.match(japanese, pattern);
});

void test('作業は 10 個。本番で通した記録が無い事を隠さない', () => {
  const [tasks, check] = doc('tasks').split('## 出す前の確かめ');
  const table = tasks.slice(tasks.indexOf('## 10 tasks'), tasks.indexOf('## する時の決まり'));
  assert.deepEqual([...table.matchAll(/^\| (\d+) \|/gm)].map((row) => Number(row[1])), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual([...check.matchAll(/^\| (\d+) \|/gm)].map((row) => Number(row[1])), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.match(tasks, /本番で最後まで通した記録は、まだ無い/);
});

void test('払い方: 求人の文と同意の文が同じ事を言う。払い済みの印は番号に 1 つで、公開のファイルに置かない', () => {
  const [english, japanese] = doc('consent').split('## 日本語');
  assert.match(english, /still paid the same fixed amount/);
  assert.match(english, /Each person is paid once only/);
  assert.match(japanese, /やめた時も、同じ額/);
  assert.match(japanese, /1 人に 1 回だけ/);
  const records = doc('records');
  assert.match(records, /\| [^|\n]*払い済みの印 \| 本人が持つ別の場所。[^\n]*Noah の DB にも入れない/);
  const steps = records.split('## 払う時の決まり')[1].split('## 記録\n')[0];
  for (const pattern of [/本人が許可した後だけ/, /払う人は、本人 1 人だけ/, /印があれば、払わない/, /上限を超えるなら、払わずに止める。募集も止める/, /番号に印を 1 つだけ/, /失敗した時[^\n]*印を付けない。先に送金の記録を確かめる/]) assert.match(steps, pattern);
  // 印を見て、上限を見てから送る。印は、届いた事を確かめた後。
  const order = ['払い済みの印」を、番号で探す', '払った合計に', '1 回だけ送金する', '印を 1 つだけ付ける'].map((word) => steps.indexOf(word));
  assert.ok(order.every((at, index) => at > (order[index - 1] ?? -1)), order.join());
});

void test('Claude が置いた数に、候補の印がある', () => {
  for (const name of ['posting', 'tasks']) assert.match(doc(name), /2 週間）・[^\n]*候補|10 個）・日数（2 週間）[^\n]*候補/, name);
  assert.match(read('codex/tasks/372-noah-us-testers.md'), /日数と個数は候補/);
});

void test('記録の表は 5 列だけ。番号のほかに、人を示す物が無い', () => {
  const table = doc('records').split('## 記録\n')[1].split('## わかった事')[0].trim().split('\n');
  assert.equal(table[0], '| 番号 | 作業 | できたか | かかった時間（分） | 困った所 |');
  for (const row of table.slice(2)) assert.match(row, /^\| U\d{2} \|/);
  for (const name of names) assert.doesNotMatch(doc(name), /[\w.+-]+@[\w-]+\.[a-z]{2,}/i, name);
});

void test('2 つの設計書に、同じ順番が仮の決めとして書いてある。3 つの数に、数え方と数えない物がある', () => {
  for (const path of ['docs/services/noah-us-referral.md', 'docs/noah/memo-20261222-design.md']) {
    assert.match(read(path), /順番（仮の決め。[^\n]*国内のお年寄りの小さい試し（5 人は候補[^\n]*まだしていない）が先、米国の学生が次/, path);
  }
  const ticket = read('codex/tasks/302-mii-box-and-agent-only-network.md');
  const rows = ticket.split('### 測る数の数え方')[1].split('## やらない事')[0];
  assert.match(rows, /\| 数 \| 数え方 \| 数えない物 \|/);
  for (const name of ['つないだ人の数', '最初の成果までの時間', '共有の回数']) {
    const cells = rows.split('\n').find((line) => line.startsWith(`| ${name} |`)).split('|').map((cell) => cell.trim());
    assert.ok(cells[2] && cells[3], name);
  }
});

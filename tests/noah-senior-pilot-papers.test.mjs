import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

// お年寄りの試しで、人に渡す紙と記録の表（docs/precedents/rulings/noah-senior.md の 7・8 章）。
const url = file => new URL('../docs/noah/' + file, import.meta.url);
const read = file => readFileSync(url(file), 'utf8');
const residents = read('pilot-seniors/for-residents.md');
const consent = read('pilot-seniors/consent.md');
const record = read('pilot-seniors-20261222.md');

void test('W-noah-senior-5: 施設向けの紙は、入居している本人に届く物から始まり、決まった順で書く', () => {
  assert.deepEqual([...residents.matchAll(/^# (.+)$/gmu)].map(match => match[1]),
    ['あなたに届く物', 'しない事', 'お金の出入り', 'やめ方', '困った時']);
  assert.match(residents, /申し込み、同意、送金、口座の入力は、ご本人だけがします/u);
  assert.match(residents, /暗証番号、通帳、書類を預かりません/u);
});

void test('W-noah-senior-5: 人に渡す紙は、金額・受け取りの約束と、職員の楽を売り文句にしない', () => {
  for (const paper of [residents, consent, read('pilot-seniors/interview-sheet.md')]) {
    assert.doesNotMatch(paper, /職員が楽|職員の(?:作業|負担|仕事)|もらえます|必ず|確実/u);
    assert.doesNotMatch(paper, /\d[\d,]*\s*(?:万|円)|[¥$]\s*\d/u);
  }
});

void test('W-noah-senior-2: 同意の文は 8 つの約束と、結果で変わらない謝礼を示し、額は空欄のまま', () => {
  assert.deepEqual([...consent.matchAll(/^(\d)\. /gmu)].map(match => Number(match[1])), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.match(consent, /途中でやめても、入金が無くても、謝礼の額は同じ/u);
  assert.match(consent, /^謝礼の金額[\s　]+渡し方[\s　]*$/mu);
});

void test('W-noah-senior-2: 記録の表は、個人が分かる列を持たず、申請と入金を分ける', () => {
  const columns = record.split('\n').find(line => line.startsWith('| 番号 |')).split('|').map(cell => cell.trim()).filter(Boolean);
  for (const column of columns) assert.doesNotMatch(column, /名前|氏名|住所|電話|市区町村|年金の番号|マイナンバー/u);
  assert.ok(columns.includes('申請した数') && columns.includes('入金の件数'));
  assert.equal([...record.matchAll(/^\| T[1-5] \|/gmu)].length, 5);
});

void test('W-noah-senior-2: そろえる物の一覧が指すファイルは、全部ある', () => {
  const section = record.split('## 始める前にそろえる物')[1].split('\n## ')[0];
  const links = [...section.matchAll(/\]\(([^)#]+)\)/gu)].map(match => match[1]);
  assert.equal(links.length, 7);
  for (const link of links) assert.ok(existsSync(new URL(link, url('pilot-seniors-20261222.md'))), link);
});

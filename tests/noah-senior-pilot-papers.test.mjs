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

// 2026-12-25 の点検の後: R-noah-senior-05 が逆になった（お礼のお金を渡さない形で準備する）。
// 前の期待（結果で変わらない謝礼の文と、額の空欄）を、後の版（お礼のお金が無い事を先に書く）に書き直した。
const noGift = 'この試しでは、お礼のお金はありません。いつでもやめられます';
void test('W-noah-senior-2: 同意の文は 8 つの約束を持ち、お礼のお金が無い事を、番号より先に書く', () => {
  assert.deepEqual([...consent.matchAll(/^(\d)\. /gmu)].map(match => Number(match[1])), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.ok(consent.includes(noGift));
  assert.ok(consent.indexOf(noGift) < consent.indexOf('\n1. '));
  assert.ok(consent.split('\n').find(line => line.startsWith('8. ')).includes(noGift));
  assert.ok(residents.includes(noGift));
  for (const paper of [consent, residents]) assert.doesNotMatch(paper, /謝礼|お礼の(?:額|金額)|額は同じ/u);
  assert.match(consent, /通帳や通知で確かめた物だけを数えます/u);
  assert.match(consent, /体験版だけを試し/u);
  assert.doesNotMatch(read('legal-questions.md').split('試行に参加し、使い方や困った点を教えてくれた人に謝礼を渡す')[1].split('\n\n')[0], /入金が無くても同じ/u);
});

void test('W-noah-senior-2: お礼を渡した記録は 0 で、渡すと本人が決めた時の 4 つの条件が書いてある', () => {
  const columns = record.split('\n').find(line => line.startsWith('| 番号 |'));
  assert.doesNotMatch(columns, /礼|謝/u);
  assert.match(record, /この試しでは、お礼のお金を渡しません/u);
  const ticket = readFileSync(new URL('../codex/tasks/326-noah-pilot-seniors.md', import.meta.url), 'utf8');
  for (const paper of [record, ticket]) {
    const section = paper.split('お礼を渡すと本人が決めた時だけ足す物')[1].split('\n## ')[0];
    assert.deepEqual([...section.matchAll(/^(\d)\. /gmu)].map(match => Number(match[1])), [1, 2, 3, 4]);
    assert.match(section, /「礼を渡した日」の列を足す。金額と名前は書かない/u);
    assert.match(section, /1 回だけ渡す。同じ日に 2 人が渡そうとしても、列が埋まっていたら渡さない/u);
    assert.match(section, /合計は、本人が決めた額まで/u);
    assert.match(section, /渡せなかった時は、列を空けたままにする/u);
  }
});

void test('W-noah-senior-2・3: 小さい試しは給付の頁を待たず、5 人のうち 70 歳以上を 3 人以上（候補）にする', () => {
  const ticket = readFileSync(new URL('../codex/tasks/326-noah-pilot-seniors.md', import.meta.url), 'utf8');
  assert.match(record, /給付の頁を待ちません。体験版・同意の文・聞き取り票の 3 つだけで始められます/u);
  assert.match(ticket, /作業票 325 を待たない/u);
  assert.doesNotMatch(ticket, /始める条件: 作業票 325 が main に入っている事/u);
  for (const paper of [record, ticket]) assert.match(paper, /5 人のうち 70 歳以上を 3 人以上/u);
  assert.doesNotMatch(ticket, /60〜70 代/u);
  assert.match(record, /入金が 0 件の時は、「入金の件数」に 0 と書きます/u);
});

void test('W-noah-senior-7 (R-03): お年寄り向けの作業票と説明の頭に、狙いが 1 文ある。金額の約束は無い', () => {
  const aim = 'お年寄りが楽しい事をして暮らせるだけのお金が届く事を狙う';
  const root = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  for (const file of ['docs/services/noah-benefit-finder.md', 'codex/tasks/325-noah-benefit-finder.md', 'codex/tasks/326-noah-pilot-seniors.md',
    'docs/noah/pilot-seniors-20261222.md', 'docs/noah/pilot-seniors/for-residents.md']) {
    const head = root(file).split('\n').slice(0, 6).join('\n');
    assert.equal(head.split(aim).length - 1, 1, file);
    assert.match(head, /金額は約束しな|金額は約束しません/u, file);
    assert.doesNotMatch(root(file).split('\n').find(line => line.includes(aim)), /\d[\d,]*\s*(?:万|円)|[¥$]\s*\d/u, file);
  }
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

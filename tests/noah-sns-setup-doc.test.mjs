// docs/noah/sns-setup.md の形の試験（W-eve-sns-extension-6・8）。
// 会社ごとの申請の 5 項目がそろい、求める権限がコードと合い、出していない申請・していない確かめを「済んだ」と書いていない事を見る。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { instagramAdapter } from '../lib/noah-sns-instagram.ts';
import { mailAdapter } from '../lib/noah-sns-mail.ts';
import { slackAdapter } from '../lib/noah-sns-slack.ts';
import { threadsAdapter } from '../lib/noah-sns-threads.ts';
import { xAdapter } from '../lib/noah-sns-x.ts';
import { createYouTubeAdapter } from '../lib/noah-sns-youtube.ts';

const doc = readFileSync(new URL('../docs/noah/sns-setup.md', import.meta.url), 'utf8');
const RECORD = /<!-- 記録の欄: 始まり -->([\s\S]*?)<!-- 記録の欄: 終わり -->/gu;
const records = [...doc.matchAll(RECORD)].map((match) => match[1]);
const outside = doc.replace(RECORD, '');
const COMPANIES = ['Meta（Instagram・Threads）', 'X', 'Google（YouTube・Gmail）', 'LINE', 'Slack', 'TikTok'];
const ITEMS = ['権限ごとの使い道', '録画の台本', 'プライバシーの説明', 'データの消し方', '試し用の手順'];
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
/** 済んだと言い切る文。書いてよいのは、記録の欄の中だけ。 */
const CLAIM = /申請済み|申請(?:を(?:出|提出)?し(?:た|ました)|した|しました)|審査(?:を通過|に通(?:った|りました)|に合格|済み|が(?:完了|終わ)(?:った|りました|し))|承認(?:済み|され(?:た|ました)|が(?:下り|おり)(?:た|ました)|を得(?:た。|ました))/u;

/** 見出しの下の文（同じか上の段の、次の見出しまで）。 */
function section(source, heading) {
  const lines = source.split('\n'), start = lines.indexOf(heading);
  assert.notEqual(start, -1, `見出しが無い: ${heading}`);
  assert.equal(lines.lastIndexOf(heading), start, `見出しが 2 つある: ${heading}`);
  const depth = heading.match(/^#+/u)[0].length;
  const length = lines.slice(start + 1).findIndex((line) => { const level = line.match(/^(#+) /u)?.[1].length; return level !== undefined && level <= depth; });
  return lines.slice(start + 1, length < 0 ? undefined : start + 1 + length).join('\n');
}
/** 表の中身の行（見出しと区切りの行を除く）。 */
const rows = (table) => table.split('\n').filter((line) => line.startsWith('|')).slice(2).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));

void test('会社ごとの 5 項目がそろい、どれも中身と「公式の文書で確かめた日」の欄がある', () => {
  for (const company of COMPANIES) {
    const bundle = section(doc, '### 申請の束: ' + String(company));
    for (const item of ITEMS) {
      const body = section(bundle, `#### ${item}`), checked = body.match(/^公式の文書で確かめた日: (\S+?)(?:（.*）)?$/mu);
      assert.ok(checked, `${company} / ${item}: 確かめた日の欄`);
      assert.ok(checked[1] === '未実施' || DATE.test(checked[1]), `${company} / ${item}: ${checked[1]}`);
      assert.ok(body.replace(checked[0], '').trim().length >= 40, `${company} / ${item}: 中身`);
    }
  }
});

void test('コードが求める権限は、全部、その会社の「権限ごとの使い道」に書いてある', async () => {
  const redirect = 'https://example.test/callback';
  const config = { NOAH_GOOGLE_CLIENT_ID: 'fixture', NOAH_GOOGLE_CLIENT_SECRET: 'fixture', NOAH_X_SNS_CLIENT_ID: 'fixture', NOAH_X_SNS_CLIENT_SECRET: 'fixture' };
  const adapters = [['Meta（Instagram・Threads）', instagramAdapter], ['Meta（Instagram・Threads）', threadsAdapter], ['X', xAdapter],
    ['Google（YouTube・Gmail）', createYouTubeAdapter()], ['Google（YouTube・Gmail）', mailAdapter], ['Slack', slackAdapter]];
  for (const [name, adapter] of adapters) {
    const company = typeof name === 'string' ? name : '';
    const scopes = new URL(await adapter.connectUrl('fixture-state', config, redirect)).searchParams.get('scope').split(/[\s,]+/u);
    const listed = rows(section(section(doc, '### 申請の束: ' + String(company)), '#### 権限ごとの使い道')).map(([scope]) => scope.replaceAll('`', ''));
    assert.ok(scopes.length > 0);
    for (const scope of scopes) assert.ok(listed.includes(scope), `${adapter.provider}: ${scope}`);
  }
});

void test('記録の欄の外に、申請や審査が済んだと言い切る文が無い', () => {
  assert.equal(records.length, 2, '記録の欄は、確かめの記録と申請の状態の 2 つ');
  const found = outside.split('\n').filter((line) => CLAIM.test(line.replaceAll('「申請した日」', '')));
  assert.deepEqual(found, []);
  // 見張りそのものが働いている事。
  for (const line of ['Meta は申請済み。', '審査を通過した。', '審査に通りました。', 'X に承認された。', 'Google へ申請しました。']) assert.match(line, CLAIM);
});

void test('記録の欄: 日付のある行には記録の場所がある。7 つの SNS と 8 つの申請が全部ある', () => {
  const [checks, applications] = records.map(rows);
  assert.deepEqual(checks.map((row) => row[1]), ['Slack', 'LINE', 'メール', 'Instagram', 'Threads', 'X', 'YouTube']);
  for (const row of checks) {
    const cells = row.slice(2, 6);
    for (const cell of cells) assert.match(cell, /^(?:未実施|(?:合格|不合格) \d{4}-\d{2}-\d{2})$/u, row[1]);
    if (cells.some((cell) => cell !== '未実施')) assert.ok(row[6] && row[6] !== '—', `${row[1]}: 記録の場所`);
  }
  assert.deepEqual(applications.map((row) => row[1]), ['Instagram', 'Threads', 'X', 'YouTube', 'Gmail（送信だけ）', 'LINE', 'Slack', 'TikTok']);
  for (const [company, target, applied, passed, place] of applications) {
    for (const cell of [applied, passed]) assert.ok(cell === '未申請' || DATE.test(cell), `${company} ${target}: ${cell}`);
    if (DATE.test(passed)) assert.match(applied, DATE, `${target}: 通った日だけは書けない`);
    if (DATE.test(applied)) assert.ok(place && place !== '—', `${target}: 記録の場所`);
  }
});

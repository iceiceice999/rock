// 作業票 417 の 3.2・3.3。届いた成果が、開かなくても一番上に見える。表は表として出る。送る前に、残りが見える。
import assert from 'node:assert/strict';
import test from 'node:test';
import * as cloud from '../lib/noah-cloud-contract.ts';
import * as engineering from '../lib/noah-engineering.ts';
import * as intent from '../lib/owner-intent.ts';
import { noahResultBlocks, NOAH_RESULT_TABLE_LIMITS } from '../lib/noah-result-tables.ts';
import { screen } from './fixtures/noah/screen.mjs';

const TABLE = '担当を分けました。\n\n| 作業 | 担当 | 期限 |\n| --- | :---: | ---: |\n| 会場を予約 | 未定 | 3 日前 |\n| **資料**を印刷 | 佐藤<br>鈴木 | |\n\n期限の無い作業が 1 つあります。';

void test('文章と表に分け、値を変えない', () => {
  assert.deepEqual(noahResultBlocks(TABLE), [
    { kind: 'text', text: '担当を分けました。' },
    { kind: 'table', head: ['作業', '担当', '期限'], rows: [['会場を予約', '未定', '3 日前'], ['資料を印刷', '佐藤\n鈴木', '']] },
    { kind: 'text', text: '期限の無い作業が 1 つあります。' },
  ]);
  assert.deepEqual(noahResultBlocks('a | b\n--|--\n1 \\| 2 | 3'), [{ kind: 'table', head: ['a', 'b'], rows: [['1 | 2', '3']] }], '外側の縦棒が無い形と、文字の縦棒');
});

void test('表と言い切れない形は、文章のまま全部出す', () => {
  const long = '| a | b |\n|---|---|\n' + '| 1 | 2 |\n'.repeat(NOAH_RESULT_TABLE_LIMITS.rows + 1);
  for (const text of ['ふつうの文章です。\n次の行です。', 'a | b の比べ方', '| a | b |\n| 1 | 2 |', '| a | b |\n|---|---|', '| a | b |\n|---|---|\n| 1 | 2 | 3 |',
    '```\n| a | b |\n|---|---|\n| 1 | 2 |\n```', '| a | b |\n|---|\n| 1 | 2 |', long]) {
    assert.deepEqual(noahResultBlocks(text), [{ kind: 'text', text: text.trimEnd() }]);
  }
  assert.deepEqual(noahResultBlocks(' \n\n'), []);
  // HTML は、文字のまま。
  assert.deepEqual(noahResultBlocks('| a | b |\n|---|---|\n| <img src=x onerror=alert(1)> | 1 |')[0].rows, [['<img src=x onerror=alert(1)>', '1']]);
});

const id = 'b535ad77-8070-4019-9ed6-ba9ba224cd03';
const now = Date.UTC(2026, 11, 28, 3), resetsAt = Date.UTC(2026, 11, 29);
const day = (used) => ({ kind: 'cloud-day', used, limit: 2400, canStart: used + 1200 <= 2400, resetsAt, reserve: 1200 });
async function open({ jobs = [], allowances, profile = 'hermes', own = true } = {}) {
  const owner = await intent.ownerScopeFor('result-first');
  const ui = screen({ now, modules: { '@/lib/noah-cloud-contract': cloud, '@/lib/owner-intent': intent, '@/lib/noah-engineering': engineering,
    './noah-ready-detail': { default: () => null }, './noah-workspace-panel': { default: () => null },
    '@/components/noah-surface-context': { useNoahSurface: () => ({ allowances: allowances ? { status: 'ready', allowances, checkedAt: now, partial: false } : null, reloadAllowances() {} }) } },
  fetch: () => ({ body: { ownerScope: owner, connection: { id: 'c-1', state: 'connected' }, jobs } }) });
  const page = ui.mount('components/noah-cloud-agent.tsx', { projectId: cloud.NOAH_EVE_HERMES_PROJECT, profile, providerFamilyId: null,
    ...(own ? { personal: { id, ownerScope: owner, input: 'メモ' } } : {}) });
  await page.tick(0);
  return page;
}
const job = (n, text) => ({ id: 'job-' + n, prompt: '頼み ' + n, state: 'returned', calls: 1, files: [], ...(text ? { result: { text } } : {}) });

void test('一番新しい成果は開いていて、入力の写しより先に出る。前の成果と入力は折りたたむ', async () => {
  const page = await open({ jobs: [job(3), job(2, TABLE), job(1, '前の成果')] });
  const details = page.find('details').filter((node) => ['成果を開く', '頼んだ内容'].includes(page.text(page.find('summary', undefined).find((s) => page.text(node).startsWith(page.text(s))) ?? node)));
  assert.deepEqual(details.map((node) => [page.text(node).slice(0, 5), Boolean(node.props.open)]),
    [['成果を開く', true], ['頼んだ内容', false], ['成果を開く', false], ['頼んだ内容', false]]);
  assert.deepEqual(page.find('th').map((node) => page.text(node)), ['作業', '担当', '期限']);
  assert.equal(page.find('td').length, 6);
  assert.deepEqual(page.find('pre').map((node) => page.text(node)), ['担当を分けました。', '期限の無い作業が 1 つあります。', '前の成果']);
  const all = page.text();
  assert.ok(all.indexOf('会場を予約') < all.indexOf('頼み 2'), '成果が、入力の写しより先');
  assert.ok(all.includes('頼み 3'), '成果がまだ無い依頼は、頼んだ内容をそのまま出す');
});

const left = (page) => page.nodes().filter((node) => node.props['data-noah-neurons-left'] !== undefined).map((node) => page.text(node));
void test('送る前に、今日の残りと戻る時刻を 1 行で出す。読めていない時は出さない', async () => {
  const [line, ...more] = left(await open({ allowances: [day(600)] }));
  assert.equal(more.length, 0);
  assert.match(line, /^今日のクラウド · 残り 75% · .+に戻ります（.+後）$/u);
  assert.match(left(await open({ allowances: [day(1300)] }))[0], /^今日のクラウド · 新しい依頼は .+ から$/u, '足りない時は、押す前に分かる');
  assert.deepEqual(left(await open({})), []);
  assert.deepEqual(left(await open({ allowances: [] })), []);
  assert.deepEqual(left(await open({ allowances: [day(0)], profile: 'thinking', own: false })), [], 'モデルを使わない仕事では出さない');
});

void test('断った文が出ている間は、同じ事を 2 回書かない', async () => {
  const page = await open({ allowances: [day(1300)] });
  await page.change(page.find('textarea')[0], '予定');
  await page.submit(page.find('form')[0]);
  assert.deepEqual(left(page), []);
  assert.equal(page.nodes().filter((node) => node.props['data-noah-neurons-out'] !== undefined).length, 1);
});

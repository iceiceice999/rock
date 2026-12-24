import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { journal, offerFor } from '../scripts/eve-revenue-orders.mjs';
import { monthlyPlan } from '../scripts/eve-revenue-plan.mjs';
import { publicLead } from '../scripts/eve-revenue-cardputer.mjs';
import { cycle } from '../scripts/eve-revenue-run.mjs';
import { opportunityType } from '../scripts/eve-revenue-scheme.mjs';

const now = Date.parse('2026-12-21T05:00:00+09:00');

void test('月70万円の各案は実際の見積と一致し、仮の応募数と作業時間を分ける', () => {
  const plan = monthlyPlan(now, 700000, 2);
  assert.equal(plan.daysLeft, 11);
  assert.equal(plan.available, 328);
  assert.deepEqual(plan.scenarios[0], {
    quantity: 10, price: 80000, projected: 39800, orders: 18, proposals: 180,
    minutes: 4680, daily: 17, overLimit: false,
  });
  assert.equal(plan.scenarios.at(-1).overLimit, true);
  for (const s of plan.scenarios) {
    const offer = offerFor({
      requestId: '123', url: 'https://coconala.com/requests/123', open: true,
      title: '新商品のネーミング', category: 'コピー', applicants: 4,
      orderRate: 100, brief: '商品' + s.quantity + '点の企画。生成AI可。',
      budgetText: '5万円〜10万円', closesText: '2026年12月24日', deliveryText: '', remarks: [],
    }, '2026-12-21');
    assert.equal(offer.projected, s.projected);
    assert.equal(offer.applicationsForTarget, s.proposals);
    assert.equal(offer.jobsForTarget, s.orders);
  }
});

void test('日本時間の月末とうるう年、達成済み、赤字に対応する', () => {
  const last = monthlyPlan(Date.parse('2028-02-29T14:59:59Z'), 700001, 30);
  assert.equal(last.available, 0);
  assert.equal(last.daysLeft, 1);
  assert.ok(last.scenarios.every(s => s.overLimit));
  const next = monthlyPlan(Date.parse('2028-02-29T15:00:00Z'), 0, 0);
  assert.equal(next.daysLeft, 31);
  assert.ok(next.scenarios.every(s => !s.overLimit && s.proposals === 0));
});

void test('開発候補は本文確認待ち。声優募集や受付終了を除き台帳・制作・送信へ進めない', async t => {
  const root = mkdtempSync(join(tmpdir(), 'eve-month-'));
  const ledger = journal(root);
  t.after(() => { ledger.close(); rmSync(root, { recursive: true, force: true }); });
  const card = (id, title, count, status = 'あと 3 日', amount = '50万円〜100万円') =>
    '<div class="c-searchItem"><div class="c-itemInfo_title"><a href="/requests/' +
    id + '">' + title + '</a></div><span class="c-itemTileContent_inner-remainingDays">' +
    status + '</span><span class="c-itemTileContent_inner-budget">' + amount +
    '</span><i class="c-itemTileLine_emphasis-proposalCount">' + count + '</i></div>';
  const board = [
    card(101, 'API連携', 3, 'あと2日', '見積り希望'),
    card(102, '診断Webアプリ開発', 5),
    card(103, '業務自動化', 11),
    card(104, 'システム開発', 1, '募集終了'),
    card(105, 'AI使用NGのサイト制作', 0),
    card(106, '台本完備・声優募集', 2),
    card(107, '受注CSVの整形', 2, 'あと2日', '3万円'),
  ].join('');
  const options = { ledger, root, signal: AbortSignal.timeout(5000), clock: () => now,
    read: async url => { assert.equal(url, 'https://coconala.com/requests'); return board; } };
  const transferred = [];
  options.cardputer = async id => { transferred.push(id); return 'REVIEW'; };
  const result = await cycle(options);
  assert.deepEqual(result.discovery.development, [
    { id: '102', applicants: 5, ceiling: 1000000 },
    { id: '107', applicants: 2, ceiling: 30000 },
    { id: '101', applicants: 3, ceiling: null },
  ]);
  assert.equal(result.discovery.candidates, 0);
  assert.equal(result.target, 700000);
  assert.equal(result.net, null);
  assert.equal(result.gap, null);
  assert.equal(result.plan.basis, 700000);
  assert.equal(result.jobs.length, 0);
  const summary = readFileSync(join(root, 'monthly.txt'), 'utf8');
  assert.match(summary, /未接続/);
  assert.match(summary, /requests\/102/);
  assert.doesNotMatch(summary, /声優|診断Webアプリ|requests\/103/);
  await cycle(options);
  assert.deepEqual(transferred, ['102']);
  const records = JSON.parse(readFileSync(join(root, 'development.json')));
  assert.equal(records.length, 3);
  assert.equal(records[1].id, '107');
  assert.ok(!JSON.stringify(records).includes('受注CSV'));
  writeFileSync(join(root, 'STOP'), '');
  assert.deepEqual(await cycle(options), { stopped: true });
  assert.equal(opportunityType({ open: true, title: '台本の執筆' }), 'script');
});

void test('開発・個数が曖昧・人数不明・AI利用不可を単品見積から外す。USBは公開の数字のみ', () => {
  const page = {
    requestId: '123', url: 'https://coconala.com/requests/123', open: true,
    title: '新商品のネーミング', category: 'コピー', applicants: 4,
    orderRate: 100, brief: '10商品をお願いします', budgetText: '5万円〜10万円',
    closesText: '2026年12月24日', deliveryText: '', remarks: [],
  };
  const offer = changes => offerFor({ ...page, ...changes }, '2026-12-21');
  assert.equal(offer({}).price, 80000);
  assert.ok(offer({ brief: '商品10〜20点のネーミング' }).skip);
  assert.ok(offer({ applicants: null }).skip);
  assert.equal(offer({ brief: '生成AIの利用を一切許可しておりません' }), null);
  assert.equal(offer({ title: '業務自動化Webアプリ開発（ネーミング機能を含む）' }), null);
  assert.deepEqual(publicLead(page, now), ['copy', '123', 100000, 4, 3, now / 1000]);
  assert.equal(publicLead({ ...page, open: false }, now), null);
  assert.equal(publicLead({ ...page, remarks: ['AI使用禁止'] }, now), null);
  assert.equal(publicLead({ ...page, requestId: '123\nWORK OFF' }, now), null);
  assert.equal(publicLead({ ...page, title: '業務自動化Webアプリ開発' }, now)[0], 'dev');
});

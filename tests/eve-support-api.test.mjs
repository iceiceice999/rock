import assert from 'node:assert/strict';
import test from 'node:test';
import { noahRevenueConfig } from '../lib/noah-revenue-operation.ts';
import { agentId, novemberWorks, sha } from './fixtures/noah/eve-fund.mjs';
import { supportSetup } from './fixtures/noah/eve-support.mjs';

// 指示書 160 の 4.13 の模擬（GET /api/noah/support）。本物の受け口へ、提供元の署名つきの証憑を送った記録から数える。
// 金額はすべて作り話で、実際の入金ではない。外へは通信しない。台は tests/fixtures/noah/eve-support.mjs（4.11 の台の上）。
const unit = (row, name) => row.units.find((entry) => entry.unit === name);
const ours = (body) => body.agents.find((agent) => agent.agentId === agentId && agent.version === 1);

void test('per-Agent earnings per unit of compute come from the same reconciled Works as 4.11, and only reviewers can read them', async (t) => {
  const s = supportSetup(t);
  // 11 月 20 日: 収益の記録だけの仕事 4 件（4.11 と同じ。純収益 6,400・0・−500 円と、入金だけの 1 件）。計算の記録は無い。
  await novemberWorks(s);
  // 11 月 28 日: 提供元の道具を呼んだ仕事 4 件（道具の呼び出しは 1 回ずつ。作者の分は 20%）。
  s.setTime('2026-11-28T03:00:00Z');
  const a = await s.call('owner-a'), b = await s.call('owner-b', { provider: true }), c = await s.call('owner-c'), e = await s.call('owner-e');
  await s.receive(a, 'paid', 8_000);
  await s.receive(a, 'cost', 1_000); // 8,000 − 1,000 − 作者 1,400 = 5,600
  await s.receive(b, 'paid', 3_000);
  await s.receive(b, 'cost', 500); // 3,000 − 500 − 作者 500 = 2,000
  await s.receive(c, 'paid', 4_000); // 最終の費用がまだ: 照合待ち（割り算に入れない）
  assert.ok(e); // 証憑がまだ 1 枚も届いていない: 照合待ち（0 円にしない）
  s.setTime('2026-12-02T03:00:00Z');

  const { status, body } = await s.support();
  assert.equal(status, 200);
  assert.deepEqual([body.mode, body.receiving, body.overLimit, body.window.from], ['RECORD', 'connected', false, 0]);
  assert.deepEqual(body.units, [{ unit: 'works', scale: 1 }, { unit: 'toolCalls', scale: 1 }, { unit: 'modelCalls', scale: 1 },
    { unit: 'inputTokens', scale: 1_000 }, { unit: 'outputTokens', scale: 1_000 }, { unit: 'neurons', scale: 1_000 }]);
  const agent = ours(body);
  assert.deepEqual([agent.title, agent.author, agent.works, agent.countedWorks, agent.pendingWorks, agent.unverifiedWorks, agent.runningWorks],
    ['AI の道具の紹介 × 自分のブログ（金融以外）', 'noellesugar99', 8, 5, 3, 0, 0]);
  // 仕事 1 件（検収の単位）: 照合済み 5 件の (6,400 + 0 − 500 + 5,600 + 2,000) ÷ 5 = 2,700 円。照合待ち 3 件を外した暫定。
  assert.deepEqual(unit(agent, 'works'), { unit: 'works', scale: 1, measuredWorks: 8, total: 8, pairedWorks: 5, pairedNetYen: 13_500, pairedUnits: 5,
    yenPerScale: 2_700, state: 'provisional', pendingWorks: 3, unmeasuredWorks: 0 });
  // 道具の呼び出し: 呼び出しの記録と照合済みの稼ぎがそろった 2 件の (5,600 + 2,000) ÷ 2 回 = 3,800 円。収益の記録だけの 3 件は「記録なし」で外す。
  assert.deepEqual(unit(agent, 'toolCalls'), { unit: 'toolCalls', scale: 1, measuredWorks: 4, total: 4, pairedWorks: 2, pairedNetYen: 7_600, pairedUnits: 2,
    yenPerScale: 3_800, state: 'provisional', pendingWorks: 2, unmeasuredWorks: 3 });
  // 提供元のモデル・トークン・neuron は Noah が見ていないので、記録が無い（0 円・0 回にしない）。
  for (const name of ['modelCalls', 'inputTokens', 'outputTokens', 'neurons']) assert.deepEqual([unit(agent, name).measuredWorks, unit(agent, name).yenPerScale], [0, null], name);
  // 仕事の無い Agent は、全部 0 で算定不能。
  const a8 = body.agents.find((entry) => entry.agentId === 'affiliate:ai-agent-cloud:blog:a8');
  assert.deepEqual([a8.works, unit(a8, 'works').yenPerScale, unit(a8, 'works').state], [0, null, 'unobserved']);

  // 支援の候補: 作者は 1 人（今の登録）。稼ぎは作者の Agent の全部を、同じ単位どうしだけ足す。最後に使われた日は 11 月 28 日の仕事。
  assert.deepEqual(body.order, ['rebuilds', 'inheritedByOthers', 'inheritedAgents', 'usedRuns', 'combinations', 'author']);
  assert.equal(body.authors.length, 1);
  const [author] = body.authors;
  assert.deepEqual([author.author, author.maintenance.combinations, author.maintenance.versions, author.maintenance.rebuilds, author.maintenance.lastUsedAt],
    ['noellesugar99', 3, 4, 1, Date.parse('2026-11-28T03:00:00Z')]);
  assert.deepEqual(author.inherited, { agents: 1, byOthers: 0, usedRuns: 0 });
  assert.deepEqual([unit({ units: author.earnings }, 'works').yenPerScale, unit({ units: author.earnings }, 'toolCalls').yenPerScale], [2_700, 3_800]);
  assert.deepEqual(body.excluded, { eveLines: 0 });

  // 持ち主・口座・提供元・証憑・仕事の ID・送った証明は返さない。お金を動かす項目も無い。
  const text = JSON.stringify(body);
  for (const secret of ['owner-a', 'owner-e', 'account-owner-a', 'sample-issuer', 'external-support-r1', sha('voucher/support-r1'), a.workId, a.dispatchProof]) {
    assert.ok(!text.includes(secret), secret);
  }
  assert.ok(!/payout|transfer|stake|bank|deposit|振込|支援する/.test(text), 'a record-only screen has no money fields');

  // 審査者でなければ見えない（サインインしていない人も 404）。読むだけの入口なので、GET 以外は受けない。
  assert.equal((await s.support('owner-a')).status, 404);
  assert.equal((await s.support(null)).status, 404);
  assert.deepEqual((await s.support('owner-a')).body, { error: '見つかりません。' });
  assert.equal((await s.support('reviewer-1', 'POST')).status, 405);
  assert.equal((await s.support('reviewer-2')).status, 200);
  // 読んでも何も書かない（仕事の行と証憑は同じまま）。
  const before = s.f.sql.prepare('SELECT id, payload FROM work_jobs ORDER BY id').all();
  await s.support();
  assert.deepEqual(s.f.sql.prepare('SELECT id, payload FROM work_jobs ORDER BY id').all(), before);
});

void test('with no Works every Agent is unobserved, an unconfigured receiver says so, and too many Works give no partial totals', async (t) => {
  const s = supportSetup(t, { revenueConfig: noahRevenueConfig({}) });
  const empty = (await s.support()).body;
  assert.deepEqual([empty.receiving, empty.overLimit, empty.agents.length], ['unconfigured', false, 3]);
  assert.ok(empty.agents.every((agent) => agent.works === 0 && agent.units.every((row) => row.yenPerScale === null && row.state === 'unobserved')));
  assert.deepEqual(empty.authors.map((a) => [a.author, a.maintenance.rebuilds, a.inherited.agents, a.maintenance.lastUsedAt]),
    [['noellesugar99', 1, 1, Date.parse('2026-11-25T07:54:41.761Z')]], 'the maintenance record and the inheritance come from the registered files and the A8 run');
  assert.ok(empty.authors[0].earnings.every((row) => row.yenPerScale === null));

  // 2,001 件の収益の仕事: 一部だけの数を出さない。保守の記録と受け継がれた数は、組み合わせのファイルから出る。
  const insert = s.f.sql.prepare('INSERT INTO work_jobs (id,user_id,payload,revision,updated_at) VALUES (?,?,?,0,?)');
  const at = new Date(s.f.time()).toISOString();
  const blank = JSON.stringify({ templateId: 'noah-revenue-operation', createdAt: at, noahRevenue: { schema: 'noah-work-revenue/1', combinationId: agentId, version: 1, receipts: [] } });
  for (let i = 0; i < 2_001; i++) insert.run('w' + i, 'owner-' + (i % 7), blank, at);
  const over = (await s.support()).body;
  assert.deepEqual([over.overLimit, over.agents.length, over.authors.length], [true, 0, 1]);
  assert.deepEqual([over.authors[0].earnings, over.authors[0].maintenance.lastUsedAt, over.authors[0].maintenance.rebuilds], [null, null, 1]);
});

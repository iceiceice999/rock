// 試算の評価額の段 1（codex/tasks/203 の 3.1〜3.4・3.6。設計は docs/noah/agent-market.md の 3 章）。
// 期待の数は、式から手で計算した値。金額は作り話で、実際の入金ではない。外へは通信しない。
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import test from 'node:test';

import { eveAgentRevenue, eveJstMonthRange, eveRevenueWorks } from '../lib/eve-fund-revenue.ts';
import { NOAH_WORTH_RULES_V1, noahMonthlyNet, noahPedigreeValuation, noahValuationBacktest } from '../lib/noah-agent-valuation.ts';
import { NOAH_WORTH_RULES, noahValuation } from '../lib/noah-agent-worth.ts';
import { noahGenomeBook, noahGenomeFuse, noahGenomeRoot } from '../lib/noah-genome.ts';
import { screen } from './fixtures/noah/screen.mjs';
import { site, fundSetup, novemberWorks } from './fixtures/noah/eve-fund.mjs';

const near = (actual, expected, tolerance, note = '') => assert.ok(Math.abs(actual - expected) <= tolerance, `${note} 期待 ${expected}、実際 ${actual}`);
const at = (iso) => Date.parse(iso);
const hex = (seed) => seed.repeat(64).slice(0, 64);
let counter = 0;
const receipt = (stage, amountYen, observedAt) => {
  const ref = String(++counter).padStart(4, '0');
  return { stage, source: { approved: 'asp-approval', paid: 'bank-deposit', cost: 'final-work-cost' }[stage], amountYen,
    reference: hex(ref.replace(/[^a-f0-9]/g, 'a') + 'f'), evidenceSha256: hex(ref.replace(/[^a-f0-9]/g, 'b') + 'e'), observedAt };
};
/** 収益の仕事 1 件（work_jobs の 1 行）。作者との関係は self（作者の分なし）。tests/eve-fund-revenue.test.mjs と同じ形。 */
function row({ owner = 'owner-a', agentId = 'agent-x', version = 1, createdAt, receipts = [] }) {
  return {
    owner,
    job: {
      id: crypto.randomUUID(), title: '収益記録', templateId: 'noah-revenue-operation', revision: 1, status: 'review', steps: [], events: [],
      plan: { schemaVersion: 1, objective: '収益記録', approvalGates: [] },
      createdAt: new Date(createdAt).toISOString(), updatedAt: new Date(createdAt).toISOString(),
      noahRevenue: { schema: 'noah-work-revenue/1', combinationId: agentId, version, author: { kind: 'person', id: 'author-x' }, authorRelation: 'self', issuer: 'signed-provider', receipts },
    },
  };
}

void test('月ごとの純収入: 最初の仕事の月から。締まっていない月・照合待ちの月は並べない。入金の無い月は 0 円。版を足す', () => {
  const sep = at('2026-09-10T03:00:00Z'), nov = at('2026-11-05T03:00:00Z'), dec = at('2026-12-03T03:00:00Z'), jan = at('2027-01-10T03:00:00Z'), feb = at('2027-02-03T03:00:00Z');
  const works = eveRevenueWorks([
    row({ agentId: 'agent-y', createdAt: at('2026-08-01T03:00:00Z'), receipts: [receipt('paid', 50_000, at('2026-08-01T03:00:00Z')), receipt('cost', 0, at('2026-08-01T03:00:00Z'))] }), // 別の Agent
    row({ createdAt: sep, receipts: [receipt('paid', 10_000, sep), receipt('cost', 2_000, sep)] }), // 9 月: 8,000
    row({ owner: 'owner-b', version: 2, createdAt: nov, receipts: [receipt('paid', 5_000, nov), receipt('cost', 1_000, nov)] }), // 11 月: 4,000（版 2）
    row({ owner: 'owner-c', createdAt: nov, receipts: [receipt('paid', 3_000, nov), receipt('cost', 500, nov)] }), // 11 月: 2,500（版 1）
    row({ createdAt: dec, receipts: [receipt('paid', 7_000, dec)] }), // 12 月: 費用がまだ（照合待ち）
    row({ createdAt: jan, receipts: [receipt('paid', 1_000, jan), receipt('cost', 1_000, jan)] }), // 1 月: 0
    row({ createdAt: feb, receipts: [receipt('paid', 9_000, feb), receipt('cost', 0, feb)] }), // 2 月: まだ締まっていない
  ]);
  const until = eveJstMonthRange('2027-02').start;
  const net = noahMonthlyNet(works, 'agent-x', until);
  assert.deepEqual(net, { months: ['2026-09', '2026-10', '2026-11', '2027-01'], netYen: [8_000, 0, 6_500, 0], pendingMonths: ['2026-12'] });
  // 入金の数え方は eveAgentRevenue と同じ: 並べた月の合計 ＝ 同じ期間の eveAgentRevenue の合計（照合待ちは、どちらも数えない）。
  const whole = eveAgentRevenue(works.filter((work) => work.agentId === 'agent-x'), { from: eveJstMonthRange('2026-09').start, to: until });
  assert.equal(net.netYen.reduce((a, b) => a + b, 0), whole.reduce((a, b) => a + b.netYen, 0));
  assert.equal(whole.reduce((a, b) => a + b.netYen, 0), 14_500);
  // until が 1 月の途中なら、1 月は締まっていないので並べない。
  assert.deepEqual(noahMonthlyNet(works, 'agent-x', at('2027-01-15T00:00:00+09:00')).months, ['2026-09', '2026-10', '2026-11']);
  // 仕事の無い Agent は、何も並べない（0 円の月を作らない）。
  assert.deepEqual(noahMonthlyNet(works, 'agent-z', until), { months: [], netYen: [], pendingMonths: [] });
});

void test('親からの見込み: 血の割合で平均する。親から先に計算する。同じ個体の前の版は、親に数えない', () => {
  const book = noahGenomeBook();
  const a = book.add(noahGenomeRoot({ ref: 'a@1', born: '2026-12-05', maker: 'm', topic: 'money' }));
  const b = book.add(noahGenomeRoot({ ref: 'b@1', born: '2026-12-05', maker: 'm', topic: 'words' }));
  const part = book.add(noahGenomeRoot({ ref: 'p:tool@x', born: '2026-12-05', maker: 'm', topic: 'words' }));
  const c1 = book.add(noahGenomeFuse({ ref: 'c@1', born: '2026-12-05', maker: 'm', topic: 'money', units: [{ key: '1', by: a }, { key: '2', by: b }] }));
  const records = { a: { monthlyNetYen: Array(12).fill(100_000), topBuyerShare: 0 }, b: { monthlyNetYen: Array(12).fill(50_000), topBuyerShare: 0 } };
  const recordOf = (line) => records[line] ?? null;
  // 生まれたばかり。親の見込みは 月 10 万円と 5 万円（血は半分ずつ）→ 75,000 × 25 % ＝ 18,750 円。設計書（agent-genome.md）の 7.2 の表と同じ。
  const born = noahPedigreeValuation(c1, book.lookup, recordOf);
  assert.deepEqual(born.pedigree.map((p) => [p.line, p.share, p.expectedMonthlyYen]), [['a', 0.5, 100_000], ['b', 0.5, 50_000]]);
  assert.equal(born.valuation.basis, 'pedigree');
  assert.equal(born.valuation.expectedMonthlyYen, 18_750);
  assert.equal(born.valuation.midYen, 250_000);
  // 版 2: 前の版（c@1）の単位を受け継ぎ、つなぎ目（自分の単位）と、記録の無い部品を足す。血は a・b・c@1・部品が 1/4 ずつ。
  // c@1 は同じ個体の前の版なので、親に数えない。部品は入金の記録が無いので 0 円。親からの見込み ＝ 0.25 × 100,000 ＋ 0.25 × 50,000 ＝ 37,500。
  const c2 = book.add(noahGenomeFuse({ ref: 'c@2', born: '2026-12-05', maker: 'm', topic: 'money', previous: c1,
    units: [{ key: '1', inherit: 'a@1' }, { key: '2', inherit: 'b@1' }, { key: 'glue' }, { key: '3', by: part }] }));
  const memo = new Map();
  const second = noahPedigreeValuation(c2, book.lookup, recordOf, NOAH_WORTH_RULES, memo);
  assert.deepEqual(second.pedigree.map((p) => p.line).sort((x, y) => x.localeCompare(y)), ['a', 'b', 'p:tool']);
  assert.equal(second.pedigree.find((p) => p.line === 'p:tool').expectedMonthlyYen, 0);
  near(second.valuation.pedigreeMonthlyYen, 37_500, 1e-6);
  near(second.valuation.expectedMonthlyYen, 9_375, 1e-6, '37,500 × 25 %');
  // 親は 1 回だけ計算して、memo に残る。
  assert.deepEqual([...memo.keys()].sort((x, y) => x.localeCompare(y)), ['a@1', 'b@1', 'p:tool@x']);
  // 自分にも 3 か月の記録がある時は、自分の実績（信じる重さ 50 %）と混ぜる: 0.5 × 60,000 ＋ 0.5 × 0.25 × 75,000 ＝ 39,375（7.2 の表の (j)）。
  records.c = { monthlyNetYen: [60_000, 60_000, 60_000], topBuyerShare: 0 };
  const mixed = noahPedigreeValuation(c1, book.lookup, recordOf);
  assert.equal(mixed.valuation.basis, 'mixed');
  assert.equal(mixed.valuation.expectedMonthlyYen, 39_375);
});

void test('検算: その月より前の月だけで見込みを出し、実績と比べる。毎月同じ額でも、記録が 12 か月に届くまでは見込みが小さい', () => {
  // 毎月 10 万円 × 15 か月。4 か月目（i = 3）から 12 か月を答え合わせする。ゆれは 0 なので、幅も 0。
  // 見込み ＝ √(i ÷ 12) × 100,000（i < 12）。誤差 ＝ 50,000・42,265・35,450・29,289・23,624・18,350・13,397・8,713・4,257・0・0・0。
  // 誤差の平均 ＝ 225,345 ÷ 12 ＝ 18,778.75 → 18,779 円。ピンボール損失 ＝ 誤差 × 0.5（3 つの値が同じ時）→ 合計 112,675 ÷ 12 → 9,390 円。
  const flat = noahValuationBacktest(Array(15).fill(100_000));
  assert.deepEqual(flat.rows.map((r) => r.quantiles.p50Yen), [50_000, 57_735, 64_550, 70_711, 76_376, 81_650, 86_603, 91_287, 95_743, 100_000, 100_000, 100_000]);
  assert.deepEqual(flat.formula, { months: 12, hits: 3, hitRate: 0.25, meanAbsErrorYen: 18_779, meanPinballYen: 9_390 });
  // 「前の月と同じ額」は、毎月同じ額なら、誤差 0・当たり 100 %。
  assert.deepEqual(flat.naive, { months: 12, hits: 12, hitRate: 1, meanAbsErrorYen: 0, meanPinballYen: 0 });
  assert.equal(flat.formulaBetter, false);
  // 記録が 12 か月を超えた月からは、式も誤差 0・当たり。
  assert.deepEqual(flat.rows.slice(-3).map((r) => [r.score.errorYen, r.score.hit]), [[0, true], [0, true], [0, true]]);

  // 幅: 月 [90,000, 100,000, 110,000] の次の月（実績 120,000）。ゆれ 10,000 → 幅 ±12,800。見込み ＝ 0.5 × 100,000 ＝ 50,000。
  const step = noahValuationBacktest([90_000, 100_000, 110_000, 120_000]);
  assert.deepEqual(step.rows[0].quantiles, { p10Yen: 37_200, p50Yen: 50_000, p90Yen: 62_800 });
  assert.deepEqual(step.rows[0].naive, { p10Yen: 97_200, p50Yen: 110_000, p90Yen: 122_800 });
  assert.equal(step.rows[0].naiveScore.hit, true);
  assert.equal(step.rows[0].score.errorYen, 70_000);
  // 3 か月より短い記録は、答え合わせしない。
  assert.deepEqual(noahValuationBacktest([1, 2, 3]).formula, { months: 0, hits: 0, hitRate: null, meanAbsErrorYen: null, meanPinballYen: null });
  assert.equal(noahValuationBacktest([]).formulaBetter, null);
});

void test('第 1 版の決まり: 設計書（agent-genome.md）の 7.2 の表の 9 行と同じ答え。36 か月は 2.6 年（第 2 版は 3.2 年）。検算も 2 つの版で出せる', () => {
  const v1 = (record, parents = []) => noahValuation(record, parents, NOAH_WORTH_RULES_V1);
  const twelve = v1({ monthlyNetYen: Array(12).fill(100_000), topBuyerShare: 0 });
  assert.deepEqual([twelve.expectedMonthlyYen, twelve.years, twelve.lowYen, twelve.midYen, twelve.highYen], [100_000, 2.3, 2_300_000, 2_800_000, 3_200_000]);
  const long = v1({ monthlyNetYen: Array(24).fill(100_000), topBuyerShare: 0 });
  near(long.years, 2.6, 1e-9);
  assert.equal(long.midYen, 3_100_000);
  const swing = v1({ monthlyNetYen: Array.from({ length: 12 }, (_, i) => (i % 2 ? 200_000 : 0)), topBuyerShare: 0 });
  near(swing.years, 1.15, 1e-9);
  assert.equal(swing.midYen, 1_400_000);
  const falling = v1({ monthlyNetYen: [...Array(9).fill(100_000), ...Array(3).fill(50_000)], topBuyerShare: 0 });
  assert.equal(falling.expectedMonthlyYen, 87_500);
  near(falling.years, 1.5, 0.01);
  assert.equal(falling.midYen, 1_600_000);
  const unknown = v1({ monthlyNetYen: Array(12).fill(100_000), topBuyerShare: null });
  near(unknown.years, 1.15, 1e-9);
  assert.equal(unknown.midYen, 1_400_000);
  const young = v1({ monthlyNetYen: [60_000, 60_000, 60_000], topBuyerShare: 0 });
  assert.deepEqual([young.expectedMonthlyYen, young.midYen], [30_000, 610_000]);
  near(young.years, 1.7, 1e-12);
  const born = v1({ monthlyNetYen: [], topBuyerShare: 0 }, [{ share: 0.5, expectedMonthlyYen: 100_000 }, { share: 0.5, expectedMonthlyYen: 50_000 }]);
  assert.deepEqual([born.expectedMonthlyYen, born.lowYen, born.midYen, born.highYen], [18_750, 110_000, 250_000, 430_000]);
  near(born.years, 1.1, 1e-12);
  assert.equal(v1({ monthlyNetYen: [], topBuyerShare: 0 }).ok, false, '記録も親の実績も無い');
  assert.equal(v1({ monthlyNetYen: [-1000, -2000], topBuyerShare: 0 }).ok, false, '入金が費用を上回っていない');
  // 36 か月: 第 1 版は 2.6 年（上限）、第 2 版は 3.2 年。
  near(v1({ monthlyNetYen: Array(36).fill(100_000), topBuyerShare: 0 }).years, 2.6, 1e-9);
  near(noahValuation({ monthlyNetYen: Array(36).fill(100_000), topBuyerShare: 0 }).years, 3.2, 1e-9);

  // 検算の 2 つの版。急な伸び（10 万円 × 9 か月の後に、30 万円 × 4 か月）の最後の月（i = 12）: 第 2 版は直近 3 か月を 20 万円として数え、
  // 月の見込み 125,000 円。第 1 版は抑えないので 150,000 円。実績は 300,000 円。
  const spike = [...Array(9).fill(100_000), ...Array(4).fill(300_000)];
  const second = noahValuationBacktest(spike), first = noahValuationBacktest(spike, NOAH_WORTH_RULES_V1);
  assert.equal(second.rows.at(-1).quantiles.p50Yen, 125_000);
  assert.equal(first.rows.at(-1).quantiles.p50Yen, 150_000);
  // 急な伸びが無い月（i = 3〜10）は、2 つの版で同じ見込み。
  assert.deepEqual(second.rows.slice(0, 8).map((r) => r.quantiles), first.rows.slice(0, 8).map((r) => r.quantiles));
});

/** 画面の fetch を、本物の API へ渡す（tests/eve-fund-ui.test.mjs と同じ形）。 */
function connect(s, user) {
  return async (req) => {
    s.as(user);
    const response = await s.fund(new Request(site + req.url, { method: req.method, headers: { ...req.headers, origin: site }, ...(req.body === undefined ? {} : { body: JSON.stringify(req.body) }) }));
    return { status: response.status, body: await response.json() };
  };
}

void test('審査者の画面: 評価額を 2 つの元の数で、名前を分けて出す。名義に入る額は「まだ記録がありません」（0 円と書かない）', async (t) => {
  const s = fundSetup(t);
  const { d } = await novemberWorks(s);
  // 11 月は、d の費用がまだなので照合待ち。並べないので、評価額は出せない（理由を出す）。
  s.setTime('2026-12-02T03:00:00Z');
  const pending = await s.get();
  const before = s.agent(pending.body).worth;
  assert.deepEqual([before.months, before.pendingMonths], [[], ['2026-11']]);
  assert.equal(before.whole.ok, false);
  assert.equal(before.title, null);
  assert.equal(before.laborRecorded, false);
  // d の費用 1,000 円が 11 月に届く → 11 月の純収益 ＝ 6,400 ＋ 0 − 500 ＋（5,000 − 1,000 − 作者の分 800）＝ 9,100 円。
  s.setTime('2026-11-25T03:00:00Z');
  await s.deliver(d, 'cost', 1_000);
  s.setTime('2026-12-02T03:00:00Z');
  const { body } = await s.get();
  const worth = s.agent(body).worth;
  assert.deepEqual([worth.months, worth.netYen, worth.pendingMonths], [['2026-11'], [9_100], []]);
  // 1 か月: 信じる重さ √(1/12) ＝ 0.288675 → 月の見込み 2,626.9 円。年数 ＝ 1.1 ＋（2.3 × 0.5 − 1.1）× 0.288675 ＝ 1.11443（買い手の記録なし → 1 人として数える）。
  // 2,626.9 × 12 × 1.11443 ＝ 35,130 → 上から 2 けたで 35,000 円。
  near(worth.whole.expectedMonthlyYen, 2_626.94, 0.01);
  near(worth.whole.years, 1.11443, 0.0001);
  assert.equal(worth.whole.midYen, 35_000);
  assert.ok(worth.whole.notes.some((note) => note.includes('一番大きい買い手 記録なし（1 人として数える）')));

  const page = screen({ fetch: connect(s, 'reviewer-1'), now: s.f.time() }).mount('components/noah-fund-review.tsx');
  await page.flush();
  const text = page.text();
  for (const expected of ['試算の評価額（Agent 全体の純収益から）', '35,000 円', '試算の評価額（名義に入る額から）', 'まだ記録がありません',
    '0 円ではありません', '売買に使うのは、こちらの数です', '手間の記録なし（引いていません）', '帳簿の値 ＝ 今までに確かめた額', '試算の評価額 ＝ これからの見込み × 年数',
    '第 2 版（今の式）', '第 1 版の決まり', '前の月と同じ額']) {
    assert.ok(text.includes(expected), expected);
  }
  assert.ok(!/名義に入る額から）\s*0 円/u.test(text), '名義に入る額を 0 円と書かない');
});

void test('公開チャート以外の一般画面と、権限のない運営APIの返事には評価額を出さない', async (t) => {
  const s = fundSetup(t);
  await novemberWorks(s);
  s.setTime('2026-12-02T03:00:00Z');
  // 審査者でない人・サインインしていない人には、入口ごと 404。返事に評価額は無い。
  for (const user of ['owner-a', null]) {
    s.as(user);
    const response = await s.fund(new Request(site + '/api/noah/fund'));
    assert.equal(response.status, 404);
    const raw = await response.text();
    assert.ok(!/評価額|worth|midYen|valuation/u.test(raw), raw);
  }
  // 評価額の式を読む file は、審査者だけの入口と画面、通信しない関数だけ。本人が公開を決めたAgent詳細チャートだけを一般画面の例外にする。
  const root = new URL('../', import.meta.url);
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(new URL(dir, root))) {
      const path = `${dir}${name}`;
      if (statSync(new URL(path, root)).isDirectory()) walk(`${path}/`);
      else if (/\.(ts|tsx|mjs|js)$/u.test(name)) files.push(path);
    }
  };
  for (const dir of ['app/', 'components/', 'lib/']) walk(dir);
  const allowed = new Set(['lib/noah-agent-worth.ts', 'lib/noah-agent-valuation.ts', 'lib/eve-fund-api.ts', 'components/noah-fund-review.tsx',
    'lib/noah-title-income.ts', 'lib/noah-title-eligible.ts', 'lib/noah-forecast-league.ts']);
  const importers = files.filter((path) => /from ['"][^'"]*noah-agent-(worth|valuation)(\.ts)?['"]/u.test(readFileSync(new URL(path, root), 'utf8')));
  assert.deepEqual(importers.filter((path) => !allowed.has(path)), []);
  const words = files.filter((path) => !path.startsWith('lib/') && !path.startsWith('app/noah/review/') && path !== 'components/noah-fund-review.tsx'
    && path !== 'components/noah-agent-market-chart.tsx' && readFileSync(new URL(path, root), 'utf8').includes('評価額'));
  assert.deepEqual(words, []);
  // 審査者だけの入口を動かす（型ではなく値を読む）のは、運営の route だけ。
  const fundApi = files.filter((path) => /^import (?!type )[^;]*from ['"][^'"]*eve-fund-api(\.ts)?['"]/mu.test(readFileSync(new URL(path, root), 'utf8')));
  for (const path of fundApi) assert.ok(path.startsWith('app/api/noah/fund/') || path === 'components/noah-fund-review.tsx' || path === 'lib/eve-fund-api.ts', path);
});


void test('公開チャートは評価額の幅と根拠を一緒に表示する', async () => {
  const page = screen({ fetch: async () => ({ body: {
    estimate: { low: 12000, mid: 36000, high: 72000 },
    months: [{ month: '2026-11', amount: -5000 }],
    versionDates: [Date.UTC(2026, 10, 10)],
    transferDates: [Date.UTC(2026, 10, 20)],
    test: true,
  } }) }).mount('components/noah-agent-market-chart.tsx', { agentRef: 'test-agent' });
  await page.flush();
  for (const expected of ['試験データ', '￥12,000', '￥36,000', '￥72,000', '確定入金と記録の長さ', '実際の値段は、売る人と買う人が決めます。', '版の更新', '名義の移転']) {
    assert.ok(page.text().includes(expected), expected);
  }
  assert.match(page.text(), /-￥5,000/u);
});

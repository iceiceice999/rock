import test from 'node:test';
import assert from 'node:assert/strict';
import { eveReadResults } from '../lib/eve-part-results.ts';
import { eveEarnTrial } from '../lib/eve-earn-trial.ts';

const DAY = 86_400_000;
const START = Date.parse('2026-01-01T00:00:00Z');
const NOW = Date.parse('2026-01-20T00:00:00Z');
const DAILY = '日付,クリック,発生,承認,承認報酬\n';
const RENTRACKS = '売上日時,売上番号,報酬額,状況\n';

// eveEarnTrial only reads these stable fields; no network or real account is involved.
const combination = /** @type {import('../lib/eve-combination.ts').EveCombination} */ ({
  schema: 'eve-combination/1', id: 'trial-combination', version: 1, title: 'trial', blueprint: 'trial-blueprint',
  origin: 'template', demand: null, author: { kind: 'eve' }, finance: false, keepForSelf: [],
  budget: { perRunYen: 0, trialYen: 0 },
  steps: [
    { id: 'publish:blog', kind: 'auto', label: 'publish', capability: 'publish.blog' },
    { id: 'export:asp-a8', kind: 'human', label: 'export', after: ['publish:blog'] },
    { id: 'track', kind: 'auto', label: 'track', capability: 'tracking.results', after: ['export:asp-a8'] },
  ],
  exit: { step: 'track', material: '成果・売上の集計', source: 'external', counts: 'approved-or-paid' },
});

function step(id, state, output) {
  return { id, state, reason: '', at: new Date(START).toISOString(), ...(output === undefined ? {} : { output }), costYen: 0, ms: 0 };
}

function run(id, { url, csv, costYen = 0, trackOutput } = {}) {
  const steps = {
    'publish:blog': step('publish:blog', url ? 'done' : 'owner', url ? { url } : undefined),
    'export:asp-a8': step('export:asp-a8', csv === undefined ? 'waiting' : 'done', csv),
    track: step('track', 'done', trackOutput ?? (csv === undefined ? undefined : eveReadResults({ csv }))),
  };
  return /** @type {import('../lib/eve-combination-run.ts').EveRun} */ ({
    schema: 'eve-run/1', runId: id, combinationId: combination.id, version: 1,
    startedAt: new Date(START).toISOString(), updatedAt: new Date(START).toISOString(),
    inputs: {}, steps, owner: url ? [{ step: 'publish:blog', at: new Date(START).toISOString(), sha256: '0'.repeat(64) }] : [], costYen,
  });
}

void test('公開 URL と重なる daily CSV は一意に数え、実費と seed 0 の allowance を集計する', () => {
  const first = DAILY + '2026-01-02,10,1,0,0\n2026-01-03,20,2,1,100\n';
  const second = DAILY + '2026-01-03,20,2,1,100\n2026-01-04,30,1,1,200\n';
  const one = run('r1', { url: 'https://example.test/article', csv: first, costYen: 10 });
  const two = run('r2', { url: 'https://example.test/article', csv: second, costYen: 20 });
  const result = eveEarnTrial([{ combination, run: one }, { combination, run: one }, { combination, run: two }], NOW);
  assert.equal(result.outputs, 1, '同じ URL は一度だけ');
  assert.equal(result.clicks, 60, '重なった 1 日を二重計上しない');
  assert.equal(result.approved, 2);
  assert.equal(result.approvedYen, 300);
  assert.equal(result.costYen, 30, '同じ runId の履歴も二重計上しない');
  assert.equal(result.allowanceYen, 270, 'seed 0 + 承認収益 - 実費');
  assert.equal(result.decision, 'scale');
});

void test('本人が返した異なる publish URL 10 件は stop 判定の出力数になる', () => {
  const csv = DAILY + '2026-01-02,19,0,0,0\n';
  const history = Array.from({ length: 10 }, (_, i) => ({
    combination,
    run: run(`stop-${i}`, { url: `https://example.test/article-${i}`, csv }),
  }));
  const result = eveEarnTrial(history, START + 14 * DAY);
  assert.equal(result.outputs, 10);
  assert.equal(result.clicks, 19);
  assert.equal(result.approved, 0);
  assert.equal(result.approvedYen, 0);
  assert.equal(result.decision, 'stop');
  assert.match(result.reason, /14日/u);
});

void test('rentracks はクリック未測定を null のままにし、承認と実費だけで scale できる', () => {
  const csv = RENTRACKS + '2026-01-02,sale-1,200,承認\n';
  const result = eveEarnTrial([{ combination, run: run('sale', { url: 'https://example.test/sale', csv, costYen: 100 }) }], NOW);
  assert.equal(result.clicks, null);
  assert.equal(result.approved, 1);
  assert.equal(result.approvedYen, 200);
  assert.equal(result.costYen, 100);
  assert.equal(result.allowanceYen, 100);
  assert.equal(result.decision, 'scale');
  assert.match(result.reason, /増や/u);
});

void test('欠けた実費は null と待つにし、0 円と推測しない', () => {
  const missingCost = run('missing-cost', {
    url: 'https://example.test/missing-cost',
    csv: DAILY + '2026-01-02,1,1,1,100\n',
  });
  delete missingCost.costYen;
  const result = eveEarnTrial([{ combination, run: missingCost }], NOW);
  assert.equal(result.costYen, null);
  assert.equal(result.allowanceYen, 0);
  assert.equal(result.decision, 'wait');
  assert.match(result.reason, /実費/u);
});

void test('同じ売上番号は一度だけ。保留から承認になった同じ行は承認側を採る', () => {
  const pending = RENTRACKS + '2026-01-02,sale-1,200,保留\n';
  const approved = RENTRACKS + '2026-01-02,sale-1,200,承認\n2026-01-03,sale-2,50,承認\n';
  const result = eveEarnTrial([
    { combination, run: run('pending', { url: 'https://example.test/sale#one', csv: pending, costYen: 0 }) },
    { combination, run: run('approved', { url: 'https://example.test/sale#two', csv: approved, costYen: 0 }) },
  ], NOW);
  assert.equal(result.outputs, 1, 'fragment差分も同じ公開物');
  assert.equal(result.clicks, null);
  assert.equal(result.approved, 2);
  assert.equal(result.approvedYen, 250);
});

void test('CSV の空欄やハイフンは 0 にせず、未測定として待つ', () => {
  const csv = DAILY + '2026-01-02,,1,-,\n';
  const result = eveEarnTrial([{ combination, run: run('blank', { url: 'https://example.test/blank', csv }) }], NOW);
  assert.equal(result.approved, null);
  assert.equal(result.clicks, null);
  assert.equal(result.decision, 'wait');
});

void test('CSV と範囲だけの集計が部分重複する時は合算せず待つ', () => {
  const first = run('aggregate-1', { url: 'https://example.test/aggregate-1', trackOutput: {
    format: 'daily', clicks: 10, occurred: 1, approved: 1, pending: 0, rejected: 0, approvedYen: 100, pendingYen: 0, currency: 'JPY', rows: 1, from: '2026-01-01', to: '2026-01-03',
  } });
  const second = run('aggregate-2', { url: 'https://example.test/aggregate-2', trackOutput: {
    format: 'daily', clicks: 20, occurred: 1, approved: 1, pending: 0, rejected: 0, approvedYen: 200, pendingYen: 0, currency: 'JPY', rows: 1, from: '2026-01-03', to: '2026-01-05',
  } });
  const result = eveEarnTrial([{ combination, run: first }, { combination, run: second }], NOW);
  assert.equal(result.approved, null);
  assert.equal(result.approvedYen, null);
  assert.equal(result.decision, 'wait');
  assert.match(result.reason, /重なった記録/u);
});

void test('実費の合計が safe integer を越えた時は不明に倒す', () => {
  const first = run('overflow-1', { url: 'https://example.test/overflow-1', csv: DAILY + '2026-01-02,1,0,0,0\n', costYen: Number.MAX_SAFE_INTEGER });
  const second = run('overflow-2', { url: 'https://example.test/overflow-2', csv: DAILY + '2026-01-03,1,0,0,0\n', costYen: Number.MAX_SAFE_INTEGER });
  const result = eveEarnTrial([{ combination, run: first }, { combination, run: second }], NOW);
  assert.equal(result.costYen, null);
  assert.equal(result.decision, 'wait');
});

void test('同じ日の成果を日別と売上明細の両方で受け取っても二重に数えない', () => {
  const daily = { combination, run: run('daily', { csv: DAILY + '2026-01-02,3,1,1,200\n' }) };
  const sales = { combination, run: run('sale', { csv: RENTRACKS + '2026-01-02,sale-1,200,承認\n' }) };
  for (const history of [[daily, sales], [sales, daily]]) {
    const result = eveEarnTrial(history, NOW);
    assert.equal(result.decision, 'wait');
    assert.equal(result.approved, null);
    assert.equal(result.approvedYen, null);
    assert.equal(result.allowanceYen, 0);
  }
});

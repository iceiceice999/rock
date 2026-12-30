import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareRows, verifyComparison, parsePreviousCsv } from '../lib/eve-work-compare.ts';
import { comparisonDetail, resultFile, workView } from '../lib/eve-work-store.ts';
import { eveWorkApi } from '../lib/eve-work-api.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const row = { company: '見本社', plan: 'ライト', previous: 1000, tax: 'included', url: 'https://example.com/' };
const page = { text: 'ライト 月額 1,200円（税込）', observedAt: '2026-12-29T00:00:00.000Z' };

await test('Only normal monthly prices count, including when the condition is on its own line', () => {
  for (const text of ['年払い\n' + page.text, page.text + '\n※年払いの場合のみ',
    page.text + '\n初月キャンペーン', page.text + '\n1年契約が必要', 'ライト 月額 1,200円（税抜）']) {
    const price = compareRows([row], [{ ...page, text }]);
    assert.equal(price.status, 'failed');
    assert.equal(price.rows[0].current, null);
    assert.equal(price.rows[0].delta, null);
  }
});

await test('Eve and Noah deliver the same checked CSV, including an unconfirmed row', async () => {
  const input = [row, { ...row, plan: 'ベーシック' }, { ...row, plan: 'プロ' }];
  const pages = [page, { ...page, text: 'ベーシック\n月額 900円\n税込' }, { ...page, text: 'プロ 年額 12,000円（税込）' }];
  const result = compareRows(input, pages);
  assert.equal(result.status, 'partial');
  assert.deepEqual(result.rows.map(item => item.delta), [200, -100, null]);
  assert.equal(verifyComparison(input, pages, result), true);
  assert.equal(verifyComparison(input, pages, { ...result, csv: result.csv.replace('1200', '3400') }), false);
  assert.deepEqual(parsePreviousCsv(result.csv).map(item => item.previous), [1200, 900, 1000]);
  const file = await resultFile(result.csv);
  const receipt = { verified: 2, fileSha256: file.sha256 };
  const job = { id: 'fixture', eveCloudWork: { rows: input, results: result.rows, csv: result.csv, receipt } };
  const view = await workView(job);
  const detail = await comparisonDetail(job);
  assert.equal(view.csv, result.csv);
  assert.deepEqual(Buffer.from(detail.cloudFiles[0].base64, 'base64'), Buffer.from(view.csv));
  job.eveCloudWork.csv += 'changed';
  assert.equal((await workView(job)).csv, undefined);
  await assert.rejects(comparisonDetail(job));
});

await test('An incomplete dedicated environment is detected before any quota or network use', async () => {
  const origin = 'https://example.com';
  const owner = 'test-owner';
  const scope = await ownerScopeFor(owner);
  for (const options of [{ browserKey: 'incomplete' }, { computeUrl: 'https://example.com' }]) {
    let touched = false;
    const response = await eveWorkApi(new Request(origin + '/api/noah/eve/work', {
      method: 'POST', headers: { origin, 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: scope },
      body: JSON.stringify({ action: 'plan', rows: [row] }),
    }), { ...options, authenticate: async () => owner, db: { prepare: () => { touched = true; } } });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /専用の作業環境/);
    assert.equal(touched, false);
  }
});

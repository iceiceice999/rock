import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { compareFreeCatalog } from '../lib/eve-llm-free-catalog.ts';
import { readShelfLedger } from '../lib/eve-shelf-ledger.ts';
import {
  NOAH_FREE_CLOUD_LIMITS as limits, NOAH_CLOUD_MODEL as small, NOAH_CLOUD_REASONING_MODEL as large,
} from '../lib/noah-cloud-contract.ts';
import catalog from '../scripts/eve-llm-free-catalog.json' with { type: 'json' };

const provider = 'cloudflare-workers-ai';
const examSetSha256 = 'a'.repeat(64);
const step = 'extract';
function shelf(change = {}) {
  const rows = [small, large].map(modelRef => ({
    providerRef: provider, modelRef, ownerKind: 'provider', stepRef: step, place: 'cloud',
    attempts30d: 20, accepted30d: 20, costMilliYen30d: modelRef === large ? 60 : 40,
    medianMs30d: 4500, exam: { examSet: 'exam', examSetSha256, measuredOn: '2026-12-12',
      recordSha256: 'b'.repeat(64), passed: 10, total: 10, medianMs: 3000, costMilliYen: null },
    ...change,
  }));
  const ledger = readShelfLedger({
    schema: 'eve-shelf-ledger/1', month: '2026-12', rows, sponsors: [], prices: [],
    steps: [{ stepRef: step, nameJa: '抽出', examSet: 'exam', examSetSha256 }],
  });
  return { ledger, sha256: 'c'.repeat(64), onDate: '2026-12-22' };
}
const request = { step, provider, inputBytes: 4096, accountLeft: limits.jobNeurons, ownerLeft: limits.jobNeurons };
const run = (...args) => spawnSync(process.execPath,
  ['--experimental-strip-types', 'scripts/eve-llm-free-catalog.mjs', ...args], { encoding: 'utf8' });

void test('pinned extract keeps attribution, distinct families and tier filters, never copies endpoints', () => {
  assert.equal(catalog.source.providerCount, 89);
  assert.equal(catalog.providers.length, 80);
  assert.match(catalog.source.attribution, /@RitOnchain/);
  assert.equal(new URL(catalog.source.license).href, 'https://creativecommons.org/licenses/by/4.0/');
  assert.doesNotMatch(JSON.stringify(catalog.providers), /https?:|uncensor|abliterat|local-ollama|api_key/i);
  const all = compareFreeCatalog(catalog, null, { step, inputBytes: 4096 });
  assert.deepEqual([all.providerCount, all.routeCount, all.familyCount], [80, 401, 224]);
  assert.equal(new Set(all.routes.map(r => r.provider + ' ' + r.model)).size, all.routeCount);
  for (const tier of ['permanent', 'renewable', 'trial']) {
    const result = compareFreeCatalog(catalog, null, { step, inputBytes: 4096, tier, noCard: true });
    assert.ok(result.routeCount > 0 && result.routes.every(r => r.tier === tier && !r.card));
  }
});

void test('R-company-credits-03: every compared route has the seven columns and null means unconfirmed', () => {
  const { routes } = compareFreeCatalog(catalog, null, { step, inputBytes: 4096 });
  for (const r of routes) {
    for (const key of ['provider', 'model', 'limit', 'until', 'card', 'page', 'confirmed']) assert.ok(r[key] !== undefined, key);
    if (r.provider !== provider) assert.deepEqual([r.limit, r.until, r.page, r.confirmed], [null, null, null, null]);
    else assert.ok(r.limit && r.page.startsWith('https://') && r.confirmed && r.until === null);
  }
});

void test('Noah caps, reservation and shelf quality are independent of provider free-tier labels', () => {
  const measured = shelf();
  const result = compareFreeCatalog(catalog, measured, request);
  const models = result.routes.filter(r => r.callNeuronsCap !== null);
  assert.deepEqual(models.map(r => [r.model, r.callNeuronsCap, r.costMilliYenPerAccepted]),
    [['@cf/qwen/qwen3.8-27b', 466, null], [small, 103, 2], [large, 201, 3]]);
  assert.equal(result.shelfComparison, small);
  assert.equal(compareFreeCatalog(catalog, measured, { ...request, model: large }).shelfComparison, large);
  assert.equal(compareFreeCatalog(catalog, measured, { ...request, model: 'unknown' }).shelfComparison, null);
  for (const key of ['accountLeft', 'ownerLeft']) {
    for (const left of [undefined, 0, limits.jobNeurons - 1]) {
      const report = compareFreeCatalog(catalog, measured, { ...request, [key]: left });
      assert.equal(report.workersBudget.reservation, left === undefined ? 'unknown' : 'insufficient');
      assert.equal(report.shelfComparison, null);
    }
  }
  assert.equal(compareFreeCatalog(catalog, null, request).shelfComparison, null);
  assert.throws(() => compareFreeCatalog(catalog, measured, { ...request, inputBytes: limits.modelInputBytes + 1 }));
  assert.throws(() => compareFreeCatalog(catalog, measured, { ...request, ownerLeft: -1 }));
  assert.throws(() => compareFreeCatalog(catalog, measured, { ...request, accountLeft: limits.dailyNeurons + 1 }));
});

void test('same family, model id or unconfirmed measurements cannot authorize a different selection', () => {
  const base = shelf();
  const exam = base.ledger.rows[0].exam;
  for (const change of [{ providerRef: 'groq' }, { place: 'device' }, { exam: null },
    { exam: { ...exam, measuredOn: '2026-12-23' } }, { exam: { ...exam, examSetSha256: 'd'.repeat(64) } }]) {
    const result = compareFreeCatalog(catalog, shelf(change), request);
    assert.equal(result.shelfComparison, null);
    assert.ok(result.routes.every(r => r.examPassed === null && r.costMilliYenPerAccepted === null));
  }
  const failed = compareFreeCatalog(catalog, shelf({ exam: { ...exam, passed: 9 } }), request);
  assert.equal(failed.shelfComparison, null);
  assert.equal(failed.routes.find(r => r.model === small).examPassed, false);
  const peer = compareFreeCatalog(catalog, base, { ...request, family: 'gpt-oss-20b', provider: 'groq' });
  assert.equal(peer.routeCount, 1);
  assert.equal(peer.routes[0].callNeuronsCap, null);
  assert.equal(peer.shelfComparison, null);
});

void test('CLI works offline and refuses to regenerate its trusted snapshot from a substituted file', t => {
  const report = run('--family=gpt-oss-20b');
  assert.equal(report.status, 0, report.stderr);
  const result = JSON.parse(report.stdout);
  assert.equal(result.routeCount, 4);
  assert.equal(result.familyCount, 1);
  assert.equal(result.workersBudget.reservation, 'unknown');
  assert.equal(result.shelfComparison, null);
  const dir = mkdtempSync(join(tmpdir(), 'eve-llm-catalog-'));
  const path = join(dir, 'providers.json');
  writeFileSync(path, '[]');
  t.after(() => { unlinkSync(path); rmdirSync(dir); });
  const altered = run('--prepare=' + dir);
  assert.notEqual(altered.status, 0);
  assert.equal(altered.stdout, '');
  assert.match(altered.stderr, /指定の版と異なります/);
});

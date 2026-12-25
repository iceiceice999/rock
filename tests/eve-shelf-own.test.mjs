// 自社の専門家の行（ownerKind 'own'）は、今の例題の全問に通り、学習のデータの出どころがある物だけを棚に置く（W-eve-model-shelf-7・R-eve-model-shelf-01）。
// 合格の基準は、棚から選ぶ所（shelfCandidates の examPassed）と同じ物を使う。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readShelfLedger, shelfCandidates } from '../lib/eve-shelf-ledger.ts';
import { readShelfOwnTraining, shelfOwnProblems as ownProblems } from '../lib/eve-shelf-own.ts';
import { chooseShelfModel } from '../lib/eve-model-shelf.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const SHA = 'a'.repeat(64), OLD = 'b'.repeat(64);
const M20 = '@cf/openai/gpt-oss-20b', OWN = 'own-reformat';
const exam = (values = {}) => ({ examSet: 'reformat-v1', examSetSha256: SHA, recordSha256: 'c'.repeat(64), measuredOn: '2026-12-25', passed: 10, total: 10, medianMs: 2000, costMilliYen: 12, ...values });
const row = (values = {}) => ({ stepRef: 'reformat', modelRef: M20, place: 'cloud', ownerKind: 'provider', providerRef: 'cloudflare-workers-ai', exam: null, accepted30d: 0, attempts30d: 0, costMilliYen30d: 0, medianMs30d: 0, ...values });
const own = (values = {}) => row({ modelRef: OWN, ownerKind: 'own', providerRef: 'avokado', ...values });
const ledger = (rows) => readShelfLedger({
  schema: 'eve-shelf-ledger/1', month: '2026-12',
  steps: [{ stepRef: 'reformat', nameJa: '形を整える', examSet: 'reformat-v1', examSetSha256: SHA }],
  rows, sponsors: [], prices: [],
});
const source = { name: '公開の表', url: 'https://example.com/data', license: 'CC-BY-4.0', sha256: SHA };
const trained = (values = {}) => ({ modelRef: OWN, stepRef: 'reformat', round: 1, publicSources: [source], workBundles: [], ...values });
const book = (...models) => ({ schema: 'eve-shelf-own-training/1', models });
const training = readShelfOwnTraining(book(trained()));
const shelfOwnProblems = (value) => ownProblems(value, training);
const candidates = (rows) => shelfCandidates(ledger(rows), 'reformat', 'cloud', '2026-12-25');
const notPassed = [['exam が null', null], ['古い例題の hash', exam({ examSetSha256: OLD })], ['9/10', exam({ passed: 9 })], ['0/10', exam({ passed: 0 })]];

void test('O1: an own row without a full pass of the current exam is a problem that names the step and the model', () => {
  for (const [name, value] of notPassed) {
    const problems = shelfOwnProblems(ledger([row(), own({ exam: value })]));
    assert.equal(problems.length, 1, name);
    assert.ok(problems[0].includes('reformat') && problems[0].includes(OWN), name);
  }
  assert.equal(shelfOwnProblems(ledger([own(), own({ place: 'device' })])).length, 2);
});

void test('O2: an own row that passed every question is not a problem', () => {
  assert.deepEqual(shelfOwnProblems(ledger([row(), own({ exam: exam() })])), []);
});

void test('O3: provider and user rows are never a problem here, measured or not', () => {
  for (const [name, value] of notPassed) {
    assert.deepEqual(shelfOwnProblems(ledger([row({ exam: value }), row({ modelRef: 'user-model', ownerKind: 'user', providerRef: 'someone', exam: value })])), [], name);
  }
});

void test('O4: the rule agrees with examPassed, which the shelf uses to choose', () => {
  for (const [name, value] of [...notPassed, ['10/10', exam()]]) {
    assert.equal(shelfOwnProblems(ledger([own({ exam: value })])).length === 0, candidates([own({ exam: value })])[0].examPassed, name);
  }
});

void test('O5: an own row that has not passed is never chosen, however cheap, fast and accepted it is', () => {
  const best = { accepted30d: 100, attempts30d: 100, costMilliYen30d: 100, medianMs30d: 1000 };
  const provider = row({ exam: exam(), accepted30d: 90, attempts30d: 100, costMilliYen30d: 90_000, medianMs30d: 9000 });
  for (const [name, value] of notPassed) {
    for (const sponsorOpen of [false, true]) {
      assert.equal(chooseShelfModel(candidates([own({ ...best, exam: value })]), { sponsorOpen }).chosen, null, name);
      assert.equal(chooseShelfModel(candidates([own({ ...best, exam: value }), provider]), { sponsorOpen }).chosen.modelRef, M20, name);
    }
  }
  // 通った後は、同じ行が選ばれる。
  assert.equal(chooseShelfModel(candidates([own({ ...best, exam: exam() }), provider]), { sponsorOpen: false }).chosen.modelRef, OWN);
});

void test('O6: eve-shelf check stops on an own row that has not passed, and passes once it has', async (t) => {
  const data = mkdtempSync(join(tmpdir(), 'eve-shelf-own-'));
  t.after(() => rmSync(data, { recursive: true, force: true }));
  for (const dir of ['eve-model-shelf', 'eve-shelf-exams']) cpSync(join(root, 'data', dir), join(data, dir), { recursive: true });
  const path = join(data, 'eve-model-shelf', '2026-12.json');
  const base = JSON.parse(readFileSync(path, 'utf8'));
  const check = (value, models = [trained()]) => {
    writeFileSync(join(data, 'eve-shelf-own-training.json'), JSON.stringify(book(...models)));
    writeFileSync(path, JSON.stringify({ ...base, rows: [...base.rows, own({ exam: value })] }));
    return new Promise((resolve) => {
      execFile(process.execPath, ['--experimental-strip-types', '--no-warnings', join(root, 'scripts', 'eve-shelf.mjs'), 'check', '--data-dir', data], { cwd: root, timeout: 60_000 },
        (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr }));
    });
  };
  const stopped = await check(null);
  assert.equal(stopped.code, 1);
  assert.match(stopped.stderr, /2026-12\.json: 自社の行.*own-reformat/);
  const full = exam({ examSetSha256: base.steps.find((step) => step.stepRef === 'reformat').examSetSha256 });
  const passed = await check(full);
  assert.equal(passed.code, 0, passed.stderr);
  // 通っていても、出どころの記録が無い・最初の学習に仕事の記録がある時は止まる。
  const unknown = await check(full, []);
  assert.equal(unknown.code, 1);
  assert.match(unknown.stderr, /own-reformat.*出どころ/);
  const mixed = await check(full, [trained({ workBundles: [SHA] })]);
  assert.equal(mixed.code, 1);
  assert.match(mixed.stderr, /最初の学習に、仕事の記録は入れられません/);
});

void test('O7: a row needs the source of the training data for the same model and the same step', () => {
  const passed = ledger([own({ exam: exam() })]);
  assert.deepEqual(ownProblems(passed, training), []);
  for (const other of [[], [trained({ modelRef: 'own-other' })], [trained({ stepRef: 'extract' })]]) {
    const problems = ownProblems(passed, readShelfOwnTraining(book(...other)));
    assert.equal(problems.length, 1);
    assert.ok(problems[0].includes(OWN) && problems[0].includes('出どころ'));
  }
});

void test('O8: the first training uses public data only; work records come later, only as bundles named by their hash', () => {
  assert.throws(() => readShelfOwnTraining(book(trained({ workBundles: [SHA] }))), /最初の学習/);
  assert.deepEqual(readShelfOwnTraining(book(trained({ round: 2, workBundles: [SHA] })))[0].workBundles, [SHA]);
  // 束でない物（仕事の番号・検収の結果）を書く所は無い。公開のデータは、名前・場所・使ってよい条件・hash が全部要る。
  for (const bad of [
    { round: 2, workBundles: ['00000000-0000-4000-8000-000000000001'] }, { round: 2, acceptedWork: ['x'] }, { round: 0 }, { publicSources: [] }, { stepRef: 'plan' },
    ...['name', 'url', 'license', 'sha256'].map((key) => ({ publicSources: [{ ...source, [key]: '' }] })), { publicSources: [{ ...source, url: 'http://example.com' }] },
  ]) assert.throws(() => readShelfOwnTraining(book(trained(bad))), undefined, JSON.stringify(bad));
  assert.throws(() => readShelfOwnTraining(book(trained(), trained())), /2 つあります/);
});

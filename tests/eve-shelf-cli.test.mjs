// Eve のモデルの棚の道具 scripts/eve-shelf.mjs（task 249）。作業票 codex/tasks/249-eve-shelf-wiring.md の 10 章 C1〜C6。
// 外へは何も送らない。exam は、この試験の中の 127.0.0.1 の見せかけの口だけに向ける。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readShelfExamRecord } from '../lib/eve-shelf-exam.ts';
import { readShelfLedger, shelfDigest } from '../lib/eve-shelf-ledger.ts';
import { eveCloudCostMilliYen } from '../lib/eve-step-shadow.ts';
import { noahCloudNeurons } from '../lib/noah-cloud-contract.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const script = join(root, 'scripts', 'eve-shelf.mjs');
const KEY_NAME = 'EVE_SHELF_TEST_KEY', KEY = 'sk-shelf-test-' + 'x'.repeat(24) + '-do-not-print';
const M20 = '@cf/openai/gpt-oss-20b';

/** 道具を非同期に動かす（同じ process の見せかけの口が答えられるように）。 */
function run(args, env = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    execFile(process.execPath, ['--experimental-strip-types', '--no-warnings', script, ...args], {
      cwd: root, env: { ...process.env, NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost', ...env }, timeout: 60_000,
    }, (error, stdout, stderr) => resolve({ code: error ? (typeof error.code === 'number' ? error.code : -1) : 0, stdout, stderr, ms: Date.now() - started }));
  });
}
function tempData(t) {
  const dir = mkdtempSync(join(tmpdir(), 'eve-shelf-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'eve-model-shelf'));
  mkdirSync(join(dir, 'eve-shelf-exams'));
  cpSync(join(root, 'data', 'eve-model-shelf', '2026-12.json'), join(dir, 'eve-model-shelf', '2026-12.json'));
  for (const name of readdirSync(join(root, 'data', 'eve-shelf-exams')).filter((n) => n.endsWith('.json'))) cpSync(join(root, 'data', 'eve-shelf-exams', name), join(dir, 'eve-shelf-exams', name));
  return dir;
}
/** 127.0.0.1 の見せかけの口。決まった答えを返し、届いた要求を残す。 */
async function fakeModel(t) {
  const requests = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      requests.push({ url: req.url, method: req.method, authorization: req.headers.authorization, body: JSON.parse(body) });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '佐藤・12月20日・田中・12月18日' }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 20 } }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return { requests, url: `http://127.0.0.1:${server.address().port}/v1` };
}

void test('C1: check exits 0 on the repository data', async () => {
  const result = await run(['check']);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /^ok:/);
});

void test('C2: digest prints one 64-character hex line; a bad command prints usage and exits 2', async () => {
  const result = await run(['digest', '--set', 'extract-v1']);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /^[a-f0-9]{64}\n$/);
  const bad = await run(['nope']);
  assert.equal(bad.code, 2);
  assert.match(bad.stderr, /使い方/);
  assert.equal((await run(['digest', '--unknown', 'x'])).code, 2);
});

void test('C3: exam refuses remote URLs without --allow-remote and unfiltered models, before sending anything', async (t) => {
  const out = join(mkdtempSync(join(tmpdir(), 'eve-shelf-out-')), 'record.json');
  t.after(() => rmSync(join(out, '..'), { recursive: true, force: true }));
  const remote = await run(['exam', '--set', 'extract-v1', '--model', M20, '--place', 'cloud', '--base-url', 'https://example.com/v1', '--out', out, '--measured-on', '2026-12-12']);
  assert.equal(remote.code, 1);
  assert.match(remote.stderr, /何も送っていません/);
  assert.ok(remote.ms < 30_000, 'must stop before any network timeout');
  assert.equal(existsSync(out), false);
  const insecure = await run(['exam', '--set', 'extract-v1', '--model', M20, '--place', 'cloud', '--base-url', 'http://example.com/v1', '--allow-remote', '--out', out, '--measured-on', '2026-12-12']);
  assert.equal(insecure.code, 1);
  const fake = await fakeModel(t);
  const unfiltered = await run(['exam', '--set', 'extract-v1', '--model', 'huihui-qwen3-4b-2507-abliterated:q4km-instruct-v1', '--place', 'device', '--base-url', fake.url, '--out', out, '--measured-on', '2026-12-12']);
  assert.equal(unfiltered.code, 1);
  assert.equal(fake.requests.length, 0);
  assert.equal(existsSync(out), false);
});

let measured = null;
void test('C4: exam measures against a local fake endpoint, one request per item, without leaking the key', async (t) => {
  const fake = await fakeModel(t);
  const dir = mkdtempSync(join(tmpdir(), 'eve-shelf-out-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const out = join(dir, 'record.json');
  const result = await run(['exam', '--set', 'extract-v1', '--model', M20, '--place', 'cloud', '--base-url', fake.url, '--out', out, '--api-key-env', KEY_NAME, '--measured-on', '2026-12-12'], { [KEY_NAME]: KEY });
  assert.equal(result.code, 0, result.stderr);
  const text = readFileSync(out, 'utf8');
  const record = readShelfExamRecord(JSON.parse(text));
  assert.equal(record.total, 10);
  assert.equal(record.measuredOn, '2026-12-12');
  assert.equal(record.items[0].passed, true);
  // 円への直し方は PR #268 の関数（引き継ぎ書の決め 3）。
  assert.equal(record.costMilliYen, eveCloudCostMilliYen({ inputTokens: 1000, outputTokens: 200, neurons: 10 * noahCloudNeurons(100, 20, M20) }));
  assert.equal(fake.requests.length, 10);
  for (const request of fake.requests) {
    assert.equal(request.url, '/v1/chat/completions');
    assert.equal(request.method, 'POST');
    assert.equal(request.body.temperature, 0);
    assert.equal(request.body.max_tokens, 1024);
    assert.equal(request.body.stream, false);
    assert.equal(request.body.model, M20);
    assert.equal(request.authorization, `Bearer ${KEY}`);
  }
  for (const output of [text, result.stdout, result.stderr]) assert.ok(!output.includes(KEY));
  assert.ok(!text.includes('佐藤・12月20日'), 'answer text must not be stored');
  measured = { raw: JSON.parse(text), text };
});

void test('C5: apply copies a matching record into a temporary ledger; a record with another hash changes nothing', async (t) => {
  assert.ok(measured, 'C4 must run first');
  const data = tempData(t);
  const ledgerPath = join(data, 'eve-model-shelf', '2026-12.json');
  const good = join(data, 'good.json'), stale = join(data, 'stale.json');
  writeFileSync(good, measured.text);
  writeFileSync(stale, JSON.stringify({ ...measured.raw, examSetSha256: 'f'.repeat(64) }));
  const before = readFileSync(ledgerPath, 'utf8');
  const refused = await run(['apply', '--data-dir', data, '--month', '2026-12', '--record', good, '--record', stale]);
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /hash/);
  assert.equal(readFileSync(ledgerPath, 'utf8'), before);
  const applied = await run(['apply', '--data-dir', data, '--month', '2026-12', '--record', good]);
  assert.equal(applied.code, 0, applied.stderr);
  const after = readFileSync(ledgerPath, 'utf8');
  assert.ok(after.endsWith('}\n') && !after.endsWith('\n\n'));
  const ledger = readShelfLedger(JSON.parse(after));
  const row = ledger.rows.find((r) => r.stepRef === 'extract' && r.modelRef === M20);
  assert.deepEqual(row.exam, {
    examSet: 'extract-v1', examSetSha256: measured.raw.examSetSha256, recordSha256: await shelfDigest(measured.raw), measuredOn: '2026-12-12',
    passed: measured.raw.passed, total: 10, medianMs: measured.raw.medianMs, costMilliYen: measured.raw.costMilliYen,
  });
  assert.equal(ledger.rows.filter((r) => r.exam !== null).length, 1);
  // 本物の data/ は変わっていない。
  assert.equal(JSON.parse(readFileSync(join(root, 'data', 'eve-model-shelf', '2026-12.json'), 'utf8')).rows.every((r) => r.exam === null), true);
});

void test('C6: close reads rows exported from eve_step_shadow and writes the next month once', async (t) => {
  const data = tempData(t);
  const at = (day) => Date.UTC(2026, 11, day, 3);
  const row = (accepted, day, extra = {}) => ({ work_id: `w-${day}`, step_ref: 'extract', model_ref: M20, bucket: 'S', run_state: 'returned', cost_milli_yen: 100, accepted, created_at: at(day), ...extra });
  // wrangler d1 execute --json の形。検収の結果が無い行は数えない。工程の無い行は読めない行。
  const exported = join(data, 'shadow.json');
  writeFileSync(exported, JSON.stringify([{ results: [row(1, 15), row(0, 16), row(null, 17), row(1, 18, { step_ref: null })] }]));
  const closed = await run(['close', '--data-dir', data, '--from', '2026-12', '--to', '2027-01', '--shadow-rows', exported]);
  assert.equal(closed.code, 0, closed.stderr);
  assert.match(closed.stderr, /読めなかった行: 1 行/);
  const next = readShelfLedger(JSON.parse(readFileSync(join(data, 'eve-model-shelf', '2027-01.json'), 'utf8')));
  assert.equal(next.month, '2027-01');
  const r = next.rows.find((x) => x.stepRef === 'extract' && x.modelRef === M20);
  assert.deepEqual([r.attempts30d, r.accepted30d, r.costMilliYen30d, r.medianMs30d], [2, 1, 200, 0]);
  assert.deepEqual(next.prices, []);
  const again = await run(['close', '--data-dir', data, '--from', '2026-12', '--to', '2027-01', '--shadow-rows', exported]);
  assert.equal(again.code, 1);
  // 行の配列そのままでも読める。命令 shadow は無くなった（審査者の口が同じ表を出す）。
  const plain = join(data, 'plain.json');
  writeFileSync(plain, JSON.stringify([row(1, 20)]));
  assert.equal((await run(['close', '--data-dir', data, '--from', '2026-12', '--to', '2027-02', '--shadow-rows', plain])).code, 0);
  assert.equal((await run(['shadow', '--jobs', plain])).code, 2);
});

import assert from 'node:assert/strict';
import { closeSync, constants, fstatSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { forecastCommand } from '../scripts/sealed-forecast.mjs';

function fixture(t, sentence = '合成データの照合が完了する。') {
  const dir = mkdtempSync(join(tmpdir(), 'sealed-forecast-'));
  const ledger = join(dir, 'ledger.json'), vault = join(dir, 'vault');
  writeFileSync(ledger, '[]\n');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (args, today = '2026-12-24') => forecastCommand(args, { ledger, vault, today, input: async () => sentence });
  const seal = async () => {
    const result = await run(['seal', '--due=2026-12-25', '--kind=yes-no']);
    assert.match(result, /^[a-f0-9-]{36} [a-f0-9]{64}$/u);
    return result.split(' ')[0];
  };
  const opening = id => ['open', '--id=' + id, '--outcome=hit', '--note=合成検証'];
  return { ledger, vault, run, seal, opening, sentence };
}

void test('the sealed ledger and command output omit the sentence and nonce', async t => {
  const f = fixture(t, 'か\u3099含まれる合成記録。');
  const id = await f.seal();
  const entry = JSON.parse(readFileSync(f.ledger, 'utf8'))[0];
  assert.equal(entry.id, id);
  assert.ok(!Object.hasOwn(entry, 'text') && !Object.hasOwn(entry, 'nonce'));
  assert.match(entry.commitment, /^[a-f0-9]{64}$/u);
  const file = openSync(join(f.vault, id + '.json'), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    assert.equal(fstatSync(file).mode & 0o777, 0o600);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).text, f.sentence.normalize('NFC'));
  } finally {
    closeSync(file);
  }
});

void test('opening requires a matching sentence and waits until after the deadline', async t => {
  const f = fixture(t);
  const id = await f.seal();
  await assert.rejects(f.run(f.opening(id), '2026-12-25'), /期日/u);
  const file = join(f.vault, id + '.json');
  const original = JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(file, JSON.stringify({ ...original, text: '異' + original.text.slice(1) }));
  await assert.rejects(f.run(f.opening(id), '2026-12-26'), /一致/u);
  assert.equal(JSON.parse(readFileSync(f.ledger, 'utf8')).length, 1);
  writeFileSync(file, JSON.stringify(original));
  await f.run(f.opening(id), '2026-12-26');
  await assert.rejects(f.run(f.opening(id), '2026-12-26'), /未開封/u);
  assert.match(await f.run(['check']), /2行/u);
  assert.match(await f.run(['report']), /当たり 1/u);
});

void test('an altered previous row fails validation and overdue reporting respects the boundary', async t => {
  const f = fixture(t);
  const id = await f.seal();
  assert.doesNotMatch(await f.run(['report'], '2027-01-07'), new RegExp(id, 'u'));
  assert.match(await f.run(['report'], '2027-01-08'), new RegExp(id, 'u'));
  await f.run(f.opening(id), '2027-01-09');
  const entries = JSON.parse(readFileSync(f.ledger, 'utf8'));
  entries[0].kind = 'number';
  writeFileSync(f.ledger, JSON.stringify(entries));
  await assert.rejects(f.run(['check']), /指紋/u);
});

void test('contact information and multiline predictions fail without changing the ledger', async t => {
  for (const text of ['name＠example.test', 'コード 123456', 'https://sample.test/', 'sample.test/path', 'file:/synthetic/note', '1行目\n2行目']) {
    const f = fixture(t, text);
    await assert.rejects(f.seal(), /個人情報/u);
    assert.equal(readFileSync(f.ledger, 'utf8'), '[]\n');
  }
});

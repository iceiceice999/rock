import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { develop } from '../scripts/eve-local-development.mjs';
import { readNoahArchive } from '../lib/noah-source-archive.ts';

function draft(
  t,
  answer = '担当者　森',
  expected = '森',
  sample = '森さんが原稿を作る。',
) {
  const root = mkdtempSync(join(tmpdir(), 'noah-dev-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const events = [];
  const spec = {
    name: '担当確認',
    purpose: 'メモから担当者を抽出する。',
    input: 'メモ',
    output: '担当者を1行',
    rules: '不明な場合は要確認と書く。',
    sample,
    expected,
  };
  const runner = {
    inferFields: async (messages, signal, fields, operation) => {
      events.push(operation);
      assert.ok(!signal.aborted);
      assert.equal(messages.length, 2);
      assert.doesNotMatch(
        JSON.stringify(messages),
        /private@example|agentboard|coconala/,
      );
      assert.deepEqual(
        fields,
        operation === 'plan' ? Object.keys(spec) : ['answer'],
      );
      return {
        model: 'qwen3:4b',
        parts: operation === 'plan' ? spec : { answer },
      };
    },
  };
  const register = (...args) => {
    events.push(args);
    return { state: 'needs_profile', target: args[0], submitted: false };
  };
  return { root, events, options: { root, runner, register } };
}

void test('私用の設計と試作が済んでから、選んだ登録先と成果物のハッシュだけを渡す', async (t) => {
  const { events, options } = draft(t);
  const result = await develop(
    '会議メモから担当者の名前を抜き出す',
    'agentboard',
    options,
  );
  const bytes = readFileSync(result.path);
  assert.equal(statSync(result.path).mode & 0o777, 0o600);
  assert.deepEqual(events, [
    'plan',
    'synthesize',
    ['agentboard', createHash('sha256').update(bytes).digest('hex')],
  ]);
  assert.equal(result.matched, true);
  assert.equal(result.evaluated, false);
  assert.equal(result.registration.state, 'needs_profile');
  const zip = readNoahArchive(bytes);
  assert.ok(zip.some((file) => file.name === 'main.mjs'));
  for (const file of zip)
    assert.doesNotMatch(
      Buffer.from(file.bytes).toString(),
      /needs_profile|agentboard|coconala|private@example/,
    );
});

void test('入力の復唱、期待語の不足、設計時の誤った期待語は登録を保留し、試作ZIPを残す', async (t) => {
  for (const [answer, expected] of [
    ['森さんが原稿を作る。', '森'],
    ['要確認', '森'],
    ['要確認', '要確認'],
  ]) {
    const { events, options } = draft(t, answer, expected);
    const result = await develop('担当者の抽出', 'local', options);
    assert.equal(result.matched, false);
    assert.equal(result.registration, undefined);
    assert.ok(readFileSync(result.path).length > 0);
    assert.deepEqual(events, ['plan', 'synthesize']);
  }
});

void test('宛先の差替え・個人番号の形・連絡用メールは推論前に拒否する', async (t) => {
  const { root, options, events } = draft(t);
  for (const [brief, target] of [
    ['mac', 'https://example.org'],
    ['private@example.invalid', 'local'],
    ['0000-0000-0000', 'local'],
    ['', 'agentboard'],
  ])
    await assert.rejects(develop(brief, target, options));
  assert.deepEqual(events, []);
  assert.deepEqual(readdirSync(root), []);
});
void test('試作の語句だけが合っていても日付が欠落・変形したら登録しない', async (t) => {
  const { events, options } = draft(
    t,
    '締切 2:026-12-31、担当 森',
    '森',
    '森さんの締切は2026-12-31です。',
  );
  const result = await develop('担当者と締切を抽出', 'local', options);
  assert.equal(result.matched, false);
  assert.equal(events.includes('plan'), true);
  assert.equal(result.registration, undefined);
});

void test('日付は部分一致で通さない。複数の評価語がすべて合う場合に登録を依頼', async (t) => {
  const sample = '森さんが2026-12-1に資料を提出する。';
  for (const [output, match] of [
    ['森 2026-12-12 資料', false],
    ['森 2026-12-1', false],
    ['森 2026-12-1 資料', true],
  ]) {
    const { options } = draft(t, output, '森、資料', sample);
    const result = await develop('担当・日付・内容を確認', 'local', options);
    assert.equal(result.matched, match);
    assert.equal(!!result.registration, match);
  }
});

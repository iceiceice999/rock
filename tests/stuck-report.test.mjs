import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { formatStuckReport } from '../scripts/stuck-report.mjs';

const script = fileURLToPath(new URL('../scripts/stuck-report.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/stuck-report/github.json', import.meta.url));
const run = (...args) => execFileSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, GH_TOKEN: '' } });
const sections = ['今すぐ入れられる', '直せば入る', '本人の番', '古い', '渡したのに始まっていない'];

void test('an offline fixture produces the same five sections in text and JSON', () => {
  const plain = run('--fixture', fixture);
  for (const section of sections) assert.match(plain, new RegExp('^## ' + section, 'm'));
  assert.match(plain, /衝突 README\.md.*失敗 verify/);
  assert.match(plain, /古い #42/);
  const result = JSON.parse(run('--json', '--fixture', fixture));
  assert.deepEqual(result.ready.map((row) => row.number), [41]);
  assert.ok(result.fix.some((row) => row.number === 42));
  assert.ok(result.owner.some((row) => row.number === 42));
  assert.ok(result.owner.some(({ question }) => question?.includes('#343')));
  assert.ok(result.unstarted.every((row) => row.number >= 296));
  assert.equal(result.unavailable, true);
});

void test('offline operation reports unknown GitHub state and the text stays within sixty lines', () => {
  const result = JSON.parse(run('--offline', '--json'));
  assert.equal(result.unavailable, true);
  assert.deepEqual(result.ready, []);
  const rows = Array.from({ length: 100 }, (_, number) => ({ title: '候補', number }));
  const lines = formatStuckReport({ ready: rows, fix: [], owner: rows, old: rows, unstarted: rows }).split('\n');
  assert.ok(lines.length <= 60);
  assert.ok(lines.some((line) => /^- ほか \d+ 件$/.test(line)));
  for (const section of sections) assert.ok(lines.some((line) => line.startsWith('## ' + section)));
});

void test('the command contains no GitHub write operations', () => {
  assert.doesNotMatch(readFileSync(script, 'utf8'), /--method|['"]-X['"]|pr (?:merge|close|comment)/);
});

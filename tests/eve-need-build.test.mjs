import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { eveNeedBuildRun } from '../scripts/eve-need-build.mjs';

const NOW = Date.parse('2026-12-12T12:00:00Z');
const request = (person, signature) => ({ person, signature, brief: `${signature.join('')}を何とかしたい`, sensitive: false, at: NOW - 86_400_000 });
const runCli = promisify(execFile);

void test('日次のEve buildは既存の純粋計画を使い、実行記録へ本人の印と文を入れない', () => {
  const result = eveNeedBuildRun({ now: NOW, requests: [request('person-a', ['献立']), request('person-b', ['献立']), request('person-c', ['献立'])] });
  assert.equal(result.run.sharedCount, 1);
  assert.equal(result.run.requestCount, 3);
  assert.equal(JSON.stringify(result.run).includes('person-a'), false);
  assert.equal(JSON.stringify(result.run).includes('何とかしたい'), false);
  assert.equal(JSON.stringify(result.specs).includes('何とかしたい'), false);
});

void test('CLIの実行記録は集計runだけで、設計図や本人の文をファイルに残さない', async () => {
  const directory = await mkdtemp(`${tmpdir()}/eve-need-build-`);
  try {
    const inputPath = `${directory}/input.json`;
    const outputPath = `${directory}/run.json`;
    const requests = [request('person-a', ['献立']), request('person-b', ['献立']), request('person-c', ['献立'])];
    await writeFile(inputPath, JSON.stringify({ now: NOW, requests }), 'utf8');
    await runCli(process.execPath, ['--experimental-strip-types', 'scripts/eve-need-build.mjs', inputPath, outputPath], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
    const { stdout } = await runCli(process.execPath, ['--experimental-strip-types', 'scripts/eve-need-build.mjs', inputPath], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
    const output = await readFile(outputPath, 'utf8');
    for (const record of [stdout, output]) {
      assert.doesNotMatch(record, /person-a|何とかしたい|specs|cellPlan|plan/u);
      assert.match(record, /"schema":\s*"eve-need-build-run\/1"/u);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

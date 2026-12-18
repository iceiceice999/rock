import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyEdit,
  excerpt,
  investigate,
  newCloudState,
  route,
  safeChange,
  validProposal,
  eligible,
  answerDecision,
  sourceAt,
} from '../scripts/amc-eve-patrol.mjs';
import { startState } from '../scripts/amc-patrol.mjs';
import { materialize } from '../scripts/amc-cloud.mjs';

function fake() {
  return {
    environment: 'test',
    models: [
      { id: 'a', sha256: 'a' },
      { id: 'b', sha256: 'b' },
    ],
    async withModel(dir, id, run, { onUsage }) {
      let count = 0;
      return run(async (system, user, schema) => {
        onUsage({ input: 12, output: 4 });
        if (schema.properties.answer) return { answer: 'ACBA'[count++] };
        if (schema.properties.line) return { line: 0 };
        return { verdict: 'agree', reason: 'OK' };
      });
    },
  };
}
await test('Eve caches only measured choices by operation, model hash, time and runtime', async () => {
  const store = {},
    env = fake(),
    usage = { calls: 0, input: 0, output: 0 };
  const choose = () => route(store, 'code', env, 100, usage);
  assert.equal((await choose()).reused, false);
  assert.deepEqual(usage, { input: 96, output: 32, calls: 8 });
  assert.equal((await choose()).reused, true);
  assert.equal(usage.calls, 8);
  env.models[1].sha256 = 'x';
  assert.equal((await choose()).reused, false);
  env.environment = 'cloud';
  assert.equal((await choose()).reused, false);
  assert.equal(
    (await route(store, 'code', env, 100 + 7 * 86400000, usage)).reused,
    false,
  );
});
await test('no private history is exported; owner and reviewer run in separate calls', async () => {
  const local = startState(0);
  local.recent.push({ note: 'private' });
  const state = newCloudState(local);
  assert.equal(JSON.stringify(state).includes('private'), false);
  assert.equal((await investigate(state, fake(), '1')).kind, 'checked');
  const r = state.history[0];
  assert.notEqual(r.owner, r.reviewer);
  assert.equal(r.work, 'page');
  assert.deepEqual(r.evidence, {
    owner: { line: 0 },
    reviewer: { verdict: 'agree' },
  });
  assert.equal(r.usage.work.calls, 1);
  assert.equal(r.usage.review.calls, 1);
  assert.equal(state.patrol.active, null);
  assert.throws(() => newCloudState({ ...local, active: {} }));
});
await test('the only unattended edit is a verified local let annotation with identical JS', async () => {
  const src = 'function count() {\n  let n: number = 0;\n  return ++n;\n}';
  const edit = await safeChange('lib/compute.ts', src, excerpt(src));
  assert.equal(applyEdit(src, edit), src.replace(': number', ''));
  for (const path of [
    'scripts/check.ts',
    'lib/wallet.ts',
    'app/api/test.ts',
    'app/auth/a.tsx',
  ])
    assert.equal(await safeChange(path, src, excerpt(src)), null);
  for (const s of [
    'let n: number = 1;',
    src.replace('number', 'string'),
    src.replace('let', 'const'),
  ])
    assert.equal(await safeChange('lib/compute.ts', s, excerpt(s)), null);
  assert.throws(() => applyEdit('different', edit));
  assert.throws(() => applyEdit(src, { ...edit, after: 'one\ntwo' }));
});
await test('invalid decisions, import edits, out-of-scope paths and stale patches are rejected', async () => {
  const state = newCloudState(startState(0));
  assert.throws(() => answerDecision(state, 'x', 'A'));
  for (const after of [
    "import { x } from 'y';",
    'eval(x)',
    '// skip',
    'const secret = 1',
  ])
    assert.equal(validProposal({ before: 'const x=1', after }), false);
  assert.equal(
    eligible({ paths: ['app/foo.ts'], reviewerRoleId: 'DEV10' }, 'app/foo.ts'),
    false,
  );
  assert.equal(sourceAt('.env.example'), null);
  await assert.rejects(
    materialize(
      { kind: 'auto', info: { path: 'app/account/page.tsx' }, blob: 'wrong' },
      state,
      'patrol',
      '',
    ),
  );
});
await test('no long input is sent whole, the next excerpt resumes at the right line', () => {
  const src = Array.from({ length: 100 }, (_, i) => 'a'.repeat(88) + i).join(
    '\n',
  );
  const first = excerpt(src);
  assert.ok(first.more && first.body.length <= 3000);
  assert.ok(excerpt(src, first.end).body.startsWith(first.end + 1 + ' | '));
});
await test('only the isolated publisher has write scope', () => {
  const y = readFileSync(
    new URL('../.github/workflows/amc-cloud.yml', import.meta.url),
    'utf8',
  );
  const [work, publish] = y.split('\n  checkpoint:');
  assert.doesNotMatch(work, /contents: write|secrets\./);
  assert.match(publish, /contents: write/);
  assert.doesNotMatch(publish, /npm run verify|amc-cloud.mjs prepare/);
});

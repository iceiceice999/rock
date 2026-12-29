import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { chooseOperationModel } from '../lib/eve-operation-model.ts';
import { EVE_RULES_DEFAULT, readEveRules } from '../lib/eve-rules.ts';
import { NOAH_MODELS, NOAH_UNFILTERED_CONSENT, noahAliasTail } from '../lib/noah-model-catalog.mjs';
import { cliDraft, oneShotOperation, operationOptions, operationRunner } from '../scripts/eve-operation.mjs';
import { preparedHuihui } from '../scripts/noah-model-manager.mjs';

const allowed = { codex: true, claude: true, huihui: true };
const installed = NOAH_MODELS.map(m => ({ name: m.id, digest: m.digest, consent: NOAH_UNFILTERED_CONSENT }));
const live = { codex: true, claude: true, installed, maxModelBytes: 4e9 };
const signal = new AbortController().signal;
const select = (step, policy = allowed, overrides = {}) => chooseOperationModel(step, policy, { ...live, ...overrides });

void test('one eligible pool, different providers and model sizes by step', () => {
  assert.equal(select('code').provider, 'codex');
  assert.equal(select('plan').provider, 'claude');
  assert.equal(select('creative').provider, 'huihui');
  assert.equal(select('extract').model, 'qwen2.5:1.5b');
  assert.equal(select('synthesize', {}).model, 'qwen3:4b');
  assert.equal(select('revise', allowed, { codex: false }).provider, 'claude');
  assert.equal(select('plan', { ...allowed, localOnly: true }).provider, 'local');
  assert.equal(select('code', {}, { maxModelBytes: 1e9 }).model, 'qwen2.5:1.5b');
  for (const op of ['publish', 'pay', 'send', 'constructor', null])
    assert.throws(() => select(op), /対象外/);
});

void test('no implicit grants, incorrect digests, aliases or unapproved unfiltered builds', () => {
  assert.deepEqual(operationOptions(['--allow-claude', '--run', 'qa-basic']), {
    rest: ['--run', 'qa-basic'], policy: { claude: true },
  });
  assert.ok(!select('creative', {}).candidates.some(m => m.includes('huihui')));
  assert.equal(select('creative', allowed, { installed: installed.map(m => ({ ...m, consent: 'old' })) }).provider, 'claude');
  assert.throws(() => select('creative', {}, { installed: installed.map(m => ({ ...m, digest: 'bad' })) }));
  assert.throws(() => select('plan', {}, { installed: [] }));
  assert.throws(() => select('revise', { huihui: true }, { installed: installed.filter(m => m.name.includes('huihui')) }));
  assert.equal(select('creative', { huihui: true }).basis, 'preference');
});

function command(args, { signedIn = live, input = '入力の例', answer = '', pipe = false,
  rules = EVE_RULES_DEFAULT, count = 0, ready = null } = {}) {
  const calls = [], questions = [], charges = [], policies = [], traces = [];
  const result = oneShotOperation(args, signal, {
    stdin:Readable.from([input]), load:() => ({ rules }),
    question:pipe ? undefined : async text => { questions.push(text); return questions.length === 1 ? input : answer; },
    ledger:() => ({ take(...values) { charges.push(values); return count; } }),
    preflight:() => ready, shelf:() => null, trace:row => traces.push(row),
    available:policy => { policies.push(policy); return signedIn; },
    run:target => { calls.push(target.provider); return '{"回答":"確認済み"}'; },
  });
  return { result, calls, questions, charges, policies, traces };
}

void test('単発のプレビューは、ログイン済みの候補を工程ごとに選び、依頼も許可も求めず何も送らない', async () => {
  for (const [step, provider] of [['code','codex'], ['plan','claude'], ['extract','local']]) {
    const trial = command([step, '--preview'], { pipe:true });
    const chosen = JSON.parse(await trial.result);
    assert.equal(chosen.provider, provider);
    assert.ok(chosen.candidates.includes('codex') && chosen.candidates.includes('claude'));
    assert.ok(!chosen.candidates.some(name => name.includes('huihui')));
    assert.deepEqual([trial.calls, trial.questions, trial.charges], [[], [], []]);
    assert.deepEqual(trial.policies, [{ codex:true, claude:true }]);
  }
  const one = command(['code', '--preview'], { signedIn:{ ...live, codex:false, installed:[] } });
  assert.deepEqual(JSON.parse(await one.result).candidates, ['claude']);
  const none = command(['code', '--preview'], { signedIn:{ ...live, codex:false, claude:false } });
  assert.equal(JSON.parse(await none.result).provider, 'local');
  await assert.rejects(command(['code', '--preview', '--max-median-ms=10']).result, /比較条件/);
});

void test('対話の単発で自動選択しても、選ばれた送信先を本人が許可した時だけ依頼を渡す', async () => {
  for (const [step, provider, label] of [['code','codex','Codex'], ['plan','claude','Claude']]) {
    for (const answer of ['n', '', 'はい', 'y']) {
      const trial = command([step], { answer });
      if (answer === 'はい' || answer === 'y') {
        assert.equal(await trial.result, '回答　確認済み');
        assert.deepEqual(trial.calls, [provider]);
      } else {
        await assert.rejects(trial.result, /送信しませんでした/);
        assert.deepEqual(trial.calls, []);
      }
      assert.equal(trial.questions.length, 2);
      assert.ok(trial.questions[1].includes(label));
      assert.ok(!JSON.stringify(trial.traces).includes('入力の例'));
    }
  }
  for (const opts of [{ ready:'offline' }, { signedIn:{ ...live, codex:false, claude:false } }]) {
    const local = command(['code'], opts);
    await local.result;
    assert.deepEqual(local.calls, ['local']);
    assert.equal(local.questions.length, 1);
    assert.deepEqual(local.charges, []);
  }
});

void test('Codex の事前許可は回数と文字数を照合し、個人情報・上限・別の送信先では再確認する', async () => {
  const rules = readEveRules('## 外のモデル\n- codex: 確認なしで渡す（1日2回まで）\n- codex に送る量: 1日1000字まで');
  const free = command(['code'], { rules, count:1 });
  await free.result;
  assert.deepEqual(free.calls, ['codex']);
  assert.equal(free.questions.length, 1);
  const [[provider, perDay, chars, limit]] = free.charges;
  assert.deepEqual([provider, perDay, limit], ['codex', 2, 1000]);
  assert.ok(chars > '入力の例'.length);
  for (const [step, input, count, taken] of [['code','例',0,1], ['code','eve@example.org',1,0], ['plan','例',1,0]]) {
    const trial = command([step], { rules, input, count });
    await assert.rejects(trial.result, /送信しませんでした/);
    assert.equal(trial.questions.length, 2);
    assert.equal(trial.charges.length, taken);
    assert.deepEqual(trial.calls, []);
  }
});

void test('パイプ入力・明示した候補・端末内限定の範囲を広げない', async () => {
  const piped = command(['code'], { pipe:true });
  await piped.result;
  assert.deepEqual(piped.policies, [{}]);
  assert.deepEqual(piped.calls, ['local']);
  for (const [args, expected] of [
    [['code', '--allow-claude'], 'claude'], [['plan', '--allow-codex'], 'codex'],
    [['code', '--allow-huihui'], 'local'], [['code', '--local-only'], 'local'],
    [['code', '--allow-codex', '--local-only'], 'local'],
  ]) {
    const trial = command(args);
    await trial.result;
    assert.deepEqual(trial.calls, [expected]);
    assert.equal(trial.questions.length, 1);
  }
  const explicit = command(['plan', '--allow-claude'], { pipe:true });
  await explicit.result;
  assert.deepEqual(explicit.calls, ['claude']);
});

void test('owner alias, saved consent and prepared digest must still match at inference', async t => {
  const root = mkdtempSync(join(tmpdir(), 'eve-model-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'work/runtime-state/noah-models');
  mkdirSync(dir, { recursive: true });
  const m = NOAH_MODELS.find(row => row.unfiltered);
  const alias = 'noah-' + createHash('sha256').update(root).digest('hex').slice(0, 16) + '/' + noahAliasTail(m);
  const tags = [{ name: alias, digest: m.digest, size: m.bytes }];
  const save = consent => writeFileSync(join(dir, 'state.json'), JSON.stringify({
    schema: 1, models: { [m.id]: { alias, state: 'ready', digest: m.digest, consent } },
  }), { mode: 0o600 });
  assert.equal(await preparedHuihui(root, tags), null);
  save(NOAH_UNFILTERED_CONSENT);
  assert.equal((await preparedHuihui(root, tags)).name, m.id);
  assert.equal(await preparedHuihui(root, [{ ...tags[0], digest: 'wrong' }]), null);
  assert.equal(await preparedHuihui(root, [{ ...tags[0], size: 0 }]), null);
  save('expired');
  assert.equal(await preparedHuihui(root, tags), null);
});

function measurement(modelRef, cost, passed = 10) {
  return {
    stepRef: 'plan', modelRef, place: 'cloud', ownerKind: 'provider',
    accepted30d: 25, attempts30d: 25, costMilliYen30d: 25 * cost, medianMs30d: 1000,
    exam: { examSetSha256: 'a', total: 10, passed },
  };
}
void test('same-operation evidence, failed exams, bounded cost and time, missing measurements', () => {
  const records = { onDate: '2026-12-18', ledger: {
    steps: [{ stepRef: 'plan', examSetSha256: 'a' }], sponsors: [],
    rows: [measurement('codex', 15), measurement('claude', 20)],
  } };
  const choose = opts => chooseOperationModel('plan', { ...allowed, ...opts }, live, records);
  assert.equal(choose().provider, 'codex');
  assert.equal(choose().basis, 'measured');
  assert.throws(() => choose({ maxMilliYenPerAccepted: 14 }));
  assert.throws(() => choose({ maxMedianMs: 999 }));
  assert.throws(() => choose({ maxMilliYenPerAccepted: NaN }));
  assert.throws(() => chooseOperationModel('code', { ...allowed, maxMedianMs: 3000 }, live, records));
  records.ledger.rows[0] = measurement('codex', 1, 9);
  assert.equal(choose().provider, 'claude');
  records.ledger.rows[1].accepted30d = 0;
  assert.throws(() => choose({ maxMilliYenPerAccepted: 999 }));
});

void test('live inventory is sampled on every call and only selected provider sees the payload', async () => {
  const traces = [], calls = [];
  const runner = operationRunner(allowed, {
    available: () => ({ ...live, codex: calls.length === 0 }), shelf: () => null,
    run: (target, messages) => {
      calls.push(target.provider);
      assert.equal(messages[0].content, 'private text');
      return '{"結果":"次の案"}';
    },
    trace: row => traces.push(row),
  });
  for (let i = 0; i < 2; i++)
    assert.equal(await runner.infer('ignored', [{ content: 'private text' }], signal, ['結果'], 'code'), '結果　次の案');
  assert.deepEqual(calls, ['codex', 'claude']);
  assert.ok(!JSON.stringify(traces).includes('private text'));
});

void test('refusal, timeout, malformed response, cancellation never cause a second dispatch', async () => {
  for (const reply of [null, 'not JSON', '{"結果":"対応できません"}', '{"結果":"<think>unfinished"}', '{"結果":"yes","tool":"pay"}']) {
    const calls = [];
    const runner = operationRunner(allowed, {
      available: () => live, shelf: () => null, trace: () => {},
      run: target => { calls.push(target.provider); if (!reply) throw Error('denied'); return reply; },
    });
    await assert.rejects(runner.infer(null, [], signal, ['結果'], 'plan'), /再送せず/);
    await assert.rejects(runner.infer(null, [], AbortSignal.abort(), ['結果'], 'plan'), /abort/i);
    assert.deepEqual(calls, ['claude']);
  }
});

void test('text-only CLI adapters pass input via stdin, discard temp files and stop on refusal', async () => {
  const schema = { type: 'object', required: ['回答'] };
  const messages = [{ role: 'user', content: 'private example' }];
  const answer = '{"回答":"原稿"}';
  for (const provider of ['codex', 'claude']) {
    let temp;
    const invoke = (name, args, dir, cancel, stdin) => {
      temp = dir;
      assert.equal(name, provider);
      assert.equal(cancel, signal);
      assert.ok(!args.join(' ').includes('private example'));
      assert.match(stdin, /private example/);
      if (name === 'claude') {
        assert.equal(args[args.indexOf('--tools') + 1], '');
        assert.ok(args.includes('--strict-mcp-config') && args.includes('--no-session-persistence'));
        return JSON.stringify({ subtype: 'success', result: answer });
      }
      assert.equal(args[args.indexOf('--sandbox') + 1], 'read-only');
      assert.ok(args.includes('--ephemeral') && args.includes('shell_tool'));
      assert.deepEqual(JSON.parse(readFileSync(args[args.indexOf('--output-schema') + 1], 'utf8')), schema);
      writeFileSync(args[args.indexOf('-o') + 1], answer);
    };
    assert.equal(await cliDraft(provider, messages, schema, signal, invoke), answer);
    assert.ok(temp && !existsSync(temp));
  }
  await assert.rejects(cliDraft('claude', messages, schema, signal, () =>
    JSON.stringify({ subtype: 'success', stop_reason: 'refusal', result: answer })));
});

void test('Agent design hands an empty reply or timeout to the verified local model exactly once', async () => {
  const design = { name:'メモ', summary:'会議後に整理', input:'議事録', role:'担当と期限を抽出', outcome:'一覧を返す', acceptance:'各行に担当がある' };
  for (const provider of ['claude','codex']) for (const reason of ['empty','timeout','ok','cancel','refusal','bad','offline']) {
    const controller = new AbortController();
    const calls = [], traces = [];
    const runner = operationRunner({[provider]:true}, {
      available: policy => policy.localOnly && reason === 'offline' ? {...live, installed:[]} : live,
      shelf: () => null, trace: row => traces.push(row),
      run(target, messages) {
        calls.push(target.provider);
        assert.equal(messages.at(-1).content,'会議メモのテスト');
        if (target.provider === 'local' || reason === 'ok') return JSON.stringify(design);
        if (reason === 'timeout') throw new DOMException('Timed out','TimeoutError');
        if (reason === 'cancel') controller.abort();
        if (reason === 'refusal') return JSON.stringify({...design,role:'お手伝いできません'});
        if (reason === 'bad') return 'not a design';
        return ' ';
      },
    });
    const job = runner.designAgent('会議メモのテスト', controller.signal);
    if (['ok','empty','timeout'].includes(reason)) {
      const { readEveExportPlan } = await import('../lib/eve-personal-build.ts');
      assert.equal(readEveExportPlan(await job).name,design.name);
    } else await assert.rejects(job);
    const switched = ['empty','timeout'].includes(reason);
    assert.deepEqual(calls, switched ? [provider,'local'] : [provider]);
    if (switched) assert.equal(traces.at(-1).fallbackFrom,provider);
    assert.ok(!JSON.stringify(traces).includes('会議メモのテスト'));
  }
});

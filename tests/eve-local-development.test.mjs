import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import childProcess from 'node:child_process';
import { createServer } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { Socket } from 'node:net';
import os from 'node:os';
import { engineeringModels } from '../lib/eve-agent-engineering.ts';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  CODE_RUNS,
  develop,
  developCode,
} from '../scripts/eve-local-development.mjs';
import {
  codeArgs,
  prepareCodeSandbox,
  runCode,
} from '../scripts/eve-code-sandbox.mjs';
import { auditNoahContainerArgs } from '../lib/noah-screenless-audit.mjs';
import { readNoahArchive } from '../lib/noah-source-archive.ts';
import {
  refreshRegistrations,
  registerBuild,
} from '../scripts/noah-registration-local.mjs';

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

// 行き先で見張る。このMacの外への通信と、外のCLIを含む別のプログラムの起動は、記録して止める。
// Ollama の決まった受け口だけを、試験の中の見せかけの受け口（port）へつなぎ替える。
function onlyThisMac(t, port) {
  const outside = [];
  const stop = (to) => {
    outside.push(String(to));
    throw Error('blocked by test: ' + to);
  };
  const inside = (host) =>
    ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(host);
  const { fetch: realFetch } = globalThis;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!inside(url.hostname)) stop(url.origin);
    if (url.port === '11434') url.port = String(port);
    return realFetch(url, init);
  });
  // fetch を通らない通信（http・https・tls）と、転送された先もここを通る。
  const connect = Reflect.get(Socket.prototype, 'connect');
  t.mock.method(Socket.prototype, 'connect', function (...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const to = typeof first === 'object' ? first : { host: args[1] };
    const host = typeof to.host === 'string' ? to.host : 'localhost';
    if (!to.path && !inside(host)) stop(host);
    return connect.apply(this, args);
  });
  t.mock.method(childProcess.ChildProcess.prototype, 'spawn', ({ file }) =>
    stop(file),
  );
  t.mock.method(childProcess, 'spawnSync', stop);
  // 試験を動かす機械のメモリの量で、選べるモデルが変わらないようにする。
  t.mock.method(os, 'totalmem', () => 64 * 1024 ** 3);
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  return outside;
}

// 見せかけの Ollama。reply が無ければ、頼まれた項目を answers から返す。
async function localModel(t, answers, { tags, reply } = {}) {
  const chats = [];
  const server = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    if (req.url === '/api/tags') {
      const models =
        tags ??
        engineeringModels.map(({ id, digest, bytes }) => ({
          name: id,
          digest,
          size: bytes,
        }));
      return res.end(JSON.stringify({ models }));
    }
    const body = JSON.parse(text);
    chats.push(body);
    const done = {
      model: body.model,
      done: true,
      done_reason: 'stop',
      message: {
        content: JSON.stringify(
          Object.fromEntries(body.format.required.map((k) => [k, answers[k]])),
        ),
      },
    };
    if (reply) return reply(res, done);
    res.end(JSON.stringify(done));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { chats, server, port: server.address().port };
}

const textAgent = {
  name: '担当確認',
  purpose: 'メモから担当者を抽出する。',
  input: 'メモ',
  output: '担当者を1行',
  rules: '不明な場合は要確認と書く。',
  sample: '森さんが原稿を作る。',
  expected: '森',
  answer: '担当者　森',
};
function folders(t) {
  const base = mkdtempSync(join(tmpdir(), 'noah-offline-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  return { root: join(base, 'agents'), dir: join(base, 'registration') };
}

void test('外への通信を全部止めても、文章用Agentの開発と登録の準備が最後まで進み、外部登録は未送信と分かる', async (t) => {
  const { chats, port } = await localModel(t, textAgent);
  const outside = onlyThisMac(t, port);
  const { root, dir } = folders(t);
  const revision = randomUUID();
  // 本人情報の保管（Macのキーチェーン）だけを見せかけにする。モデルの呼び出しと台帳は既定のまま。
  const options = {
    dir,
    call: ([, target]) => ({
      state: target === 'local' ? 'registered_local' : 'draft_offline',
      revision,
    }),
  };
  const states = { local: 'registered_local', agentboard: 'draft_offline' };
  for (const [target, state] of Object.entries(states)) {
    const result = await develop('会議メモから担当者を抜き出す', target, {
      root,
      register: (to, artifact) => registerBuild(to, artifact, options),
    });
    assert.equal(result.matched, true);
    assert.ok(
      readNoahArchive(readFileSync(result.path)).some(
        (file) => file.name === 'main.mjs',
      ),
    );
    assert.deepEqual(result.registration, { target, state, submitted: false });
  }
  assert.deepEqual(
    refreshRegistrations(options),
    Object.entries(states)
      .map(([target, state]) => ({ target, state, count: 1, submitted: false }))
      .sort((a, b) => a.target.localeCompare(b.target)),
  );
  // 設計と試作の2回ずつ。どちらも端末の中のモデルが答えた。
  assert.equal(chats.length, 4);
  assert.deepEqual(outside, []);
});

void test('文章用Agentの開発中に端末の中のモデルが失敗したら、外へ送らずに止まり、登録もしない', async (t) => {
  const { chats, port } = await localModel(t, textAgent, {
    reply: (res) => res.end('<html>'),
  });
  const outside = onlyThisMac(t, port);
  const { root } = folders(t);
  let registered = 0;
  await assert.rejects(
    develop('会議メモから担当者を抜き出す', 'agentboard', {
      root,
      register: () => registered++,
    }),
    /結果を確認できません。再送せず停止しました。/,
  );
  assert.equal(chats.length, 1);
  assert.equal(registered, 0);
  assert.equal(existsSync(root), false);
  assert.deepEqual(outside, []);
});

// 見せかけの docker。渡された引数を記録し、中の仕事だけを、作業用の一時フォルダで本当に動かす。
// 本物のコンテナの壁は、この試験では確かめていない（引数の検査だけ）。
function fakeDocker(t) {
  const base = mkdtempSync(join(tmpdir(), 'noah-docker-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const log = join(base, 'calls.jsonl');
  mkdirSync(join(base, 'bin'));
  writeFileSync(
    join(base, 'bin', 'docker'),
    `#!${process.execPath}
const { appendFileSync, mkdtempSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const args = process.argv.slice(4);
appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
if (args[0] === 'run') {
  const cwd = mkdtempSync(${JSON.stringify(join(base, 'guest-'))});
  const done = spawnSync(process.execPath, args.slice(args.indexOf('--eval')), { cwd, stdio: 'inherit' });
  process.exit(done.status);
}
`,
    { mode: 0o755 },
  );
  const { PATH } = process.env;
  process.env.PATH = join(base, 'bin') + ':' + PATH;
  t.after(() => {
    process.env.PATH = PATH;
  });
  return () =>
    readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
}

const addTest = `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { add } from './main.mjs';
test('正の数', () => assert.equal(add(1, 2), 3));
test('負の数', () => assert.equal(add(-1, -2), -3));`;
const right = 'export const add = (a, b) => a + b;';
const wrong = 'export const add = (a, b) => a - b;';

function coder(t, codes) {
  const base = mkdtempSync(join(tmpdir(), 'noah-code-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  writeFileSync(join(base, 'private.txt'), '本人のファイル');
  const asked = [];
  const runner = {
    inferFields: async (messages, _signal, fields, operation) => {
      assert.equal(operation, 'code');
      asked.push({ fields, text: messages[1].content });
      const written = asked.filter((row) => row.fields[0] === 'code').length;
      return {
        model: 'qwen2.5-coder',
        parts: fields.includes('test')
          ? { name: '足し算', criteria: '2つの数の和を返す。', test: addTest }
          : { code: codes[Math.min(written, codes.length) - 1] },
      };
    },
  };
  return { base, asked, options: { root: join(base, 'agents'), runner } };
}

void test('落ちる試験のあるコードを、隔離した場所の結果を見て直し、通してから1つ保存する', async (t) => {
  const calls = fakeDocker(t);
  const { base, asked, options } = coder(t, [
    wrong,
    '```js\n' + right + '\n```',
  ]);
  const told = [];
  const id = randomUUID();
  const result = await developCode('2つの数を足す', id, {
    ...options,
    tell: (text) => told.push(text),
  });
  assert.deepEqual(
    [result.passed, result.runs, result.reason],
    [true, 2, undefined],
  );
  assert.equal(
    readFileSync(join(result.path, 'main.mjs'), 'utf8'),
    right + '\n',
  );
  assert.equal(
    readFileSync(join(result.path, 'main.test.mjs'), 'utf8'),
    addTest + '\n',
  );
  assert.equal(statSync(join(result.path, 'main.mjs')).mode & 0o777, 0o600);
  // 作る前に合格の条件を出す。直す時は、前のコードと試験の結果を渡す。
  assert.equal(told[0], '合格の条件　2つの数の和を返す。');
  assert.equal(asked.length, 3);
  assert.match(asked[2].text, /not ok 1/);
  assert.ok(asked[2].text.includes('a - b'));
  // 隔離の外のファイルは変わらない。成果のフォルダだけが増える。
  assert.equal(
    readFileSync(join(base, 'private.txt'), 'utf8'),
    '本人のファイル',
  );
  assert.deepEqual(readdirSync(base).sort(), ['agents', 'private.txt']);
  assert.deepEqual(readdirSync(options.root), ['code-' + id]);
  // どの回も、通信なし・ホストのフォルダなしで動かす。
  const runs = calls().filter((args) => args[0] === 'run');
  assert.equal(runs.length, 2);
  for (const args of runs) {
    assert.deepEqual(auditNoahContainerArgs(args), []);
    assert.equal(args[args.indexOf('--network') + 1], 'none');
    assert.equal(args[args.indexOf('--pull') + 1], 'never');
    assert.ok(!args.some((arg) => arg.includes(base)));
  }
  assert.ok(!calls().some((args) => args[0] === 'pull'));
});

void test('通らないコードは10回で止まり、理由と最後の結果を残す', async (t) => {
  const { asked, options } = coder(t, [wrong]);
  let ran = 0;
  const result = await developCode('2つの数を足す', randomUUID(), {
    ...options,
    prepare: async () => {},
    run: async () => {
      ran++;
      return { passed: false, output: 'not ok 1 - 正の数' };
    },
  });
  assert.equal(CODE_RUNS, 10);
  assert.deepEqual(
    [ran, asked.length, result.passed, result.runs],
    [10, 11, false, 10],
  );
  assert.match(result.reason, /10回で止めました/);
  assert.match(result.output, /not ok 1/);
});

void test('同じ番号の依頼は、続けても同時でも成果が1つで、別の依頼には使えない', async (t) => {
  const { asked, options } = coder(t, [right]);
  const run = async () => ({ passed: true, output: '' });
  const all = { ...options, prepare: async () => {}, run };
  const id = randomUUID();
  const both = await Promise.all([
    developCode('2つの数を足す', id, all),
    developCode('2つの数を足す', id, all),
  ]);
  assert.equal(both[0].path, both[1].path);
  const before = asked.length;
  assert.equal(
    (await developCode('2つの数を足す', id, all)).path,
    both[0].path,
  );
  assert.equal(asked.length, before);
  assert.deepEqual(readdirSync(options.root), ['code-' + id]);
  await assert.rejects(developCode('2つの数を引く', id, all), /別の依頼/);
  for (const bad of ['../x', '', id + '/..'])
    await assert.rejects(developCode('2つの数を足す', bad, all), /番号/);
});

void test('実行器かモデルが使えない時は、合格にせず、何も残さない', async (t) => {
  const { asked, options } = coder(t, [right]);
  const broken = async () => {
    throw Error('実行環境を起動できません。');
  };
  const make = (more) =>
    developCode('2つの数を足す', randomUUID(), { ...options, ...more });
  await assert.rejects(make({ prepare: broken }), /起動できません/);
  assert.equal(asked.length, 0);
  await assert.rejects(
    make({ prepare: async () => {}, run: broken }),
    /起動できません/,
  );
  assert.equal(existsSync(options.root), false);
  await assert.rejects(
    developCode('a@example.invalid', randomUUID(), options),
    /個人情報/,
  );
});

void test('試験の前に終わる・試験を飛ばすコードは、合格にしない', async (t) => {
  fakeDocker(t);
  const signal = AbortSignal.timeout(60000);
  await prepareCodeSandbox(signal);
  const check = (code, test) => runCode({ code, test }, signal);
  assert.equal((await check(right, addTest)).passed, true);
  assert.equal((await check(wrong, addTest)).passed, false);
  const early = await check(right + '\nprocess.exit(0);', addTest);
  assert.equal(early.passed, false);
  assert.match(early.output, /最後まで進みませんでした/);
  const skipped = addTest.replace("test('負の数'", "test.skip('負の数'");
  assert.equal((await check(right, skipped)).passed, false);
  assert.deepEqual(auditNoahContainerArgs(codeArgs('x')), []);
});

void test('外への通信を全部止めても、コードを書いて試す開発が、端末の中のモデルだけで最後まで進む', async (t) => {
  const { chats, port } = await localModel(t, {
    name: '足し算',
    criteria: '和を返す。',
    test: addTest,
    code: right,
  });
  const outside = onlyThisMac(t, port);
  const { root } = folders(t);
  // 実行器だけを見せかけにする（隔離した場所は、上の試験で確かめる）。
  const result = await developCode('2つの数を足す', randomUUID(), {
    root,
    prepare: async () => {},
    run: async () => ({ passed: true, output: '' }),
  });
  assert.equal(result.passed, true);
  assert.equal(chats.length, 2);
  assert.deepEqual(outside, []);
});

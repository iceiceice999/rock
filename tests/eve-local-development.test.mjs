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

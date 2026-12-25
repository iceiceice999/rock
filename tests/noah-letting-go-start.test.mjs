import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { agentUrl, runStart, stopStarted } from '../toolkits/noah-letting-go/start.mjs';
import { SAMPLES, runDoctor } from '../toolkits/noah-letting-go/doctor.mjs';
import { smallerAllowed } from '../toolkits/noah-letting-go/model.mjs';
import { fakeOllama, fixture } from './noah-letting-go-fixtures.mjs';

/** A fake world for start.mjs: which services answer, what gets started, what is said. */
function world({ connector = false, ollama = false, installed = [], ollamaApp = false, answers = [] } = {}) {
  const state = { connector, ollama };
  const spawned = [];
  const executed = [];
  const said = [];
  const asked = [];
  const ollamaFake = () => fakeOllama({ running: state.ollama, installed }).fetchImpl;
  const fetchImpl = async (url, init) => {
    const target = new URL(String(url));
    if (target.port === '38479') {
      if (!state.connector) throw new TypeError('fetch failed');
      return new Response('{}', { status: 200 });
    }
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)) throw new Error(`not loopback: ${target.hostname}`);
    return ollamaFake()(url, init);
  };
  const spawnImpl = (file, args, options) => {
    const child = new EventEmitter();
    child.exitCode = null;
    child.kill = (signal) => {
      child.killed = signal;
    };
    spawned.push({ file, args, options, child });
    if (String(args[0]).endsWith('server.mjs')) state.connector = true;
    if (file === 'ollama') setImmediate(() => child.emit('exit', 0));
    return child;
  };
  const execImpl = async (file, args) => {
    executed.push([file, ...args]);
    if (file === '/usr/bin/which') throw new Error('not found');
    if (file === '/usr/bin/open' && args[0] === '-a') state.ollama = true;
    return { stdout: '' };
  };
  const runtime = { closed: false, close: async () => (runtime.closed = true), localId: 'x' };
  return {
    spawned,
    executed,
    said,
    asked,
    runtime,
    options: {
      env: {},
      nodeVersion: '22.13.0',
      fetchImpl,
      spawnImpl,
      execImpl,
      exists: async (path) => path.endsWith('server.mjs') || (ollamaApp && path === '/Applications/Ollama.app'),
      totalGB: 16,
      createApp: async () => ({ start: async () => runtime }),
      packRoot: '/pack',
      sleep: async () => {},
      say: (line) => said.push(line),
      prompt: async (question) => {
        asked.push(question);
        return answers.shift() ?? '';
      },
    },
  };
}

void test('start: a running connector is not started again, and the page opens on a Mac', async () => {
  const fake = world({ connector: true, ollama: true, installed: ['gemma4:12b'] });
  const started = await runStart({ ...fake.options, platform: 'darwin', isTTY: true });
  assert.equal(started.status, 'started');
  assert.equal(fake.spawned.length, 0);
  assert.equal(started.model, 'gemma4:12b');
  assert.deepEqual(fake.asked, []);
  assert.deepEqual(fake.executed, [['/usr/bin/open', 'https://avoado.si/noah/tools/noah-letting-go']]);
  assert.ok(fake.said.some((line) => line.startsWith('4/6 判定の AI は gemma4:12b')));
  assert.equal(agentUrl({ NOAH_ORIGIN: 'http://127.0.0.1:3459' }), 'http://127.0.0.1:3459/noah/tools/noah-letting-go');
});

void test('start: a stopped connector is started from the pack, a sleeping Ollama on a Mac is woken, and Ctrl+C stops only what was started', async () => {
  const fake = world({ ollamaApp: true, installed: ['gemma4:12b'] });
  const started = await runStart({ ...fake.options, platform: 'darwin', isTTY: false });
  assert.equal(fake.spawned.length, 1);
  assert.equal(fake.spawned[0].args[0], '/pack/sky-mcp-connector/server.mjs');
  assert.equal(fake.spawned[0].options.cwd, '/pack');
  assert.deepEqual(fake.executed[0], ['/usr/bin/open', '-a', 'Ollama']);
  assert.equal(started.model, 'gemma4:12b');
  await stopStarted(started);
  assert.equal(fake.runtime.closed, true);
  assert.equal(fake.spawned[0].child.killed, 'SIGTERM');
  assert.ok(!fake.executed.some((call) => call.includes('kill') || call.includes('quit')), 'Ollama is never stopped');
});

void test('start: no Ollama -> a plain message and no install; a missing model is asked for only when the terminal can ask', async () => {
  const none = world({ connector: true });
  const started = await runStart({ ...none.options, platform: 'linux', isTTY: true });
  assert.ok(none.said.includes('3/6 判定の AI を動かす Ollama が入っていません。https://ollama.com/download から入れてください。AI が無い間は、見分けません。'));
  assert.ok(none.said.some((line) => line.includes('この Mac の AI を起動してください')));
  assert.ok(!none.executed.some((call) => call[0] === '/usr/bin/open' && call[1] === '-a'));
  assert.deepEqual(none.asked, []);
  assert.equal(started.status, 'started', 'the agent still starts, and a look waits for the AI');

  const quiet = world({ connector: true, ollama: true, installed: [] });
  await runStart({ ...quiet.options, platform: 'darwin', isTTY: false });
  assert.deepEqual(quiet.asked, []);
  assert.ok(!quiet.spawned.some((child) => child.file === 'ollama'));
  assert.ok(quiet.said.some((line) => line.includes('ollama pull gemma4:12b')));

  const no = world({ connector: true, ollama: true, installed: [], answers: ['n'] });
  await runStart({ ...no.options, platform: 'darwin', isTTY: true });
  assert.equal(no.asked.length, 1);
  assert.match(no.asked[0], /gemma4:12b、約 8 GB.*中身は外へ出ません/);
  assert.ok(!no.spawned.some((child) => child.file === 'ollama'), 'N means no pull');

  const yes = world({ connector: true, ollama: true, installed: [], answers: [''] });
  const pulled = await runStart({ ...yes.options, platform: 'darwin', isTTY: true });
  assert.deepEqual(yes.spawned.find((child) => child.file === 'ollama').args, ['pull', 'gemma4:12b']);
  assert.equal(yes.spawned.find((child) => child.file === 'ollama').options.stdio, 'inherit');
  assert.equal(pulled.model, 'gemma4:12b');
});

void test('start: a PC that cannot run a 7B model is told so, and a small one needs a clear yes', async (t) => {
  const { state } = await fixture(t);
  const small = { connector: true, ollama: true, installed: ['gemma4:e4b'] };
  const start = (fake, isTTY) => runStart({ ...fake.options, dir: state, totalGB: 8, platform: 'linux', isTTY });
  for (const [isTTY, answers] of [[false, []], [true, ['']], [true, ['n']]]) {
    const fake = world({ ...small, answers });
    const started = await start(fake, isTTY);
    assert.equal(started.model, null);
    assert.ok(fake.said.some((line) => line.includes('この Mac では、足りるモデルが動きません')));
    assert.equal(fake.asked.length, isTTY ? 1 : 0);
    assert.equal(await smallerAllowed({ dir: state }), false);
    assert.ok(!fake.spawned.some((child) => child.file === 'ollama'));
  }
  const yes = world({ ...small, answers: ['y'] });
  assert.equal((await start(yes, true)).model, 'gemma4:e4b');
  assert.match(yes.asked[0], /約 6\.6 GB/);
  assert.equal(await smallerAllowed({ dir: state }), true);

  // Not installed: the size is said again before anything is downloaded.
  const pull = world({ ...small, installed: [], answers: ['n'] });
  await start(pull, true);
  assert.match(pull.asked[0], /約 [\d.]+ GB）を、この Mac に入れますか/);
  assert.ok(!pull.spawned.some((child) => child.file === 'ollama'));
});

void test('doctor: a PC that cannot run a 7B model stops at that, with the small ones listed for the person', async (t) => {
  const { state } = await fixture(t);
  const ollama = fakeOllama({ installed: ['gemma4:e4b', 'own-uncensored:9b'], reply: () => '{"answer":"yes"}' });
  const { rows, model } = await runDoctor({ platform: 'linux', env: {}, fetchImpl: ollama.fetchImpl, totalGB: 8, dir: state });
  assert.deepEqual([model.status, model.message, model.use], ['insufficient', 'この Mac では、足りるモデルが動きません', null]);
  assert.deepEqual(model.smaller.find((entry) => entry.tag === 'gemma4:e4b'), { tag: 'gemma4:e4b', sizeGB: 6.6, installed: true });
  assert.deepEqual(model.installed, ['gemma4:e4b'], 'an unfiltered model is not offered');
  const row = rows.find((entry) => entry.name === '選ばれるモデル');
  assert.equal(row.ok, false);
  assert.match(row.detail, /この Mac では、足りるモデルが動きません/);
  assert.ok(!ollama.requests.some((request) => request.path === '/api/chat'));
});

void test('start: an old Node stops before anything is started', async () => {
  const fake = world();
  const started = await runStart({ ...fake.options, nodeVersion: '18.19.0', platform: 'darwin' });
  assert.equal(started.status, 'node-too-old');
  assert.equal(fake.spawned.length, 0);
  assert.equal(fake.executed.length, 0);
});

void test('the .command file starts start.mjs and explains a missing Node in Japanese', async () => {
  const path = new URL('../toolkits/noah-letting-go/Noah 手放す物を見分ける.command', import.meta.url);
  const text = await readFile(path, 'utf8');
  assert.match(text, /exec node start\.mjs/);
  assert.ok(text.includes('Node.js が要ります。https://nodejs.org から入れてください。'));
  assert.match(text, /read -r _/);
  // The samples for doctor are small.
  for (const name of ['sample.txt', 'sample.docx', 'sample.pdf', 'sample.png']) assert.ok((await stat(join(SAMPLES, name))).size <= 20 * 1024, name);
});

void test('doctor: passes here, the Mac-only rows are null, and the one question is checked', async (t) => {
  const { state } = await fixture(t);
  const ollama = fakeOllama({ installed: ['qwen3.5:9b'], capabilities: ['completion', 'vision'], reply: () => '{"answer":"yes"}' });
  const result = await runDoctor({ platform: 'linux', env: {}, fetchImpl: ollama.fetchImpl, totalGB: 16, dir: state });
  const row = (name) => result.rows.find((entry) => entry.name === name);
  assert.equal(row('Ollama').ok, true);
  assert.equal(row('選ばれるモデル').ok, true);
  assert.match(row('選ばれるモデル').detail, /qwen3\.5:9b（画像を読める）.*まだ比べていません/);
  for (const name of ['文字の読み取り（txt）', '文字の読み取り（docx）', '中身の絵（png）']) assert.equal(row(name).ok, true, name);
  assert.equal(row('中身の絵（docx）').ok, null);
  assert.equal(row('Spotlight の事実').ok, null);
  assert.equal(row('AI への短い 1 問').ok, true);
  assert.deepEqual(result.model.installed, ['qwen3.5:9b']);
  assert.equal(result.model.vision, true);
  assert.ok(ollama.requests.every((request) => request.host === '127.0.0.1'));
  const down = await runDoctor({ platform: 'linux', env: {}, fetchImpl: fakeOllama({ running: false }).fetchImpl, totalGB: 16, dir: state });
  assert.equal(down.rows.find((entry) => entry.name === 'AI への短い 1 問').ok, false);
  assert.deepEqual([down.model.status, down.model.message], ['not-running', 'この Mac の AI を起動してください']);
  assert.equal(down.model.recommend, 'gemma4:12b');
});

void test('doctor: a cloud model in Ollama adds one row and is never chosen (277 J-1)', async (t) => {
  const { state } = await fixture(t);
  const ollama = fakeOllama({ installed: ['qwen3.5:9b', 'gemma4:cloud', 'gpt-oss:120b-cloud'], capabilities: ['completion', 'vision'], reply: () => '{"answer":"yes"}' });
  const result = await runDoctor({ platform: 'linux', env: {}, fetchImpl: ollama.fetchImpl, totalGB: 16, dir: state });
  const cloud = result.rows.find((row) => row.name === 'クラウドの AI');
  assert.equal(cloud.ok, true);
  assert.equal(cloud.detail, 'Ollama に、クラウドで動く AI が 2 個あります（gemma4:cloud、gpt-oss:120b-cloud）。この Agent は使いません。');
  assert.equal(result.rows.find((row) => row.name === '入っているモデル').detail, 'qwen3.5:9b');
  assert.equal(result.rows.length, 15);
  const plain = await runDoctor({ platform: 'linux', env: {}, fetchImpl: fakeOllama({ installed: ['qwen3.5:9b'] }).fetchImpl, totalGB: 16, dir: state });
  assert.equal(plain.rows.length, 14);
});

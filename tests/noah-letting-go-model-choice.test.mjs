/**
 * How the letting-go agent chooses its AI (R-noah-letting-go-03, W-noah-letting-go-4):
 * only from the shared list, only on this PC, the largest that fits the free
 * memory, a large one only when the person chooses it, and never the cloud.
 */
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NOAH_FILE_JUDGE_MODELS, NOAH_MODELS } from '../lib/noah-model-catalog.mjs';
import { MODEL_LADDER, TOOL_NAMES, isCloudModelTag, judgeLadder, pickModel } from '../toolkits/noah-letting-go/record.mjs';
import { availableMemoryGB, memoryForModels, modelClient, ollamaStatus } from '../toolkits/noah-letting-go/model.mjs';
import { createJobs } from '../toolkits/noah-letting-go/jobs.mjs';
import { runStart } from '../toolkits/noah-letting-go/start.mjs';
import { addFileTools } from '../toolkits/noah-letting-go/tools/files.mjs';
import { NOW, fakeOllama, fixture } from './noah-letting-go-fixtures.mjs';

const GB = 1024 ** 3;
const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]'];
const automatic = MODEL_LADDER.filter((step) => !step.ownerChoice);
const large = MODEL_LADDER.filter((step) => step.ownerChoice);
const everything = MODEL_LADDER.map((step) => step.tag);
const chats = (fake) => fake.requests.filter((request) => request.path === '/api/chat').length;

void test('the candidates: only models of the shared list that run on this PC, largest first', () => {
  const listed = [...NOAH_FILE_JUDGE_MODELS, ...NOAH_MODELS].map((model) => model.id);
  assert.ok(automatic.length >= 2);
  assert.ok(everything.every((tag) => listed.includes(tag)));
  assert.equal(new Set(everything).size, everything.length);
  assert.ok(everything.every((tag) => !isCloudModelTag(tag) && !tag.startsWith('@')));
  assert.deepEqual(MODEL_LADDER.map((step) => step.sizeGB), MODEL_LADDER.map((step) => step.sizeGB).sort((a, b) => b - a));
  for (const model of NOAH_MODELS.filter((entry) => entry.unfiltered || entry.derivedFrom)) assert.ok(!everything.includes(model.id), model.id);

  // What another part of the product adds to the list later is sorted by the same rules.
  const digest = 'a'.repeat(64);
  const ladder = judgeLadder(
    [{ id: 'own:small', minGB: 0, sizeGB: 3 }, { id: 'own:cloud', minGB: 0, sizeGB: 5 }],
    [
      { id: '@cf/maker/model', digest, bytes: 5e9 },
      { id: 'maker:20b-cloud', digest, bytes: 5e9 },
      { id: 'no-digest:7b', bytes: 5e9 },
      { id: 'no-size:7b', digest },
      { id: 'free:7b', digest, bytes: 5e9, unfiltered: true },
      { id: 'changed:7b', digest, bytes: 5e9, derivedFrom: { id: 'x' } },
      { id: 'tiny:1b', digest, bytes: 1e9 },
      { id: 'own:small', digest, bytes: 3e9 },
      { id: 'middle:7b', digest, bytes: 5e9 },
      { id: 'huge:27b', digest, bytes: 17e9 },
    ],
  );
  assert.deepEqual(ladder.map((step) => [step.tag, step.ownerChoice]), [['huge:27b', true], ['middle:7b', false], ['own:small', false]]);
});

void test('the default: the largest installed model that fits the memory that is free now', () => {
  for (const step of automatic) {
    const choice = pickModel({ totalGB: 128, availableGB: step.sizeGB, installed: everything });
    assert.equal(choice.use, step.tag, 'exactly enough free memory');
    assert.equal(choice.recommend, step.tag);
    assert.equal(choice.better, null);
  }
  const [first, second] = automatic;
  assert.equal(pickModel({ totalGB: 128, availableGB: first.sizeGB - 0.1, installed: everything }).use, second.tag);
  // Free memory never lifts the limit of the PC itself.
  assert.notEqual(pickModel({ totalGB: first.minGB - 1, availableGB: 100, installed: everything }).use, first.tag);
  // Not installed: it is recommended, and the largest installed one is used.
  assert.deepEqual(pickModel({ totalGB: 128, availableGB: 100, installed: [second.tag] }), { use: second.tag, recommend: first.tag, better: first.tag });
  // Nothing fits: the smallest one, and nothing bigger is offered.
  const last = automatic[automatic.length - 1];
  assert.deepEqual(pickModel({ totalGB: 128, availableGB: 0.5, installed: everything }), { use: last.tag, recommend: last.tag, better: null });
  assert.deepEqual(pickModel({ totalGB: 128, availableGB: 0.5, installed: [first.tag] }), { use: first.tag, recommend: last.tag, better: null });
  assert.equal(pickModel({ totalGB: 128, availableGB: 100, installed: ['not-on-the-list:9b'] }).use, null);
});

void test('a large model: never by itself, used when the person names it', async () => {
  assert.ok(large.length >= 1);
  for (const step of large) {
    const choice = pickModel({ totalGB: 512, availableGB: 500, installed: everything });
    assert.notEqual(choice.use, step.tag);
    assert.notEqual(choice.recommend, step.tag);
    const only = fakeOllama({ installed: [step.tag] });
    await assert.rejects(modelClient('auto', { env: {}, fetchImpl: only.fetchImpl, totalGB: 512, availableGB: 500 }), (error) => error.code === 'MODEL_MISSING' && error.recommend === automatic[0].tag);
    const chosen = await modelClient(`ollama:${step.tag}`, { env: {}, fetchImpl: only.fetchImpl });
    assert.equal(chosen.tag, step.tag);
  }
});

void test('the free memory: read from vm_stat on a Mac, with what Ollama already holds given back', async () => {
  const page = 16_384;
  const pages = (gb) => Math.round((gb * GB) / page);
  const exec = async (file) => {
    assert.equal(file, '/usr/bin/vm_stat');
    return { stdout: `Mach Virtual Memory Statistics: (page size of ${page} bytes)\nPages free: ${pages(1)}.\nPages active: ${pages(9)}.\nPages inactive: ${pages(3)}.\nPages speculative: ${pages(0.5)}.\nPages wired down: ${pages(2)}.\nPages purgeable: ${pages(0.5)}.\n` };
  };
  assert.equal(await availableMemoryGB({ platform: 'darwin', exec }), 4.5);
  assert.equal(await availableMemoryGB({ platform: 'darwin', exec: async () => ({ stdout: '?' }) }), null);
  assert.equal(await availableMemoryGB({ platform: 'darwin', exec: async () => { throw new Error('ENOENT'); } }), null);

  const seen = [];
  const holding = async (url) => {
    seen.push(new URL(String(url)));
    return new Response(JSON.stringify({ models: [{ name: 'x', size: 8 * GB }] }), { status: 200 });
  };
  const base = { env: {}, platform: 'darwin', exec };
  assert.equal(await memoryForModels({ ...base, fetchImpl: holding, totalGB: 32 }), 12.5, 'the model in use does not push itself out');
  assert.equal(await memoryForModels({ ...base, fetchImpl: holding, totalGB: 10 }), 10, 'never more than the PC has');
  assert.equal(await memoryForModels({ ...base, fetchImpl: async () => { throw new TypeError('fetch failed'); }, totalGB: 32 }), 4.5);
  assert.deepEqual(seen.map((url) => `${url.hostname}${url.pathname}`), ['127.0.0.1/api/ps', '127.0.0.1/api/ps']);
});

void test('a cloud model or a cloud company is never used, even when it is named', async () => {
  for (const tag of ['some-model:cloud', 'some-model:120b-cloud', 'Some-Model:Cloud']) {
    const fake = fakeOllama({ installed: [tag] });
    assert.equal(pickModel({ totalGB: 128, availableGB: 100, installed: [tag] }).use, null);
    await assert.rejects(modelClient(`ollama:${tag}`, { env: {}, fetchImpl: fake.fetchImpl }), (error) => error.code === 'MODEL_NOT_LOCAL');
    await assert.rejects(modelClient('auto', { env: {}, fetchImpl: fake.fetchImpl, totalGB: 16 }), (error) => error.code === 'MODEL_MISSING');
    assert.equal(chats(fake), 0);
  }
  const untouched = async () => assert.fail('no request');
  for (const spec of ['openai:any', 'anthropic:any', 'gemini:any', '@cf/maker/model', 'https://example.com/v1']) await assert.rejects(modelClient(spec, { env: {}, fetchImpl: untouched }), /UNKNOWN_MODEL_PROVIDER/);
});

void test('the AI is not running: the look does not start, the words say so, and nothing else is asked', async (t) => {
  const { home, state } = await fixture(t);
  // Keys of cloud companies in the environment change nothing.
  const env = { OPENAI_API_KEY: 'x', ANTHROPIC_API_KEY: 'x', GEMINI_API_KEY: 'x' };
  const down = fakeOllama({ running: false });
  const jobs = createJobs({ dir: state });
  const tools = new Map();
  const sky = { tool: (definition) => (tools.set(definition.name, definition), sky) };
  addFileTools(sky, { dir: state, folderOptions: { home, platform: 'linux' }, options: { ollama: { env, fetchImpl: down.fetchImpl, totalGB: 16 }, now: NOW }, jobs });
  for (const model of [undefined, `ollama:${automatic[0].tag}`]) {
    const answer = await tools.get(TOOL_NAMES.scan).handler({ folders: ['~/Documents'], ...(model ? { model } : {}) });
    assert.equal(answer.status, 'ollama-not-running');
    assert.match(answer.message, /この Mac の AI を起動してください/);
  }
  assert.equal(jobs.jobs.size, 0);
  assert.equal(jobs.running, null);
  assert.ok(down.requests.length > 0);
  assert.ok(down.requests.every((request) => LOOPBACK.includes(request.host)));

  const said = [];
  const started = await runStart({
    env,
    platform: 'linux',
    nodeVersion: '22.13.0',
    fetchImpl: down.fetchImpl,
    spawnImpl: () => assert.fail('nothing is started'),
    execImpl: async () => ({ stdout: '' }),
    exists: async () => false,
    isTTY: false,
    createApp: async () => ({ start: async () => ({ close: async () => {} }) }),
    sleep: async () => {},
    say: (line) => said.push(line),
  });
  assert.equal(started.model, null);
  assert.ok(said.some((line) => line.includes('この Mac の AI を起動してください')));
});

void test('the model is reached on this PC only: no other host, and no forwarding to one', async (t) => {
  for (const url of ['https://ollama.com', 'http://192.168.0.5:11434', 'http://127.0.0.1.example.com:11434', 'http://0.0.0.0:11434']) {
    const options = { env: { SKY_OLLAMA_BASE_URL: url }, fetchImpl: async () => assert.fail('no request') };
    await assert.rejects(ollamaStatus(options), /OLLAMA_MUST_BE_LOCAL/);
    await assert.rejects(modelClient(`ollama:${automatic[0].tag}`, options), /OLLAMA_MUST_BE_LOCAL/);
  }
  // A program on the port that answers "go to another address" does not get the words passed on.
  const passedOn = [];
  const other = createServer((request, response) => {
    passedOn.push(request.url);
    response.end('{"message":{"content":"{}"}}');
  });
  await new Promise((done) => other.listen(0, '127.0.0.1', done));
  const front = createServer((request, response) => {
    if (request.url === '/api/show') return response.end('{"capabilities":["completion"]}');
    response.writeHead(307, { location: `http://127.0.0.1:${other.address().port}${request.url}` });
    return response.end();
  });
  await new Promise((done) => front.listen(0, '127.0.0.1', done));
  t.after(() => (other.close(), front.close()));
  const client = await modelClient(`ollama:${automatic[0].tag}`, { env: { SKY_OLLAMA_BASE_URL: `http://127.0.0.1:${front.address().port}` } });
  await assert.rejects(client.ask([{ role: 'user', content: '中身' }]));
  assert.deepEqual(passedOn, []);
});

void test('no model name is written in the page or the tool: the shared list is the only place', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const page = (await readdir(join(root, 'components'))).filter((name) => name.startsWith('noah-letting-go') && /\.tsx?$/.test(name)).map((name) => join(root, 'components', name));
  const toolkit = join(root, 'toolkits/noah-letting-go');
  const tool = (await readdir(toolkit, { recursive: true })).filter((name) => /\.(mjs|command)$/.test(name)).map((name) => join(toolkit, name));
  assert.ok(page.length > 3 && tool.length > 10);
  const families = [...new Set([...NOAH_FILE_JUDGE_MODELS, ...NOAH_MODELS].map((model) => model.id.split(':')[0].toLowerCase()))];
  const named = new RegExp(`(${families.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}|gemma|qwen|llama\\d|gpt-|claude-|gemini-)`, 'i');
  const found = [];
  for (const path of [...page, ...tool]) if (named.test(await readFile(path, 'utf8'))) found.push(path.slice(root.length));
  // The room-photo tool is the second stage (W-noah-letting-go-8, closed by default) and is changed there.
  assert.deepEqual(found.filter((path) => path !== 'toolkits/noah-letting-go/tools/things.mjs'), []);
});

void test('the download pack has no lib/: the list goes in as the file the tool reads', async (t) => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const script = await readFile(join(root, 'scripts/package-sky-mcp.py'), 'utf8');
  assert.match(script, /root \/ 'toolkits\/noah-letting-go\/model-catalog\.mjs': root \/ 'lib\/noah-model-catalog\.mjs'/);
  const pack = await mkdtemp(join(tmpdir(), 'noah-letting-go-pack-'));
  t.after(() => rm(pack, { recursive: true, force: true }));
  await cp(join(root, 'toolkits/noah-letting-go/record.mjs'), join(pack, 'record.mjs'));
  await cp(join(root, 'lib/noah-model-catalog.mjs'), join(pack, 'model-catalog.mjs'));
  const packed = await import(pathToFileURL(join(pack, 'record.mjs')).href);
  assert.deepEqual(packed.MODEL_LADDER, MODEL_LADDER);
});

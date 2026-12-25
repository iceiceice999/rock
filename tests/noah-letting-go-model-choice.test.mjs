/**
 * How the letting-go agent chooses its AI (R-noah-letting-go-03, W-noah-letting-go-4):
 * only from the shared list, only on this PC, 7B or over, the one that was right
 * most often, a large or a small one only when the person chooses it, and never
 * the cloud.
 */
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NOAH_FILE_JUDGE_MODELS, NOAH_MODELS } from '../lib/noah-model-catalog.mjs';
import { MODEL_LADDER, TOOL_NAMES, isCloudModelTag, judgeLadder } from '../toolkits/noah-letting-go/record.mjs';
import { JUDGE_CANDIDATES, availableMemoryGB, chooseModel, judgeCandidates, memoryForModels, modelClient, modelsForThisPC, ollamaStatus, saveSmallerChoice } from '../toolkits/noah-letting-go/model.mjs';
import { createJobs } from '../toolkits/noah-letting-go/jobs.mjs';
import { runStart } from '../toolkits/noah-letting-go/start.mjs';
import { addFileTools } from '../toolkits/noah-letting-go/tools/files.mjs';
import { NOW, fakeOllama, fixture } from './noah-letting-go-fixtures.mjs';

const GB = 1024 ** 3;
const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]'];
// What may be the default on a PC with enough memory, in the order of the list.
const automatic = modelsForThisPC({ totalGB: 512 }).enough;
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

void test('(h) the default: 7B or over, not large, not unfiltered, whatever the memory, the installed ones and the comparison', () => {
  const rows = JUDGE_CANDIDATES.map((model, index) => ({ tag: model.tag, hits: 20 - ((index * 7) % 5), cases: 20, letGoErrors: 0, averageSeconds: 1 }));
  const names = [...everything, ...NOAH_MODELS.filter((model) => model.unfiltered).map((model) => model.id)];
  // Someone gave the small and the large ones the best marks: they are still not chosen.
  const tempting = names.map((tag) => ({ tag, hits: automatic.some((step) => step.tag === tag) ? 1 : 20, cases: 20, letGoErrors: 0, averageSeconds: 1 }));
  let chosen = 0;
  for (const totalGB of [4, 8, 12, 16, 18, 24, 32, 64, 128, 512]) {
    for (const availableGB of [null, 0.5, 5, 9, 500]) {
      for (const installed of [names, ...names.map((tag) => [tag]), []]) {
        for (const results of [[], rows, tempting]) {
          const choice = chooseModel({ totalGB, availableGB, installed, results });
          for (const tag of [choice.use, choice.recommend, choice.better].filter(Boolean)) {
            const listed = NOAH_FILE_JUDGE_MODELS.find((model) => model.id === tag);
            assert.ok(listed.paramsB >= 7, tag);
            assert.equal(listed.unfiltered, false);
            assert.equal(listed.ownerChoice, false);
            assert.ok(listed.minGB <= totalGB);
            chosen += 1;
          }
        }
      }
    }
  }
  assert.ok(chosen > 0);
});

void test('the default follows the comparison: the most right, then the fewest wrong 手放す, then the fastest', () => {
  const [first, second, third] = automatic.map((step) => step.tag);
  const row = (tag, hits, letGoErrors = 0, averageSeconds = 1) => ({ tag, hits, cases: 20, letGoErrors, averageSeconds });
  const choose = (results, extra = {}) => chooseModel({ totalGB: 128, availableGB: 100, installed: everything, results, ...extra });
  // Not compared: the first of the list, and the answer says so.
  assert.deepEqual([choose([]).use, choose([]).compared, choose([]).note], [first, false, 'まだ比べていません']);
  const best = choose([row(first, 12), row(second, 18), row(third, 15)]);
  assert.deepEqual([best.use, best.compared, best.note, best.better], [second, true, null, null]);
  assert.equal(choose([row(first, 15, 2), row(second, 15, 0)]).use, second);
  assert.equal(choose([row(first, 15, 0, 9), row(second, 15, 0, 3)]).use, second);
  assert.equal(choose([row(third, 3)]).use, third, 'a compared one before one nobody measured');
  // The best one is not here any more: the next one is used, and the best one is offered.
  const next = choose([row(first, 12), row(second, 18)], { installed: [first] });
  assert.deepEqual([next.use, next.better, next.recommend], [first, second, second]);
});

void test('the memory that is free now: what fits comes first, and still never under 7B', () => {
  const sizes = [...automatic].sort((a, b) => a.sizeGB - b.sizeGB);
  const choice = (availableGB) => chooseModel({ totalGB: 128, availableGB, installed: everything });
  assert.equal(choice(sizes[0].sizeGB).use, sizes[0].tag, 'exactly enough free memory');
  assert.equal(choice(sizes[0].sizeGB).memoryTight, false);
  assert.deepEqual([choice(0.5).use, choice(0.5).memoryTight], [sizes[0].tag, true]);
  // Free memory never lifts the limit of the PC itself.
  const [first] = automatic;
  assert.notEqual(chooseModel({ totalGB: first.minGB - 1, availableGB: 100, installed: everything }).use, first.tag);
  assert.equal(chooseModel({ totalGB: 128, installed: ['not-on-the-list:9b'] }).use, null);
});

void test('the list says the size in parameters of every model, and an unfiltered one is not a candidate', async () => {
  for (const model of NOAH_FILE_JUDGE_MODELS) {
    assert.ok(Number.isFinite(model.paramsB) && model.paramsB > 0, model.id);
    assert.equal(typeof model.unfiltered, 'boolean');
    assert.equal(typeof model.ownerChoice, 'boolean');
  }
  assert.ok(automatic.length >= 3, 'the earlier plan and at least two stronger ones');
  assert.equal(automatic.filter((model) => model.paramsB > 7).length >= 2, true);
  const base = { minGB: 0, sizeGB: 5, ownerChoice: false };
  const digest = 'a'.repeat(64);
  const found = judgeCandidates(
    [
      { ...base, id: 'good:9b', paramsB: 9, unfiltered: false },
      { ...base, id: 'marked:9b', paramsB: 9, unfiltered: true },
      { ...base, id: 'name-abliterated:9b', paramsB: 9, unfiltered: false },
      { ...base, id: 'huge:27b', paramsB: 27, unfiltered: false },
    ],
    [{ id: 'marked:9b', digest, bytes: 5e9 }, { id: 'free:8b', digest, bytes: 5e9, unfiltered: true }, { id: 'unsaid:8b', digest, bytes: 5e9 }],
  );
  assert.deepEqual(found.map((model) => [model.tag, model.paramsB, model.ownerChoice]), [['good:9b', 9, false], ['huge:27b', 27, true], ['unsaid:8b', null, false]]);
  // Named by hand, it is refused before any request.
  for (const tag of [...NOAH_MODELS.filter((model) => model.unfiltered).map((model) => model.id), 'own-uncensored:9b']) {
    const fake = fakeOllama({ installed: [tag] });
    await assert.rejects(modelClient(`ollama:${tag}`, { env: {}, fetchImpl: fake.fetchImpl }), (error) => error.code === 'MODEL_UNFILTERED');
    assert.equal(fake.requests.length, 0);
  }
});

void test('a PC that cannot run a 7B model: it stops and says so, and a small one is used only after the person said so', async (t) => {
  const { home, state } = await fixture(t);
  const small = modelsForThisPC({ totalGB: 8 }).small;
  assert.ok(small.length >= 1);
  const tag = small[0].tag;
  const fake = fakeOllama({ installed: [tag] });
  const env = { NOAH_LETTING_GO_HOME: state };
  const options = { env, fetchImpl: fake.fetchImpl, totalGB: 8 };
  const choice = chooseModel({ totalGB: 8, installed: [tag] });
  assert.deepEqual([choice.status, choice.use, choice.recommend, choice.message], ['insufficient', null, null, 'この Mac では、足りるモデルが動きません']);
  assert.deepEqual(choice.smaller[0], { tag, sizeGB: small[0].sizeGB, installed: true });
  await assert.rejects(modelClient('auto', options), (error) => error.code === 'MODEL_INSUFFICIENT' && error.smaller.length === small.length);

  // The scan tool passes the words on and starts nothing.
  const jobs = createJobs({ dir: state });
  const tools = new Map();
  const sky = { tool: (definition) => (tools.set(definition.name, definition), sky) };
  addFileTools(sky, { dir: state, folderOptions: { home, platform: 'linux' }, options: { ollama: options, now: NOW }, jobs });
  const answer = await tools.get(TOOL_NAMES.scan).handler({ folders: ['~/Documents'] });
  assert.notEqual(answer.status, 'started');
  assert.match(answer.message, /この Mac では、足りるモデルが動きません/);
  assert.equal(jobs.jobs.size, 0);
  assert.equal(chats(fake), 0);

  // By name, by the argument, or by the saved word.
  assert.equal((await modelClient(`ollama:${tag}`, options)).tag, tag);
  assert.equal((await modelClient('auto', { ...options, allowSmaller: true })).tag, tag);
  await assert.rejects(modelClient('auto', options), (error) => error.code === 'MODEL_INSUFFICIENT', 'the argument is for that one time');
  await saveSmallerChoice(true, { dir: state, now: NOW });
  assert.equal((await modelClient('auto', options)).tag, tag);
  // The saved word does not matter where a 7B model runs.
  await assert.rejects(modelClient('auto', { ...options, totalGB: 16 }), (error) => error.code === 'MODEL_MISSING' && error.recommend === automatic[0].tag);
  await saveSmallerChoice(false, { dir: state, now: NOW });
  await assert.rejects(modelClient('auto', options), (error) => error.code === 'MODEL_INSUFFICIENT');
});

void test('a large model: never by itself, used when the person names it', async () => {
  assert.ok(large.length >= 1);
  for (const step of large) {
    const choice = chooseModel({ totalGB: 512, availableGB: 500, installed: everything });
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
    assert.equal(chooseModel({ totalGB: 128, availableGB: 100, installed: [tag] }).use, null);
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

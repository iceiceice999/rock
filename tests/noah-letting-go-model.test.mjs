import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import * as record from '../toolkits/noah-letting-go/record.mjs';
import { lookOver } from '../toolkits/noah-letting-go/judge.mjs';
import { readExcerpt } from '../toolkits/noah-letting-go/extract.mjs';
import { ANSWER_SCHEMA, JUDGE_CANDIDATES, SYSTEM_PROMPT, buildMessages, chooseModel, modelClient, ollamaStatus, parseReply } from '../toolkits/noah-letting-go/model.mjs';
import { BENCH_LINES, loadCases, runBench } from '../toolkits/noah-letting-go/bench.mjs';
import { NOW, age, byName, fakeModel, fakeOllama, fixture } from './noah-letting-go-fixtures.mjs';
import { createJobs } from '../toolkits/noah-letting-go/jobs.mjs';
import { addFileTools } from '../toolkits/noah-letting-go/tools/files.mjs';

const { CATEGORIES } = record;

void test('choosing the model: 7B or over that fits this PC, among the ones installed; a small one never by itself', () => {
  const pick = (input) => {
    const { status, use, recommend, better } = chooseModel(input);
    return { status, use, recommend, better };
  };
  const all = JUDGE_CANDIDATES.map((model) => model.tag);
  const insufficient = { status: 'insufficient', use: null, recommend: null, better: null };
  for (const installed of [[], all, ['gemma4:e2b']]) assert.deepEqual(pick({ totalGB: 8, installed }), insufficient);
  assert.deepEqual(pick({ totalGB: 4, installed: all }), insufficient);
  assert.deepEqual(pick({ totalGB: 16, installed: all }), { status: 'ready', use: 'gemma4:12b', recommend: 'gemma4:12b', better: null });
  assert.deepEqual(pick({ totalGB: 16, installed: ['gemma4:26b', 'gemma4:e4b'] }), { status: 'missing', use: null, recommend: 'gemma4:12b', better: null }, 'neither a step too big for the memory nor a small one is used');
  assert.deepEqual(pick({ totalGB: 32, installed: all }), { status: 'ready', use: 'gemma4:12b', recommend: 'gemma4:12b', better: null }, 'a large model waits for the person to choose it (R-03)');
  assert.deepEqual(pick({ totalGB: 32, installed: ['not-on-the-list:9b'] }), { status: 'missing', use: null, recommend: 'gemma4:12b', better: null });
  assert.deepEqual(pick({ totalGB: 64, installed: ['gemma4:12b'] }), { status: 'ready', use: 'gemma4:12b', recommend: 'gemma4:12b', better: null });
  assert.equal(record.modelSizeGB('gemma4:12b'), 8);
});

void test('the Ollama client: auto picks a model, think and images only where the model has them, and a stopped Ollama does not throw', async () => {
  const stopped = fakeOllama({ running: false });
  assert.deepEqual(await ollamaStatus({ env: {}, fetchImpl: stopped.fetchImpl }), { running: false, version: null, installed: [], remote: [] });
  await assert.rejects(modelClient('auto', { env: {}, fetchImpl: stopped.fetchImpl, totalGB: 16 }), (error) => error.code === 'OLLAMA_NOT_RUNNING' && error.recommend === 'gemma4:12b' && error.sizeGB === 8);
  await assert.rejects(modelClient('auto', { env: {}, fetchImpl: fakeOllama({ installed: ['llama3:8b'] }).fetchImpl, totalGB: 16 }), (error) => error.code === 'MODEL_MISSING' && error.recommend === 'gemma4:12b');

  const plain = fakeOllama({ installed: ['qwen2.5:7b'], capabilities: ['completion'] });
  const textOnly = await modelClient('auto', { env: {}, fetchImpl: plain.fetchImpl, totalGB: 12 });
  assert.equal(textOnly.spec, 'ollama:qwen2.5:7b');
  assert.equal(textOnly.vision, false);
  await textOnly.ask([{ role: 'system', content: 's' }, { role: 'user', content: 'u' }], { schema: { type: 'object' }, images: ['AAAA'] });
  const sent = plain.requests.find((request) => request.path === '/api/chat').body;
  assert.equal('think' in sent, false);
  assert.equal(sent.messages.some((message) => 'images' in message), false, 'a model that cannot see gets no picture');
  assert.deepEqual(sent.format, { type: 'object' });
  assert.equal(sent.stream, false);
  assert.equal(sent.keep_alive, '30m');
  assert.deepEqual(sent.options, { temperature: 0, seed: 7, num_ctx: 8192 });

  const seeing = fakeOllama({ installed: ['gemma4:12b'], capabilities: ['completion', 'vision', 'thinking'] });
  const vision = await modelClient('ollama:gemma4:12b', { env: {}, fetchImpl: seeing.fetchImpl });
  assert.equal(vision.vision, true);
  await vision.ask([{ role: 'system', content: 's' }, { role: 'user', content: 'u1' }, { role: 'assistant', content: 'a' }, { role: 'user', content: 'u2' }], { images: ['AAAA'] });
  const body = seeing.requests.find((request) => request.path === '/api/chat').body;
  assert.equal(body.think, false);
  assert.deepEqual(body.messages.map((message) => message.images ?? null), [null, null, null, ['AAAA']]);
  assert.ok(seeing.requests.every((request) => request.host === '127.0.0.1'));
});

void test('the answer: read by the schema, a made-up quote is dropped, and the reason comes from a fixed form', () => {
  assert.deepEqual(ANSWER_SCHEMA.required, ['what', 'evidence', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q8', 'question']);
  assert.ok(SYSTEM_PROMPT.includes('先に what と evidence を書き'));
  const parsed = parseReply(JSON.stringify({ what: 'テニスサークルの新歓のパンフレットで、とても長い名前が四十字を超えてしまう時の例です', evidence: '新歓 コンパ', q1: 'no', q2: 'not-taken', q3: 'no', q4: 'yes', q5: 'no', q6: 'yes', q8: 'discard', question: '' }));
  assert.equal(parsed.answers.what.length, 40);
  assert.equal(parsed.answers.q2, 'not-taken');
  assert.equal(parseReply('[1,2]'), null);
  // The quote must be in the place or the content, after NFKC and without spaces.
  assert.equal(record.checkedEvidence('新歓 コンパ', 'circle/a.pdf', '新歓コンパ 4月12日'), '新歓 コンパ');
  assert.equal(record.checkedEvidence('ＣＩＲＣＬＥ', 'CIRCLE/a.pdf', ''), 'ＣＩＲＣＬＥ');
  assert.equal(record.checkedEvidence('ここに無い言葉', 'circle/a.pdf', '新歓コンパ'), '');
  const reason = (basis, what = '') => record.reasonFor({ basis, what, signals: {} });
  assert.equal(reason('not-taken', 'テニスサークルの新歓のパンフレット'), '「テニスサークルの新歓のパンフレット」は、参加しなかった催しや、選ばなかった進路などの資料です。');
  assert.equal(reason('expired', 'クーポン'), '「クーポン」は、もう過ぎた日のための物です。');
  assert.equal(reason('reobtainable'), '「この物」は、今している事に使わず、必要になればまた手に入る物です。');
  assert.equal(reason('trace', '旅行の写真'), '「旅行の写真」は、あなた自身に関わる記録なので、残します。');
  assert.equal(reason('serves-now', '物件の資料'), '「物件の資料」は、今している事か、これからの計画に使う物なので、残します。');
  assert.equal(reason('person-keep'), 'あなたが「残す」と決めました。');
  assert.equal(reason('person-let-go'), 'あなたが「手放す」と決めました。');
  assert.match(reason('installer'), /インストーラー/);
  assert.equal(record.questionFor({ basis: 'conflict-keep-vs-discard', answers: { question: '' } }), 'これは、もう使い終えた物ですか。');
  assert.equal(record.questionFor({ basis: 'undecided', answers: null }), 'これは、今のあなたにとって何のための物ですか。');
});

void test('the user text: the card, then the person\'s examples, then the file with the names beside it, and no full path', async (t) => {
  const { docs, state } = await fixture(t);
  const model = fakeModel();
  const decisions = [
    { what: 'ピアノ教室のパンフレット', decision: 'let-go', note: 'ピアノはやめた' },
    { what: '卒業制作の写真', decision: 'keep', note: '' },
  ];
  await lookOver({ roots: [docs], client: model.client, profile: { doingNow: ['陶芸教室'] }, decisions, dir: state, now: NOW, platform: 'linux' });
  const thesis = model.seen.find((text) => text.includes('私の卒業論文'));
  assert.ok(thesis.indexOf('今のわたし:') < thesis.indexOf('本人が前に決めた例:'));
  assert.ok(thesis.indexOf('本人が前に決めた例:') < thesis.indexOf('ファイル:'));
  assert.ok(thesis.includes('「ピアノ教室のパンフレット」→ 手放す（ピアノはやめた）'));
  assert.ok(thesis.includes('「卒業制作の写真」→ 残す\n') || thesis.includes('「卒業制作の写真」→ 残す\n\n'));
  assert.ok(thesis.includes('同じフォルダにある他の名前: fieldtrip.jpg'));
  assert.ok(model.seen.every((text) => !text.includes(docs)), 'no absolute path reaches the model');
  // Without examples the part is left out.
  const [, user] = buildMessages({ rel: 'a.txt', size: 1, modifiedAt: NOW.toISOString(), excerpt: { text: 'x'.repeat(5000), method: 'head' } }, {}, '2026-12-13');
  assert.ok(!user.content.includes('本人が前に決めた例'));
  assert.equal((/中身（head）: (x+)/.exec(user.content) ?? [])[1].length, 1500, 'the first look reads 1,500 characters');
});

void test('pictures: sent when the model can see and the words are few, and the second look runs once with 3,000 characters', async (t) => {
  const { docs, state } = await fixture(t);
  await writeFile(join(docs, 'scan.pdf'), '%PDF-1.4 no text layer');
  await writeFile(join(docs, 'long.txt'), `長い文の物 ${'あ'.repeat(400)}`);
  for (const name of ['scan.pdf', 'long.txt']) await age(join(docs, name));
  const asked = [];
  const client = {
    spec: 'ollama:fake-vision',
    tag: 'fake-vision',
    local: true,
    vision: true,
    async ask(messages, options = {}) {
      const user = messages.find((m) => m.role === 'user').content;
      asked.push({ user, images: options.images ?? [] });
      return JSON.stringify({ what: '分からない物', evidence: '', q1: 'unknown', q2: 'unknown', q3: 'unknown', q4: 'unknown', q5: 'no', q6: 'no', q8: 'unknown', question: '' });
    },
  };
  const pictures = [];
  const pageImage = async (path, name) => {
    pictures.push(name);
    return name === 'long.txt' ? null : { jpegBase64: 'UElDVFVSRQ==', bytes: 7, mime: 'image/jpeg' };
  };
  // A photo and a scanned PDF are looked at only after words were read from them (R-noah-letting-go-09).
  const readWords = (path, name, options) => readExcerpt(path, name, /\.(pdf|jpg)$/.test(name) ? { ...options, platform: 'darwin', exec: async () => ({ stdout: '集まりの説明会のご案内 2019年4月5日 メンバー募集' }) } : options);
  const report = await lookOver({ roots: [docs], client, dir: state, now: NOW, platform: 'linux', deps: { pageImage, readExcerpt: readWords } });
  const scan = asked.filter((entry) => entry.user.includes('置き場所: scan.pdf'));
  assert.equal(scan.length, 1, 'asked with a picture, so no second look');
  assert.deepEqual(scan[0].images, ['UElDVFVSRQ==']);
  assert.equal(byName(report, 'scan.pdf').read.readable, true);
  // An image file goes as a picture, together with the words read from it.
  assert.equal(byName(report, 'fieldtrip.jpg').read.method, 'picture');
  // Many words: no picture first; 迷う, so one second look with the picture and 3,000 characters.
  const long = asked.filter((entry) => entry.user.includes('置き場所: long.txt'));
  assert.equal(long.length, 2);
  assert.deepEqual(long[0].images, []);
  assert.equal((/中身（head）: (長い文の物 あ+)/.exec(long[0].user) ?? [])[1].length, 406);
  assert.equal(byName(report, 'long.txt').reviewed, true);
  // A model that cannot see gets no picture and no picture is made.
  pictures.length = 0;
  await lookOver({ roots: [docs], client: { ...client, vision: false }, dir: join(state, 'b'), now: NOW, platform: 'linux', deps: { pageImage } });
  assert.deepEqual(pictures, []);
});

void test('the evaluation set: 20 made-up examples of every kind, and bench counts the numbers', async () => {
  const data = await loadCases();
  assert.equal(data.cases.length, 20);
  assert.equal(new Set(data.cases.map((example) => example.id)).size, 20);
  const prefix = (name) => data.cases.filter((example) => example.id.startsWith(name)).length;
  assert.deepEqual([prefix('group-not-') + prefix('session-'), prefix('expired-'), prefix('manual-') + prefix('public-'), prefix('own-') + prefix('group-joined'), prefix('letter-'), prefix('lived-'), prefix('duty-') + prefix('entrusted-'), prefix('event-'), prefix('marked-'), prefix('plan-'), prefix('noise')], [3, 2, 2, 4, 2, 1, 2, 1, 1, 1, 1]);
  assert.ok(data.cases.filter((example) => example.id.startsWith('plan-')).every((example) => example.card));
  // A fake model that lets go of everything: bench must count the wrong 手放す.
  const reckless = { spec: 'fake:reckless', ask: async () => JSON.stringify({ what: '物', evidence: '', q1: 'no', q2: 'not-taken', q3: 'no', q4: 'yes', q5: 'no', q6: 'yes', q8: 'discard', question: '' }) };
  let tick = 0;
  const result = await runBench({ data, client: reckless, clock: () => (tick += 500) });
  assert.equal(result.cases, 20);
  assert.equal(result.asked, 19, 'the comparison is about the model, so nearly every example reaches it');
  assert.ok(result.letGoErrors > 0);
  assert.equal(result.passed, false);
  assert.equal(result.averageSeconds, 0.5);
  // The duty papers are protected by the fixed rules, whatever the model says.
  assert.ok(result.results.filter((row) => row.id.startsWith('duty-')).every((row) => row.category === CATEGORIES.protect));
  assert.deepEqual(BENCH_LINES, { letGoErrors: 0, unsureRate: 0.35, matchRate: 0.8 });
});

void test('Ollama cloud models (277 J-1): known by name or by remote_host, never listed, never chosen, refused before any chat', async (t) => {
  for (const tag of ['gemma4:cloud', 'gpt-oss:120b-cloud', 'Gemma4:Cloud']) assert.equal(record.isCloudModelTag(tag), true, tag);
  for (const tag of ['gemma4:12b', 'cloudy:7b', 'mycloud:latest']) assert.equal(record.isCloudModelTag(tag), false, tag);

  const mixed = fakeOllama({ installed: ['gemma4:e4b', 'gemma4:cloud', { name: 'kimi:latest', remote_host: 'https://ollama.com:443', remote_model: 'kimi-k2.5' }] });
  const status = await ollamaStatus({ env: {}, fetchImpl: mixed.fetchImpl });
  assert.deepEqual(status.installed, ['gemma4:e4b']);
  assert.deepEqual(status.remote, ['gemma4:cloud', 'kimi:latest']);
  assert.deepEqual((await ollamaStatus({ env: {}, fetchImpl: fakeOllama({ running: false }).fetchImpl })).remote, []);

  // By name: refused before /api/show and /api/chat.
  const byNameOllama = fakeOllama({ installed: ['gemma4:cloud'] });
  await assert.rejects(modelClient('ollama:gemma4:cloud', { env: {}, fetchImpl: byNameOllama.fetchImpl }), (error) => error.code === 'MODEL_NOT_LOCAL' && error.tag === 'gemma4:cloud');
  assert.equal(byNameOllama.requests.filter((request) => request.path === '/api/chat' || request.path === '/api/show').length, 0);

  // By /api/show: a normal name that runs on the cloud.
  const shown = fakeOllama({ installed: ['my-model:latest'], show: (tag) => (tag === 'my-model:latest' ? { remote_host: 'https://ollama.com:443' } : {}) });
  await assert.rejects(modelClient('ollama:my-model:latest', { env: {}, fetchImpl: shown.fetchImpl }), (error) => error.code === 'MODEL_NOT_LOCAL');
  assert.equal(shown.requests.filter((request) => request.path === '/api/chat').length, 0);

  // auto never picks a cloud model, even one whose name is on the ladder.
  await assert.rejects(modelClient('auto', { env: {}, fetchImpl: fakeOllama({ installed: ['gemma4:cloud', { name: 'gemma4:12b', remote_host: 'https://ollama.com:443' }] }).fetchImpl, totalGB: 16 }), (error) => error.code === 'MODEL_MISSING');

  // The scan tool answers in plain words and starts no job.
  const { home, state } = await fixture(t);
  const jobs = createJobs({ dir: state });
  const tools = new Map();
  const sky = { tool(definition) { tools.set(definition.name, definition); return sky; } };
  addFileTools(sky, { dir: state, folderOptions: { home, platform: 'linux' }, options: { ollama: { env: {}, fetchImpl: fakeOllama({ installed: ['gemma4:cloud'] }).fetchImpl } }, jobs });
  const refused = await tools.get(record.TOOL_NAMES.scan).handler({ folders: ['~/Documents'], model: 'ollama:gemma4:cloud' });
  assert.equal(refused.status, 'model-not-local');
  assert.equal(refused.writes, 'none');
  assert.equal(refused.message, 'その AI（gemma4:cloud）は、Ollama のクラウドで動く物です。ファイルの中身が PC の外へ出るので、この Agent では使いません。');
  assert.equal(jobs.running, null);
  assert.equal(jobs.jobs.size, 0);
});

void test('a model that cannot be confirmed as local is never sent a file (277 K-1)', async () => {
  const chats = (fake) => fake.requests.filter((request) => request.path === '/api/chat').length;
  const answering = (status) => {
    const requests = [];
    const fetchImpl = async (url) => {
      const path = new URL(String(url)).pathname;
      requests.push({ path });
      if (path === '/api/show') return new Response('{}', { status });
      return new Response(JSON.stringify({ message: { content: '{}' } }), { status: 200 });
    };
    return { fetchImpl, requests };
  };
  // 1. /api/show answers 500: treated as Ollama not answering.
  const broken = answering(500);
  await assert.rejects(modelClient('ollama:gemma4:12b', { env: {}, fetchImpl: broken.fetchImpl }), (error) => error.code === 'OLLAMA_NOT_RUNNING' && error.recommend === 'gemma4:12b' && error.sizeGB === 8);
  assert.equal(chats(broken), 0);
  // 2. 404: the model is not installed.
  const missing = answering(404);
  await assert.rejects(modelClient('ollama:my-model:latest', { env: {}, fetchImpl: missing.fetchImpl }), (error) => error.code === 'MODEL_MISSING' && error.recommend === 'my-model:latest' && error.sizeGB === null);
  assert.equal(chats(missing), 0);
  // 3. fetch throws.
  const thrown = { requests: [] };
  thrown.fetchImpl = async (url) => {
    thrown.requests.push({ path: new URL(String(url)).pathname });
    throw new TypeError('fetch failed');
  };
  await assert.rejects(modelClient('ollama:gemma4:e4b', { env: {}, fetchImpl: thrown.fetchImpl }), (error) => error.code === 'OLLAMA_NOT_RUNNING');
  assert.equal(chats(thrown), 0);
  // 4. 200 without the remote fields: the client works as before.
  const fine = fakeOllama({ installed: ['gemma4:e4b'], reply: () => '{"ok":true}' });
  const client = await modelClient('ollama:gemma4:e4b', { env: {}, fetchImpl: fine.fetchImpl });
  assert.equal(await client.ask([{ role: 'user', content: 'x' }]), '{"ok":true}');
  assert.equal(chats(fine), 1);
  // The words never say "約 null GB" for a tag off the ladder.
  const { modelProblem } = await import('../toolkits/noah-letting-go/tools/files.mjs');
  for (const code of ['MODEL_MISSING', 'OLLAMA_NOT_RUNNING']) {
    const words = modelProblem(Object.assign(new Error(code), { code, recommend: 'my-model:latest', sizeGB: null }));
    assert.ok(!/null|undefined|NaN/.test(words.message), words.message);
    assert.ok(words.message.includes('my-model:latest'));
  }
  assert.match(modelProblem(Object.assign(new Error('x'), { code: 'MODEL_MISSING', recommend: 'gemma4:12b', sizeGB: 8 })).message, /約 8 GB/);
});

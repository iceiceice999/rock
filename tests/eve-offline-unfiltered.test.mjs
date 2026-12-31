import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { NOAH_UNFILTERED_CONSENT } from '../lib/noah-model-catalog.mjs';
import { crewEngine, isLocalUnfiltered, isOfflineCrew, pickUnfiltered, readCrew } from '../lib/eve-crew.ts';
import { openStateWindows } from '../scripts/amc-autonomy-store.mjs';
import { crewChat, engineMatches, seatEngine } from '../scripts/eve-crew.mjs';
import { libraryTerms, readLibrary } from '../scripts/eve-library.mjs';
import { graphicsBytes } from '../scripts/eve-operation.mjs';

const hex = letter => letter.repeat(64);
const GB = 1_000_000_000;
const installed = [
  { name:'qwen3:4b', size:2.5 * GB, digest:hex('0') },
  { name:'huihui_ai/qwen3.5-abliterated:0.8b', size:1 * GB, digest:hex('1') },
  { name:'huihui_ai/qwen3.5-abliterated:9b', size:6.6 * GB, digest:hex('2') },
  { name:'huihui_ai/qwen2.5-coder-abliterate:7b', size:4.7 * GB, digest:hex('3') },
  { name:'hf.co/x/Inkling-2-Mini-Uncensored-GGUF:IQ3_S', size:13.3 * GB, digest:hex('4') },
  { name:'huihui_ai/gpt-oss-abliterated:120b-cloud', size:1.6 * GB, digest:hex('5') },
  { name:'huihui_ai/qwen3.5-abliterated:2b', size:1.9 * GB, digest:hex('6') },
];
const grant = ({ name, digest }) => ({ name, digest, consent:NOAH_UNFILTERED_CONSENT });
const approvals = installed.map(grant);
const pick = (work, max) => pickUnfiltered(work, installed, max, approvals)?.model;
function allow(t, allowed = approvals) {
  const before = process.env.EVE_APPROVED_UNFILTERED_MODELS;
  t.after(() => {
    if (before == null) delete process.env.EVE_APPROVED_UNFILTERED_MODELS;
    else process.env.EVE_APPROVED_UNFILTERED_MODELS = before;
  });
  process.env.EVE_APPROVED_UNFILTERED_MODELS = JSON.stringify(allowed);
}
const options = max => ({ list:async () => ({ installed, maxModelBytes:max, codex:false, claude:false }) });

void test('全部の仕事が無検閲で、仕事の種類ごとに自動で切り替わる', () => {
  const crew = readCrew('unfiltered');
  assert.ok(Object.values(crew.seats).every(seat => seat === 'unfiltered'));
  assert.equal(crewEngine('unfiltered').external, false);
  assert.equal(pick('design', 15 * GB), 'hf.co/x/Inkling-2-Mini-Uncensored-GGUF:IQ3_S');
  assert.equal(pick('design', 8 * GB), 'huihui_ai/qwen3.5-abliterated:9b');
  assert.equal(pick('code', 15 * GB), 'huihui_ai/qwen2.5-coder-abliterate:7b');
  assert.equal(pick('chores', 15 * GB), 'huihui_ai/qwen3.5-abliterated:2b');
  assert.equal(pick('write', 1.2 * GB), 'huihui_ai/qwen3.5-abliterated:0.8b');
  assert.equal(pick('write', 0.5 * GB), undefined);
});
void test('並びが違っても同じ物を選び、通常版と、端末の外で動く物は選ばない', () => {
  for (const work of ['design', 'code', 'write', 'search', 'chores'])
    assert.deepEqual(pickUnfiltered(work, installed.toReversed(), 15 * GB, approvals), pickUnfiltered(work, installed, 15 * GB, approvals));
  assert.equal(pickUnfiltered('write', [installed[0], installed[5]], 99 * GB, approvals), null);
  for (const name of ['qwen3:4b', 'x-abliterated', 'x-abliterated:120b-cloud', 'x-uncensored:a b', null]) assert.equal(isLocalUnfiltered(name), false);
});
void test('コード用が無い時も、コード用しか無い時も、止まらない', () => {
  assert.equal(pickUnfiltered('code', [installed[2]], 9 * GB, approvals).model, installed[2].name);
  assert.equal(pickUnfiltered('write', [installed[3]], 9 * GB, approvals).model, installed[3].name);
});
void test('計画に書いた無検閲のモデルと版だけを通す', async t => {
  allow(t);
  const crew = readCrew('unfiltered');
  const engine = await seatEngine(crew, 'code', options(9 * GB));
  assert.equal(engineMatches(crew, 'code', engine), true);
  for (const bad of [{ model:'qwen3:4b' }, { digest:'x' }, { provider:'codex' }, { work:'write' }, { seat:'qwen' }])
    assert.equal(engineMatches(crew, 'code', { ...engine, ...bad }), false);
  await assert.rejects(seatEngine(crew, 'code', { list:async () => ({ installed:[installed[0]], maxModelBytes:9 * GB }) }), /無検閲のモデルがありません/u);
});
void test('1つだけモデルを替えても、端末の外へは出ない', () => {
  assert.equal(isOfflineCrew(readCrew('unfiltered+search=ollama/x-abliterated:4b')), true);
  assert.equal(isOfflineCrew(readCrew('qwen')), false);
  assert.throws(() => readCrew('unfiltered+code=codex'), /端末の外のモデルを使えません/u);
});
void test('答えを頼む先は、この端末の中だけ', async t => {
  allow(t);
  const engine = await seatEngine(readCrew('unfiltered'), 'write', options(9 * GB)), urls = [];
  const chat = crewChat(engine, { ...options(9 * GB), transport:async (url, { body }) => {
    urls.push(url);
    assert.equal(JSON.parse(body).model, engine.model);
    return new Response(JSON.stringify({ model:engine.model, message:{ content:'できた。' }, done:true, done_reason:'stop' }) + '\n');
  } });
  assert.equal(await chat([{ role:'user', content:'x' }]), 'できた。');
  assert.deepEqual(urls, ['http://127.0.0.1:11434/api/chat']);
});
void test('導入済みでも個別の許可がなければ自動選択にも名前指定にも使わない', async t => {
  allow(t, []);
  const automatic = readCrew('unfiltered'), explicit = readCrew('qwen+code=ollama/' + installed[3].name);
  assert.equal(pickUnfiltered('code', installed, 15 * GB), null);
  assert.throws(() => readCrew('unfiltered+code=qwen'), /無検閲/u);
  for (const value of [null, '{', '{}', '[]', JSON.stringify([null]),
    JSON.stringify([{ ...approvals[3], consent:'noah-unfiltered-consent/0' }]),
    JSON.stringify([{ ...approvals[3], name:'other-uncensored:7b' }]),
    JSON.stringify([{ ...approvals[3], digest:hex('7') }]),
    JSON.stringify([{ ...approvals[3], digest:undefined }])]) {
    if (value === null) delete process.env.EVE_APPROVED_UNFILTERED_MODELS;
    else process.env.EVE_APPROVED_UNFILTERED_MODELS = value;
    for (const crew of [automatic, explicit]) await assert.rejects(seatEngine(crew, 'code', options(15 * GB)), /許可/u);
  }
});
void test('本人が選んだ版だけを使い、別のタグ・別名・重複・差し替え・許可の取消を許さない', async t => {
  allow(t, [approvals[2]]);
  const crew = readCrew('unfiltered'), manual = readCrew('qwen+code=ollama/' + installed[2].name);
  const engine = await seatEngine(crew, 'code', options(15 * GB));
  assert.equal(engine.model, installed[2].name);
  const explicit = await seatEngine(manual, 'code', options(15 * GB));
  assert.equal(engineMatches(manual, 'code', explicit), true);
  assert.equal(engineMatches(crew, 'code', { ...engine, model:installed[3].name }), false);
  const different = { ...installed[2], digest:hex('7') };
  for (const items of [[different], [installed[2], different]]) {
    const bad = { list:async () => ({ installed:items, maxModelBytes:15 * GB }) };
    for (const one of [manual, crew]) await assert.rejects(seatEngine(one, 'code', bad), /許可/u);
    await assert.rejects(crewChat(engine, { ...bad, transport:() => assert.fail() })([]), /許可|違う版/u);
  }
  delete process.env.EVE_APPROVED_UNFILTERED_MODELS;
  for (const [one, saved] of [[crew, engine], [manual, explicit]]) {
    assert.equal(engineMatches(one, 'code', saved), false);
    await assert.rejects(crewChat(saved, { ...options(15 * GB), transport:() => assert.fail() })([]), /許可/u);
  }
});
void test('実行直後も再照合し、利用許可を取り消した回答は受け取らない', async t => {
  allow(t, [approvals[2]]);
  const crew = readCrew('unfiltered');
  const list = async () => ({ installed:[{ ...installed[2], digest:'sha256:' + installed[2].digest, alias:'other:7b' }], maxModelBytes:9 * GB });
  const engine = await seatEngine(crew, 'code', { list });
  let calls = 0;
  const chat = crewChat(engine, { list, transport:async (_url, { body }) => {
    calls++;
    assert.equal(JSON.parse(body).model, installed[2].name);
    delete process.env.EVE_APPROVED_UNFILTERED_MODELS;
    return new Response(JSON.stringify({ model:engine.model, message:{ content:'回答' }, done:true, done_reason:'stop' }));
  } });
  await assert.rejects(chat([]), /許可/u);
  assert.equal(calls, 1);
});
void test('GPU に入る大きさを読む。無い端末では 0', () => {
  assert.equal(graphicsBytes(() => '16303\n8192\n'), Math.floor(16303 * 1024 * 1024 * 0.9));
  assert.ok(graphicsBytes(() => '16303\n') > 13_340_510_176);
  for (const odd of ['', '[N/A]\n', '-1']) assert.equal(graphicsBytes(() => odd), 0);
  assert.equal(graphicsBytes(() => { throw Error('ENOENT'); }), 0);
});
void test('調べ物は、資料のフォルダだけを読み、合う所を返す', async () => {
  const root = mkdtempSync(join(tmpdir(), 'eve-library-')), secret = mkdtempSync(join(tmpdir(), 'eve-outside-'));
  try {
    mkdirSync(join(root, 'tea'));
    writeFileSync(join(root, 'tea', 'お茶.md'), '抹茶は石臼でひく。\n\n煎茶は揉みながら乾かす。');
    writeFileSync(join(root, 'ほか.txt'), '自転車の直し方。');
    writeFileSync(join(root, 'image.png'), '抹茶');
    writeFileSync(join(secret, 'secret.md'), '抹茶の秘密');
    symlinkSync(join(secret, 'secret.md'), join(root, 'link.md'));
    const ask = words => async () => ({ words });
    const pages = await readLibrary(ask(['抹茶', '石臼']), { goal:'調べる' }, { 依頼:'x' }, undefined, root);
    assert.deepEqual(pages.map(p => p.title), ['tea/お茶.md']);
    const long = await readLibrary(ask(['煎茶と抹茶の違い']), { goal:'x' }, {}, undefined, root);
    assert.deepEqual(long.map(p => p.title), ['tea/お茶.md']);
    const own = await readLibrary(ask(['調査', '比較']), { goal:'煎茶と抹茶を調べる' }, {}, undefined, root);
    assert.deepEqual(own.map(p => p.title), ['tea/お茶.md']);
    await assert.rejects(readLibrary(ask(['宇宙']), { goal:'x' }, {}, undefined, root), error => error.held && /文書がありません/u.test(error.message));
    await assert.rejects(readLibrary(ask(['抹茶']), { goal:'x' }, {}, undefined, join(root, 'none')), error => error.held && /フォルダがありません/u.test(error.message));
  } finally { rmSync(root, { recursive:true }); rmSync(secret, { recursive:true }); }
});
void test('長い言葉を、中の語に分けて探す', () => {
  assert.deepEqual(libraryTerms(['煎茶と抹茶の違い']), ['煎茶', '抹茶', '煎茶と抹茶の違い']);
  assert.ok(libraryTerms(['煎茶和抹茶的区别']).includes('抹茶'));
  assert.deepEqual(libraryTerms(['the difference between sencha and matcha']), ['sencha', 'matcha']);
});
void test('Windows の読み方は、リンクと、確かめた後に替わったファイルを断る', () => {
  const file = (ino, plain = true) => ({ isFile:() => plain, ino, dev:1n }), closed = [];
  const io = { lstat:() => file(7n), open:() => 3, fstat:() => file(7n), close:fd => closed.push(fd) };
  assert.equal(openStateWindows('x', io), 3);
  assert.throws(() => openStateWindows('x', { ...io, lstat:() => file(7n, false) }), /Unsafe/u);
  assert.throws(() => openStateWindows('x', { ...io, fstat:() => file(8n) }), /Unsafe/u);
  assert.deepEqual(closed, [3]);
});

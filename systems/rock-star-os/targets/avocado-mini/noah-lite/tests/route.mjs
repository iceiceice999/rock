import assert from 'node:assert/strict';
import { editing, intent, making, ranked } from '../route.mjs';
import { createConfirmedAgent, Unsure } from '../agent.mjs';
import { noahModel } from '../../../../../../lib/noah-model-catalog.mjs';

for (const [text, route] of [
  ['画像を生成して','image'],['猫を描いて','image'],['青い海の画像を生成して','image'],
  ['画像を整理するAgentを作って','agent'],['コードを調べる係を作って','agent'],
  ['エージェントを作って','agent'], ['二人の関係を作って','answer'], ['画像を表示するアプリを作って','code'],['カウンターを作って','code'],
  ['画像の作り方を教えて','answer'],['これを英語に翻訳して','translate'],
  ['ニュースを検索して','unsupported']
]) assert.equal(intent(text, ''), route);
assert.equal(intent('色を変えて', '<html>'), 'code');
// 直前が Agent の時と HTML の時で、行き先が分かれる。
const agent = { kind: 'agent', id: '12345678-1234-1234-1234-123456789abc', edits: 0, request: '' };
const page = { kind: 'code', id: 'Eve-20261225-120000-abcdef.html', edits: 0, request: '' };
for (const text of ['もっと短く直して', '要約も足して', 'ページの名前を変えて', '続きから直して']) assert.equal(intent(text, agent), 'agent-edit', text);
assert.equal(intent('もっと短く直して', page), 'code');
assert.equal(intent('見出しを足して', page), 'code');
assert.equal(intent('もっと短く直して', ''), 'answer');
for (const [text, route] of [['カウンターを作って','code'],['猫を描いて','image'],['直し方を教えて','answer'],
  ['これを英語に翻訳して','translate'],['ありがとう','answer']]) assert.equal(intent(text, agent), route, text);
assert.equal(editing('カウンターを作って'), false);
// 直しの語が途中にあるだけの新しい依頼は、直前が無い時と同じ行き先にする。
for (const [text, route] of [['小さく猫の絵を描いて','image'],['変更点をまとめて','answer'],['予定の変更を知らせる文を書いて','answer'],
  ['カウンターを追加したアプリをお願い','code'],['猫の絵を描いて、大きくして','image'],['こんにちはを英語に直して','translate']])
  for (const last of ['', agent]) assert.equal(intent(text, last), route, text);
for (const text of ['さっき作ってくれたのを直して', '作ってもらった係を短くして', '作ってあるのを変えて', '英語に翻訳する手順を足して',
  '日本語に直す手順を足して', 'ページを短くして', '調べる方法を追加してください', '短く直してもらえますか？', '要約も足して、お願いします'])
  assert.equal(intent(text, agent), 'agent-edit', text);
for (const [text, made] of [['カウンターを作って',true],['アプリをつくってください',true],['アプリを作っていただけますか',true],['作ってくれたのを直して',false],
  ['作ってもらったページ',false],['作ってあるページ',false],['ゲームを速くして',false]]) assert.equal(making(text), made, text);
const models = ['qwen3:4b','qwen2.5:1.5b'].map(name=>({name,digest:noahModel(name).digest}));
assert.equal(ranked(models,'image')[0],'qwen2.5:1.5b');
assert.equal(ranked(models,'answer')[0],'qwen3:4b');
assert.equal(ranked(models.slice(0,1),'code')[0],'qwen3:4b');
assert.deepEqual(ranked([{name:'qwen3:4b',digest:'bad'}],'code'),[]);
assert.deepEqual(ranked(models, 'unsupported'), []);


const ownerScope = 'owner-v1:' + 'a'.repeat(64);
const request = { request: '文章を整える係を作って', utterance: '12345678-1234-1234-1234-123456789abc', port: 8123, confirm: true };
const builtModel = 'qwen2.5:1.5b';
const calls = [];
let saved;
async function fake(url, init) {
  assert.equal(new URL(url).origin, 'http://127.0.0.1:8123');
  assert.equal(init.redirect, 'error');
  assert.equal(init.headers.Cookie, 'synthetic');
  calls.push([new URL(url).pathname, init.method ?? 'GET']);
  if (init.method !== 'POST') return Response.json({ ownerScope, agents: saved ? [saved] : [] });
  assert.equal(init.headers['X-Rock-Owner-Scope'], ownerScope);
  if (url.endsWith('build-agent')) return Response.json({ ownerScope, build: {
    source: 'device', model: builtModel, digest: noahModel(builtModel).digest, instructions: '本人が渡した文章を整える。',
  } });
  const body = JSON.parse(init.body);
  assert.equal(body.confirm, true);
  assert.equal(body.plan.hands, undefined);
  assert.equal(body.id, request.utterance);
  saved = { id: body.id, name: body.plan.name };
  return Response.json({ ownerScope, agent: saved });
}
await assert.rejects(createConfirmedAgent({ ...request, confirm: false }, 'synthetic', fake));
assert.equal(calls.length, 0);
assert.equal((await createConfirmedAgent(request, 'synthetic', fake)).name, '文章を整える');
await createConfirmedAgent(request, 'synthetic', fake);
assert.equal(calls.filter(([path, method]) => path.endsWith('/personal-agents') && method === 'POST').length, 1);

// The save is announced before it is sent, so a stop after that never says that nothing was made.
{
  const order = [];
  const watched = async (url, init) => {
    if (init.method === 'POST') order.push(new URL(url).pathname);
    return url.endsWith('build-agent') || init.method === 'POST' ? fake(url, init) : Response.json({ ownerScope, agents: [] });
  };
  await createConfirmedAgent(request, 'synthetic', watched, progress => order.push(progress));
  assert.deepEqual(order, ['/__noah/models/build-agent', { saving: true }, '/api/noah/personal-agents']);
}
// Talking about an Agent that was already made does not make another one.
for (const text of ['作ってくれた係を直して', 'エージェントを作ってくれたのを短く直して', '係を作ってもらったのを説明して'])
  assert.notEqual(intent(text, ''), 'agent', text);

// A lost save reply is looked up by the same ID, and never saved twice.
{
  let stored, posts = 0;
  const lost = async (url, init) => {
    const at = new URL(url);
    if (at.pathname.endsWith('build-agent')) return fake(url, init);
    if (init.method === 'POST') { posts += 1; const body = JSON.parse(init.body); stored = { id: body.id, name: body.plan.name }; throw new Error('reply lost'); }
    if (at.searchParams.get('id')) return Response.json({ ownerScope, agent: stored });
    return Response.json({ ownerScope, agents: [] });
  };
  assert.equal((await createConfirmedAgent(request, 'synthetic', lost)).name, '文章を整える');
  assert.equal(posts, 1);
  // The answer and the second look are both lost: neither made nor failed.
  const silent = async (url, init) => {
    if (url.endsWith('build-agent')) return fake(url, init);
    if (init.method === 'POST' || url.includes('?id=')) throw new Error('offline');
    return Response.json({ ownerScope, agents: [] });
  };
  await assert.rejects(createConfirmedAgent(request, 'synthetic', silent), Unsure);
  const refused = async (url, init) => init.method === 'POST' && !url.endsWith('build-agent') ? Response.json({}, { status: 409 })
    : url.includes('?id=') ? Response.json({}, { status: 404 }) : url.endsWith('build-agent') ? fake(url, init) : Response.json({ ownerScope, agents: [] });
  await assert.rejects(createConfirmedAgent(request, 'synthetic', refused), /save unavailable/);
}

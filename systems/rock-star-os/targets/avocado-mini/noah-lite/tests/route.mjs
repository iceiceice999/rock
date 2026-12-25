import assert from 'node:assert/strict';
import { intent, ranked } from '../route.mjs';
import { createConfirmedAgent } from '../agent.mjs';
import { noahModel } from '../../../../../../lib/noah-model-catalog.mjs';

for (const [text, route] of [
  ['画像を生成して','image'],['猫を描いて','image'],['青い海の画像を生成して','image'],
  ['画像を整理するAgentを作って','agent'],['コードを調べる係を作って','agent'],
  ['エージェントを作って','agent'], ['二人の関係を作って','answer'], ['画像を表示するアプリを作って','code'],['カウンターを作って','code'],
  ['画像の作り方を教えて','answer'],['これを英語に翻訳して','translate'],
  ['ニュースを検索して','unsupported']
]) assert.equal(intent(text, ''), route);
assert.equal(intent('色を変えて', '<html>'), 'code');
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
  const refused = async (url, init) => init.method === 'POST' && !url.endsWith('build-agent') ? Response.json({}, { status: 409 })
    : url.includes('?id=') ? Response.json({}, { status: 404 }) : url.endsWith('build-agent') ? fake(url, init) : Response.json({ ownerScope, agents: [] });
  await assert.rejects(createConfirmedAgent(request, 'synthetic', refused), /save unavailable/);
}

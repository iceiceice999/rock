import test from 'node:test';
import assert from 'node:assert/strict';
import { eveActionGaps, eveGapRequest, submitEveGap } from '../lib/eve-action-gap.ts';
import { createEveNeedRequestsApi } from '../lib/eve-need-requests.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const owner = await ownerScopeFor('owner');
const sentence = '議事録から担当者と期日を抜き出して一覧にして';
function setup(open = true) {
  const entries = new Map(), jobs = [], sent = [];
  const api = createEveNeedRequestsApi({
    authenticate: async () => 'owner',
    bucket: {
      async get(k) { return entries.has(k) ? { etag: '1', text: async () => entries.get(k) } : null; },
      async put(k,v) { entries.set(k,v); return {}; },
    },
    builder: open ? { enqueue: async (id, row) => { jobs.push({id,row}); return true; }, views: async () => [] } : null,
  });
  const send = async (url, init) => {
    sent.push({url, init});
    return api(new Request('https://example.org'+url,{...init,headers:{...init.headers,origin:'https://example.org'}}));
  };
  return { entries, jobs, sent, send };
}

void test('担当候補が空いた工程だけを提案し、本人の編集後の一文だけを既存の作成列へ渡す', async () => {
  const env = setup();
  const gaps = eveActionGaps({ name: '書かない', input: '会話の原文', steps: [
    { agentId:'known', role:'既存の担当', output:'資料' },
    { agentId:null, role:'提出日の抽出', output:'表' },
  ] });
  assert.equal(gaps.length,1);
  assert.equal(gaps[0].index,1);
  assert.match(gaps[0].brief,/提出日の抽出/);
  assert.equal(env.sent.length,0);
  assert.match(await submitEveGap(sentence,owner,env.send),/試運転/);
  assert.equal(env.jobs.length,1);
  assert.equal(env.jobs[0].id,'owner');
  assert.equal(env.jobs[0].row.request.brief,sentence);
  assert.equal(env.sent[0].init.headers[OWNER_SCOPE_HEADER],owner);
  const body = JSON.parse(env.sent[0].init.body);
  assert.deepEqual(Object.keys(body).sort(),['brief','sensitive','signature']);
  assert.equal(body.sensitive,true);
  assert.doesNotMatch(env.sent[0].init.body,/原文|提出日|既存の担当/);
});

void test('作成を閉じている時や本人が変わった時は一文も保存しない。従来の記録用入口は維持', async () => {
  const closed = setup(false);
  await assert.rejects(submitEveGap(sentence,owner,closed.send),/自動作成/);
  assert.equal(closed.entries.size,0);
  const legacy = await closed.send('/api/eve/need-requests', closed.sent[0].init);
  assert.equal(legacy.status,200);
  assert.equal(closed.entries.size,1);
  const active = setup();
  await assert.rejects(submitEveGap(sentence,await ownerScopeFor('another'),active.send));
  assert.equal(active.entries.size,0);
  assert.equal(active.jobs.length,0);
});

void test('長文の切り捨て、応答の本人違い、記録だけの応答を成功にしない', async () => {
  for (const text of ['', '文'.repeat(201), '行\nふたつ']) assert.throws(() => eveGapRequest(text));
  for (const response of [{ recorded:true, builder:true, ownerScope:'other' },{ recorded:true, ownerScope:owner },{ builder:true, ownerScope:owner }]) {
    await assert.rejects(submitEveGap(sentence,owner,async () => Response.json(response)));
  }
});

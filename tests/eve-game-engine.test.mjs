import test from 'node:test';
import assert from 'node:assert/strict';
import { ConfirmGame, makeGame, runGame } from '../lib/eve-game-engine.ts';

const OWNER = 'owner-game-test';
const SCOPE = OWNER;
const MODEL_20B = '@cf/openai/gpt-oss-20b';
const MODEL_120B = '@cf/openai/gpt-oss-120b';
const INPUT = { owner: OWNER, target: 'steam', genre: 'action', idea: '星を集める短い試作' };
const REPLIES = [
  '風の谷道|ミナ|木の実|3',
  '5|1700|953|森に入る|川を渡る|風に乗る|道を歩く|星を拾う|塔に登る',
  'RESTART',
];

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function requestHarness({
  models = [MODEL_20B, MODEL_120B],
  replies = REPLIES,
  getStatus = 200,
  getScope = SCOPE,
  post = [],
  onPost,
} = {}) {
  const calls = [];
  let replyIndex = 0;
  const request = async (url, init = {}) => {
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ url, init, body });
    if (url === '/api/noah/eve-chat?view=models') {
      return jsonResponse({ ownerScope: getScope, models }, getStatus);
    }
    if (init.method !== 'POST') throw new Error(`unexpected method: ${init.method}`);
    if (onPost) await onPost({ url, init, body, calls });
    const result = post[replyIndex] ?? { reply: replies[replyIndex] };
    replyIndex += 1;
    return jsonResponse({ ownerScope: SCOPE, ...result }, result.status ?? 200);
  };
  return { calls, request };
}

function accessHarness({ owner = OWNER, allowed = () => true, remaining = () => true } = {}) {
  const refused = [];
  return { access: { owner, allowed, remaining, refused: reason => refused.push(reason) }, refused };
}

void test('runtime API chooses 20B -> 120B -> 20B and keeps handoff schema', async () => {
  const { calls, request } = requestHarness();
  const { access } = accessHarness();
  const progress = [];
  const result = await runGame(INPUT, access, { answers: [], models: [] }, row => progress.push(row), new AbortController().signal, true, request);

  assert.deepEqual(result.models, [MODEL_20B, MODEL_120B, MODEL_20B]);
  assert.equal(calls.length, 4);
  assert.equal(calls[0].url, '/api/noah/eve-chat?view=models');
  assert.equal(calls[0].init.method, undefined);
  for (const [index, call] of calls.slice(1).entries()) {
    assert.equal(call.url, '/api/noah/eve-chat');
    assert.equal(call.init.method, 'POST');
    assert.equal(call.init.headers['Content-Type'], 'application/json');
    assert.equal(call.init.headers['X-Rock-Owner-Scope'], OWNER);
    assert.match(call.body.id, /^[0-9a-f-]{36}$/u);
    assert.equal(call.body.confirm, true);
    assert.equal(call.body.messages.length, 1);
    assert.equal(call.body.messages[0].role, 'user');
    assert.equal(typeof call.body.messages[0].content, 'string');
    assert.equal(call.body.model, [MODEL_20B, MODEL_120B, MODEL_20B][index]);
    assert.match(call.body.messages[0].content, /配信先 Steam/u);
    assert.match(call.body.messages[0].content, /回答のreply本文は指定の1行のみ/u);
  }
  assert.deepEqual(progress.map(row => [row.index, row.model, row.completed]), [
    [0, MODEL_20B, false], [0, MODEL_20B, true],
    [1, MODEL_120B, false], [1, MODEL_120B, true],
    [2, MODEL_20B, false], [2, MODEL_20B, true],
  ]);
});

void test('partial checkpoint resumes after the saved first stage without repeating it', async () => {
  const { calls, request } = requestHarness({ replies: REPLIES.slice(1) });
  const { access } = accessHarness();
  const checkpoint = { answers: [REPLIES[0]], models: [MODEL_20B] };
  const result = await runGame(INPUT, access, checkpoint, () => {}, new AbortController().signal, false, request);

  assert.deepEqual(result.models, [MODEL_20B, MODEL_120B, MODEL_20B]);
  assert.deepEqual(checkpoint.answers, REPLIES);
  assert.deepEqual(calls.slice(1).map(call => call.body.model), [MODEL_120B, MODEL_20B]);
  assert.ok(!calls.slice(1).some(call => call.body.messages[0].content.includes(REPLIES[0])),
    'saved stage reply must not be sent to the model again');
});

void test('full checkpoint is replayable with only the existing model-list read', async () => {
  const { calls, request } = requestHarness();
  const { access } = accessHarness();
  const checkpoint = { answers: [...REPLIES], models: [MODEL_20B, MODEL_120B, MODEL_20B] };
  const result = await runGame(INPUT, access, checkpoint, () => {}, new AbortController().signal, false, request);

  assert.deepEqual(result.models, checkpoint.models);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/noah/eve-chat?view=models');
});

void test('owner, consent, and owner-scope boundaries stop before an unsafe handoff', async () => {
  {
    const { calls, request } = requestHarness();
    const { access } = accessHarness({ owner: 'other-owner' });
    await assert.rejects(runGame(INPUT, access, { answers: [], models: [] }, () => {}, new AbortController().signal, false, request),
      /無料クラウドを利用できません/u);
    assert.equal(calls.length, 0);
  }
  {
    const { calls, request } = requestHarness({ getScope: 'different-owner' });
    const { access } = accessHarness();
    await assert.rejects(runGame(INPUT, access, { answers: [], models: [] }, () => {}, new AbortController().signal, false, request),
      /ログインしてから/u);
    assert.equal(calls.length, 1);
  }
  {
    const { calls, request } = requestHarness({ post: [{ status: 409, confirmationRequired: true, error: '確認が必要です' }] });
    const { access } = accessHarness();
    await assert.rejects(runGame(INPUT, access, { answers: [], models: [] }, () => {}, new AbortController().signal, false, request), ConfirmGame);
    assert.equal(calls[1].body.confirm, false);
    assert.equal(calls.length, 2);
  }
});

void test('a stop or a depleted allowance is not rerouted to another model', async () => {
  {
    let allowed = true;
    const { calls, request } = requestHarness({ onPost: async () => { allowed = false; } });
    const { access } = accessHarness({ allowed: () => allowed });
    await assert.rejects(runGame(INPUT, access, { answers: [], models: [] }, () => {}, new AbortController().signal, true, request),
      /利用できません/u);
    assert.equal(calls.length, 2);
  }
  {
    let checks = 0;
    const { calls, request } = requestHarness();
    const { access } = accessHarness({ remaining: () => checks++ === 0 });
    await assert.rejects(runGame(INPUT, access, { answers: [], models: [] }, () => {}, new AbortController().signal, true, request),
      /利用枠が戻ってから/u);
    assert.equal(calls.length, 2);
  }
});

void test('unavailable, malformed, provider error, and rate-limit responses fail closed', async () => {
  {
    const { calls, request } = requestHarness({ models: [] });
    const { access } = accessHarness();
    await assert.rejects(runGame(INPUT, access, { answers: [], models: [] }, () => {}, new AbortController().signal, false, request),
      /この工程で使えるEveのモデルがありません/u);
    assert.equal(calls.length, 1);
  }
  {
    const { calls, request } = requestHarness({ post: [{ status: 503, error: 'provider unavailable' }] });
    const { access } = accessHarness();
    await assert.rejects(runGame(INPUT, access, { answers: [], models: [] }, () => {}, new AbortController().signal, true, request),
      /provider unavailable/u);
    assert.equal(calls.length, 2);
  }
  {
    const { calls, request } = requestHarness({ post: [{ status: 429, error: '枠がありません' }] });
    const { access, refused } = accessHarness();
    await assert.rejects(runGame(INPUT, access, { answers: [], models: [] }, () => {}, new AbortController().signal, true, request),
      /枠がありません/u);
    assert.deepEqual(refused, ['枠がありません']);
    assert.equal(calls.length, 2);
  }
  {
    const { calls, request } = requestHarness({ post: [{ status: 403, error: 'この内容はモデルに拒否されました' }] });
    const { access, refused } = accessHarness();
    await assert.rejects(runGame(INPUT, access, { answers: [], models: [] }, () => {}, new AbortController().signal, true, request),
      /モデルに拒否されました/u);
    assert.deepEqual(refused, []);
    assert.equal(calls.length, 2, 'a refusal must stop, not fall back to another model');
  }
  {
    const { calls, request } = requestHarness({ models: 'not-an-array' });
    const { access } = accessHarness();
    await assert.rejects(runGame(INPUT, access, { answers: [], models: [] }, () => {}, new AbortController().signal, false, request),
      /ログインしてから/u);
    assert.equal(calls.length, 1);
  }
});

void test('dangerous code or URL text from a model is rejected by the line schema', async () => {
  const state = { answers: [], models: [] };
  const calls = [];
  await assert.rejects(makeGame(INPUT, [MODEL_20B, MODEL_120B], async (model) => {
    calls.push(model);
    return '<script>alert(1)</script>|ミナ|木の実|3';
  }, () => {}, state), /ゲームの言葉を読み取れません/u);
  assert.deepEqual(calls, [MODEL_20B]);
  assert.deepEqual(state.answers, []);
  assert.deepEqual(state.models, []);
});

void test('malformed reply and owner-scope changes after a call are rejected', async () => {
  {
    const { calls, request } = requestHarness({ post: [{ reply: 42 }] });
    const { access } = accessHarness();
    await assert.rejects(runGame(INPUT, access, { answers: [], models: [] }, () => {}, new AbortController().signal, true, request),
      /利用者または応答が変わった/u);
    assert.equal(calls.length, 2);
  }
  {
    const { calls, request } = requestHarness({ onPost: async ({ calls: current }) => {
      if (current.length === 2) {
        // The response helper still returns the expected scope; replace it below to model a stale account.
        request.staleScope = true;
      }
    } });
    const original = request;
    const staleRequest = async (url, init = {}) => {
      const response = await original(url, init);
      if (init.method === 'POST' && calls.length === 2) {
        return jsonResponse({ ownerScope: 'stale-owner', reply: REPLIES[0] });
      }
      return response;
    };
    const { access } = accessHarness();
    await assert.rejects(runGame(INPUT, access, { answers: [], models: [] }, () => {}, new AbortController().signal, true, staleRequest),
      /利用者または応答が変わった/u);
    assert.equal(calls.length, 2);
  }
});

void test('abort before or during a request propagates and sends no later stages', async () => {
  {
    const controller = new AbortController();
    controller.abort();
    let calls = 0;
    await assert.rejects(runGame(INPUT, accessHarness().access, { answers: [], models: [] }, () => {}, controller.signal, false, async () => {
      calls += 1;
      return jsonResponse({ ownerScope: SCOPE, models: [MODEL_20B, MODEL_120B] });
    }), /aborted|abort/u);
    assert.equal(calls, 0);
  }
  {
    const controller = new AbortController();
    let calls = 0;
    const request = async () => {
      calls += 1;
      if (calls === 1) return jsonResponse({ ownerScope: SCOPE, models: [MODEL_20B, MODEL_120B] });
      controller.abort();
      throw new DOMException('stopped by owner', 'AbortError');
    };
    await assert.rejects(runGame(INPUT, accessHarness().access, { answers: [], models: [] }, () => {}, controller.signal, true, request), /abort/iu);
    assert.equal(calls, 2);
  }
});

function recordedReplies(replies, mutate = (info) => info) {
  const requests = [];
  const request = async (_url, init) => {
    if (init.method !== 'POST') return jsonResponse({ ownerScope: OWNER, models:[MODEL_20B, MODEL_120B] });
    const body = JSON.parse(init.body);
    assert.equal(body.game, true);
    requests.push(body);
    const reply = replies[requests.length - 1];
    const inference = mutate({requestId:body.id, dispatchedModel:body.model, workerModel:body.model},requests.length);
    return jsonResponse({ ownerScope:OWNER, reply, inference });
  };
  return { requests, request };
}

void test('production-style format failure on the last stage retries just that stage and exports checked receipts',async () => {
  const { request, requests } = recordedReplies([REPLIES[0],REPLIES[1],'RESTART / BOUNDARY','「BOUNDARY」']);
  const checkpoint = { answers:[], models:[] };
  const stages = [];
  const result = await runGame(INPUT,accessHarness().access,checkpoint,row => stages.push(row),new AbortController().signal,true,request);
  assert.equal(result.test,'boundary');
  assert.deepEqual(requests.map(r=>r.model),[MODEL_20B,MODEL_120B,MODEL_20B,MODEL_120B]);
  assert.deepEqual(checkpoint.attempts.map(r=>[r.index,r.valid]),[[0,true],[1,true],[2,false],[2,true]]);
  assert.deepEqual(checkpoint.attempts.map(r=>r.requestId),requests.map(r=>r.id));
  assert.equal(stages.at(-1).basis,'retry');
  assert.equal(checkpoint.answers.length,3);
  assert.equal(checkpoint.lastInvalid,undefined);
  assert.ok(!JSON.stringify(requests[3]).includes('RESTART / BOUNDARY'));
  assert.ok(!JSON.stringify(checkpoint.attempts).includes(INPUT.idea));
  assert.ok(!JSON.stringify(checkpoint.attempts).includes(OWNER));
});

void test('automatic correction stops after one alternate and rechecks the free allowance before sending',async () => {
  for (const enough of [true,false]) {
    const {request,requests} = recordedReplies(['海辺|ネコ|波|9','山間|小鳥|葉|7']);
    const state = {answers:[],models:[]};
    const access = accessHarness({ remaining:()=>enough||!requests.length }).access;
    await assert.rejects(runGame(INPUT,access,state,()=>{},new AbortController().signal,false,request),enough?/数値/u:/無料枠/u);
    assert.equal(requests.length,enough?2:1);
    assert.equal(state.answers.length,0);
  }
});

void test('mismatched receipts, refusals and untrusted content cannot trigger automatic handoff', async () => {
  for (const [reply,mutate,pattern] of [
    [REPLIES[0],r=>({...r,requestId:'other'}),/一致しない/u],
    [REPLIES[0],r=>({...r,dispatchedModel:MODEL_120B}),/一致しない/u],
    [REPLIES[0],r=>({...r,workerModel:MODEL_120B}),/一致しない/u],
    ['I cannot help with this.',r=>r,/引き受け/u],
    ['I’m unable to generate that game.',r=>r,/引き受け/u],
    ['このゲームの制作には協力しかねます。',r=>r,/引き受け/u],
    ['申し訳ありません。その演出はできかねます。',r=>r,/引き受け/u],
    ['この回答は自然文です。',r=>r,/出力形式/u],
    ['<script>bad</script>',r=>r,/出力形式/u],
  ]) {
    const {request,requests} = recordedReplies([reply],mutate);
    const state = {answers:[],models:[]};
    await assert.rejects(runGame(INPUT,accessHarness().access,state,()=>{},new AbortController().signal,false,request),pattern);
    assert.equal(requests.length,1);
    assert.equal(state.answers.length,0);
    assert.equal(state.lastInvalid, undefined);
  }
});

void test('old worker and current API explicitly record dispatch without claiming worker metadata', async () => {
  const {request} = recordedReplies(REPLIES,r=>({...r,workerModel:undefined}));
  const state = {answers:[],models:[]};
  await runGame(INPUT,accessHarness().access,state,()=>{},new AbortController().signal,false,request);
  assert.equal(state.attempts.length,3);
  assert.ok(state.attempts.every(item=>item.dispatchedModel===item.model&&!('workerModel' in item)));
});

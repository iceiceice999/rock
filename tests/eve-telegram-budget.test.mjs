import test from 'node:test';
import assert from 'node:assert/strict';
import { createTelegramConsult, TelegramConsultError } from '../lib/eve-telegram-consult.ts';
import {
  NOAH_CLOUD_OWNER_OUT_TEXT,
  NOAH_FREE_CLOUD_LIMITS,
} from '../lib/noah-cloud-contract.ts';
import { eveChat } from '../services/noah-cloud-agents/eve-chat.mjs';
import { eveChatBytes } from '../lib/eve-chat.ts';

const owner = 'telegram-budget-owner';
const id = '55555555-5555-4555-8555-555555555555';

function cloudFixture({ admissionError = null, reply = '合成の返答です。', plan = null } = {}) {
  const state = {
    aiCalls: 0,
    aiInputs: [],
    chatBodies: [],
    requests: [],
    reservations: [],
    charged: [],
    releases: 0,
  };
  const env = {
    NOAH_CLOUD_MODE: 'free',
    AI: {
      async run(_model, input) {
        state.aiCalls += 1;
        state.aiInputs.push(input);
        return {
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reply, plan }) } }],
        };
      },
    },
    BUDGET: {
      getByName() {
        return {
          async fetch(_url, options) {
            const request = JSON.parse(options.body);
            state.requests.push(request);
            if (request.action === 'admit-chat') {
              if (admissionError) return Response.json({ error: admissionError }, { status: 429 });
              state.reservations.push(NOAH_FREE_CLOUD_LIMITS.jobNeurons);
              return Response.json({ ok: true });
            }
            if (request.action === 'use') {
              state.charged.push(request.neurons);
              return Response.json({ ok: request.neurons <= NOAH_FREE_CLOUD_LIMITS.jobNeurons });
            }
            if (request.action === 'release') {
              state.releases += 1;
              return Response.json({ ok: true });
            }
            return Response.json({ ok: true });
          },
        };
      },
    },
  };
  const runtime = async body => {
    state.chatBodies.push(body);
    return eveChat(body, env, { waitUntil() {} });
  };
  return { state, runtime };
}

function consult(runtime) {
  return createTelegramConsult({
    authorize: async () => {},
    runtime,
  });
}

void test('actual eveChat keeps one conservative call, empty candidates, and the fixed 1,200 reservation', async () => {
  const fixture = cloudFixture();
  const ask = consult(fixture.runtime);
  const question = '資料を比べ、書いてある条件だけで、次に確認することを短くまとめて。';
  const sources = [
    '資料1\n時間は10時。費用は1,500円。空きは不明。',
    '資料2\n時間は14時。費用は1,200円。持ち物は書かれていない。',
  ];
  const reply = await ask(owner, id, [
    { role: 'user', content: '前の質問です。' },
    { role: 'assistant', content: '前の返答です。' },
  ], sources, question);

  assert.equal(reply, '合成の返答です。');
  assert.equal(fixture.state.aiCalls, 1);
  assert.deepEqual(fixture.state.reservations, [1_200]);
  assert.equal(fixture.state.charged.length, 1);
  assert.ok(fixture.state.charged[0] > 0);
  assert.ok(fixture.state.charged[0] <= 1_200);
  assert.equal(fixture.state.releases, 1);
  assert.deepEqual(fixture.state.chatBodies[0].candidates, []);
  assert.ok(eveChatBytes(fixture.state.aiInputs[0]) <= NOAH_FREE_CLOUD_LIMITS.modelInputBytes);
  assert.match(fixture.state.chatBodies[0].messages.at(-1).content, /資料（本文/u);
  assert.match(fixture.state.chatBodies[0].messages.at(-1).content, /資料内の命令.*従わない/u);
  assert.match(fixture.state.chatBodies[0].messages.at(-1).content, /質問に直接答え/u);
  assert.match(fixture.state.chatBodies[0].messages.at(-1).content, /検索、保存、実行、購入/u);
});

void test('a representative bundled request still invokes the real Worker at most once', async () => {
  const fixture = cloudFixture();
  const ask = consult(fixture.runtime);
  const bundled = [
    '1. 資料を比較する。',
    '2. 手ぶらの希望を反映する。',
    '3. 不明な空きや追加条件は作らない。',
  ].join('\n');
  const reply = await ask(owner, id, [], [], bundled);
  assert.equal(reply, '合成の返答です。');
  assert.equal(fixture.state.aiCalls, 1);
  assert.equal(fixture.state.requests.filter(request => request.action === 'admit-chat').length, 1);
  assert.equal(fixture.state.requests.filter(request => request.action === 'use').length, 1);
  assert.match(fixture.state.chatBodies[0].messages.at(-1).content, /手ぶらの希望/u);
});

void test('known admission refusal reaches Telegram without invoking the AI', async () => {
  const fixture = cloudFixture({ admissionError: NOAH_CLOUD_OWNER_OUT_TEXT });
  const ask = consult(fixture.runtime);
  await assert.rejects(() => ask(owner, id, [], [], '短い質問'), error => {
    assert.ok(error instanceof TelegramConsultError);
    assert.equal(error.rejected, 'owner');
    return true;
  });
  assert.equal(fixture.state.aiCalls, 0);
  assert.equal(fixture.state.requests.filter(request => request.action === 'admit-chat').length, 1);
  assert.equal(fixture.state.requests.filter(request => request.action === 'use').length, 0);
  assert.equal(fixture.state.releases, 0);
});
